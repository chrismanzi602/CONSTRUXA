import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type pg from 'pg';
import { createApiApp } from '../server/app';
import { envConfig } from '../server/config/env';
import { hashPassword, newUuid } from '../server/core/crypto';
import {
  checkCompromisedPassword,
  isLocallyCompromisedPassword,
  strongPasswordSchema,
} from '../server/core/passwordPolicy';
import { sendSuccess } from '../server/core/response';
import { signAccessToken, verifyAccessToken } from '../server/core/tokens';
import {
  SET_TX_CONTEXT_SQL,
  getCurrentDbContext,
  runWithDbContext,
  validateSecurityContext,
} from '../server/db/context';
import { inspectDatabaseRoleSecurity } from '../server/db/pool';
import { authenticate } from '../server/middleware/authenticate';
import { requireAnyPermission } from '../server/middleware/authorize';
import { requireCompanyTenant } from '../server/middleware/tenantScope';
import { createPostgresDatabaseAdapter } from '../server/repositories/postgres';
import {
  createCompanyRepository,
  createLeadRepository,
  createRoleRepository,
  createUserRepository,
} from '../server/repositories/postgres/authAndOrg';
import {
  createAiRepository,
  createAuditRepository,
  createNotificationRepository,
} from '../server/repositories/postgres/platformAndAi';
import { registerDatabaseAdapter, resetDatabaseAdapter } from '../server/repositories/registry';
import { createInMemoryTestAdapter } from './helpers/inMemoryRepositories';

