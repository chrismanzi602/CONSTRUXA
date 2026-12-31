import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../core/errors';
import { resolveAccessFromRoles, sanitizeUserAccount } from '../core/roles';
import { verifyAccessToken } from '../core/tokens';
import { getRepositories } from '../repositories/registry';

/**
 * Verifies the Bearer access token, confirms the underlying session is still active
 * and unrevoked, loads live user status and effective multi-role permissions from
 * the repository layer, and attaches req.auth.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Provide a valid Bearer access token.',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Access token is missing.',
      });
    }

    const claims = verifyAccessToken(token);
    const repos = getRepositories();

    const session = await repos.sessions.findById(claims.sid);
    if (!session || session.userId !== claims.sub) {
      throw new AppError({
        statusCode: 401,
        code: 'SESSION_REVOKED',
        message: 'Session is no longer active. Please sign in again.',
      });
    }
    if (session.revokedAt) {
      throw new AppError({
        statusCode: 401,
        code: 'SESSION_REVOKED',
        message: 'This session has been revoked. Please sign in again.',
      });
    }
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new AppError({
        statusCode: 401,
        code: 'TOKEN_EXPIRED',
        message: 'Session has expired. Please sign in again.',
      });
    }

    const storedUser = await repos.users.findById(claims.sub);
    if (!storedUser || storedUser.status === 'suspended') {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Account is inactive or suspended.',
      });
    }

    const resolvedRoles = await repos.roles.findByIds(storedUser.companyId ?? null, storedUser.roleIds);
    const access = resolveAccessFromRoles(resolvedRoles);

    req.auth = {
      userId: storedUser.id,
      sessionId: session.id,
      companyId: storedUser.companyId ?? null,
      accountType: storedUser.accountType,
      user: sanitizeUserAccount(storedUser),
      roles: access.roles,
      permissions: access.permissions,
      modules: access.modules,
      projectScope: access.projectScope,
      assignedProjectIds: [...storedUser.assignedProjectIds],
    };

    next();
  } catch (err) {
    next(err);
  }
}
