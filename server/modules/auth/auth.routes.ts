import { Router, type Request } from 'express';
import { AppError } from '../../core/errors';
import { sendSuccess } from '../../core/response';
import { clearRefreshCookie, extractRefreshCookie, setRefreshCookie, verifyAccessToken } from '../../core/tokens';
import { authenticate } from '../../middleware/authenticate';
import { csrfProtectCookieAction } from '../../middleware/csrf';
import { authRateLimiter } from '../../middleware/rateLimit';
import { validateRequest } from '../../middleware/validate';
import { runWithDbContext } from '../../db/context';
import { getRepositories } from '../../repositories/registry';
import {
  activateAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sessionIdParamsSchema,
} from './auth.schemas';
import {
  activateInvitedAccount,
  completePasswordReset,
  getPermissionsSnapshot,
  listUserSessions,
  loginWithPassword,
  logoutSession,
  registerStandaloneUser,
  requestPasswordReset,
  revokeUserSession,
  rotateRefreshSession,
  type SessionClientMeta,
} from './auth.service';

export const authRouter = Router();

function clientMeta(req: Request, customDevice?: string): SessionClientMeta {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
  const device = customDevice?.trim() || (ua ? ua.slice(0, 120) : 'Web Browser');
  return {
    device,
    ipAddress: req.ip || null,
    userAgent: ua,
    requestId: req.requestId || null,
  };
}

// POST /api/v1/auth/register (standalone professional or supplier account)
authRouter.post('/register', authRateLimiter, validateRequest({ body: registerSchema }), async (req, res, next) => {
  try {
    const bundle = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => registerStandaloneUser(req.body, clientMeta(req))
    );
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles,
      },
      'Account registered successfully',
      201
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/login
authRouter.post('/login', authRateLimiter, validateRequest({ body: loginSchema }), async (req, res, next) => {
  try {
    const { email, password, device } = req.body as { email: string; password: string; device?: string };
    const bundle = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => loginWithPassword(email, password, clientMeta(req, device))
    );
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles,
      },
      'Signed in successfully'
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/refresh (cookie-authenticated with CSRF protection + rotation)
authRouter.post('/refresh', authRateLimiter, csrfProtectCookieAction, async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req);
    if (!rawRefresh) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Refresh session cookie is missing. Please sign in.',
      });
    }

    const bundle = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => rotateRefreshSession(rawRefresh, clientMeta(req))
    );
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles,
      },
      'Session refreshed successfully'
    );
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});

// POST /api/v1/auth/logout (revokes refresh-cookie and/or Bearer session & clears cookie)
authRouter.post('/logout', csrfProtectCookieAction, async (req, res, next) => {
  try {
    const rawRefresh = extractRefreshCookie(req);
    let bearerSessionId: string | null = null;
    let bearerUserId: string | null = null;
    let bearerCompanyId: string | null = null;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const claims = verifyAccessToken(authHeader.slice('Bearer '.length).trim());
        bearerSessionId = claims.sid;
        bearerUserId = claims.sub;
        bearerCompanyId = claims.cid;
      } catch {
        // Proceed cleanly with cookie-based revocation even if Bearer token expired
      }
    }

    await runWithDbContext(
      {
        mode: 'auth_lookup',
        userId: req.auth?.userId ?? bearerUserId,
        companyId: req.auth?.companyId ?? bearerCompanyId,
        sessionId: req.auth?.sessionId ?? bearerSessionId,
        requestId: req.requestId ?? null,
      },
      () =>
        logoutSession({
          sessionId: req.auth?.sessionId || bearerSessionId,
          rawRefreshToken: rawRefresh,
          actorEmail: req.auth?.user.email,
          companyId: req.auth?.companyId ?? bearerCompanyId,
          actorUserId: req.auth?.userId ?? bearerUserId,
          meta: clientMeta(req),
        })
    );
    clearRefreshCookie(res);
    sendSuccess(res, { loggedOut: true }, 'Signed out successfully');
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});

// GET /api/v1/auth/me
authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const repos = getRepositories();
    const company = req.auth!.companyId ? await repos.companies.findById(req.auth!.companyId) : null;
    sendSuccess(
      res,
      {
        user: req.auth!.user,
        company,
        roles: req.auth!.roles,
        permissions: Array.from(req.auth!.permissions).sort(),
        modules: Array.from(req.auth!.modules).sort(),
        projectScope: req.auth!.projectScope,
        sessionId: req.auth!.sessionId,
      },
      'Authenticated session retrieved successfully'
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/me/permissions
authRouter.get('/me/permissions', authenticate, async (req, res, next) => {
  try {
    const snapshot = await getPermissionsSnapshot(req.auth!.companyId, req.auth!.user.roleIds);
    sendSuccess(res, snapshot, 'Effective permissions retrieved successfully');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/forgot-password
authRouter.post('/forgot-password', authRateLimiter, validateRequest({ body: forgotPasswordSchema }), async (req, res, next) => {
  try {
    const { email } = req.body as { email: string };
    await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => requestPasswordReset(email, clientMeta(req))
    );
    sendSuccess(
      res,
      { requested: true },
      'If an account exists for that email address, a password reset instruction has been queued.'
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/reset-password
authRouter.post('/reset-password', authRateLimiter, validateRequest({ body: resetPasswordSchema }), async (req, res, next) => {
  try {
    const { token, password } = req.body as { token: string; password: string };
    await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => completePasswordReset(token, password, clientMeta(req))
    );
    clearRefreshCookie(res);
    sendSuccess(res, { reset: true }, 'Password has been reset. Please sign in with your new password.');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/activate
authRouter.post('/activate', authRateLimiter, validateRequest({ body: activateAccountSchema }), async (req, res, next) => {
  try {
    const { token, password } = req.body as { token: string; password: string };
    const bundle = await runWithDbContext(
      { mode: 'auth_lookup', requestId: req.requestId ?? null },
      () => activateInvitedAccount(token, password, clientMeta(req))
    );
    setRefreshCookie(res, bundle.refreshToken, bundle.refreshExpiresAt);
    sendSuccess(
      res,
      {
        accessToken: bundle.accessToken,
        expiresIn: bundle.expiresIn,
        user: bundle.user,
        company: bundle.company,
        roles: bundle.roles,
      },
      'Account activated successfully'
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/sessions
authRouter.get('/sessions', authenticate, async (req, res, next) => {
  try {
    const sessions = await listUserSessions(req.auth!.userId, req.auth!.sessionId);
    sendSuccess(res, sessions, 'Active sessions retrieved successfully');
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/auth/sessions/:id
authRouter.delete('/sessions/:id', authenticate, validateRequest({ params: sessionIdParamsSchema }), async (req, res, next) => {
  try {
    await revokeUserSession(req.auth!.userId, req.params.id, clientMeta(req));
    sendSuccess(res, { revoked: true, sessionId: req.params.id }, 'Session revoked successfully');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/2fa/enable (requires TOTP verification step in Phase 4)
authRouter.post('/2fa/enable', authenticate, (_req, _res, next) => {
  next(
    new AppError({
      statusCode: 501,
      code: 'NOT_IMPLEMENTED',
      message: 'Two-factor authentication enrollment will be enabled in the next backend phase.',
    })
  );
});
