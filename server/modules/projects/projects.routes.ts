import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { assertProjectInScope, clientAuditContext, getProjectScope, shortCode, todayIsoDate } from '../../core/helpers';
import { parsePaginationQuery } from '../../core/pagination';
import { sendSuccess } from '../../core/response';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import { recordAuditEvent } from '../audit/audit.service';

export const projectsRouter = Router();

projectsRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createProjectSchema = z.object({
  code: z.string().trim().min(2).max(40).optional(),
  name: z.string().trim().min(2).max(160),
  client: z.string().trim().min(1).max(160).optional().default('Internal'),
  location: z.string().trim().max(160).optional().default(''),
  classification: z.string().trim().max(80).optional().default('Commercial'),
  description: z.string().trim().max(2000).optional().default(''),
  managerId: z.string().trim().max(80).optional(),
  managerName: z.string().trim().max(120).optional(),
  teamMemberIds: z.array(z.string().trim().min(1)).max(200).optional().default([]),
  budget: z.number().min(0).max(1e12),
  revenue: z.number().min(0).max(1e12).optional().default(0),
  status: z.enum(['planning', 'active', 'at_risk', 'delayed', 'completed']).optional().default('planning'),
  startDate: z.string().trim().min(4).max(30).optional(),
  expectedCompletion: z.string().trim().min(4).max(30).optional(),
  riskLevel: z.enum(['low', 'moderate', 'high']).optional().default('low'),
});

const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  client: z.string().trim().min(1).max(160).optional(),
  location: z.string().trim().max(160).optional(),
  classification: z.string().trim().max(80).optional(),
  description: z.string().trim().max(2000).optional(),
  budget: z.number().min(0).max(1e12).optional(),
  status: z.enum(['planning', 'active', 'at_risk', 'delayed', 'completed']).optional(),
  progress: z.number().min(0).max(100).optional(),
  plannedProgress: z.number().min(0).max(100).optional(),
  expectedCompletion: z.string().trim().min(4).max(30).optional(),
  riskLevel: z.enum(['low', 'moderate', 'high']).optional(),
});

const milestoneSchema = z.object({
  title: z.string().trim().min(2).max(160),
  phase: z.string().trim().min(1).max(80).optional().default('Execution'),
  startDate: z.string().trim().min(4).max(30).optional(),
  dueDate: z.string().trim().min(4).max(30),
  progress: z.number().min(0).max(100).optional().default(0),
  status: z.enum(['completed', 'in_progress', 'delayed', 'upcoming']).optional().default('upcoming'),
  owner: z.string().trim().max(120).optional(),
});

const memberSchema = z.object({
  userId: z.string().trim().min(1).max(120),
});

