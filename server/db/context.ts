/**
 * CONSTRUXA — Transaction-Scoped PostgreSQL RLS Security Context
 *
 * Propagates verified identity and active tenant scope via AsyncLocalStorage
 * and applies all 7 session variables strictly with PostgreSQL set_config(..., true)
 * (is_local = true) inside BEGIN / COMMIT / ROLLBACK transactions.
 *
 * Why is_local = true matters:
 * - Automatically clears at COMMIT or ROLLBACK, even if a pooled client is reused.
 * - Fully compatible with Supabase PgBouncer transaction pooling (port 6543).
 * - Never leaves stale user_id / company_id values across pooled connections.
 *
 * Security invariants:
 * - Fail closed: queries without an active DatabaseSecurityContext throw immediately.
 * - All 7 GUC keys are explicitly overwritten on every transaction (null -> '').
 * - UUID fields are strictly validated before reaching set_config().
 * - Context objects are frozen so downstream code cannot mutate tenant identity mid-request.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { AccountType } from '../../src/types/construxa';
import { AppError } from '../core/errors';
import type { DbExecutor } from '../repositories/postgres/helpers';

export type DbAuthMode = 'tenant' | 'user' | 'auth_lookup' | 'public_lead';

export interface DatabaseSecurityContext {
  readonly mode: DbAuthMode;
  readonly userId: string | null;
  readonly companyId: string | null;
  readonly workspaceId: string | null;
  readonly accountType: AccountType | null;
  readonly sessionId: string | null;
  readonly roleIds: readonly string[];
  readonly requestId: string | null;
}

export type DatabaseSecurityContextInput = {
  mode: DbAuthMode;
  userId?: string | null;
  companyId?: string | null;
  workspaceId?: string | null;
  accountType?: AccountType | null;
  sessionId?: string | null;
  roleIds?: readonly string[];
  requestId?: string | null;
};

interface ContextStore {
  readonly context: Readonly<DatabaseSecurityContext>;
  readonly txClient: DbExecutor | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_MODES: ReadonlySet<DbAuthMode> = new Set(['tenant', 'user', 'auth_lookup', 'public_lead']);
const VALID_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set(['company', 'professional', 'supplier']);

const contextStorage = new AsyncLocalStorage<ContextStore>();

/**
 * Single parameterized round-trip that sets ALL 7 transaction-local GUCs.
 * Every key is explicitly overwritten so no value from an earlier transaction can survive.
 */
export const SET_TX_CONTEXT_SQL = `
SELECT
  set_config('app.auth_mode', $1, true),
  set_config('app.current_user_id', $2, true),
  set_config('app.current_company_id', $3, true),
  set_config('app.current_workspace_id', $4, true),
  set_config('app.current_account_type', $5, true),
  set_config('app.current_session_id', $6, true),
  set_config('app.request_id', $7, true)
`.trim();

/**
 * Defense-in-depth reset SQL (also transaction-local) used if a caller wants
 * to clear context explicitly before finishing a transaction.
 */
export const RESET_TX_CONTEXT_SQL = `
SELECT
  set_config('app.auth_mode', '', true),
  set_config('app.current_user_id', '', true),
  set_config('app.current_company_id', '', true),
  set_config('app.current_workspace_id', '', true),
  set_config('app.current_account_type', '', true),
  set_config('app.current_session_id', '', true),
  set_config('app.request_id', '', true)
`.trim();

function assertOptionalUuid(value: string | null | undefined, fieldName: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_INVALID',
      message: `Database security context contains an invalid ${fieldName} identifier.`,
      isOperational: false,
    });
  }
  return value.toLowerCase();
}

function sanitizeTextGuc(value: string | null | undefined, maxLen = 128): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  // Strip control characters and keep length strictly bounded
  return trimmed.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLen) || null;
}

/**
 * Validates mode invariants and returns a deeply frozen DatabaseSecurityContext.
 */
