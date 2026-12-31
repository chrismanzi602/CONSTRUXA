import type { Response } from 'express';
import type { ErrorCode } from './errors';

export interface SuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  meta: Record<string, unknown>;
}

export interface ErrorEnvelope {
  success: false;
  message: string;
  error: {
    code: ErrorCode;
    details?: unknown;
    fieldErrors?: Record<string, string>;
  };
  meta?: Record<string, unknown>;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'OK',
  statusCode = 200,
  meta: Record<string, unknown> = {}
): Response<SuccessEnvelope<T>> {
  const requestId = res.locals.requestId as string | undefined;
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: requestId ? { requestId, ...meta } : meta,
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  code: ErrorCode,
  message: string,
  options?: { fieldErrors?: Record<string, string>; details?: unknown }
): Response<ErrorEnvelope> {
  const requestId = res.locals.requestId as string | undefined;
  const errorPayload: ErrorEnvelope['error'] = { code };
  if (options?.fieldErrors && Object.keys(options.fieldErrors).length > 0) {
    errorPayload.fieldErrors = options.fieldErrors;
  }
  if (options?.details !== undefined) {
    errorPayload.details = options.details;
  }
  return res.status(statusCode).json({
    success: false,
    message,
    error: errorPayload,
    ...(requestId ? { meta: { requestId } } : {}),
  });
}
