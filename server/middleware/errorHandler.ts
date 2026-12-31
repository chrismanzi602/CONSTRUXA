import type { NextFunction, Request, Response } from 'express';
import { isAppError } from '../core/errors';
import { logger } from '../core/logger';
import { sendError } from '../core/response';

export function notFoundApiHandler(req: Request, res: Response): void {
  sendError(res, 404, 'NOT_FOUND', `API endpoint not found: ${req.method} ${req.originalUrl}`);
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (isAppError(err)) {
    if (err.statusCode >= 500 && err.code !== 'DATABASE_NOT_CONNECTED') {
      logger.error(err.message, {
        requestId: req.requestId,
        code: err.code,
        path: req.originalUrl,
        method: req.method,
      });
    }
    sendError(res, err.statusCode, err.code, err.message, {
      fieldErrors: err.fieldErrors,
      details: err.details,
    });
    return;
  }

  // Handle malformed JSON bodies safely
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    sendError(res, 400, 'VALIDATION_ERROR', 'Request body contains invalid JSON.');
    return;
  }

  logger.error('Unhandled server error', {
    requestId: req.requestId,
    path: req.originalUrl,
    method: req.method,
    errorName: err instanceof Error ? err.name : 'UnknownError',
    errorMessage: err instanceof Error ? err.message : String(err),
  });

  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
}
