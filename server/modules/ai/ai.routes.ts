import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { clientAuditContext, getProjectScope, shortCode } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';
import { getAiProvider } from './ai.provider';

export const aiRouter = Router();

aiRouter.use(authenticate);

const querySchema = z.object({
  prompt: z.string().trim().min(2).max(2000),
  projectId: z.string().trim().max(120).nullable().optional(),
});

const approveActionSchema = z.object({
  status: z.enum(['approved_queued', 'dismissed']),
});

const proposeRoleSchema = z.object({
  description: z.string().trim().min(5).max(1000),
});

// Build strictly permission-scoped context so AI NEVER sees data the caller cannot access.
async function buildAuthorizedContext(req: Express.Request, requestedProjectId?: string | null) {
  const auth = req.auth!;
  const repos = getRepositories();
  const context: Record<string, unknown> = {
    accountType: auth.accountType,
    department: auth.user.department,
  };

  let contextLabel = auth.accountType === 'company' ? 'Company Workspace' : `${auth.accountType} Portal`;

  if (auth.accountType === 'company' && auth.companyId) {
    const scope = {
      mode: auth.projectScope,
      allowedProjectIds: auth.assignedProjectIds,
    };
    const perms = auth.permissions;

    if (perms.has('projects.view')) {
      const projects = await repos.projects.list(auth.companyId, scope, { page: 1, pageSize: 50, sortBy: 'name', sortOrder: 'asc' });
      const filtered = requestedProjectId ? projects.items.filter((p) => p.id === requestedProjectId) : projects.items;
      context.projects = filtered.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        status: p.status,
        progress: p.progress,
        plannedProgress: p.plannedProgress,
        riskLevel: p.riskLevel,
        ...(perms.has('finance.view') ? { budget: p.budget, spent: p.spent, committed: p.committed } : {}),
      }));
      if (requestedProjectId && filtered[0]) {
        contextLabel = `Project: ${filtered[0].name}`;
      }
    }

    if (perms.has('tasks.view') || perms.has('tasks.manage')) {
      const tasks = await repos.tasks.list(auth.companyId, scope, { page: 1, pageSize: 50, sortBy: 'dueDate', sortOrder: 'asc' });
      context.tasks = tasks.items.slice(0, 30).map((t) => ({
        code: t.code,
        title: t.title,
        projectName: t.projectName,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
      }));
    }

    if (perms.has('finance.view')) {
      const expenses = await repos.finance.listExpenses(auth.companyId, scope);
      context.expensesSummary = {
        totalCount: expenses.total,
        pendingApprovalCount: expenses.items.filter((e) => e.status === 'submitted').length,
        totalPendingAmount: expenses.items.filter((e) => e.status === 'submitted').reduce((s, e) => s + e.amount, 0),
      };
    }

    if (perms.has('approvals.view') || perms.has('approvals.decide')) {
      const approvals = await repos.approvals.list(auth.companyId, scope);
      context.pendingApprovals = approvals
        .filter((a) => a.status === 'pending')
        .slice(0, 20)
        .map((a) => ({ reference: a.reference, type: a.type, title: a.title, amount: a.amount }));
    }

    if (perms.has('materials.manage_stock') || perms.has('warehouse.manage')) {
      const materials = await repos.inventory.listMaterials(auth.companyId);
      context.lowStockMaterials = materials
        .filter((m) => m.availableQty <= m.reorderLevel)
        .map((m) => ({ name: m.name, sku: m.sku, availableQty: m.availableQty, reorderLevel: m.reorderLevel, unit: m.unit }));
    }
  } else if (auth.accountType === 'professional') {
    const estimates = await repos.professional.listEstimates(auth.userId);
    context.estimates = estimates.slice(0, 20);
  } else if (auth.accountType === 'supplier') {
    const supplier = await repos.procurement.findSupplierByUserId(auth.userId);
    if (supplier) {
      context.supplierProfile = {
        businessName: supplier.businessName,
        categories: supplier.categories,
        productCount: supplier.products.length,
      };
    }
  }

  return { contextLabel, authorizedContextJson: JSON.stringify(context) };
}

