import { Router } from 'express';
import { z } from 'zod';
import { clientAuditContext, newReportId } from './reports.helper';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { recordAuditEvent } from '../audit/audit.service';

export const reportsRouter = Router();

reportsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant, requireAnyPermission('reports.view'));

const exportSchema = z.object({
  reportType: z.string().trim().min(2).max(100),
  format: z.enum(['pdf', 'csv', 'xlsx']),
});

reportsRouter.post('/export', validateRequest({ body: exportSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof exportSchema>;
    const jobId = newReportId();

    await recordAuditEvent({
      ...clientAuditContext(req),
      module: 'reports',
      action: 'REPORT_EXPORT_REQUESTED',
      targetType: 'report',
      targetId: jobId,
      severity: 'info',
      metadata: { reportType: body.reportType, format: body.format },
    });

    sendSuccess(
      res,
      {
        jobId,
        reportType: body.reportType,
        format: body.format,
        status: 'queued_pending_worker',
        message: 'Report export descriptor created. Connect an asynchronous export worker to generate downloadable files.',
      },
      'Report export request accepted.',
      202
    );
  } catch (err) {
    next(err);
  }
});
