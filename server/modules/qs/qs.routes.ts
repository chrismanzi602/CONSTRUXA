import { Router } from 'express';
import { z } from 'zod';
import { assertProjectInScope, clientAuditContext, getProjectScope, roundMoney, shortCode, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories, getUnitOfWork } from '../../repositories/registry';

export const qsRouter = Router();

qsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const boqSchema = z.object({
  itemCode: z.string().trim().min(1).max(40).optional(),
  projectId: z.string().trim().min(1).max(120),
  section: z.string().trim().min(1).max(120),
  description: z.string().trim().min(2).max(500),
  unit: z.string().trim().min(1).max(30),
  plannedQty: z.number().positive().max(1e9),
  measuredQty: z.number().min(0).max(1e9).optional().default(0),
  unitRate: z.number().positive().max(1e9),
  actualCost: z.number().min(0).max(1e12).optional().default(0),
});

const measurementSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  boqCode: z.string().trim().min(1).max(40),
  description: z.string().trim().min(2).max(500),
  dimensionSpec: z.string().trim().max(200).optional().default(''),
  quantity: z.number().positive().max(1e9),
  unit: z.string().trim().min(1).max(30),
  date: z.string().trim().min(4).max(30).optional(),
});

const valuationSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  period: z.string().trim().min(2).max(60),
  grossWorkDone: z.number().min(0).max(1e12),
  retentionAmount: z.number().min(0).max(1e12).optional().default(0),
  previousCertified: z.number().min(0).max(1e12).optional().default(0),
  date: z.string().trim().min(4).max(30).optional(),
});

const variationSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(2).max(180),
  reason: z.string().trim().min(3).max(1500),
  costImpact: z.number().min(-1e12).max(1e12),
  scheduleImpactDays: z.number().int().min(-365).max(3650).optional().default(0),
});

// /api/v1/qs/boq
qsRouter.get('/boq', requireAnyPermission('qs.view', 'qs.manage_boq'), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listBoqItems(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'BOQ items retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// Server ALWAYS computes plannedTotal = plannedQty * unitRate
qsRouter.post('/boq', requireAnyPermission('qs.manage_boq'), validateRequest({ body: boqSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof boqSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const plannedTotal = roundMoney(body.plannedQty * body.unitRate);
    const created = await getRepositories().qs.createBoqItem(req.auth!.companyId!, {
      itemCode: body.itemCode || shortCode('BOQ'),
      projectId: project.id,
      projectName: project.name,
      section: body.section,
      description: body.description,
      unit: body.unit,
      plannedQty: body.plannedQty,
      measuredQty: body.measuredQty,
      unitRate: roundMoney(body.unitRate),
      plannedTotal,
      actualCost: roundMoney(body.actualCost),
      status: body.actualCost > plannedTotal ? 'overrun' : body.measuredQty > 0 ? 'on_track' : 'pending_measurement',
    });
    sendSuccess(res, created, 'BOQ item added.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/qs/measurements
qsRouter.get('/measurements', requireAnyPermission('qs.view', 'qs.manage_boq'), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listMeasurements(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Measurements retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

qsRouter.post('/measurements', requireAnyPermission('qs.manage_boq'), validateRequest({ body: measurementSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof measurementSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const created = await getRepositories().qs.createMeasurement(req.auth!.companyId!, {
      reference: shortCode('MSR'),
      projectId: project.id,
      projectName: project.name,
      boqCode: body.boqCode,
      description: body.description,
      dimensionSpec: body.dimensionSpec,
      quantity: body.quantity,
      unit: body.unit,
      measuredBy: req.auth!.user.name,
      date: body.date || todayIsoDate(),
      status: 'submitted',
    });
    sendSuccess(res, created, 'Site measurement recorded.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/qs/rate-analysis
qsRouter.get('/rate-analysis', requireAnyPermission('qs.view', 'qs.manage_boq'), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listRateAnalysis(req.auth!.companyId!);
    sendSuccess(res, items, 'Rate analysis items retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// /api/v1/qs/valuations
qsRouter.get('/valuations', requireAnyPermission('qs.view', 'qs.valuations'), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listValuations(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Valuations retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// Server ALWAYS computes netCertified = grossWorkDone - retentionAmount - previousCertified
qsRouter.post('/valuations', requireAnyPermission('qs.valuations'), validateRequest({ body: valuationSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof valuationSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const netCertified = roundMoney(body.grossWorkDone - body.retentionAmount - body.previousCertified);
    const created = await getRepositories().qs.createValuation(req.auth!.companyId!, {
      certificateNo: shortCode('IPC'),
      projectId: project.id,
      projectName: project.name,
      period: body.period,
      grossWorkDone: roundMoney(body.grossWorkDone),
      retentionAmount: roundMoney(body.retentionAmount),
      previousCertified: roundMoney(body.previousCertified),
      netCertified,
      status: 'submitted',
      date: body.date || todayIsoDate(),
    });
    sendSuccess(res, created, 'Valuation certificate submitted.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/qs/variations
qsRouter.get('/variations', requireAnyPermission('qs.view', 'qs.variations'), async (req, res, next) => {
  try {
    const items = await getRepositories().qs.listVariations(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Variation orders retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

qsRouter.post('/variations', requireAnyPermission('qs.variations'), validateRequest({ body: variationSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof variationSchema>;
    const companyId = req.auth!.companyId!;
    const project = await assertProjectInScope(companyId, body.projectId, req);
    const voNumber = shortCode('VO');

    const created = await getUnitOfWork().withTransaction(async (tx) => {
      const variation = await tx.qs.createVariation(companyId, {
        voNumber,
        projectId: project.id,
        projectName: project.name,
        title: body.title,
        reason: body.reason,
        costImpact: roundMoney(body.costImpact),
        scheduleImpactDays: body.scheduleImpactDays,
        submittedBy: req.auth!.user.name,
        date: todayIsoDate(),
        status: 'pending_review',
      });

      await tx.approvals.create(companyId, {
        reference: shortCode('APR'),
        type: 'variation_order',
        title: `Variation Order: ${voNumber}`,
        description: body.reason,
        requester: req.auth!.user.name,
        projectId: project.id,
        projectName: project.name,
        amount: roundMoney(body.costImpact),
        supportingDocs: [],
        requiredApproverRole: 'ceo',
        status: 'pending',
        linkedEntityId: variation.id,
        history: [
          {
            actor: req.auth!.user.name,
            action: 'submitted',
            comment: body.reason,
            timestamp: new Date().toISOString(),
          },
        ],
      });

      await tx.audit.record({
        ...clientAuditContext(req),
        module: 'qs',
        action: 'VARIATION_ORDER_CREATED',
        targetType: 'variation_order',
        targetId: variation.id,
        severity: 'warning',
        metadata: { voNumber, costImpact: variation.costImpact },
      });

      return variation;
    });

    sendSuccess(res, created, 'Variation order submitted for approval.', 201);
  } catch (err) {
    next(err);
  }
});
