import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, getProjectScope, shortCode, todayIsoDate } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';

export const siteReportsRouter = Router();
export const safetyIncidentsRouter = Router();
export const siteInstructionsRouter = Router();
export const equipmentRouter = Router();

siteReportsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
safetyIncidentsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
siteInstructionsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);
equipmentRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const reportSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  reportType: z.enum(['Daily', 'Weekly', 'Monthly']).default('Daily'),
  date: z.string().trim().min(4).max(30).optional(),
  weather: z.string().trim().max(80).default('Clear'),
  workersPresent: z.number().int().min(0).max(100000).default(0),
  workCompleted: z.string().trim().min(2).max(2000),
  workRemaining: z.string().trim().max(2000).optional().default(''),
  materialsUsed: z.string().trim().max(1500).optional().default(''),
  safetyObservations: z.string().trim().max(1500).optional().default(''),
  delaysOrIssues: z.string().trim().max(1500).optional().default(''),
  inspectionStatus: z.enum(['passed', 'attention_needed', 'pending']).optional().default('pending'),
  photoLabels: z.array(z.string().trim().max(120)).max(20).optional().default([]),
});

const incidentSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  type: z.enum(['Near Miss', 'Inspection Finding', 'PPE Breach', 'Minor Injury', 'Equipment Hazard']),
  severity: z.enum(['low', 'moderate', 'high']),
  description: z.string().trim().min(3).max(2000),
  correctiveAction: z.string().trim().max(1500).optional().default(''),
  date: z.string().trim().min(4).max(30).optional(),
});

const instructionSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(2).max(180),
  assignedTo: z.string().trim().min(1).max(120),
  dueDate: z.string().trim().min(4).max(30),
  details: z.string().trim().min(2).max(2000),
});

const instructionStatusSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'completed']),
});

const equipmentSchema = z.object({
  code: z.string().trim().min(2).max(40).optional(),
  name: z.string().trim().min(2).max(160),
  category: z.enum(['Heavy Plant', 'Lifting', 'Concrete', 'Power & Tools', 'Vehicles']),
  assignedProject: z.string().trim().max(160).optional().default('Unassigned'),
  operator: z.string().trim().max(120).optional().default('Unassigned'),
  utilizationPercent: z.number().min(0).max(100).optional().default(0),
  nextMaintenance: z.string().trim().min(4).max(30).optional(),
  status: z.enum(['active', 'maintenance', 'idle', 'delayed']).optional().default('active'),
});

// /api/v1/site-reports
siteReportsRouter.get('/', requireAnyPermission('site_reports.view', 'site_reports.submit'), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSiteReports(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Site reports retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

siteReportsRouter.post('/', requireAnyPermission('site_reports.submit'), validateRequest({ body: reportSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof reportSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const created = await getRepositories().siteOps.createSiteReport(req.auth!.companyId!, {
      code: shortCode('SRP'),
      projectId: project.id,
      projectName: project.name,
      reportType: body.reportType,
      date: body.date || todayIsoDate(),
      submittedBy: req.auth!.user.name,
      weather: body.weather,
      workersPresent: body.workersPresent,
      workCompleted: body.workCompleted,
      workRemaining: body.workRemaining,
      materialsUsed: body.materialsUsed,
      safetyObservations: body.safetyObservations,
      delaysOrIssues: body.delaysOrIssues,
      inspectionStatus: body.inspectionStatus,
      photoLabels: body.photoLabels,
    });
    sendSuccess(res, created, 'Site report submitted.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/safety-incidents
safetyIncidentsRouter.get('/', requireAnyPermission('safety.manage', 'site_reports.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSafetyIncidents(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Safety incidents retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

safetyIncidentsRouter.post('/', requireAnyPermission('safety.manage', 'site_reports.submit'), validateRequest({ body: incidentSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof incidentSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const created = await getRepositories().siteOps.createSafetyIncident(req.auth!.companyId!, {
      reference: shortCode('HSE'),
      projectId: project.id,
      projectName: project.name,
      type: body.type,
      severity: body.severity,
      description: body.description,
      reportedBy: req.auth!.user.name,
      date: body.date || todayIsoDate(),
      correctiveAction: body.correctiveAction,
      status: 'open',
    });
    sendSuccess(res, created, 'Safety incident recorded.', 201);
  } catch (err) {
    next(err);
  }
});

// /api/v1/site-instructions
siteInstructionsRouter.get('/', requireAnyPermission('site_reports.view', 'tasks.view'), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listSiteInstructions(req.auth!.companyId!, getProjectScope(req));
    sendSuccess(res, items, 'Site instructions retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

siteInstructionsRouter.post('/', requireAnyPermission('site_reports.submit', 'projects.edit'), validateRequest({ body: instructionSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof instructionSchema>;
    const project = await assertProjectInScope(req.auth!.companyId!, body.projectId, req);
    const created = await getRepositories().siteOps.createSiteInstruction(req.auth!.companyId!, {
      reference: shortCode('SI'),
      projectId: project.id,
      projectName: project.name,
      title: body.title,
      issuedBy: req.auth!.user.name,
      assignedTo: body.assignedTo,
      dateIssued: todayIsoDate(),
      dueDate: body.dueDate,
      details: body.details,
      status: 'open',
    });
    sendSuccess(res, created, 'Site instruction issued.', 201);
  } catch (err) {
    next(err);
  }
});

siteInstructionsRouter.patch('/:id', requireAnyPermission('site_reports.submit', 'tasks.manage', 'tasks.update_own'), validateRequest({ body: instructionStatusSchema }), async (req, res, next) => {
  try {
    const { status } = req.body as z.infer<typeof instructionStatusSchema>;
    const companyId = req.auth!.companyId!;
    const existing = await getRepositories().siteOps.findSiteInstructionById(companyId, req.params.id);
    if (!existing) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Site instruction not found.' });
    }
    await assertProjectInScope(companyId, existing.projectId, req);
    const updated = await getRepositories().siteOps.updateSiteInstructionStatus(companyId, existing.id, status);
    sendSuccess(res, updated, 'Site instruction updated.');
  } catch (err) {
    next(err);
  }
});

// /api/v1/equipment
equipmentRouter.get('/', requireAnyPermission('equipment.view', 'equipment.manage'), async (req, res, next) => {
  try {
    const items = await getRepositories().siteOps.listEquipment(req.auth!.companyId!);
    sendSuccess(res, items, 'Equipment retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

equipmentRouter.post('/', requireAnyPermission('equipment.manage'), validateRequest({ body: equipmentSchema }), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof equipmentSchema>;
    const created = await getRepositories().siteOps.createEquipment(req.auth!.companyId!, {
      code: body.code || shortCode('EQP'),
      name: body.name,
      category: body.category,
      assignedProject: body.assignedProject,
      operator: body.operator,
      utilizationPercent: body.utilizationPercent,
      nextMaintenance: body.nextMaintenance || todayIsoDate(),
      status: body.status,
    });
    sendSuccess(res, created, 'Equipment registered.', 201);
  } catch (err) {
    next(err);
  }
});
