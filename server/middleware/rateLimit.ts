import { rateLimit } from 'express-rate-limit';
import { sendError } from '../core/response';

function createLimiter(windowMs: number, max: number, message: string) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(res, 429, 'RATE_LIMITED', message);
    },
  });
}

export const generalApiLimiter = createLimiter(
  15 * 60 * 1000,
  600,
  'Too many API requests from this client. Please try again shortly.'
);

export const authRateLimiter = createLimiter(
  15 * 60 * 1000,
  40,
  'Too many authentication attempts. Please wait before trying again.'
);

export const aiRateLimiter = createLimiter(
  15 * 60 * 1000,
  60,
  'Too many AI requests. Please wait before submitting another query.'
);
