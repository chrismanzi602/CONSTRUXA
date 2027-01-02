import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../core/errors';
import { getRepositories } from '../repositories/registry';

/**
 * Ensures the authenticated user belongs to an active company workspace.
 * Also blocks any attempt to spoof another companyId in query/params/body.
 */
export function requireCompanyTenant(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' }));
  }
  if (!req.auth.companyId) {
    return next(
      new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'An active company membership is required for this resource.',
      })
    );
  }

  const headerValue = (name: string): string | undefined => {
    const raw = req.headers[name];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim()) return raw[0].trim();
    return undefined;
  };

  const candidateIds = [
    typeof req.params?.companyId === 'string' ? req.params.companyId : undefined,
    typeof req.query?.companyId === 'string' ? req.query.companyId : undefined,
    req.body && typeof req.body === 'object' && typeof (req.body as { companyId?: unknown }).companyId === 'string'
      ? (req.body as { companyId: string }).companyId
      : undefined,
    headerValue('x-company-id'),
    headerValue('x-tenant-id'),
  ].filter(Boolean) as string[];

  for (const cid of candidateIds) {
    if (cid !== req.auth.companyId) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Cross-company resource access is strictly forbidden.',
        })
      );
    }
  }

  // Block client attempts to inject an arbitrary workspace context header when none is verified on the session.
  const spoofedWorkspaceId = headerValue('x-workspace-id');
  if (spoofedWorkspaceId) {
    return next(
      new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Client-supplied workspace override headers are not permitted.',
      })
    );
  }

  next();
}

/**
 * Enforces both company isolation AND project-level membership when the user's
 * effective projectScope is 'assigned'. Prevents IDOR via manipulated project IDs.
 */
export function requireProjectAccess(paramName = 'projectId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' });
      }
      if (!req.auth.companyId) {
        throw new AppError({ statusCode: 403, code: 'FORBIDDEN', message: 'Company membership required.' });
      }

      const projectId = req.params[paramName] || req.params.id;
      if (!projectId) {
        throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Project identifier is required.' });
      }

      const repos = getRepositories();
      const project = await repos.projects.findById(req.auth.companyId, projectId);
      if (!project) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Project not found in your company workspace.',
        });
      }

      if (req.auth.projectScope !== 'all') {
        const isListed = req.auth.assignedProjectIds.includes(projectId);
        const isDbMember = isListed || (await repos.projects.isMember(req.auth.companyId, projectId, req.auth.userId));
        if (!isDbMember) {
          throw new AppError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'You are not assigned to this project.',
          });
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
