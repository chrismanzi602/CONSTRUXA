/**
 * CONSTRUXA — Safe Additive Migration Runner & Schema Verifier
 *
 * Usage:
 *   npm run db:migrate          # Apply pending SQL migrations transactionally
 *   npm run db:verify           # Verify expected core tables and applied migrations
 */

import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { createMaintenancePostgresPool } from './pool';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

const REQUIRED_CORE_TABLES = [
  'schema_migrations',
  'companies',
  'company_subscriptions',
  'users',
  'user_credentials',
  'user_sessions',
  'refresh_tokens',
  'auth_action_tokens',
  'roles',
  'permissions',
  'role_permissions',
  'user_roles',
  'leads',
  'projects',
  'project_milestones',
  'project_tasks',
  'task_comments',
  'project_risks',
  'financial_accounts',
  'expenses',
  'invoices',
  'payment_transactions',
  'cash_flow_records',
  'budget_revisions',
  'suppliers',
  'procurement_requests',
  'rfq_campaigns',
  'supplier_quotations',
  'purchase_orders',
  'materials',
  'inventory_locations',
  'inventory_transactions',
  'damaged_materials',
  'equipment',
  'employees',
  'employee_leave_requests',
  'recruitment_candidates',
  'employee_performance_records',
  'training_records',
  'payroll_records',
  'site_reports',
  'safety_incidents',
  'site_instructions',
  'boq_items',
  'measurements',
  'rate_analysis',
  'valuations',
  'variation_orders',
  'contracts',
  'documents',
  'approval_requests',
  'approval_actions',
  'notifications',
  'conversations',
  'messages',
  'ai_agents',
  'ai_agent_modules',
  'ai_messages',
  'ai_action_proposals',
  'engineering_estimates',
  'engineer_invitations',
  'subscription_plans',
  'audit_logs',
];

export async function runMigrations(pool: pg.Pool): Promise<{ applied: string[]; skipped: string[] }> {
  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    for (const file of files) {
      const exists = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [file]);
      if (exists.rowCount && exists.rowCount > 0) {
        console.log(`SKIP (already applied): ${file}`);
        skipped.push(file);
        continue;
      }

      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`APPLYING: ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`APPLIED: ${file}`);
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }

  return { applied, skipped };
}

export async function verifySchema(pool: pg.Pool): Promise<{
  tableCount: number;
  missingCoreTables: string[];
  appliedMigrations: string[];
}> {
  const tablesRes = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );
  const existing = new Set(tablesRes.rows.map((r) => r.tablename));
  const missingCoreTables = REQUIRED_CORE_TABLES.filter((t) => !existing.has(t));

  let appliedMigrations: string[] = [];
  if (existing.has('schema_migrations')) {
    const migRes = await pool.query<{ version: string }>(
      `SELECT version FROM schema_migrations ORDER BY version`
    );
    appliedMigrations = migRes.rows.map((r) => r.version);
  }

  return {
    tableCount: existing.size,
    missingCoreTables,
    appliedMigrations,
  };
}

const isDirectRun = process.argv[1]?.includes('migrate.ts') || process.argv[1]?.includes('migrate.js');
if (isDirectRun) {
  (async () => {
    const pool = createMaintenancePostgresPool();
    if (!pool) {
      console.error('ERROR: MIGRATION_DATABASE_URL or DATABASE_URL is not configured. Aborting.');
      process.exit(1);
    }

    try {
      if (process.argv.includes('--verify')) {
        const result = await verifySchema(pool);
        console.log('SCHEMA_VERIFY:', JSON.stringify(result));
        if (result.missingCoreTables.length > 0) {
          process.exitCode = 1;
        }
      } else {
        const summary = await runMigrations(pool);
        console.log('MIGRATE_COMPLETE:', JSON.stringify(summary));
      }
    } finally {
      await pool.end();
    }
  })().catch((err) => {
    console.error('MIGRATION_FAILED:', (err as { code?: string }).code ?? err.message);
    process.exit(1);
  });
}
