/**
 * CONSTRUXA — PostgreSQL Repository Helpers
 *
 * All queries strictly use parameterized SQL ($1, $2, ...).
 * Sort columns are strictly allowlisted to prevent SQL injection.
 */

import type pg from 'pg';
import { AppError, databaseNotConnectedError } from '../../core/errors';
import type { PaginationInput, ProjectScopeFilter } from '../contracts';

export interface DbExecutor {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[]; rowCount: number | null }>;
}

export function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function normalizePagination(pagination?: Partial<PaginationInput>): PaginationInput {
  const page = Math.max(1, Math.floor(pagination?.page ?? 1));
  const pageSize = Math.max(1, Math.min(200, Math.floor(pagination?.pageSize ?? 50)));
  const sortOrder = pagination?.sortOrder === 'asc' ? 'asc' : 'desc';
  return {
    page,
    pageSize,
    search: pagination?.search?.trim() || undefined,
    sortBy: pagination?.sortBy,
    sortOrder,
    filters: pagination?.filters,
  };
}

export function resolveSortColumn(
  requested: string | undefined,
  allowlist: Record<string, string>,
  fallbackSql: string
): string {
  if (!requested) return fallbackSql;
  return allowlist[requested] ?? fallbackSql;
}

export function buildProjectScopeClause(
  scope: ProjectScopeFilter,
  columnSql: string,
  params: unknown[]
): { clause: string | null; empty: boolean } {
  if (scope.mode === 'all') return { clause: null, empty: false };
  if (!scope.allowedProjectIds || scope.allowedProjectIds.length === 0) {
    return { clause: '1 = 0', empty: true };
  }
  params.push(scope.allowedProjectIds);
  return { clause: `${columnSql} = ANY($${params.length}::text[])`, empty: false };
}

export function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

const PG_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08003',
  '08006',
]);

export function mapPgError(err: unknown, context?: string): AppError {
  if (err instanceof AppError) return err;
  const pgErr = err as { code?: string; constraint?: string; message?: string };
  const code = pgErr.code ?? '';

  if (PG_CONNECTION_CODES.has(code)) {
    return databaseNotConnectedError(context);
  }
  if (code === '23505') {
    return new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: pgErr.constraint
        ? `A record violating unique constraint (${pgErr.constraint}) already exists.`
        : 'A record with the same unique value already exists.',
    });
  }
  if (code === '23503') {
    return new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Referenced record does not exist or violates a foreign-key constraint.',
    });
  }
  if (code === '22P02') {
    return new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid identifier or value format.',
    });
  }
  if (code === '23514') {
    return new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Value violates a database integrity constraint.',
    });
  }
  if (code === '42501') {
    return new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Access denied by database row-level security policy.',
    });
  }
  if (code === '55000') {
    return new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'This ledger table is append-only and cannot be modified or deleted.',
    });
  }

  return new AppError({
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: context ? `Database operation failed during ${context}.` : 'Unexpected database error.',
    isOperational: false,
  });
}

export async function exec<R extends pg.QueryResultRow = pg.QueryResultRow>(
  db: DbExecutor,
  text: string,
  values: unknown[] = [],
  context?: string
): Promise<{ rows: R[]; rowCount: number | null }> {
  try {
    return await db.query<R>(text, values);
  } catch (err) {
    throw mapPgError(err, context);
  }
}