// GET /api/v1/projects
projectsRouter.get('/', requireAnyPermission('projects.view'), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query as Record<string, unknown>, ['name', 'budget', 'progress', 'status', 'lastUpdated']);
    const result = await getRepositories().projects.list(req.auth!.companyId!, getProjectScope(req), pagination);
    sendSuccess(res, result, 'Projects retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/projects/compare (MUST be mounted BEFORE /:id!)
projectsRouter.get('/compare', requireAnyPermission('projects.compare', 'projects.view'), async (req, res, next) => {
  try {
    const result = await getRepositories().projects.list(req.auth!.companyId!, getProjectScope(req), {
      page: 1,
      pageSize: 100,
      sortBy: 'name',
      sortOrder: 'asc',
    });
    const idsParam = typeof req.query.ids === 'string' ? req.query.ids.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const filtered = idsParam.length > 0 ? result.items.filter((p) => idsParam.includes(p.id)) : result.items;
    const comparison = filtered.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      budget: p.budget,
      spent: p.spent,
      committed: p.committed,
      remainingBudget: p.budget - p.spent - p.committed,
      progress: p.progress,
      plannedProgress: p.plannedProgress,
      scheduleVariance: p.progress - p.plannedProgress,
      riskLevel: p.riskLevel,
    }));
    sendSuccess(res, comparison, 'Project comparison generated successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/projects/:id
projectsRouter.get('/:id', requireAnyPermission('projects.view'), async (req, res, next) => {
  try {
    const project = await assertProjectInScope(req.auth!.companyId!, req.params.id, req);
    sendSuccess(res, project, 'Project retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/projects
projectsRouter.post(
  '/',
  requireAnyPermission('projects.create'),
  validateRequest({ body: createProjectSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createProjectSchema>;
      const companyId = req.auth!.companyId!;
      const created = await getRepositories().projects.create(companyId, {
        code: body.code || shortCode('PRJ'),
        name: body.name,
        client: body.client,
        location: body.location,
        classification: body.classification,
        description: body.description,
        managerId: body.managerId || req.auth!.userId,
        managerName: body.managerName || req.auth!.user.name,
        teamMemberIds: Array.from(new Set([req.auth!.userId, ...body.teamMemberIds])),
        budget: body.budget,
        spent: 0,
        committed: 0,
        revenue: body.revenue,
        status: body.status,
        progress: 0,
        plannedProgress: 0,
        startDate: body.startDate || todayIsoDate(),
        expectedCompletion: body.expectedCompletion || todayIsoDate(),
        riskLevel: body.riskLevel,
        milestones: [],
        materialCost: 0,
        laborCost: 0,
        equipmentCost: 0,
        subcontractorCost: 0,
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'projects',
        action: 'PROJECT_CREATED',
        targetType: 'project',
        targetId: created.id,
        severity: 'info',
        metadata: { code: created.code, budget: created.budget },
      });

      sendSuccess(res, created, 'Project created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/projects/:id
projectsRouter.patch(
  '/:id',
  requireAnyPermission('projects.edit'),
  validateRequest({ body: updateProjectSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      await assertProjectInScope(companyId, req.params.id, req);
      const updated = await getRepositories().projects.update(companyId, req.params.id, req.body);
      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Project not found.' });
      }

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'projects',
        action: 'PROJECT_UPDATED',
        targetType: 'project',
        targetId: updated.id,
        severity: 'info',
        metadata: { fields: Object.keys(req.body) },
      });

      sendSuccess(res, updated, 'Project updated successfully.');
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/projects/:id/archive
projectsRouter.post('/:id/archive', requireAnyPermission('projects.edit'), async (req, res, next) => {
  try {
    const companyId = req.auth!.companyId!;
    await assertProjectInScope(companyId, req.params.id, req);
    const archived = await getRepositories().projects.archive(companyId, req.params.id);
    if (!archived) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Project not found.' });
    }
    await recordAuditEvent({
      ...clientAuditContext(req),
      module: 'projects',
      action: 'PROJECT_ARCHIVED',
      targetType: 'project',
      targetId: archived.id,
      severity: 'info',
    });
    sendSuccess(res, archived, 'Project archived successfully.');
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/projects/:id/milestones
projectsRouter.get('/:id/milestones', requireAnyPermission('projects.view'), async (req, res, next) => {
  try {
    const project = await assertProjectInScope(req.auth!.companyId!, req.params.id, req);
    sendSuccess(res, project.milestones, 'Project milestones retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/projects/:id/milestones
projectsRouter.post(
  '/:id/milestones',
  requireAnyPermission('projects.edit'),
  validateRequest({ body: milestoneSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      await assertProjectInScope(companyId, req.params.id, req);
      const body = req.body as z.infer<typeof milestoneSchema>;
      const updated = await getRepositories().projects.addMilestone(companyId, req.params.id, {
        title: body.title,
        phase: body.phase,
        startDate: body.startDate || todayIsoDate(),
        dueDate: body.dueDate,
        progress: body.progress,
        status: body.status,
        owner: body.owner || req.auth!.user.name,
      });
      sendSuccess(res, updated, 'Milestone added successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/projects/:id/members
projectsRouter.post(
  '/:id/members',
  requireAnyPermission('projects.edit'),
  validateRequest({ body: memberSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      await assertProjectInScope(companyId, req.params.id, req);
      const { userId } = req.body as z.infer<typeof memberSchema>;
      const targetUser = await getRepositories().users.findById(userId);
      if (!targetUser || targetUser.companyId !== companyId) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'User not found in your company.' });
      }
      const updated = await getRepositories().projects.addMember(companyId, req.params.id, userId);
      sendSuccess(res, updated, 'Project member added successfully.');
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/projects/:id/members/:userId
projectsRouter.delete('/:id/members/:userId', requireAnyPermission('projects.edit'), async (req, res, next) => {
  try {
    const companyId = req.auth!.companyId!;
    await assertProjectInScope(companyId, req.params.id, req);
    const updated = await getRepositories().projects.removeMember(companyId, req.params.id, req.params.userId);
    sendSuccess(res, updated, 'Project member removed successfully.');
  } catch (err) {
    next(err);
  }
});
