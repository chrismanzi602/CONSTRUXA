import { Router } from 'express';
import { z } from 'zod';
import { clientAuditContext } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const billingRouter = Router();

billingRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant, requireAnyPermission('subscription.manage'));

const changeRequestSchema = z.object({
  planId: z.enum(['starter', 'growth', 'enterprise']),
  planName: z.string().trim().min(2).max(60),
  billingCycle: z.enum(['monthly', 'annual']),
});

billingRouter.get('/subscription', async (req, res, next) => {
  try {
    const subscription = await getRepositories().companies.getSubscription(req.auth!.companyId!);
    sendSuccess(res, subscription, 'Subscription details retrieved.');
  } catch (err) {
    next(err);
  }
});

// Never fakes payment completion — records pending_backend_billing until a payment provider is integrated.
billingRouter.post('/change-request', validateRequest({ body: changeRequestSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof changeRequestSchema>;
    const companyId = req.auth!.companyId!;
    const repos = getRepositories();
    const current = await repos.companies.getSubscription(companyId);

    const limits =
      body.planId === 'enterprise'
        ? { seatsLimit: 250, projectsLimit: 500, storageLimitGb: 1000 }
        : body.planId === 'growth'
        ? { seatsLimit: 50, projectsLimit: 50, storageLimitGb: 200 }
        : { seatsLimit: 10, projectsLimit: 5, storageLimitGb: 25 };

    const updated = await repos.companies.saveSubscription(companyId, {
      planId: body.planId,
      planName: body.planName,
      billingCycle: body.billingCycle,
      status: 'pending_backend_billing',
      renewalDate: current?.renewalDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      seatsUsed: current?.seatsUsed ?? 1,
      seatsLimit: limits.seatsLimit,
      projectsUsed: current?.projectsUsed ?? 0,
      projectsLimit: limits.projectsLimit,
      storageUsedGb: current?.storageUsedGb ?? 0,
      storageLimitGb: limits.storageLimitGb,
    });

    await recordAuditEvent({
      ...clientAuditContext(req),
      module: 'billing',
      action: 'PLAN_CHANGE_REQUESTED',
      targetType: 'subscription',
      targetId: companyId,
      severity: 'info',
      metadata: { planId: body.planId, billingCycle: body.billingCycle },
    });

    sendSuccess(
      res,
      updated,
      'Plan change request recorded as pending billing provider setup. No payment has been charged.',
      202
    );
  } catch (err) {
    next(err);
  }
});
