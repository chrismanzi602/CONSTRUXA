import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, getProjectScope, roundMoney, shortCode, todayIsoDate } from '../../core/helpers';
import { parsePaginationQuery } from '../../core/pagination';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';

export const risksRouter = Router();
export const contractsRouter = Router();
export const auditLogsRouter = Router();

risksRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
contractsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
auditLogsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createRiskSchema = z.object({
  projectId: z.string().trim().max(120).optional(),
  projectName: z.string().trim().max(160).optional(),
  category: z.enum(['Schedule', 'Financial', 'Procurement', 'Safety', 'Compliance', 'Technical']),
  title: z.string().trim().min(2).max(180),
  probability: z.enum(['low', 'moderate', 'high']),
  impact: z.enum(['low', 'moderate', 'high']),
  owner: z.string().trim().max(120).optional(),
  mitigationPlan: z.string().trim().min(2).max(2000),
});

const riskStatusSchema = z.object({
  status: z.enum(['open', 'mitigating', 'closed']),
});

const contractSchema = z.object({
  contractNumber: z.string().trim().max(60).optional(),
  title: z.string().trim().min(2).max(180),
  type: z.enum(['Client Main Contract', 'Supplier Framework', 'Subcontractor Agreement', 'Consultant']),
  counterparty: z.string().trim().min(2).max(160),
  projectName: z.string().trim().max(160).optional().default('Portfolio'),
  value: z.number().min(0).max(1e12),
  startDate: z.string().trim().min(4).max(30).optional(),
  endDate: z.string().trim().min(4).max(30),
  status: z.enum(['active', 'pending_review', 'expiring_soon', 'closed']).optional().default('pending_review'),
});

// /api/v1/risks
risksRouter.get('/', requireAnyPermission('risk.view', 'risk.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().governance.listRisks(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Risks retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

risksRouter.post('/', requireAnyPermission('risk.manage'), validateRequest({ body: createRiskSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createRiskSchema>;
    const companyId = req.auth!.companyId!;
    let projectName = body.projectName || 'Portfolio';
    if (body.projectId) {
      const project = await assertProjectInScope(companyId, body.projectId, req);
      projectName = project.name;
    }
    const created = await getRepositories().governance.createRisk(companyId, {
      code: shortCode('RSK'),
      projectId: body.projectId,
      projectName,
      category: body.category,
      title: body.title,
      probability: body.probability,
      impact: body.impact,
      owner: body.owner || req.auth!.user.name,
      mitigationPlan: body.mitigationPlan,
      status: 'open',
    });
    sendSuccess(res, created, 'Risk entry created.', 201);
  } catch (err) {
    next(err);
  }
});

risksRouter.patch('/:id', requireAnyPermission('risk.manage'), validateRequest({ body: riskStatusSchema }), async (req, res, next) => {
  try {
    const { status } = req.body as z.infer<typeof riskStatusSchema>;
    const updated = await getRepositories().governance.updateRiskStatus(req.auth!.companyId!, req.params.id, status);
    if (!updated) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Risk not found.' });
    }
    sendSuccess(res, updated, 'Risk status updated.');
  } catch (err) {
    next(err);
  }
});

// /api/v1/contracts
contractsRouter.get('/', requireAnyPermission('contracts.view', 'contracts.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().governance.listContracts(req.auth!.companyId!);
    sendSuccess(res, items, 'Contracts retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

contractsRouter.post('/', requireAnyPermission('contracts.manage'), validateRequest({ body: contractSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof contractSchema>;
    const created = await getRepositories().governance.createContract(req.auth!.companyId!, {
      contractNumber: body.contractNumber || shortCode('CNT'),
      title: body.title,
      type: body.type,
      counterparty: body.counterparty,
      projectName: body.projectName,
      value: roundMoney(body.value),
      startDate: body.startDate || todayIsoDate(),
      endDate: body.endDate,
      status: body.status,
    });
    sendSuccess(res, created, 'Contract record created.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/audit-logs (STRICTLY READ-ONLY)
auditLogsRouter.get('/', requireAnyPermission('audit.view'), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query as Record<string, unknown>, ['timestamp', 'module', 'severity']);
    const result = await getRepositories().audit.list(req.auth!.companyId!, pagination);
    sendSuccess(res, result, 'Audit logs retrieved successfully.');
  } catch (err) {
    next(err);
  }
});
