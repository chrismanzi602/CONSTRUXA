export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'INVALID_CREDENTIALS'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_INVALID'
  | 'SESSION_REVOKED'
  | 'TOKEN_REUSE_DETECTED'
  | 'FORBIDDEN'
  | 'CSRF_VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'DATABASE_NOT_CONNECTED'
  | 'DB_CONTEXT_MISSING'
  | 'DB_CONTEXT_INVALID'
  | 'SERVICE_UNAVAILABLE'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly fieldErrors?: Record<string, string>;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(params: {
    statusCode: number;
    code: ErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
    details?: unknown;
    isOperational?: boolean;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.fieldErrors = params.fieldErrors;
    this.details = params.details;
    this.isOperational = params.isOperational ?? true;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function databaseNotConnectedError(operation?: string): AppError {
  return new AppError({
    statusCode: 503,
    code: 'DATABASE_NOT_CONNECTED',
    message: operation
      ? `Database is not connected yet. Connect the PostgreSQL adapter before calling ${operation}.`
      : 'Database is not connected yet. Configure and register the PostgreSQL adapter to enable persistent operations.',
  });
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
