import type { CorsOptions } from 'cors';
import { AppError } from '../core/errors';
import { envConfig } from './env';

export function buildCorsOptions(): CorsOptions {
  const allowed = new Set(envConfig.corsOrigins);

  return {
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
    origin(origin, callback) {
      // Allow same-origin / non-browser requests (no Origin header)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowed.has(normalized)) {
        return callback(null, true);
      }
      return callback(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: `Origin ${normalized} is not permitted by CORS policy.`,
        })
      );
    },
  };
}
