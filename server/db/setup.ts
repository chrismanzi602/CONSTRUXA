/**
 * CONSTRUXA — Full Database Bootstrapper
 *
 * 1. Parses DATABASE_URL from .env / environment (never logs secrets).
 * 2. Connects to the maintenance database ('postgres') and creates the target
 *    database (e.g. construxa_db) if it does not yet exist.
 * 3. Runs all SQL migrations (001–005) transactionally.
 * 4. Runs the idempotent reference-only seeder (zero fake business data).
 * 5. Verifies that all expected tables are present.
 *
 * Usage:
 *   npm run db:setup
 */

import 'dotenv/config';
import pg from 'pg';
import { runMigrations, verifySchema } from './migrate';
import { createMaintenancePostgresPool } from './pool';
import { runSeed } from './seed';

const SAFE_DB_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function parseTargetDatabase(connectionString: string): { dbName: string; adminUrl: string } {
  const url = new URL(connectionString);
  const rawName = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'construxa_db';
  if (!SAFE_DB_NAME.test(rawName)) {
    throw new Error('Target database name in DATABASE_URL contains invalid characters.');
  }
  const admin = new URL(connectionString);
  admin.pathname = '/postgres';
  return { dbName: rawName, adminUrl: admin.toString() };
}

async function ensureDatabaseExists(connectionString: string): Promise<{ dbName: string; created: boolean }> {
  const { dbName, adminUrl } = parseTargetDatabase(connectionString);
  const sslFlag = process.env.DATABASE_SSL?.trim().toLowerCase();
  const ssl =
    sslFlag === 'true' || sslFlag === '1' || sslFlag === 'require'
      ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
      : undefined;

  const client = new pg.Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: Math.max(1000, Number(process.env.DB_CONNECTION_TIMEOUT_MS) || 5000),
    ssl,
  });

  await client.connect();
  try {
    const check = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (check.rowCount && check.rowCount > 0) {
      return { dbName, created: false };
    }
    // Identifier validated strictly against SAFE_DB_NAME regex above.
    await client.query(`CREATE DATABASE "${dbName}"`);
    return { dbName, created: true };
  } finally {
    await client.end();
  }
}

async function main() {
  const connectionString =
    process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    console.error('ERROR: MIGRATION_DATABASE_URL or DATABASE_URL is not configured in .env. Aborting setup.');
    process.exit(1);
  }

  // Step 1: Ensure target database exists (skipped gracefully on managed DBs that forbid /postgres access).
  try {
    const dbResult = await ensureDatabaseExists(connectionString);
    console.log(dbResult.created ? `DATABASE_CREATED: ${dbResult.dbName}` : `DATABASE_EXISTS: ${dbResult.dbName}`);
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'UNKNOWN';
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT') {
      throw err;
    }
    console.warn(`DATABASE_CREATE_SKIPPED (${code}) — proceeding directly to target database migrations.`);
  }

  // Step 2: Run migrations, seed reference data, and verify schema.
  const pool = createMaintenancePostgresPool();
  if (!pool) {
    throw new Error('Failed to initialize PostgreSQL maintenance connection pool.');
  }

  try {
    const mig = await runMigrations(pool);
    const seed = await runSeed(pool);
    const verification = await verifySchema(pool);

    console.log('SETUP_SUMMARY:', JSON.stringify({
      migrationsApplied: mig.applied.length,
      migrationsSkipped: mig.skipped.length,
      seed,
      tableCount: verification.tableCount,
      missingCoreTables: verification.missingCoreTables,
    }));

    if (verification.missingCoreTables.length > 0) {
      console.error('ERROR: Missing core tables after migration:', verification.missingCoreTables.join(', '));
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('DB_SETUP_FAILED:', (err as { code?: string }).code ?? err.message);
  process.exit(1);
});
