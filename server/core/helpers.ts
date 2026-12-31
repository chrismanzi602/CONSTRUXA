import type { Request } from 'express';
import { newUuid } from './crypto';
import { AppError } from './errors';
import type { ProjectScopeFilter } from '../repositories/contracts';
import { getRepositories } from '../repositories/registry';
import type { Project } from '../../src/types/construxa';

export function getProjectScope(req: Request): ProjectScopeFilter {
  if (!req.auth) {
    return { mode: 'assigned', allowedProjectIds: [] };
  }
  return {
    mode: req.auth.projectScope,
    allowedProjectIds: req.auth.assignedProjectIds,
  };
}

export async function assertProjectInScope(
  companyId: string,
  projectId: string,
  req: Request
): Promise<Project> {
  const repos = getRepositories();
  const project = await repos.projects.findById(companyId, projectId);
  if (!project) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Project not found in your company workspace.',
    });
  }
  if (req.auth && req.auth.projectScope !== 'all') {
    const isListed = req.auth.assignedProjectIds.includes(projectId);
    const isDbMember = isListed || (await repos.projects.isMember(companyId, projectId, req.auth.userId));
    if (!isDbMember) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'You are not assigned to this project.',
      });
    }
  }
  return project;
}

export function clientAuditContext(req: Request) {
  return {
    companyId: req.auth?.companyId ?? null,
    actorUserId: req.auth?.userId ?? null,
    actorEmail: req.auth?.user.email ?? 'anonymous',
    actorRoleSnapshot: req.auth?.user.roleIds.join(',') ?? 'public',
    ipAddress: req.ip || null,
    requestId: req.requestId || null,
  };
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function shortCode(prefix: string): string {
  return `${prefix}-${newUuid().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function clientMetaFromRequest(req: Request) {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
  return {
    device: ua ? ua.slice(0, 120) : 'Web Browser',
    ipAddress: req.ip || null,
    userAgent: ua,
    requestId: req.requestId || null,
  };
}
