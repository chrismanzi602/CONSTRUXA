import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../core/errors';
import { resolveAccessFromRoles, sanitizeUserAccount } from '../core/roles';
import { verifyAccessToken } from '../core/tokens';
import { runWithDbContext } from '../db/context';
import { getRepositories } from '../repositories/registry';

/**
 * Verifies the Bearer access token, confirms the underlying session is still active
 * and unrevoked, validates claim consistency against persisted user/session state,
 * loads effective multi-role permissions from the repository layer, attaches req.auth,
 * and executes all downstream middleware/handlers inside a frozen, transaction-scoped
 * DatabaseSecurityContext via AsyncLocalStorage.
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

    // Perform bounded pre-tenant verification lookups under explicit auth_lookup mode
    const resolvedAuth = await runWithDbContext(
      {
        mode: 'auth_lookup',
        userId: claims.sub,
        sessionId: claims.sid,
        companyId: claims.cid,
        accountType: claims.typ,
        requestId: req.requestId ?? null,
      },
      async () => {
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
        if (!storedUser || storedUser.status === 'suspended' || storedUser.status === 'invited') {
          throw new AppError({
            statusCode: 401,
            code: 'UNAUTHORIZED',
            message: 'Account is inactive, not activated, or suspended.',
          });
        }

        const activeCompanyId = storedUser.companyId ?? null;
        const sessionCompanyId = session.companyId ?? null;

        // Enforce strict company identity consistency between signed JWT, persisted session, and user record.
        if (claims.cid !== activeCompanyId || sessionCompanyId !== activeCompanyId) {
          throw new AppError({
            statusCode: 401,
            code: 'TOKEN_INVALID',
            message: 'Active company context no longer matches this token. Please sign in again.',
          });
        }

        if (claims.typ !== storedUser.accountType) {
          throw new AppError({
            statusCode: 401,
            code: 'TOKEN_INVALID',
            message: 'Account type claim does not match persisted account.',
          });
        }

        const resolvedRoles = await repos.roles.findByIds(activeCompanyId, storedUser.roleIds);
        const access = resolveAccessFromRoles(resolvedRoles);

        return { session, storedUser, activeCompanyId, access };
      }
    );

    const { session, storedUser, activeCompanyId, access } = resolvedAuth;

    req.auth = {
      userId: storedUser.id,
      sessionId: session.id,
      companyId: activeCompanyId,
      accountType: storedUser.accountType,
      user: sanitizeUserAccount(storedUser),
      roles: access.roles,
      permissions: access.permissions,
      modules: access.modules,
      projectScope: access.projectScope,
      assignedProjectIds: [...storedUser.assignedProjectIds],
    };

    // Execute all downstream route handlers strictly inside the verified DB security context.
    // Company users get 'tenant' mode (requires both userId + companyId).
    // Private engineers & suppliers get 'user' mode (requires userId + companyId: null).
    runWithDbContext(
      {
        mode: activeCompanyId ? 'tenant' : 'user',
        userId: storedUser.id,
        companyId: activeCompanyId,
        workspaceId: null,
        accountType: storedUser.accountType,
        sessionId: session.id,
        roleIds: access.roles.map((r) => r.id),
        requestId: req.requestId ?? null,
      },
      () => {
        next();
      }
    );
  } catch (err) {
    next(err);
  }
}