function startTestServer(
  extraMount?: (app: ReturnType<typeof createApiApp>) => void
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp({ mountExtraRoutes: extraMount });
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

function signCustomJwt(payload: Record<string, unknown>, secret = envConfig.jwtAccessSecret): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

describe('RLS Security — Context Validation & Pool Leakage Prevention', () => {
  function createStatefulMockPool() {
    interface MockConnectionState {
      id: number;
      gucs: Record<string, string>;
      inTx: boolean;
      destroyed: boolean;
      failRollback: boolean;
    }

    let nextId = 1;
    const idle: MockConnectionState[] = [];
    const history: Array<{
      connId: number;
      text: string;
      values?: unknown[];
      gucsSnapshot: Record<string, string>;
    }> = [];
    const releaseEvents: Array<{ connId: number; destroyed: boolean }> = [];

    let failNextRollback = false;
    let failNextUserQuery = false;

    const createConn = (): MockConnectionState => ({
      id: nextId++,
      gucs: {},
      inTx: false,
      destroyed: false,
      failRollback: false,
    });

    const pool = {
      history,
      releaseEvents,
      failNextRollbackOnce: () => {
        failNextRollback = true;
      },
      failNextUserQueryOnce: () => {
        failNextUserQuery = true;
      },
      async connect() {
        const state = idle.pop() ?? createConn();
        const client = {
          async query(text: string, values?: unknown[]) {
            const trimmed = text.trim();
            if (trimmed === 'BEGIN') {
              state.inTx = true;
            } else if (trimmed === 'COMMIT') {
              state.inTx = false;
              state.gucs = {}; // PostgreSQL clears is_local=true GUCs on COMMIT
            } else if (trimmed === 'ROLLBACK') {
              if (failNextRollback) {
                failNextRollback = false;
                throw new Error('socket dropped during rollback');
              }
              state.inTx = false;
              state.gucs = {}; // PostgreSQL clears is_local=true GUCs on ROLLBACK
            } else if (trimmed === SET_TX_CONTEXT_SQL) {
              const vals = (values ?? []) as string[];
              state.gucs = {
                'app.auth_mode': vals[0] ?? '',
                'app.current_user_id': vals[1] ?? '',
                'app.current_company_id': vals[2] ?? '',
                'app.current_workspace_id': vals[3] ?? '',
                'app.current_account_type': vals[4] ?? '',
                'app.current_session_id': vals[5] ?? '',
                'app.request_id': vals[6] ?? '',
              };
            } else if (failNextUserQuery) {
              failNextUserQuery = false;
              throw new Error('simulated query failure');
            }

            history.push({
              connId: state.id,
              text: trimmed,
              values,
              gucsSnapshot: { ...state.gucs },
            });

            return {
              rows: [{ id: newUuid(), total: '0' }],
              rowCount: 1,
            };
          },
          release(err?: boolean | Error) {
            const destroyed = Boolean(err);
            state.destroyed = destroyed;
            releaseEvents.push({ connId: state.id, destroyed });
            if (!destroyed) {
              idle.push(state);
            }
          },
        };
        return client;
      },
      async query(text: string) {
        return { rows: text.includes('SELECT 1') ? [{ '?column?': 1 }] : [], rowCount: 1 };
      },
    } as unknown as pg.Pool & {
      history: typeof history;
      releaseEvents: typeof releaseEvents;
      failNextRollbackOnce: () => void;
      failNextUserQueryOnce: () => void;
    };

    return pool;
  }

  it('fails closed when repository or UnitOfWork runs without a verified security context', async () => {
    const pool = createStatefulMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);

    await assert.rejects(
      () => adapter.repositories.users.findById(newUuid()),
      (err: unknown) => (err as { code?: string }).code === 'DB_CONTEXT_MISSING'
    );

    await assert.rejects(
      () => adapter.unitOfWork.withTransaction(async (tx) => tx.leads.create({ type: 'contact', name: 'X', email: 'x@test.local' })),
      (err: unknown) => (err as { code?: string }).code === 'DB_CONTEXT_MISSING'
    );

    assert.equal(pool.history.length, 0, 'No SQL query may ever execute without context');
  });

  it('validates mode invariants and rejects invalid UUIDs in context', () => {
    const userId = newUuid();
    const companyId = newUuid();

    assert.throws(() => validateSecurityContext({ mode: 'tenant', userId, companyId: null }));
    assert.throws(() => validateSecurityContext({ mode: 'tenant', userId: null, companyId }));
    assert.throws(() => validateSecurityContext({ mode: 'user', userId, companyId }));
    assert.throws(() => validateSecurityContext({ mode: 'auth_lookup', userId: 'not-a-uuid' }));

    // public_lead strips any identity or company values supplied
    const leadCtx = validateSecurityContext({
      mode: 'public_lead',
      userId,
      companyId,
      accountType: 'company',
      roleIds: ['ceo'],
    });
    assert.equal(leadCtx.userId, null);
    assert.equal(leadCtx.companyId, null);
    assert.equal(leadCtx.accountType, null);
    assert.equal(leadCtx.roleIds.length, 0);
    assert.ok(Object.isFrozen(leadCtx));
  });

  it('prevents context leakage across reused pooled connections and concurrent async requests', async () => {
    const pool = createStatefulMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);
    const companyA = newUuid();
    const companyB = newUuid();
    const userA = newUuid();
    const userB = newUuid();

    // Sequential reuse on the SAME physical connection
    await runWithDbContext(
      { mode: 'tenant', userId: userA, companyId: companyA, accountType: 'company', requestId: 'req-a' },
      () => adapter.repositories.companies.findById(companyA)
    );

    await runWithDbContext(
      { mode: 'user', userId: userB, companyId: null, accountType: 'professional', requestId: 'req-b' },
      () => adapter.repositories.professional.listEstimates(userB)
    );

    const companyQuery = pool.history.find((h) => h.text.includes('FROM companies'));
    const estimateQuery = pool.history.find((h) => h.text.includes('FROM engineering_estimates'));
    assert.ok(companyQuery && estimateQuery);
    assert.equal(companyQuery.connId, estimateQuery.connId, 'Pooled connection must be reused');
    assert.equal(companyQuery.gucsSnapshot['app.current_company_id'], companyA.toLowerCase());
    assert.equal(estimateQuery.gucsSnapshot['app.auth_mode'], 'user');
    assert.equal(estimateQuery.gucsSnapshot['app.current_company_id'], '', 'Previous company_id must be completely cleared');
    assert.equal(estimateQuery.gucsSnapshot['app.current_user_id'], userB.toLowerCase());

    // Concurrent interleaved requests stay strictly isolated via AsyncLocalStorage
    const [seenA, seenB] = await Promise.all([
      runWithDbContext({ mode: 'tenant', userId: userA, companyId: companyA, accountType: 'company' }, async () => {
        await new Promise((r) => setTimeout(r, 15));
        return getCurrentDbContext()?.companyId;
      }),
      runWithDbContext({ mode: 'tenant', userId: userB, companyId: companyB, accountType: 'company' }, async () => {
        await new Promise((r) => setTimeout(r, 5));
        return getCurrentDbContext()?.companyId;
      }),
    ]);

    assert.equal(seenA, companyA.toLowerCase());
    assert.equal(seenB, companyB.toLowerCase());
  });

  it('destroys physical socket via client.release(true) when ROLLBACK fails', async () => {
    const pool = createStatefulMockPool();
    const adapter = createPostgresDatabaseAdapter(pool);
    const companyA = newUuid();
    const userA = newUuid();

    pool.failNextUserQueryOnce();
    pool.failNextRollbackOnce();

    await assert.rejects(() =>
      runWithDbContext({ mode: 'tenant', userId: userA, companyId: companyA, accountType: 'company' }, () =>
        adapter.unitOfWork.withTransaction(async (tx) => tx.companies.findById(companyA))
      )
    );

    const lastRelease = pool.releaseEvents[pool.releaseEvents.length - 1];
    assert.equal(lastRelease.destroyed, true, 'Tainted socket must be destroyed when ROLLBACK fails');
  });

  it('detects privileged superuser / BYPASSRLS runtime DB roles', async () => {
    const superPool = {
      async query() {
        return {
          rows: [{ current_user: 'postgres', session_user: 'postgres', rolsuper: true, rolbypassrls: true }],
          rowCount: 1,
        };
      },
    } as unknown as pg.Pool;

    const bypassPool = {
      async query() {
        return {
          rows: [{ current_user: 'service_role', session_user: 'service_role', rolsuper: false, rolbypassrls: true }],
          rowCount: 1,
        };
      },
    } as unknown as pg.Pool;

    const appPool = {
      async query() {
        return {
          rows: [{ current_user: 'construxa_app', session_user: 'construxa_app', rolsuper: false, rolbypassrls: false }],
          rowCount: 1,
        };
      },
    } as unknown as pg.Pool;

    const inheritedPool = {
      async query() {
        return {
          rows: [
            {
              current_user: 'construxa_app',
              session_user: 'construxa_app',
              rolsuper: false,
              rolbypassrls: false,
              inherited_privileged: true,
            },
          ],
          rowCount: 1,
        };
      },
    } as unknown as pg.Pool;

    assert.equal((await inspectDatabaseRoleSecurity(superPool)).isPrivileged, true);
    assert.equal((await inspectDatabaseRoleSecurity(bypassPool)).isPrivileged, true);
    assert.equal((await inspectDatabaseRoleSecurity(inheritedPool)).isPrivileged, true);
    const safeReport = await inspectDatabaseRoleSecurity(appPool);
    assert.equal(safeReport.isPrivileged, false);
    assert.equal(safeReport.currentUser, 'construxa_app');
  });
});

