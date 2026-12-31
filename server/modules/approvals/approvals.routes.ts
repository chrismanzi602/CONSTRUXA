import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { clientAuditContext, getProjectScope } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';

export const approvalsRouter = Router();

approvalsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'changes_requested']),
  comment: z.string().trim().max(1500).optional().default(''),
});

approvalsRouter.get('/', requireAnyPermission('approvals.view', 'approvals.decide'), async (req, res, next) => {
  try {
    const items = await getRepositories().approvals.list(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Approvals retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

approvalsRouter.post(
  '/:id/decision',
  requireAnyPermission('approvals.decide'),
  validateRequest({ body: decisionSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof decisionSchema>;
      if ((body.decision === 'rejected' || body.decision === 'changes_requested') && body.comment.trim().length < 3) {
        throw new AppError({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'A clear reason/comment is required when rejecting or requesting changes.',
          fieldErrors: { comment: 'Please provide at least 3 characters explaining this decision.' },
        });
      }

      const companyId = req.auth!.companyId!;
      const outcome = await getUnitOfWork().withTransaction(async (tx) => {
        const approval = await tx.approvals.findById(companyId, req.params.id);
        if (!approval) {
          return {
            ok: false as const,
            error: new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Approval item not found.' }),
          };
        }

        if (approval.status !== 'pending') {
          return {
            ok: false as const,
            error: new AppError({
              statusCode: 409,
              code: 'CONFLICT',
              message: `This approval has already been decided (${approval.status}).`,
            }),
          };
        }

        // Enforce domain-specific approval authority when applicable
        if (approval.type === 'expense' && !req.auth!.permissions.has('finance.approve') && !req.auth!.permissions.has('approvals.decide')) {
          return {
            ok: false as const,
            error: new AppError({ statusCode: 403, code: 'FORBIDDEN', message: 'Finance approval permission is required.' }),
          };
        }

        const updated = await tx.approvals.decide(companyId, approval.id, body.decision, {
          actor: req.auth!.user.name,
          action: body.decision,
          comment: body.comment || 'Approved.',
          timestamp: new Date().toISOString(),
        });

        // Atomically sync linked business entity state
        if (approval.linkedEntityId) {
          if (approval.type === 'expense') {
            await tx.finance.updateExpenseStatus(companyId, approval.linkedEntityId, body.decision);
          } else if (approval.type === 'purchase_order') {
            const poStatus =
              body.decision === 'approved'
                ? 'approved'
                : body.decision === 'changes_requested'
                ? 'changes_requested'
                : 'draft';
            await tx.procurement.updatePurchaseOrderStatus(companyId, approval.linkedEntityId, poStatus);
          } else if (approval.type === 'variation_order') {
            const voStatus = body.decision === 'approved' ? 'approved' : 'rejected';
            await tx.qs.updateVariationStatus(companyId, approval.linkedEntityId, voStatus);
          } else if (approval.type === 'document') {
            const docStatus = body.decision === 'approved' ? 'approved' : 'draft';
            await tx.documents.updateApprovalStatus(companyId, approval.linkedEntityId, docStatus);
          } else if (approval.type === 'leave_request') {
            const leaveStatus = body.decision === 'approved' ? 'approved' : 'rejected';
            await tx.workforce.updateLeaveStatus(companyId, approval.linkedEntityId, leaveStatus);
          }
        }

        await tx.notifications.create(companyId, null, {
          title: `Approval ${body.decision.replace('_', ' ')}: ${approval.reference}`,
          message: `${req.auth!.user.name} marked "${approval.title}" as ${body.decision.replace('_', ' ')}.`,
          category: 'approval',
          targetRoute: '/app/approvals',
        });

        await tx.audit.record({
          ...clientAuditContext(req),
          module: 'approvals',
          action: `APPROVAL_${body.decision.toUpperCase()}`,
          targetType: approval.type,
          targetId: approval.id,
          severity: body.decision === 'rejected' ? 'warning' : 'info',
          metadata: { reference: approval.reference, linkedEntityId: approval.linkedEntityId },
        });

        return { ok: true as const, data: updated };
      });

      if (!outcome.ok) throw outcome.error;
      sendSuccess(res, outcome.data, `Approval marked as ${body.decision.replace('_', ' ')}.`);
    } catch (err) {
      next(err);
    }
  }
);
