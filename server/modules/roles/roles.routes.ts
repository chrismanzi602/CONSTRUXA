import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../core/errors';
import { clientAuditContext } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { getBuiltInRoles } from '../../core/roles';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountTypes, requireAnyPermission } from '../../middleware/authorize';
import { requireCompanyTenant } from '../../middleware/tenantScope';
import { validateRequest } from '../../middleware/validate';
import { getRepositories } from '../../repositories/registry';
import type { ModuleId, PermissionKey } from '../../../src/types/construxa';
import { recordAuditEvent } from '../audit/audit.service';

export const rolesRouter = Router();

rolesRouter.use(authenticate, requireAccountTypes('company'), requireCompanyTenant);

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(400),
  department: z.string().trim().max(80).optional(),
  projectScope: z.enum(['all', 'assigned']).default('assigned'),
  modules: z.array(z.string().trim().min(1)).min(1).max(20),
  permissions: z.array(z.string().trim().min(1)).min(1).max(60),
});

const updateRoleSchema = createRoleSchema.partial();

const builtInIdSet = new Set(getBuiltInRoles().map((r) => r.id));

function assertNoEscalation(reqPermissions: Set<string>, requested: string[]): void {
  const disallowed = requested.filter((p) => !reqPermissions.has(p));
  if (disallowed.length > 0) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: `Cannot grant permissions you do not possess: ${disallowed.join(', ')}`,
    });
  }
}

// GET /api/v1/roles
rolesRouter.get('/', async (req, res, next) => {
  try {
    const roles = await getRepositories().roles.listForCompany(req.auth!.companyId!);
    sendSuccess(res, roles, 'Roles retrieved successfully.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/roles/custom (register static path before /:id)
rolesRouter.post(
  '/custom',
  requireAnyPermission('settings.roles'),
  validateRequest({ body: createRoleSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof createRoleSchema>;
      assertNoEscalation(req.auth!.permissions, body.permissions);

      const created = await getRepositories().roles.createCustom(req.auth!.companyId!, {
        name: body.name,
        description: body.description,
        department: body.department,
        projectScope: body.projectScope,
        modules: body.modules as ModuleId[],
        permissions: body.permissions as PermissionKey[],
      });

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'roles',
        action: 'CUSTOM_ROLE_CREATED',
        targetType: 'role',
        targetId: created.id,
        severity: 'warning',
        metadata: { name: created.name, permissionCount: created.permissions.length },
      });

      sendSuccess(res, created, 'Custom role created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/v1/roles/:id
rolesRouter.patch(
  '/:id',
  requireAnyPermission('settings.roles'),
  validateRequest({ body: updateRoleSchema }),
  async (req, res, next) => {
    try {
      const roleId = req.params.id;
      if (builtInIdSet.has(roleId)) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Built-in system roles cannot be modified.',
        });
      }

      const body = req.body as z.infer<typeof updateRoleSchema>;
      if (body.permissions) {
        assertNoEscalation(req.auth!.permissions, body.permissions);
      }

      const updated = await getRepositories().roles.updateCustom(req.auth!.companyId!, roleId, {
        name: body.name,
        description: body.description,
        department: body.department,
        projectScope: body.projectScope,
        modules: body.modules as ModuleId[] | undefined,
        permissions: body.permissions as PermissionKey[] | undefined,
      });

      if (!updated) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Custom role not found.' });
      }

      await recordAuditEvent({
        ...clientAuditContext(req),
        module: 'roles',
        action: 'CUSTOM_ROLE_UPDATED',
        targetType: 'role',
        targetId: roleId,
        severity: 'warning',
      });

      sendSuccess(res, updated, 'Custom role updated successfully.');
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/roles/:id
rolesRouter.delete('/:id', requireAnyPermission('settings.roles'), async (req, res, next) => {
  try {
    const roleId = req.params.id;
    if (builtInIdSet.has(roleId)) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Built-in system roles cannot be deleted.',
      });
    }

    const deleted = await getRepositories().roles.deleteCustom(req.auth!.companyId!, roleId);
    if (!deleted) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Custom role not found.' });
    }

    await recordAuditEvent({
      ...clientAuditContext(req),
      module: 'roles',
      action: 'CUSTOM_ROLE_DELETED',
      targetType: 'role',
      targetId: roleId,
      severity: 'warning',
    });

    sendSuccess(res, { deleted: true, id: roleId }, 'Custom role deleted successfully.');
  } catch (err) {
    next(err);
  }
});