export function validateSecurityContext(input: DatabaseSecurityContextInput): Readonly<DatabaseSecurityContext> {
  if (!VALID_MODES.has(input.mode)) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_INVALID',
      message: 'Unsupported database security context mode.',
      isOperational: false,
    });
  }

  const requestId = sanitizeTextGuc(input.requestId, 128);

  if (input.mode === 'public_lead') {
    // Strip any identity/tenant claims so public lead submissions cannot touch tenant rows.
    return Object.freeze({
      mode: 'public_lead' as const,
      userId: null,
      companyId: null,
      workspaceId: null,
      accountType: null,
      sessionId: null,
      roleIds: Object.freeze([] as string[]),
      requestId,
    });
  }

  const userId = assertOptionalUuid(input.userId, 'userId');
  const companyId = assertOptionalUuid(input.companyId, 'companyId');
  const workspaceId = assertOptionalUuid(input.workspaceId, 'workspaceId');
  const sessionId = assertOptionalUuid(input.sessionId, 'sessionId');

  const accountType =
    input.accountType && VALID_ACCOUNT_TYPES.has(input.accountType) ? input.accountType : null;

  if (input.accountType && !accountType) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_INVALID',
      message: 'Database security context contains an invalid accountType.',
      isOperational: false,
    });
  }

  if (input.mode === 'tenant' && (!userId || !companyId)) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_INVALID',
      message: 'Tenant database context requires both verified userId and companyId.',
      isOperational: false,
    });
  }

  if (input.mode === 'user' && (!userId || companyId !== null)) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_INVALID',
      message: 'User database context requires verified userId and null companyId.',
      isOperational: false,
    });
  }

  const cleanRoles = Array.isArray(input.roleIds)
    ? Object.freeze(
        Array.from(new Set(input.roleIds.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)))
          .map((r) => r.trim().slice(0, 128))
      )
    : Object.freeze([] as string[]);

  return Object.freeze({
    mode: input.mode,
    userId,
    companyId,
    workspaceId,
    accountType,
    sessionId,
    roleIds: cleanRoles,
    requestId,
  });
}

/**
 * Parameter array matching SET_TX_CONTEXT_SQL ($1..$7).
 * Uses empty string '' for nulls so SQL can safely cast via NULLIF(current_setting(..., true), '')::uuid.
 */
export function buildContextParams(ctx: Readonly<DatabaseSecurityContext>): string[] {
  return [
    ctx.mode,
    ctx.userId ?? '',
    ctx.companyId ?? '',
    ctx.workspaceId ?? '',
    ctx.accountType ?? '',
    ctx.sessionId ?? '',
    ctx.requestId ?? '',
  ];
}

export function getCurrentDbContext(): Readonly<DatabaseSecurityContext> | null {
  return contextStorage.getStore()?.context ?? null;
}

export function requireDbContext(): Readonly<DatabaseSecurityContext> {
  const ctx = getCurrentDbContext();
  if (!ctx) {
    throw new AppError({
      statusCode: 500,
      code: 'DB_CONTEXT_MISSING',
      message: 'Database operation refused: missing verified security context.',
      isOperational: false,
    });
  }
  return ctx;
}

export function getActiveTxClient(): DbExecutor | null {
  return contextStorage.getStore()?.txClient ?? null;
}

export function runWithDbContext<T>(input: DatabaseSecurityContextInput, fn: () => T): T {
  const context = validateSecurityContext(input);
  // Intentionally reset txClient to null when establishing a new security context
  // so a new identity/tenant scope never accidentally reuses an outer transaction client.
  return contextStorage.run({ context, txClient: null }, fn);
}

export function runWithTxClient<T>(
  txClient: DbExecutor,
  context: Readonly<DatabaseSecurityContext>,
  fn: () => Promise<T>
): Promise<T> {
  return contextStorage.run({ context, txClient }, fn);
}
