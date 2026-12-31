import type { NextFunction, Request, Response } from 'express';
import { envConfig } from '../config/env';
import { AppError } from '../core/errors';

/**
 * Protects cookie-authenticated state-changing endpoints (/auth/refresh, /auth/logout)
 * by requiring either a custom header (X-Requested-With) or a verified Origin matching
 * the request host / allowlisted frontend origins.
 */
export function csrfProtectCookieAction(req: Request, _res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  const origin = req.headers.origin;
  const requestedWith = req.headers['x-requested-with'];

  if (typeof requestedWith === 'string' && requestedWith.trim().length > 0) {
    if (!origin) return next();
  }

  if (origin) {
    const normalizedOrigin = origin.replace(/\/+$/, '');
    const allowedOrigins = new Set(envConfig.corsOrigins);
    if (allowedOrigins.has(normalizedOrigin)) {
      return next();
    }

    const forwardedHost = req.headers['x-forwarded-host'];
    const hostHeader = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
    try {
      const originHost = new URL(normalizedOrigin).host;
      if (hostHeader && originHost === hostHeader) {
        return next();
      }
    } catch {
      // fall through to CSRF error
    }

    return next(
      new AppError({
        statusCode: 403,
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Cross-site request verification failed for cookie-authenticated action.',
      })
    );
  }

  if (typeof requestedWith === 'string' && requestedWith.trim().length > 0) {
    return next();
  }

  return next(
    new AppError({
      statusCode: 403,
      code: 'CSRF_VALIDATION_FAILED',
      message: 'Missing required CSRF verification header (Origin or X-Requested-With).',
    })
  );
}