// GET /api/v1/ai/messages
aiRouter.get('/messages', requireAnyPermission('ai.use'), async (req, res, next) => {
  try {
    const messages = await getRepositories().ai.listMessages(req.auth!.companyId, req.auth!.userId);
    sendSuccess(res, messages, 'AI conversation history retrieved.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/query
aiRouter.post('/query', requireAnyPermission('ai.use'), validateRequest({ body: querySchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof querySchema>;
    const provider = getAiProvider();
    if (!provider.isConfigured) {
      throw new AppError({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'AI assistant is not configured on this server (missing GEMINI_API_KEY).',
      });
    }

    const auth = req.auth!;
    if (body.projectId && auth.accountType === 'company' && auth.companyId) {
      const scope = getProjectScope(req);
      if (scope.mode !== 'all' && !scope.allowedProjectIds.includes(body.projectId)) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'You cannot query AI context for a project you are not assigned to.',
        });
      }
    }

    const { contextLabel, authorizedContextJson } = await buildAuthorizedContext(req, body.projectId);
    const repos = getRepositories();

    // Persist caller prompt
    await repos.ai.createMessage(auth.companyId, auth.userId, {
      role: 'user',
      content: body.prompt,
      contextLabel,
    });

    const answer = await provider.answerQuery({
      prompt: body.prompt,
      contextLabel,
      authorizedContextJson,
      userRoleSummary: auth.roles.map((r) => r.name).join(', ') || auth.accountType,
    });

    const assistantMessage = await repos.ai.createMessage(auth.companyId, auth.userId, {
      role: 'assistant',
      content: answer.content,
      contextLabel,
      findings: answer.findings,
      claims: answer.claims,
      ...(answer.proposedAction
        ? {
            proposedAction: {
              ...answer.proposedAction,
              id: shortCode('AIA'),
              status: 'pending_review',
            },
          }
        : {}),
    });

    await recordAuditEvent({
      ...clientAuditContext(req),
      module: 'ai',
      action: 'AI_QUERY_EXECUTED',
      targetType: 'ai_message',
      targetId: assistantMessage.id,
      severity: 'info',
      metadata: { contextLabel, hasProposedAction: Boolean(assistantMessage.proposedAction) },
    });

    sendSuccess(res, assistantMessage, 'AI response generated.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/ai/actions/:id/approve (human approval gate — never executes privileged writes directly)
aiRouter.post(
  '/actions/:id/approve',
  requireAnyPermission('ai.use'),
  validateRequest({ body: approveActionSchema }),
  async (req, res, next) => {
    try {
      const { status } = req.body as z.infer<typeof approveActionSchema>;
      const updated = await getRepositories().ai.updateProposedActionStatus(
        req.auth!.companyId,
        req.auth!.userId,
        req.params.id,
        status
      );
      if (!updated) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'AI proposed action message not found.',
        });
      }

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'ai',
        action: status === 'approved_queued' ? 'AI_ACTION_APPROVED' : 'AI_ACTION_DISMISSED',
        targetType: 'ai_message',
        targetId: updated.id,
        severity: 'info',
      });

      sendSuccess(res, updated, `AI proposed action ${status === 'approved_queued' ? 'approved and queued' : 'dismissed'}.`);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/ai/propose-role (requires BOTH settings.roles and ai.use; bounded to caller's own permissions)
aiRouter.post(
  '/propose-role',
  requireAnyPermission('settings.roles'),
  requireAnyPermission('ai.use'),
  validateRequest({ body: proposeRoleSchema }),
  async (req, res, next) => {
    try {
      const { description } = req.body as z.infer<typeof proposeRoleSchema>;
      const provider = getAiProvider();
      if (!provider.isConfigured) {
        throw new AppError({
          statusCode: 503,
          code: 'SERVICE_UNAVAILABLE',
          message: 'AI assistant is not configured on this server (missing GEMINI_API_KEY).',
        });
      }

      const proposal = await provider.proposeRole(
        description,
        Array.from(req.auth!.permissions),
        Array.from(req.auth!.modules)
      );

      sendSuccess(res, proposal, 'AI role proposal generated. Review before creating the custom role.');
    } catch (err) {
      next(err);
    }
  }
);
