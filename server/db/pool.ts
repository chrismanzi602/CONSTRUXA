/**
 * CONSTRUXA — PostgreSQL Connection Pool Manager
 *
 * Security & reliability invariants:
 * - Reads DATABASE_URL strictly from server environment (never hardcoded).
 * - Never logs connection strings, usernames, passwords, or query parameters.
 * - Safe pool sizing, connection timeout, idle timeout, and graceful shutdown.
 * - Never falls back to fake persistence when unreachable.
 */

import pg from 'pg';
import { logger } from '../core/logger';

let pool: pg.Pool | null = null;

function resolveSslConfig(connectionString: string): pg.PoolConfig['ssl'] {
  const flag = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'disable') return false;
  if (flag === 'true' || flag === '1' || flag === 'require') {
    return { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
  }
  if (/sslmode=(require|verify-ca|verify-full)/i.test(connectionString)) {
    return { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
  }
  return undefined;
}

export function isDatabaseUrlConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPostgresPool(): pg.Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!pool) {
    const max = Math.max(1, Math.min(50, Number(process.env.DB_POOL_MAX) || 10));
    const connectionTimeoutMillis = Math.max(1000, Number(process.env.DB_CONNECTION_TIMEOUT_MS) || 5000);
    const idleTimeoutMillis = Math.max(1000, Number(process.env.DB_IDLE_TIMEOUT_MS) || 30000);

    pool = new pg.Pool({
      connectionString,
      max,
      connectionTimeoutMillis,
      idleTimeoutMillis,
      ssl: resolveSslConfig(connectionString),
    });

    pool.on('error', (err) => {
      logger.error('Unexpected PostgreSQL idle client error', {
        errorCode: (err as { code?: string }).code ?? 'PG_POOL_ERROR',
      });
    });
  }

  return pool;
}

function isLocalDatabaseUrl(connectionString?: string): boolean {
  if (!connectionString) return false;
  try {
    const host = new URL(connectionString).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export async function verifyPostgresConnection(): Promise<{
  connected: boolean;
  latencyMs?: number;
  details: string;
}> {
  const activePool = getPostgresPool();
  if (!activePool) {
    return {
      connected: false,
      details: 'DATABASE_URL is not configured.',
    };
  }

  const start = Date.now();
  try {
    await activePool.query('SELECT 1');
    return {
      connected: true,
      latencyMs: Date.now() - start,
      details: 'PostgreSQL reachable (SELECT 1 succeeded).',
    };
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'CONNECTION_FAILED';
    const expectedLocalOffline =
      process.env.NODE_ENV !== 'production' &&
      code === 'ECONNREFUSED' &&
      isLocalDatabaseUrl(process.env.DATABASE_URL?.trim());

    if (expectedLocalOffline) {
      logger.warn('Local PostgreSQL server is not running; continuing without database adapter in development.');
      return {
        connected: false,
        latencyMs: Date.now() - start,
        details: 'Local PostgreSQL instance is unreachable (start PostgreSQL or point DATABASE_URL to your database).',
      };
    }

    logger.error('PostgreSQL connectivity probe failed', { errorCode: code });
    return {
      connected: false,
      latencyMs: Date.now() - start,
      details: `PostgreSQL connection failed (${code}).`,
    };
  }
}

export interface DatabaseRoleSecurityReport {
  currentUser: string;
  sessionUser: string;
  isSuperuser: boolean;
  bypassRls: boolean;
  inheritedPrivilegedRoles?: boolean;
  isPrivileged: boolean;
  warning?: string;
}

/**
 * Inspects the active PostgreSQL runtime role (including transitive role memberships
 * when rolcaninherit is enabled) to verify it cannot silently bypass RLS.
 * Queries only role metadata (current_user, session_user, pg_roles, pg_auth_members)
 * and never logs secrets.
 */
export async function inspectDatabaseRoleSecurity(targetPool: pg.Pool): Promise<DatabaseRoleSecurityReport> {
  const res = await targetPool.query<{
    current_user: string;
    session_user: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
    inherited_privileged?: boolean;
  }>(
    `WITH RECURSIVE role_tree AS (
       SELECT r.oid, r.rolname, r.rolsuper, r.rolbypassrls, r.rolinherit, 0 AS depth
       FROM pg_roles r
       WHERE r.rolname = current_user
       UNION ALL
       SELECT parent.oid, parent.rolname, parent.rolsuper, parent.rolbypassrls, parent.rolinherit, rt.depth + 1
       FROM role_tree rt
       JOIN pg_auth_members am ON am.member = rt.oid
       JOIN pg_roles parent ON parent.oid = am.roleid
       WHERE rt.rolinherit = true AND rt.depth < 10
     )
     SELECT
       current_user,
       session_user,
       COALESCE(bool_or(CASE WHEN depth = 0 THEN rolsuper ELSE false END), false) AS rolsuper,
       COALESCE(bool_or(CASE WHEN depth = 0 THEN rolbypassrls ELSE false END), false) AS rolbypassrls,
       COALESCE(bool_or(CASE WHEN depth > 0 THEN (rolsuper OR rolbypassrls) ELSE false END), false) AS inherited_privileged
     FROM role_tree`
  );

  const row = res.rows[0];
  if (!row) {
    return {
      currentUser: 'unknown',
      sessionUser: 'unknown',
      isSuperuser: false,
      bypassRls: false,
      inheritedPrivilegedRoles: false,
      isPrivileged: false,
      warning: 'Could not read role flags from pg_roles for current_user.',
    };
  }

  const isSuperuser = Boolean(row.rolsuper);
  const bypassRls = Boolean(row.rolbypassrls);
  const inheritedPrivilegedRoles = Boolean(row.inherited_privileged);
  const isPrivileged = isSuperuser || bypassRls || inheritedPrivilegedRoles;

  return {
    currentUser: row.current_user,
    sessionUser: row.session_user,
    isSuperuser,
    bypassRls,
    inheritedPrivilegedRoles,
    isPrivileged,
    warning: isPrivileged
      ? `Runtime database role "${row.current_user}" has privileged attributes (superuser=${isSuperuser}, bypassrls=${bypassRls}, inheritedPrivileged=${inheritedPrivilegedRoles}) that bypass Row Level Security. Switch DATABASE_URL to a dedicated non-privileged role such as construxa_app.`
      : undefined,
  };
}

/**
 * Creates a short-lived pool for CLI maintenance scripts (migrate/setup/seed) only.
 * Prefers MIGRATION_DATABASE_URL over DATABASE_URL so privileged DDL credentials stay
 * separated from runtime request handling.
 */
export function createMaintenancePostgresPool(): pg.Pool | null {
  const connectionString =
    process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  return new pg.Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: Math.max(1000, Number(process.env.DB_CONNECTION_TIMEOUT_MS) || 5000),
    idleTimeoutMillis: Math.max(1000, Number(process.env.DB_IDLE_TIMEOUT_MS) || 10000),
    ssl: resolveSslConfig(connectionString),
  });
}

export async function closePostgresPool(): Promise<void> {
  if (!pool) return;
  const toClose = pool;
  pool = null;
  try {
    await toClose.end();
    logger.info('PostgreSQL connection pool closed cleanly.');
  } catch (err) {
    logger.error('Error closing PostgreSQL pool', {
      errorCode: (err as { code?: string }).code ?? 'PG_CLOSE_ERROR',
    });
  }
}
