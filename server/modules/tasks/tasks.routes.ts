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

export const tasksRouter = Router();

tasksRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createTaskSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(2000).optional().default(''),
  assigneeId: z.string().trim().max(120).optional(),
  assigneeName: z.string().trim().max(120).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional().default('medium'),
  startDate: z.string().trim().min(4).max(30).optional(),
  dueDate: z.string().trim().min(4).max(30).optional(),
  attachments: z.array(z.string().trim().max(300)).max(20).optional().default([]),
});

const statusSchema = z.object({
  status: z.enum(['not_started', 'in_progress', 'under_review', 'completed', 'delayed', 'cancelled']),
});

const commentSchema = z.object({
  text: z.string().trim().min(1).max(1500),
});

// GET /api/v1/tasks
tasksRouter.get('/', requireAnyPermission('tasks.view', 'tasks.manage', 'tasks.update_own'), async (req, res, next) => {
  try {
    const pagination = parsePaginationQuery(req.query as Record<string, unknown>, ['dueDate', 'priority', 'status', 'title']);
    const result = await getRepositories().tasks.list(req.auth!.companyId!, getProjectScope(req), pagination);
    sendSuccess(res, result, 'Tasks retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/tasks
tasksRouter.post(
  '/',
  requireAnyPermission('tasks.manage'),
  validateRequest({ body: createTaskSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createTaskSchema>;
      const companyId = req.auth!.companyId!;
      const project = await assertProjectInScope(companyId, body.projectId, req);

      const created = await getRepositories().tasks.create(companyId, {
        code: shortCode('TSK'),
        projectId: project.id,
        projectName: project.name,
        title: body.title,
        description: body.description,
        assigneeId: body.assigneeId || req.auth!.userId,
        assigneeName: body.assigneeName || req.auth!.user.name,
        priority: body.priority,
        status: 'not_started',
        startDate: body.startDate || todayIsoDate(),
        dueDate: body.dueDate || todayIsoDate(),
        progress: 0,
        attachments: body.attachments,
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'tasks',
        action: 'TASK_CREATED',
        targetType: 'task',
        targetId: created.id,
        severity: 'info',
        metadata: { projectId: project.id, priority: created.priority },
      });

      sendSuccess(res, created, 'Task created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/tasks/:id/status
tasksRouter.patch(
  '/:id/status',
  requireAnyPermission('tasks.manage', 'tasks.update_own'),
  validateRequest({ body: statusSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      const repos = getRepositories();
      const existing = await repos.tasks.findById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found.' });
      }
      await assertProjectInScope(companyId, existing.projectId, req);

      if (!req.auth!.permissions.has('tasks.manage') && existing.assigneeId !== req.auth!.userId) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'You can only update tasks assigned to you.',
        });
      }

      const { status } = req.body as z.infer<typeof statusSchema>;
      const updated = await repos.tasks.updateStatus(companyId, existing.id, status);

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'tasks',
        action: 'TASK_STATUS_UPDATED',
        targetType: 'task',
        targetId: existing.id,
        severity: 'info',
        metadata: { status },
      });

      sendSuccess(res, updated, 'Task status updated successfully.');
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/v1/tasks/:id/comments
tasksRouter.post(
  '/:id/comments',
  requireAnyPermission('tasks.view', 'tasks.manage', 'tasks.update_own'),
  validateRequest({ body: commentSchema }),
  async (req, res, next) => {
    try {
      const companyId = req.auth!.companyId!;
      const repos = getRepositories();
      const existing = await repos.tasks.findById(companyId, req.params.id);
      if (!existing) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found.' });
      }
      await assertProjectInScope(companyId, existing.projectId, req);

      const { text } = req.body as z.infer<typeof commentSchema>;
      const updated = await repos.tasks.addComment(companyId, existing.id, {
        author: req.auth!.user.name,
        role: req.auth!.user.title,
        text,
        timestamp: new Date().toISOString(),
      });

      sendSuccess(res, updated, 'Comment added to task.', 201);
    } catch (err) {
      next(err);
    }
  }
);