describe('RLS Security — SQL Repository Scoping Fixes', () => {
  it('scopes assignRoles DELETE, notifications.markRead, and ai.updateProposedActionStatus by company_id', async () => {
    const captured: Array<{ text: string; values?: unknown[] }> = [];
    const mockDb = {
      async query<R>(text: string, values?: unknown[]) {
        captured.push({ text, values });
        if (text.includes('SELECT * FROM ai_messages')) {
          return {
            rows: [
              {
                id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                role: 'assistant',
                content: 'Test',
                created_at: new Date().toISOString(),
                proposed_action: { id: 'act-1', type: 'create_po', summary: 'PO', status: 'pending_review' },
              },
            ] as unknown as R[],
            rowCount: 1,
          };
        }
        return { rows: [] as R[], rowCount: 0 };
      },
    };

    const companyA = newUuid();
    const userA = newUuid();
    const notifId = newUuid();
    const msgId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    const usersRepo = createUserRepository(mockDb);
    await usersRepo.assignRoles(userA, companyA, ['project_manager'], null);
    const deleteStmt = captured.find((q) => q.text.includes('DELETE FROM user_roles'));
    assert.ok(deleteStmt?.text.includes('company_id IS NOT DISTINCT FROM $2'));
    assert.deepEqual(deleteStmt?.values, [userA, companyA]);

    const notifRepo = createNotificationRepository(mockDb);
    await notifRepo.markRead(companyA, userA, notifId);
    const markReadStmt = captured.find((q) => q.text.includes('UPDATE notifications SET is_read = true'));
    assert.ok(markReadStmt?.text.includes('user_id IS NULL AND company_id = $3'));
    assert.deepEqual(markReadStmt?.values, [notifId, userA, companyA]);

    const aiRepo = createAiRepository(mockDb);
    await aiRepo.updateProposedActionStatus(companyA, userA, msgId, 'approved_queued');
    const aiUpdateStmt = captured.find((q) => q.text.includes('UPDATE ai_messages SET proposed_action'));
    assert.ok(aiUpdateStmt?.text.includes('company_id = $4'));
    assert.equal(aiUpdateStmt?.values?.[3], companyA);
  });

  it('uses multi-company ON CONFLICT on user_roles and avoids RETURNING on leads, companies, users, and audit_logs inserts', async () => {
    const captured: Array<{ text: string; values?: unknown[] }> = [];
    const mockDb = {
      async query<R>(text: string, values?: unknown[]) {
        captured.push({ text, values });
        if (text.includes('SELECT') && text.includes('FROM roles')) {
          return {
            rows: [
              {
                id: 'custom_role_1',
                company_id: values?.[1] ?? null,
                name: 'Estimator',
                description: 'Old',
                is_custom: true,
                department: 'QS',
                project_scope: 'assigned',
                modules: ['qs'],
                permissions: ['qs.view'],
                created_at: new Date().toISOString(),
              },
            ] as unknown as R[],
            rowCount: 1,
          };
        }
        if (text.includes('UPDATE roles') || text.includes('UPDATE custom_roles')) {
          return {
            rows: [
              {
                id: 'custom-role-uuid-1',
                company_id: values?.[1] ?? null,
                name: 'Senior Estimator',
                description: 'Updated',
                is_custom: true,
                department: 'QS',
                project_scope: 'all',
                modules: ['qs'],
                permissions: ['qs.view', 'qs.valuations'],
                created_at: new Date().toISOString(),
              },
            ] as unknown as R[],
            rowCount: 1,
          };
        }
        if (text.includes('FROM users u')) {
          return {
            rows: [
              {
                id: values?.[0] ?? 'user-uuid-1',
                company_id: null,
                name: 'Invited',
                email: 'invited@alpha.test',
                phone: '',
                title: 'Engineer',
                account_type: 'company',
                department: 'Ops',
                avatar_initials: 'IN',
                assigned_project_ids: [],
                status: 'invited',
                email_verified: false,
                two_factor_enabled: false,
                password_hash: null,
                role_ids: ['employee'],
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
            ] as unknown as R[],
            rowCount: 1,
          };
        }
        return { rows: [] as R[], rowCount: 1 };
      },
    };

    const companyA = newUuid();
    const userA = newUuid();

    // Fix B: user_roles ON CONFLICT matches UNIQUE NULLS NOT DISTINCT (user_id, role_id, company_id)
    const usersRepo = createUserRepository(mockDb);
    await usersRepo.assignRoles(userA, companyA, ['project_manager'], null);
    const urInsert = captured.find((q) => q.text.includes('INSERT INTO user_roles'));
    assert.ok(urInsert?.text.includes('ON CONFLICT (user_id, role_id, company_id) DO NOTHING'));

    // Fix C: leads.create uses client UUID and NO RETURNING
    const leadsRepo = createLeadRepository(mockDb);
    const lead = await leadsRepo.create({ type: 'contact', name: 'Lead User', email: 'lead@test.local' });
    const leadInsert = captured.find((q) => q.text.includes('INSERT INTO leads'));
    assert.ok(lead.id && leadInsert);
    assert.equal(/RETURNING/i.test(leadInsert.text), false, 'leads.create must not use RETURNING');

    // Onboarding: companies.create uses client UUID and NO RETURNING
    const companiesRepo = createCompanyRepository(mockDb);
    const company = await companiesRepo.create({ name: 'New Co' });
    const companyInsert = captured.find((q) => q.text.includes('INSERT INTO companies'));
    assert.ok(company.id && companyInsert);
    assert.equal(/RETURNING/i.test(companyInsert.text), false, 'companies.create must not use RETURNING');

    // Invite flow: users.create uses client UUID and NO RETURNING
    await usersRepo.create({
      name: 'Invited',
      email: 'invited@alpha.test',
      phone: '',
      passwordHash: 'hash',
      title: 'Engineer',
      accountType: 'company',
      department: 'Ops',
      companyId: companyA,
      roleIds: ['employee'],
      assignedProjectIds: [],
      avatarInitials: 'IN',
      status: 'invited',
      emailVerified: false,
    });
    const userInsert = captured.find((q) => q.text.includes('INSERT INTO users'));
    assert.ok(userInsert);
    assert.equal(/RETURNING/i.test(userInsert.text), false, 'users.create must not use RETURNING');

    // Audit insert: audit.record uses client UUID and NO RETURNING
    const auditRepo = createAuditRepository(mockDb);
    const audit = await auditRepo.record({
      companyId: null,
      actorUserId: null,
      actorEmail: 'lead@test.local',
      actorRoleSnapshot: 'public',
      module: 'leads',
      action: 'DEMO_REQUEST_SUBMITTED',
      targetType: 'lead',
      targetId: lead.id,
      severity: 'info',
    });
    const auditInsert = captured.find((q) => q.text.includes('INSERT INTO audit_logs'));
    assert.ok(audit.id && auditInsert);
    assert.equal(/RETURNING/i.test(auditInsert.text), false, 'audit.record must not use RETURNING');

    // Custom role update syncs custom_role_permissions
    const rolesRepo = createRoleRepository(mockDb);
    await rolesRepo.updateCustom(companyA, 'custom_role_1', {
      name: 'Senior Estimator',
      permissions: ['qs.view', 'qs.valuations'],
    });
    assert.ok(captured.some((q) => q.text.includes('DELETE FROM custom_role_permissions')));
    assert.ok(captured.some((q) => q.text.includes('INSERT INTO custom_role_permissions')));
  });
});

describe('RLS Security — HTTP Auth, JWT Expiry, Spoofing & Multi-Role Isolation', () => {
  let srv: { baseUrl: string; close: () => Promise<void> };
  let store: ReturnType<typeof createInMemoryTestAdapter>['store'];

  before(async () => {
    const testEnv = createInMemoryTestAdapter();
    store = testEnv.store;
    registerDatabaseAdapter(testEnv.adapter);

    srv = await startTestServer((app) => {
      app.get('/api/v1/_sec/ctx', authenticate, requireCompanyTenant, (_req, res) => {
        sendSuccess(res, { ctx: getCurrentDbContext() }, 'Context snapshot');
      });
      app.get('/api/v1/_sec/user-ctx', authenticate, (_req, res) => {
        sendSuccess(res, { ctx: getCurrentDbContext() }, 'User context snapshot');
      });
      app.get(
        '/api/v1/_sec/custom-perm',
        authenticate,
        requireCompanyTenant,
        requireAnyPermission('qs.valuations'),
        (_req, res) => sendSuccess(res, { allowed: true }, 'Custom role permission granted')
      );
    });
  });

  after(async () => {
    resetDatabaseAdapter();
    await srv.close();
  });

  it('rejects missing/malformed tokens, expired JWTs, invalid claims, and future iat', () => {
    const now = Math.floor(Date.now() / 1000);

    // Expired JWT
    const expired = signCustomJwt({
      sub: newUuid(),
      sid: newUuid(),
      cid: newUuid(),
      typ: 'company',
      roles: ['ceo'],
      iss: envConfig.jwtIssuer,
      aud: envConfig.jwtAudience,
      iat: now - 1200,
      exp: now - 60,
      jti: newUuid(),
    });
    assert.throws(
      () => verifyAccessToken(expired),
      (err: unknown) => (err as { code?: string }).code === 'TOKEN_EXPIRED'
    );

    // Future iat
    const futureIat = signCustomJwt({
      sub: newUuid(),
      sid: newUuid(),
      cid: newUuid(),
      typ: 'company',
      roles: ['ceo'],
      iss: envConfig.jwtIssuer,
      aud: envConfig.jwtAudience,
      iat: now + 3600,
      exp: now + 7200,
      jti: newUuid(),
    });
    assert.throws(
      () => verifyAccessToken(futureIat),
      (err: unknown) => (err as { code?: string }).code === 'TOKEN_INVALID'
    );

    // Invalid accountType
    const badTyp = signCustomJwt({
      sub: newUuid(),
      sid: newUuid(),
      cid: null,
      typ: 'superadmin',
      roles: ['ceo'],
      iss: envConfig.jwtIssuer,
      aud: envConfig.jwtAudience,
      iat: now,
      exp: now + 300,
      jti: newUuid(),
    });
    assert.throws(
      () => verifyAccessToken(badTyp),
      (err: unknown) => (err as { code?: string }).code === 'TOKEN_INVALID'
    );
  });

  it('rejects unauthenticated requests, invited users, and mismatched cid JWT claims', async () => {
    const repos = (await import('../server/repositories/registry')).getRepositories();
    const companyA = await repos.companies.create({ name: 'Alpha Construction' });
    const companyB = await repos.companies.create({ name: 'Beta Construction' });

    // Missing Bearer token
    const noAuth = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`);
    assert.equal(noAuth.status, 401);

    // Invited user cannot use an issued token before activation
    const invited = await repos.users.create({
      name: 'Pending User',
      email: 'pending@alpha.test',
      phone: '',
      passwordHash: await hashPassword('CxInvited!9012'),
      title: 'Engineer',
      accountType: 'company',
      department: 'Ops',
      companyId: companyA.id,
      roleIds: ['employee'],
      assignedProjectIds: [],
      avatarInitials: 'PU',
      status: 'invited',
      emailVerified: false,
    });
    const invitedSession = await repos.sessions.create({
      id: newUuid(),
      userId: invited.id,
      companyId: companyA.id,
      refreshTokenHash: crypto.randomBytes(32).toString('hex'),
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: 'test',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const invitedToken = signAccessToken({
      userId: invited.id,
      sessionId: invitedSession.id,
      companyId: companyA.id,
      accountType: 'company',
      roleIds: ['employee'],
    }).token;
    const invitedRes = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`, {
      headers: { Authorization: `Bearer ${invitedToken}` },
    });
    assert.equal(invitedRes.status, 401);

    // Active user with tampered/stale company cid claim rejected with 401
    const activeUser = await repos.users.create({
      name: 'Alice Alpha',
      email: 'alice@alpha.test',
      phone: '',
      passwordHash: await hashPassword('CxAlice!9012'),
      title: 'Lead',
      accountType: 'company',
      department: 'Ops',
      companyId: companyA.id,
      roleIds: ['project_manager'],
      assignedProjectIds: [],
      avatarInitials: 'AA',
      status: 'active',
      emailVerified: true,
    });
    const activeSession = await repos.sessions.create({
      id: newUuid(),
      userId: activeUser.id,
      companyId: companyA.id,
      refreshTokenHash: crypto.randomBytes(32).toString('hex'),
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: 'test',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const wrongCidToken = signAccessToken({
      userId: activeUser.id,
      sessionId: activeSession.id,
      companyId: companyB.id, // mismatched!
      accountType: 'company',
      roleIds: ['project_manager'],
    }).token;
    const mismatchRes = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`, {
      headers: { Authorization: `Bearer ${wrongCidToken}` },
    });
    assert.equal(mismatchRes.status, 401);

    // Valid token propagates verified tenant context and blocks spoofed headers
    const validToken = signAccessToken({
      userId: activeUser.id,
      sessionId: activeSession.id,
      companyId: companyA.id,
      accountType: 'company',
      roleIds: ['project_manager'],
    }).token;

    const okRes = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { data: { ctx: { mode: string; companyId: string; userId: string } } };
    assert.equal(okBody.data.ctx.mode, 'tenant');
    assert.equal(okBody.data.ctx.companyId, companyA.id.toLowerCase());
    assert.equal(okBody.data.ctx.userId, activeUser.id.toLowerCase());

    const spoofCases: Array<Record<string, string>> = [
      { 'x-company-id': companyB.id },
      { 'x-tenant-id': companyB.id },
      { 'x-workspace-id': newUuid() },
    ];
    for (const spoofHeaders of spoofCases) {
      const spoofRes = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`, {
        headers: { Authorization: `Bearer ${validToken}`, ...spoofHeaders },
      });
      assert.equal(spoofRes.status, 403, `Header ${Object.keys(spoofHeaders)[0]} must be blocked`);
    }
  });

  it('preserves custom company roles, private engineer user-mode isolation, and blocks uninvited supplier quotes', async () => {
    const repos = (await import('../server/repositories/registry')).getRepositories();
    const companyA = await repos.companies.create({ name: 'CustomRole Co' });
    const companyB = await repos.companies.create({ name: 'Other Co' });

    const customRole = await repos.roles.createCustom(companyA.id, {
      name: 'Chief Estimator',
      description: 'Approves QS items',
      projectScope: 'all',
      modules: ['overview', 'qs'],
      permissions: ['overview.view', 'qs.view', 'qs.valuations'],
    });

    const userCustom = await repos.users.create({
      name: 'Custom User',
      email: 'custom@customrole.test',
      phone: '',
      passwordHash: await hashPassword('CxCustom!9012'),
      title: 'Chief Estimator',
      accountType: 'company',
      department: 'QS',
      companyId: companyA.id,
      roleIds: [customRole.id],
      assignedProjectIds: [],
      avatarInitials: 'CU',
      status: 'active',
      emailVerified: true,
    });
    const customSession = await repos.sessions.create({
      id: newUuid(),
      userId: userCustom.id,
      companyId: companyA.id,
      refreshTokenHash: crypto.randomBytes(32).toString('hex'),
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: 'test',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const customToken = signAccessToken({
      userId: userCustom.id,
      sessionId: customSession.id,
      companyId: companyA.id,
      accountType: 'company',
      roleIds: [customRole.id],
    }).token;
    const customRes = await fetch(`${srv.baseUrl}/api/v1/_sec/custom-perm`, {
      headers: { Authorization: `Bearer ${customToken}` },
    });
    assert.equal(customRes.status, 200);

    // Private engineer runs strictly in 'user' mode with companyId: null
    const eng = await repos.users.create({
      name: 'Solo Engineer',
      email: 'solo@engineer.test',
      phone: '',
      passwordHash: await hashPassword('CxSoloEng!9012'),
      title: 'PE',
      accountType: 'professional',
      department: 'Independent',
      companyId: null,
      roleIds: ['private_engineer'],
      assignedProjectIds: [],
      avatarInitials: 'SE',
      status: 'active',
      emailVerified: true,
    });
    const engSession = await repos.sessions.create({
      id: newUuid(),
      userId: eng.id,
      companyId: null,
      refreshTokenHash: crypto.randomBytes(32).toString('hex'),
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: 'test',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const engToken = signAccessToken({
      userId: eng.id,
      sessionId: engSession.id,
      companyId: null,
      accountType: 'professional',
      roleIds: ['private_engineer'],
    }).token;
    const engCtxRes = await fetch(`${srv.baseUrl}/api/v1/_sec/user-ctx`, {
      headers: { Authorization: `Bearer ${engToken}` },
    });
    assert.equal(engCtxRes.status, 200);
    const engCtx = (await engCtxRes.json()) as { data: { ctx: { mode: string; companyId: null } } };
    assert.equal(engCtx.data.ctx.mode, 'user');
    assert.equal(engCtx.data.ctx.companyId, null);

    // Private engineer denied company tenant endpoint
    const engDeniedTenant = await fetch(`${srv.baseUrl}/api/v1/_sec/ctx`, {
      headers: { Authorization: `Bearer ${engToken}` },
    });
    assert.equal(engDeniedTenant.status, 403);

    // Supplier cannot submit quotation to an uninvited company
    const supUser = await repos.users.create({
      name: 'Ext Supplier',
      email: 'ext@supplier.test',
      phone: '',
      passwordHash: await hashPassword('CxSupply!9012'),
      title: 'Rep',
      accountType: 'supplier',
      department: 'Supplier',
      companyId: null,
      roleIds: ['supplier'],
      assignedProjectIds: [],
      avatarInitials: 'ES',
      status: 'active',
      emailVerified: true,
    });
    const supProfile = await repos.procurement.createSupplier(supUser.id, {
      businessName: 'Ext Supply Ltd',
      registrationNumber: 'REG-1',
      location: 'Kigali',
      contactName: 'Ext Supplier',
      email: 'ext@supplier.test',
      phone: '',
      categories: ['Cement'],
      deliveryCapability: 'Local',
      verificationStatus: 'documents_submitted',
      products: [],
      documents: [],
    });
    const supSession = await repos.sessions.create({
      id: newUuid(),
      userId: supUser.id,
      companyId: null,
      refreshTokenHash: crypto.randomBytes(32).toString('hex'),
      tokenFamilyId: newUuid(),
      previousTokenHash: null,
      device: 'test',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const supToken = signAccessToken({
      userId: supUser.id,
      sessionId: supSession.id,
      companyId: null,
      accountType: 'supplier',
      roleIds: ['supplier'],
    }).token;

    const uninvitedRes = await fetch(`${srv.baseUrl}/api/v1/suppliers/quotations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${supToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: companyB.id,
        requestId: 'req-uninvited',
        materialName: 'Cement 42.5',
        quantity: 100,
        unit: 'bag',
        unitPrice: 12,
      }),
    });
    assert.equal(uninvitedRes.status, 403);

    // Invited supplier succeeds against companyA open RFQ and supplier identity is pinned to ownSupplier
    const rfq = await repos.procurement.createRfq(companyA.id, {
      rfqNumber: 'RFQ-100',
      requestId: 'req-invited-1',
      materialName: 'Cement 42.5',
      specification: 'OPC',
      quantity: 100,
      unit: 'bag',
      dueDate: '2027-06-01',
      supplierIds: [supProfile.id],
      status: 'open',
      createdBy: 'Buyer',
    });
    const invitedQuoteRes = await fetch(`${srv.baseUrl}/api/v1/suppliers/quotations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${supToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: companyA.id,
        requestId: rfq.requestId,
        supplierId: 'spoofed-supplier-id',
        supplierName: 'Spoofed Name',
        materialName: 'Cement 42.5',
        quantity: 100,
        unit: 'bag',
        unitPrice: 12,
        deliveryCost: 50,
      }),
    });
    assert.equal(invitedQuoteRes.status, 201);
    const quoteBody = (await invitedQuoteRes.json()) as {
      data: { supplierId: string; supplierName: string; totalPrice: number };
    };
    assert.equal(quoteBody.data.supplierId, supProfile.id);
    assert.equal(quoteBody.data.supplierName, 'Ext Supply Ltd');
    assert.equal(quoteBody.data.totalPrice, 1250);
    assert.ok(store.quotations.size >= 1);
  });
});

describe('RLS Security — Password Policy & Compromised-Password Protection', () => {
  it('blocks common/breached passwords and allows strong unique passwords', async () => {
    for (const weak of ['Password123', 'password1234', 'Admin12345', 'Qwerty12345', 'Construxa2026', 'short1A']) {
      assert.equal(strongPasswordSchema.safeParse(weak).success, false, `Expected ${weak} to be rejected`);
    }
    assert.equal(isLocallyCompromisedPassword('Alice99!Strong', { email: 'alice@example.com' }), true);
    assert.equal(strongPasswordSchema.safeParse('KigaliBuild!8492').success, true);

    // Optional HIBP k-anonymity check sends only first 5 SHA-1 hex chars
    const originalEnv = process.env.HIBP_PASSWORD_CHECK_ENABLED;
    const originalFetch = globalThis.fetch;
    let seenUrl = '';
    const candidate = 'UniqueTestPass!7741';
    const sha1 = crypto.createHash('sha1').update(candidate, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    try {
      process.env.HIBP_PASSWORD_CHECK_ENABLED = 'true';
      globalThis.fetch = (async (input: string | URL | Request) => {
        seenUrl = String(input);
        return new Response(`${suffix}:42\r\n`, { status: 200 });
      }) as typeof fetch;

      const res = await checkCompromisedPassword(candidate);
      assert.equal(res.compromised, true);
      assert.equal(res.source, 'hibp');
      assert.equal(res.count, 42);
      assert.equal(seenUrl, `https://api.pwnedpasswords.com/range/${prefix}`);
    } finally {
      process.env.HIBP_PASSWORD_CHECK_ENABLED = originalEnv;
      globalThis.fetch = originalFetch;
    }
  });
});

describe('RLS Security — Supabase Blueprint SQL Verification', () => {
  it('enables and forces RLS on all 33 Migration 001 tables with zero permissive USING (true) policies', async () => {
    const mig001 = await fs.readFile(path.resolve(process.cwd(), 'server/migrations/001_identity_companies_rbac.sql'), 'utf8');
    const blueprint = await fs.readFile(path.resolve(process.cwd(), 'docs/SUPABASE_RLS_BLUEPRINT.sql'), 'utf8');

    const tables: string[] = [];
    const tableRe = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-z_][a-z0-9_]*)/gi;
    let match: RegExpExecArray | null;
    while ((match = tableRe.exec(mig001)) !== null) {
      tables.push(match[1].toLowerCase());
    }
    assert.equal(tables.length, 33, 'Expected exactly 33 tables in Migration 001');

    for (const t of tables) {
      assert.ok(
        blueprint.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`),
        `Missing ENABLE RLS for table ${t}`
      );
      assert.ok(
        blueprint.includes(`ALTER TABLE public.${t} FORCE ROW LEVEL SECURITY;`),
        `Missing FORCE RLS for table ${t}`
      );
    }

    // Strip SQL line/block comments before asserting zero permissive policies & strict hardening
    const sqlWithoutComments = blueprint
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--.*$/gm, '');
    assert.equal(/USING\s*\(\s*true\s*\)/i.test(sqlWithoutComments), false, 'Blueprint must not contain USING (true)');
    assert.equal(/WITH\s+CHECK\s*\(\s*true\s*\)/i.test(sqlWithoutComments), false, 'Blueprint must not contain WITH CHECK (true)');
    assert.equal(/auth\.uid\s*\(/i.test(sqlWithoutComments), false, 'Blueprint must not rely on Supabase Auth auth.uid()');
    assert.equal(/employees\.manage/i.test(sqlWithoutComments), false, 'Blueprint must use real workforce.manage permission key');
    assert.ok(
      /REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC/i.test(sqlWithoutComments),
      'Blueprint must revoke EXECUTE on app functions from PUBLIC'
    );
    assert.ok(
      /REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE public\.leads FROM construxa_app/i.test(sqlWithoutComments),
      'leads must be strictly INSERT-only for construxa_app'
    );
    assert.equal(
      /GRANT SELECT ON TABLE\s+(public\.)?leads/i.test(sqlWithoutComments),
      false,
      'Blueprint must not grant SELECT on leads to runtime role'
    );
    assert.ok(
      /REVOKE ALL ON TABLE public\.schema_migrations FROM construxa_app/i.test(sqlWithoutComments),
      'schema_migrations must have zero runtime grants'
    );
    assert.ok(
      /ALTER FUNCTION public\.set_updated_at\(\) SET search_path = pg_catalog/i.test(sqlWithoutComments) &&
        /ALTER FUNCTION public\.prevent_row_mutation\(\) SET search_path = pg_catalog/i.test(sqlWithoutComments),
      'Existing trigger functions must pin search_path'
    );
    assert.ok(
      /SECURITY ASSERTION FAILED: Executing role/i.test(sqlWithoutComments),
      'Blueprint must assert SECURITY DEFINER owner can bypass FORCE RLS'
    );
    assert.ok(
      /try_parse_uuid/i.test(sqlWithoutComments),
      'Blueprint must safely parse UUID GUCs without throwing 22P02'
    );
    assert.ok(
      /trg_users_guard_update/i.test(sqlWithoutComments) && /trg_user_credentials_guard_update/i.test(sqlWithoutComments),
      'Blueprint must guard privileged columns on users and user_credentials'
    );
  });
});
