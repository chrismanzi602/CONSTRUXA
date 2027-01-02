import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app';
import { hashPassword, hashToken, verifyPassword } from '../server/core/crypto';
import { sendSuccess } from '../server/core/response';
import { signAccessToken, verifyAccessToken } from '../server/core/tokens';
import { authenticate } from '../server/middleware/authenticate';
import { requireAnyPermission } from '../server/middleware/authorize';
import { requireCompanyTenant, requireProjectAccess } from '../server/middleware/tenantScope';
import { registerDatabaseAdapter, resetDatabaseAdapter } from '../server/repositories/registry';
import { createInMemoryTestAdapter } from './helpers/inMemoryRepositories';

function startTestServer(extraMount?: (app: ReturnType<typeof createApiApp>) => void): Promise<{ baseUrl: string; close: () => Promise<void> }> {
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

function extractCookiePair(setCookieHeaders: string[], name: string): string | null {
  for (const header of setCookieHeaders) {
    if (header.startsWith(`${name}=`)) {
      return header.split(';')[0];
    }
  }
  return null;
}

describe('Phase 3 — Core Crypto & JWT Verification', () => {
  it('hashes passwords with scrypt and verifies timing-safely', async () => {
    const hash1 = await hashPassword('StrongPass123');
    const hash2 = await hashPassword('StrongPass123');
    assert.ok(hash1.startsWith('scrypt$'));
    assert.notEqual(hash1, hash2, 'Per-user random salt must yield distinct hashes');
    assert.equal(await verifyPassword('StrongPass123', hash1), true);
    assert.equal(await verifyPassword('WrongPass123', hash1), false);
  });

  it('signs HS256 JWT and rejects tampered tokens', () => {
    const signed = signAccessToken({
      userId: 'u-1',
      sessionId: 's-1',
      companyId: 'c-1',
      accountType: 'company',
      roleIds: ['project_manager'],
    });
    const payload = verifyAccessToken(signed.token);
    assert.equal(payload.sub, 'u-1');
    assert.equal(payload.cid, 'c-1');

    const parts = signed.token.split('.');
    parts[1] = Buffer.from(JSON.stringify({ ...payload, roles: ['ceo'] })).toString('base64url');
    assert.throws(() => verifyAccessToken(parts.join('.')));
  });
});

describe('Phase 3 — Unconfigured Database Fails Closed', () => {
  let srv: { baseUrl: string; close: () => Promise<void> };

  before(async () => {
    resetDatabaseAdapter();
    srv = await startTestServer();
  });

  after(async () => {
    await srv.close();
  });

  it('GET /api/v1/health honestly reports database disconnected', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { success: boolean; data: { database: { connected: boolean } } };
    assert.equal(body.success, true);
    assert.equal(body.data.database.connected, false);
  });

  it('POST /api/v1/auth/login returns 503 DATABASE_NOT_CONNECTED when no DB adapter is wired', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123' }),
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'DATABASE_NOT_CONNECTED');
  });

  it('Unknown /api/v1 route returns canonical 404 envelope', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/non-existent-route`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
  });
});

describe('Phase 3 — Auth, Refresh Rotation, Multi-Role RBAC & Tenant Isolation (Test Adapter)', () => {
  let srv: { baseUrl: string; close: () => Promise<void> };
  let store: ReturnType<typeof createInMemoryTestAdapter>['store'];

  before(async () => {
    const testEnv = createInMemoryTestAdapter();
    store = testEnv.store;
    registerDatabaseAdapter(testEnv.adapter);

    // Mount lightweight test-only routes to verify tenant/project/permission guards
    srv = await startTestServer((app) => {
      app.get(
        '/api/v1/_test/finance-check',
        authenticate,
        requireCompanyTenant,
        requireAnyPermission('finance.approve'),
        (_req, res) => sendSuccess(res, { allowed: true }, 'Finance access granted')
      );
      app.get(
        '/api/v1/_test/companies/:companyId/projects/:projectId',
        authenticate,
        requireCompanyTenant,
        requireProjectAccess('projectId'),
        (_req, res) => sendSuccess(res, { allowed: true }, 'Project access granted')
      );
    });
  });

  after(async () => {
    resetDatabaseAdapter();
    await srv.close();
  });

  it('registers standalone user, sets HttpOnly refresh cookie, validates /me, rotates refresh token, and blocks token reuse', async () => {
    const regRes = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Engineer',
        email: 'eng.phase3@example.com',
        phone: '+15550001111',
        password: 'CxPhase3!8492',
        accountType: 'professional',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookies1 = regRes.headers.getSetCookie();
    const rawCookieHeader = setCookies1.find((c) => c.startsWith('cx_refresh_token='));
    assert.ok(rawCookieHeader, 'Refresh cookie must be issued');
    assert.ok(rawCookieHeader.includes('HttpOnly'), 'Refresh cookie must be HttpOnly');
    assert.ok(rawCookieHeader.includes('Path=/api/v1/auth'), 'Refresh cookie Path must be scoped');

    const regBody = (await regRes.json()) as {
      success: boolean;
      data: { accessToken: string; user: { email: string; passwordHash?: string } };
    };
    assert.equal(regBody.success, true);
    assert.equal(regBody.data.user.passwordHash, undefined, 'Never expose passwordHash');

    const cookie1 = extractCookiePair(setCookies1, 'cx_refresh_token')!;

    // Verify /me succeeds with Bearer token
    const meRes = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${regBody.data.accessToken}` },
    });
    assert.equal(meRes.status, 200);

    // Refresh without CSRF header or Origin must fail
    const csrfFailRes = await fetch(`${srv.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookie1 },
    });
    assert.equal(csrfFailRes.status, 403);
    const csrfBody = (await csrfFailRes.json()) as { error: { code: string } };
    assert.equal(csrfBody.error.code, 'CSRF_VALIDATION_FAILED');

    // Refresh with X-Requested-With rotates cookie successfully
    const refreshRes = await fetch(`${srv.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'X-Requested-With': 'CONSTRUXA-Web' },
    });
    assert.equal(refreshRes.status, 200);
    const cookie2 = extractCookiePair(refreshRes.headers.getSetCookie(), 'cx_refresh_token')!;
    assert.notEqual(cookie1, cookie2, 'Refresh token must rotate on every refresh');

    // Replaying old rotated refresh token triggers family revocation
    const reuseRes = await fetch(`${srv.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'X-Requested-With': 'CONSTRUXA-Web' },
    });
    assert.equal(reuseRes.status, 401);
    const reuseBody = (await reuseRes.json()) as { error: { code: string } };
    assert.equal(reuseBody.error.code, 'TOKEN_REUSE_DETECTED');

    // New cookie in same compromised family must now also fail
    const afterRevokeRes = await fetch(`${srv.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookie2, 'X-Requested-With': 'CONSTRUXA-Web' },
    });
    assert.equal(afterRevokeRes.status, 401);
  });

  it('rejects weak passwords with canonical 422 validation fieldErrors', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'A',
        email: 'not-an-email',
        password: 'weak',
        accountType: 'professional',
      }),
    });
    assert.equal(res.status, 422);
    const body = (await res.json()) as { success: boolean; error: { code: string; fieldErrors?: Record<string, string> } };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.ok(body.error.fieldErrors?.email);
    assert.ok(body.error.fieldErrors?.password);
  });

  it('enforces multi-role permission union, company isolation, and project membership', async () => {
    const adapter = (await import('../server/repositories/registry')).getRepositories();
    const companyA = await adapter.companies.create({ name: 'Company A' });
    const companyB = await adapter.companies.create({ name: 'Company B' });

    const projA1 = {
      id: 'proj-a1',
      companyId: companyA.id,
      code: 'PA-1',
      name: 'Alpha Site',
      client: '',
      location: '',
      classification: '',
      description: '',
      managerId: 'mgr',
      managerName: '',
      teamMemberIds: [] as string[],
      budget: 0,
      spent: 0,
      committed: 0,
      revenue: 0,
      status: 'active' as const,
      progress: 0,
      plannedProgress: 0,
      startDate: '2026-01-01',
      expectedCompletion: '2026-12-31',
      riskLevel: 'low' as const,
      milestones: [],
      materialCost: 0,
      laborCost: 0,
      equipmentCost: 0,
      subcontractorCost: 0,
      lastUpdated: '2026-01-01',
    };
    const projB1 = { ...projA1, id: 'proj-b1', companyId: companyB.id, code: 'PB-1', name: 'Beta Site' };
    store.projects.set(projA1.id, projA1);
    store.projects.set(projB1.id, projB1);

    const passwordHash = await hashPassword('MultiRole123');
    const userA = await adapter.users.create({
      name: 'Multi Role User',
      email: 'multi@companya.test',
      phone: '',
      passwordHash,
      title: 'PM & Finance Lead',
      accountType: 'company',
      department: 'Ops',
      companyId: companyA.id,
      roleIds: ['project_manager', 'finance_manager'],
      assignedProjectIds: ['proj-a1'],
      avatarInitials: 'MR',
      status: 'active',
      emailVerified: true,
    });
    projA1.teamMemberIds.push(userA.id);

    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'multi@companya.test', password: 'MultiRole123' }),
    });
    assert.equal(loginRes.status, 200);
    const { data } = (await loginRes.json()) as { data: { accessToken: string } };
    const authHeaders = { Authorization: `Bearer ${data.accessToken}` };

    // Union of permissions: finance.approve granted via finance_manager
    const finRes = await fetch(`${srv.baseUrl}/api/v1/_test/finance-check`, { headers: authHeaders });
    assert.equal(finRes.status, 200);

    // Same company & project allowed
    const ownProjRes = await fetch(
      `${srv.baseUrl}/api/v1/_test/companies/${companyA.id}/projects/${projA1.id}`,
      { headers: authHeaders }
    );
    assert.equal(ownProjRes.status, 200);

    // Cross-company IDOR attempt blocked with 403 FORBIDDEN
    const crossCompanyRes = await fetch(
      `${srv.baseUrl}/api/v1/_test/companies/${companyB.id}/projects/${projB1.id}`,
      { headers: authHeaders }
    );
    assert.equal(crossCompanyRes.status, 403);

    // Cross-company project ID under own company returns 404 NOT_FOUND (not leaked)
    const leakCheckRes = await fetch(
      `${srv.baseUrl}/api/v1/_test/companies/${companyA.id}/projects/${projB1.id}`,
      { headers: authHeaders }
    );
    assert.equal(leakCheckRes.status, 404);

    // Verify stored refresh tokens are hashed, never plaintext
    for (const session of store.sessions.values()) {
      assert.equal(session.refreshTokenHash.length, 64, 'Refresh token hash must be SHA-256 hex');
      assert.notEqual(session.refreshTokenHash, hashToken('invalid'));
    }
  });

  it('revokes session when logging out with Bearer token only (no refresh cookie)', async () => {
    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'eng.phase3@example.com', password: 'CxPhase3!8492' }),
    });
    assert.equal(loginRes.status, 200);
    const { data } = (await loginRes.json()) as { data: { accessToken: string } };

    const logoutRes = await fetch(`${srv.baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.accessToken}`,
        'X-Requested-With': 'CONSTRUXA-Web',
      },
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    assert.equal(meAfterLogout.status, 401);
  });

  it('completes password reset token consumption and revokes prior sessions without account enumeration', async () => {
    const adapter = (await import('../server/repositories/registry')).getRepositories();
    const { generateOpaqueToken } = await import('../server/core/crypto');

    const unknownForgot = await fetch(`${srv.baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@nonexistent.test' }),
    });
    const knownForgot = await fetch(`${srv.baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'eng.phase3@example.com' }),
    });
    assert.equal(unknownForgot.status, 200);
    assert.equal(knownForgot.status, 200);
    assert.equal(((await unknownForgot.json()) as { message: string }).message, ((await knownForgot.json()) as { message: string }).message);

    // Issue a known reset token directly in test store to verify reset consumption
    const user = await adapter.users.findByEmail('eng.phase3@example.com');
    assert.ok(user);
    const rawResetToken = generateOpaqueToken(32);
    await adapter.actionTokens.create({
      userId: user.id,
      purpose: 'password_reset',
      tokenHash: hashToken(rawResetToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });

    const resetRes = await fetch(`${srv.baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawResetToken, password: 'NewStrongPass99' }),
    });
    assert.equal(resetRes.status, 200);

    // Reusing consumed token must fail
    const replayRes = await fetch(`${srv.baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawResetToken, password: 'AnotherPass99' }),
    });
    assert.equal(replayRes.status, 400);

    // New password works
    const relogin = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'eng.phase3@example.com', password: 'NewStrongPass99' }),
    });
    assert.equal(relogin.status, 200);
  });

  it('activates an invited employee account using a single-use activation token', async () => {
    const adapter = (await import('../server/repositories/registry')).getRepositories();
    const { generateOpaqueToken } = await import('../server/core/crypto');

    const invitedUser = await adapter.users.create({
      name: 'Invited Worker',
      email: 'invited@example.com',
      phone: '',
      passwordHash: await hashPassword('RandomTempPass123'),
      title: 'Site Engineer',
      accountType: 'company',
      department: 'Site Ops',
      companyId: 'comp-invite',
      roleIds: ['employee'],
      assignedProjectIds: [],
      avatarInitials: 'IW',
      status: 'invited',
      emailVerified: false,
    });
    const rawActivateToken = generateOpaqueToken(32);
    await adapter.actionTokens.create({
      userId: invitedUser.id,
      purpose: 'account_activate',
      tokenHash: hashToken(rawActivateToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });

    const actRes = await fetch(`${srv.baseUrl}/api/v1/auth/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawActivateToken, password: 'ActivatedPass123' }),
    });
    assert.equal(actRes.status, 200);
    const body = (await actRes.json()) as { data: { accessToken: string; user: { status: string; emailVerified: boolean } } };
    assert.ok(body.data.accessToken);
    assert.equal(body.data.user.status, 'active');
    assert.equal(body.data.user.emailVerified, true);
  });
});

