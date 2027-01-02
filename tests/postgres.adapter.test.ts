import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import type pg from 'pg';
import { runWithDbContext } from '../server/db/context';
import { createPostgresDatabaseAdapter } from '../server/repositories/postgres';
import { mapPgError } from '../server/repositories/postgres/helpers';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/migrations');

describe('CONSTRUXA PostgreSQL Migrations & Schema Integrity (Static Unit Verification)', () => {
  it('contains all 5 ordered SQL migration files with balanced parentheses and no duplicate tables', async () => {
    const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
    assert.deepEqual(files, [
      '001_identity_companies_rbac.sql',
      '002_projects_finance_procurement.sql',
      '003_inventory_workforce_site_qs.sql',
      '004_documents_approvals_comms_ai_billing_audit.sql',
      '005_indexes_triggers_and_guards.sql',
    ]);

    const seenTables = new Set<string>();
    const duplicates: string[] = [];

    for (const file of files) {
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      assert.ok(sql.trim().length > 100, `${file} should contain substantive SQL`);

      // Strip line comments and single-quoted string literals before checking parenthesis balance.
      const cleaned = sql
        .replace(/--.*$/gm, '')
        .replace(/'(?:''|[^'])*'/g, "''");
      const openCount = (cleaned.match(/\(/g) ?? []).length;
      const closeCount = (cleaned.match(/\)/g) ?? []).length;
      assert.equal(openCount, closeCount, `${file} has unbalanced parentheses (${openCount} vs ${closeCount})`);

      const createRegex = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-z_][a-z0-9_]*)/gi;
      let match: RegExpExecArray | null;
      while ((match = createRegex.exec(sql)) !== null) {
        const tableName = match[1].toLowerCase();
        if (seenTables.has(tableName)) {
          duplicates.push(tableName);
        }
        seenTables.add(tableName);
      }

      // Ensure no imprecise floating-point types are used anywhere in the schema.
      assert.equal(
        /\b(double\s+precision|real|float\d*)\b/i.test(cleaned),
        false,
        `${file} must not use REAL/FLOAT/DOUBLE PRECISION types`
      );
    }

    assert.deepEqual(duplicates, [], `Duplicate table definitions found: ${duplicates.join(', ')}`);
    assert.ok(seenTables.size >= 150, `Expected comprehensive schema (>= 150 tables), found ${seenTables.size}`);
  });
});

describe('CONSTRUXA PostgresDatabaseAdapter & UnitOfWork (Mock Pool Unit Tests)', () => {
  function createMockPool() {
    const queries: Array<{ text: string; values?: unknown[] }> = [];
    let released = false;
    let shouldFailNext = false;

    const mockClient = {
      async query(text: string, values?: unknown[]) {
        queries.push({ text, values });
        if (shouldFailNext && !/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text.trim())) {
          shouldFailNext = false;
          const err = new Error('unique violation') as Error & { code?: string; constraint?: string };
          err.code = '23505';
          err.constraint = 'uq_users_email_lower';
          throw err;
        }
        return { rows: [{ id: '11111111-1111-4111-8111-111111111111', total: '0' }], rowCount: 1 };
      },
      release() {
        released = true;
      },
    };

    const pool = {
      queries,
      isReleased: () => released,
      failNextQuery: () => {
        shouldFailNext = true;
      },
      async query(text: string, values?: unknown[]) {
        return mockClient.query(text, values);
      },
      async connect() {
        released = false;
        return mockClient;
      },
    } as unknown as pg.Pool & {
      queries: typeof queries;
      isReleased: () => boolean;
      failNextQuery: () => void;
    };

    return pool;
  }

  it('exposes all 22 RepositorySet domains and reports postgresql adapter identity', () => {
    const pool = createMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);
    assert.equal(adapter.name, 'postgresql');
    assert.equal(adapter.isConnected, true);

    const expectedKeys = [
      'users', 'sessions', 'actionTokens', 'leads', 'companies', 'roles',
      'projects', 'tasks', 'finance', 'procurement', 'inventory', 'workforce',
      'siteOps', 'qs', 'governance', 'documents', 'communication',
      'notifications', 'approvals', 'ai', 'professional', 'audit',
    ];
    for (const key of expectedKeys) {
      assert.ok(key in adapter.repositories, `Missing repository: ${key}`);
    }
  });

  it('commits transaction and releases client on UnitOfWork success', async () => {
    const pool = createMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);

    const result = await runWithDbContext({ mode: 'public_lead' }, () =>
      adapter.unitOfWork.withTransaction(async (repos) => {
        await repos.leads.create({ type: 'contact', name: 'Site Lead', email: 'lead@example.com' });
        return 'committed_ok';
      })
    );

    assert.equal(result, 'committed_ok');
    assert.equal(pool.queries[0].text, 'BEGIN');
    assert.ok(pool.queries[1].text.includes("set_config('app.auth_mode'"));
    assert.deepEqual(pool.queries[1].values, ['public_lead', '', '', '', '', '', '']);
    assert.ok(pool.queries[2].text.includes('INSERT INTO leads'));
    assert.ok(pool.queries[2].text.includes('$1'));
    assert.equal(pool.queries[pool.queries.length - 1].text, 'COMMIT');
    assert.equal(pool.isReleased(), true);
  });

  it('rolls back transaction, maps 23505 to 409 CONFLICT, and releases client on failure', async () => {
    const pool = createMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);

    await assert.rejects(
      () =>
        runWithDbContext({ mode: 'public_lead' }, () =>
          adapter.unitOfWork.withTransaction(async (repos) => {
            pool.failNextQuery();
            await repos.leads.create({ type: 'demo_request', name: 'Dup', email: 'dup@example.com' });
          })
        ),
      (err: unknown) => {
        const appErr = err as { statusCode?: number; code?: string };
        return appErr.statusCode === 409 && appErr.code === 'CONFLICT';
      }
    );

    assert.equal(pool.queries[0].text, 'BEGIN');
    assert.ok(pool.queries[1].text.includes("set_config('app.auth_mode'"));
    assert.equal(pool.queries[pool.queries.length - 1].text, 'ROLLBACK');
    assert.equal(pool.isReleased(), true);
  });

  it('maps PostgreSQL error codes accurately to safe AppError codes', () => {
    const dup = mapPgError({ code: '23505', constraint: 'uq_test' });
    assert.equal(dup.statusCode, 409);
    assert.equal(dup.code, 'CONFLICT');

    const fk = mapPgError({ code: '23503' });
    assert.equal(fk.statusCode, 400);
    assert.equal(fk.code, 'VALIDATION_ERROR');

    const uuid = mapPgError({ code: '22P02' });
    assert.equal(uuid.statusCode, 400);
    assert.equal(uuid.code, 'VALIDATION_ERROR');

    const rlsDenied = mapPgError({ code: '42501' });
    assert.equal(rlsDenied.statusCode, 403);
    assert.equal(rlsDenied.code, 'FORBIDDEN');

    const immut = mapPgError({ code: '55000' });
    assert.equal(immut.statusCode, 403);
    assert.equal(immut.code, 'FORBIDDEN');

    const down = mapPgError({ code: 'ECONNREFUSED' }, 'projects.list');
    assert.equal(down.statusCode, 503);
    assert.equal(down.code, 'DATABASE_NOT_CONNECTED');
  });
});
