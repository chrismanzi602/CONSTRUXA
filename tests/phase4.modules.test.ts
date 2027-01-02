import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app';
import { resetAiProvider, setAiProvider, type AiProvider } from '../server/modules/ai/ai.provider';
import { registerDatabaseAdapter, resetDatabaseAdapter } from '../server/repositories/registry';
import { createInMemoryTestAdapter } from './helpers/inMemoryRepositories';

function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp();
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

describe('Phase 4 — Unconfigured Database Fails Closed Across Business Modules', () => {
  let srv: { baseUrl: string; close: () => Promise<void> };

  before(async () => {
    resetDatabaseAdapter();
    srv = await startTestServer();
  });

  after(async () => {
    await srv.close();
  });

  it('POST /api/v1/leads/demo-request returns 503 DATABASE_NOT_CONNECTED', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/leads/demo-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Jane Doe', email: 'jane@acme.test', company: 'Acme Builders' }),
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'DATABASE_NOT_CONNECTED');
  });

  it('POST /api/v1/onboarding/company returns 503 DATABASE_NOT_CONNECTED', async () => {
    const res = await fetch(`${srv.baseUrl}/api/v1/onboarding/company`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Test Build Co',
        name: 'Alice CEO',
        email: 'alice@testbuild.test',
        password: 'StrongPassword123',
      }),
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'DATABASE_NOT_CONNECTED');
  });
});

describe('Phase 4 — End-to-End Business Modules (Test Adapter)', () => {
  let srv: { baseUrl: string; close: () => Promise<void> };
  let store: ReturnType<typeof createInMemoryTestAdapter>['store'];
  let ceoToken = '';
  let companyId = '';
  let projectId = '';

  before(async () => {
    const env = createInMemoryTestAdapter();
    store = env.store;
    registerDatabaseAdapter(env.adapter);
    srv = await startTestServer();
  });

  after(async () => {
    resetAiProvider();
    resetDatabaseAdapter();
    await srv.close();
  });

  it('handles public lead submission and atomic company onboarding', async () => {
    const leadRes = await fetch(`${srv.baseUrl}/api/v1/leads/demo-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Mark Buyer', email: 'mark@buyer.test', company: 'Buyer Corp' }),
    });
    assert.equal(leadRes.status, 201);
    assert.equal(store.leads.length, 1);

    const onboardRes = await fetch(`${srv.baseUrl}/api/v1/onboarding/company`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Apex Construct Ltd',
        location: 'London',
        country: 'UK',
        currency: 'GBP',
        name: 'Sarah Executive',
        email: 'sarah@apex.test',
        phone: '+44123456789',
        password: 'ApexPassword123',
      }),
    });
    assert.equal(onboardRes.status, 201);
    const onboardBody = (await onboardRes.json()) as {
      data: { accessToken: string; company: { id: string; currency: string }; user: { roleIds: string[] } };
    };
    ceoToken = onboardBody.data.accessToken;
    companyId = onboardBody.data.company.id;
    assert.equal(onboardBody.data.company.currency, 'GBP');
    assert.deepEqual(onboardBody.data.user.roleIds, ['ceo']);
  });

  it('blocks privilege escalation, creates valid custom role, blocks built-in role deletion, and supports project CRUD + /compare ordering', async () => {
    const headers = { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' };

    // Built-in role cannot be deleted
    const delBuiltIn = await fetch(`${srv.baseUrl}/api/v1/roles/ceo`, { method: 'DELETE', headers });
    assert.equal(delBuiltIn.status, 403);

    // Anti-escalation: CEO cannot grant site_reports.submit which CEO does not possess
    const escalatedRole = await fetch(`${srv.baseUrl}/api/v1/roles/custom`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Escalated Inspector',
        description: 'Attempts to grant permission caller lacks',
        projectScope: 'assigned',
        modules: ['site_ops'],
        permissions: ['site_reports.view', 'site_reports.submit'],
      }),
    });
    assert.equal(escalatedRole.status, 403);

    // Valid custom role within caller's permissions succeeds
    const roleRes = await fetch(`${srv.baseUrl}/api/v1/roles/custom`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Site Observer',
        description: 'Read-only site reporting and project oversight',
        projectScope: 'assigned',
        modules: ['site_ops'],
        permissions: ['site_reports.view', 'projects.view'],
      }),
    });
    assert.equal(roleRes.status, 201);

    // Create project
    const projRes = await fetch(`${srv.baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Harbor Tower Phase 1',
        client: 'Harbor Corp',
        budget: 2500000,
        status: 'active',
      }),
    });
    assert.equal(projRes.status, 201);
    const projBody = (await projRes.json()) as { data: { id: string } };
    projectId = projBody.data.id;

    // Ensure static /compare resolves cleanly BEFORE /:id
    const compareRes = await fetch(`${srv.baseUrl}/api/v1/projects/compare`, { headers });
    assert.equal(compareRes.status, 200);
    const compareBody = (await compareRes.json()) as { data: { id: string; remainingBudget: number }[] };
    assert.equal(compareBody.data.length, 1);
    assert.equal(compareBody.data[0].remainingBudget, 2500000);
  });

  async function loginSeededRole(email: string, roleId: string): Promise<string> {
    const { hashPassword } = await import('../server/core/crypto');
    const repos = (await import('../server/repositories/registry')).getRepositories();
    await repos.users.create({
      name: `Test ${roleId}`,
      email,
      phone: '',
      passwordHash: await hashPassword('RolePass123'),
      title: roleId,
      accountType: 'company',
      department: 'Ops',
      companyId,
      roleIds: [roleId],
      assignedProjectIds: [projectId],
      avatarInitials: 'TR',
      status: 'active',
      emailVerified: true,
    });
    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'RolePass123' }),
    });
    assert.equal(loginRes.status, 200);
    return ((await loginRes.json()) as { data: { accessToken: string } }).data.accessToken;
  }

  it('enforces expense -> approval -> payment separation and required rejection comments', async () => {
    const ceoHeaders = { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' };
    const finToken = await loginSeededRole('fin@apex.test', 'finance_manager');
    const finHeaders = { Authorization: `Bearer ${finToken}`, 'Content-Type': 'application/json' };

    // CEO lacks finance.record_expense (strict separation of duties)
    const ceoSubmit = await fetch(`${srv.baseUrl}/api/v1/finance/expenses`, {
      method: 'POST',
      headers: ceoHeaders,
      body: JSON.stringify({
        projectId,
        category: 'Materials',
        description: 'Unauthorized CEO raw expense',
        amount: 45000,
      }),
    });
    assert.equal(ceoSubmit.status, 403);

    // Finance manager submits expense
    const expRes = await fetch(`${srv.baseUrl}/api/v1/finance/expenses`, {
      method: 'POST',
      headers: finHeaders,
      body: JSON.stringify({
        projectId,
        category: 'Materials',
        description: 'Reinforcement steel delivery',
        amount: 45000,
      }),
    });
    assert.equal(expRes.status, 201);
    const expBody = (await expRes.json()) as { data: { id: string; status: string; paymentRecorded: boolean } };
    assert.equal(expBody.data.status, 'submitted');
    assert.equal(expBody.data.paymentRecorded, false);

    // Paying unapproved expense MUST fail with 409 CONFLICT
    const earlyPayRes = await fetch(`${srv.baseUrl}/api/v1/finance/expenses/${expBody.data.id}/payments`, {
      method: 'POST',
      headers: ceoHeaders,
    });
    assert.equal(earlyPayRes.status, 409);

    // Fetch linked approval
    const aprRes = await fetch(`${srv.baseUrl}/api/v1/approvals`, { headers: ceoHeaders });
    assert.equal(aprRes.status, 200);
    const aprBody = (await aprRes.json()) as { data: { id: string; linkedEntityId: string }[] };
    const expenseApproval = aprBody.data.find((a) => a.linkedEntityId === expBody.data.id)!;
    assert.ok(expenseApproval);

    // Rejecting without comment fails 422
    const badReject = await fetch(`${srv.baseUrl}/api/v1/approvals/${expenseApproval.id}/decision`, {
      method: 'POST',
      headers: ceoHeaders,
      body: JSON.stringify({ decision: 'rejected', comment: '' }),
    });
    assert.equal(badReject.status, 422);

    // Approving transitions expense to approved atomically
    const approveRes = await fetch(`${srv.baseUrl}/api/v1/approvals/${expenseApproval.id}/decision`, {
      method: 'POST',
      headers: ceoHeaders,
      body: JSON.stringify({ decision: 'approved', comment: 'Budget verified.' }),
    });
    assert.equal(approveRes.status, 200);

    // Payment now succeeds and updates project.spent
    const payRes = await fetch(`${srv.baseUrl}/api/v1/finance/expenses/${expBody.data.id}/payments`, {
      method: 'POST',
      headers: ceoHeaders,
    });
    assert.equal(payRes.status, 200);
    const payBody = (await payRes.json()) as { data: { status: string; paymentRecorded: boolean } };
    assert.equal(payBody.data.status, 'paid');
    assert.equal(payBody.data.paymentRecorded, true);

    const updatedProj = store.projects.get(projectId);
    assert.equal(updatedProj?.spent, 45000);

    // Double-payment blocked with 409 CONFLICT
    const doublePay = await fetch(`${srv.baseUrl}/api/v1/finance/expenses/${expBody.data.id}/payments`, {
      method: 'POST',
      headers: ceoHeaders,
    });
    assert.equal(doublePay.status, 409);
  });

  it('computes procurement PO and QS BOQ/valuation totals strictly server-side', async () => {
    const procToken = await loginSeededRole('proc@apex.test', 'procurement_officer');
    const procHeaders = { Authorization: `Bearer ${procToken}`, 'Content-Type': 'application/json' };
    const qsToken = await loginSeededRole('qs@apex.test', 'quantity_surveyor');
    const qsHeaders = { Authorization: `Bearer ${qsToken}`, 'Content-Type': 'application/json' };

    const poRes = await fetch(`${srv.baseUrl}/api/v1/procurement/purchase-orders`, {
      method: 'POST',
      headers: procHeaders,
      body: JSON.stringify({
        projectId,
        supplierName: 'SteelMax Ltd',
        materialSummary: 'Rebar 16mm',
        quantity: 100,
        unit: 'tons',
        unitPrice: 800,
        deliveryCost: 500,
      }),
    });
    assert.equal(poRes.status, 201);
    const poBody = (await poRes.json()) as { data: { totalAmount: number } };
    assert.equal(poBody.data.totalAmount, 80500);

    const boqRes = await fetch(`${srv.baseUrl}/api/v1/qs/boq`, {
      method: 'POST',
      headers: qsHeaders,
      body: JSON.stringify({
        projectId,
        section: 'Substructure',
        description: 'Concrete Grade 40',
        unit: 'm3',
        plannedQty: 250,
        unitRate: 120,
      }),
    });
    assert.equal(boqRes.status, 201);
    assert.equal(((await boqRes.json()) as { data: { plannedTotal: number } }).data.plannedTotal, 30000);

    const valRes = await fetch(`${srv.baseUrl}/api/v1/qs/valuations`, {
      method: 'POST',
      headers: qsHeaders,
      body: JSON.stringify({
        projectId,
        period: 'Month 1',
        grossWorkDone: 100000,
        retentionAmount: 5000,
        previousCertified: 20000,
      }),
    });
    assert.equal(valRes.status, 201);
    assert.equal(((await valRes.json()) as { data: { netCertified: number } }).data.netCertified, 75000);
  });

  it('rejects negative inventory issuance and emits reorder alerts', async () => {
    const headers = { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' };

    const matRes = await fetch(`${srv.baseUrl}/api/v1/inventory/materials`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Portland Cement', unit: 'bags', availableQty: 50, reorderLevel: 20 }),
    });
    assert.equal(matRes.status, 201);
    const matId = ((await matRes.json()) as { data: { id: string } }).data.id;

    // Over-issuing must fail 409 and NOT alter stock
    const overIssue = await fetch(`${srv.baseUrl}/api/v1/inventory/movements`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ materialId: matId, type: 'issuance', quantity: 100 }),
    });
    assert.equal(overIssue.status, 409);
    assert.equal(store.materials.get(matId)?.availableQty, 50);

    // Issuing down to reorder level succeeds and emits reorder notification
    const issueRes = await fetch(`${srv.baseUrl}/api/v1/inventory/movements`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ materialId: matId, type: 'issuance', quantity: 35 }),
    });
    assert.equal(issueRes.status, 201);
    assert.equal(store.materials.get(matId)?.availableQty, 15);

    const notifRes = await fetch(`${srv.baseUrl}/api/v1/notifications`, { headers });
    const notifBody = (await notifRes.json()) as { data: { title: string }[] };
    assert.ok(notifBody.data.some((n) => n.title.includes('Reorder Alert')));
  });

  it('rejects document storage-key path traversal and returns honest billing pending status', async () => {
    const headers = { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' };

    const badDoc = await fetch(`${srv.baseUrl}/api/v1/documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Evil Doc', category: 'Contracts', storageKey: '../../etc/passwd' }),
    });
    assert.equal(badDoc.status, 422);

    const billRes = await fetch(`${srv.baseUrl}/api/v1/billing/change-request`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ planId: 'enterprise', planName: 'Enterprise', billingCycle: 'annual' }),
    });
    assert.equal(billRes.status, 202);
    assert.equal(((await billRes.json()) as { data: { status: string } }).data.status, 'pending_backend_billing');
  });

  it('keeps AI provider honest when unconfigured and enforces approval-gated proposed actions', async () => {
    const headers = { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' };

    // Unconfigured provider fails honestly with 503
    setAiProvider({
      name: 'unconfigured-test',
      model: 'stub',
      isConfigured: false,
      getHealth: () => ({ provider: 'unconfigured-test', model: 'stub', configured: false, status: 'unconfigured' }),
      answerQuery: async () => {
        throw new Error('Should not run');
      },
      proposeRole: async () => {
        throw new Error('Should not run');
      },
      analyzeDocument: async () => {
        throw new Error('Should not run');
      },
    } satisfies AiProvider);

    const unconfRes = await fetch(`${srv.baseUrl}/api/v1/ai/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: 'Summarize Harbor Tower risks' }),
    });
    assert.equal(unconfRes.status, 503);

    // Configured fake provider strictly for testing route wiring & human approval gate
    setAiProvider({
      name: 'test-stub',
      model: 'stub-v1',
      isConfigured: true,
      getHealth: () => ({ provider: 'test-stub', model: 'stub-v1', configured: true, status: 'ready' }),
      answerQuery: async () => ({
        content: 'Harbor Tower currently has 1 paid expense totaling 45000.',
        findings: ['Spent: 45000 out of 2500000'],
        claims: [{ label: 'Spent: 45000', kind: 'verified' }],
        proposedAction: {
          title: 'Schedule steel audit',
          actionType: 'create_task',
          reason: 'Verify delivery quantities.',
          affectedProject: 'Harbor Tower Phase 1',
          relevantData: 'PO total 80500',
          expectedConsequence: 'Creates a review task upon approval.',
        },
      }),
      proposeRole: async () => ({
        roleName: 'Cost Controller',
        modules: ['finance'],
        permissions: ['finance.view'],
        rationale: 'Read-only finance monitoring.',
      }),
      analyzeDocument: async () => ({
        documentType: 'general',
        summary: 'Stub summary.',
        extractedDates: [],
        extractedQuantities: [],
        extractedPrices: [],
        keyEntities: [],
        inconsistencies: [],
        missingInformation: [],
        claims: [],
        sourceReferences: [],
        promptInjectionFlagged: false,
        requiresProfessionalVerification: false,
      }),
    });

    const queryRes = await fetch(`${srv.baseUrl}/api/v1/ai/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: 'Summarize Harbor Tower spend', projectId }),
    });
    assert.equal(queryRes.status, 200);
    const queryBody = (await queryRes.json()) as { data: { id: string; proposedAction: { status: string } } };
    assert.equal(queryBody.data.proposedAction.status, 'pending_review');

    const approveRes = await fetch(`${srv.baseUrl}/api/v1/ai/actions/${queryBody.data.id}/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'approved_queued' }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal(
      ((await approveRes.json()) as { data: { proposedAction: { status: string } } }).data.proposedAction.status,
      'approved_queued'
    );
  });

  it('serves permission-scoped workspace bootstrap snapshot and isolates supplier portal', async () => {
    const ceoHeaders = { Authorization: `Bearer ${ceoToken}` };
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/workspace/bootstrap`, { headers: ceoHeaders });
    assert.equal(bootRes.status, 200);
    const bootBody = (await bootRes.json()) as { data: { company: { id: string }; projects: unknown[]; auditLogs: unknown[] } };
    assert.equal(bootBody.data.company.id, companyId);
    assert.ok(bootBody.data.projects.length >= 1);
    assert.ok(bootBody.data.auditLogs.length >= 1);

    // Register supplier and confirm company endpoints return 403
    const supRes = await fetch(`${srv.baseUrl}/api/v1/onboarding/supplier`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'BuildSupply Co',
        categories: ['Cement'],
        name: 'Tom Supplier',
        email: 'tom@buildsupply.test',
        password: 'SupplierPassword123',
      }),
    });
    assert.equal(supRes.status, 201);
    const supToken = ((await supRes.json()) as { data: { accessToken: string } }).data.accessToken;

    const deniedFinance = await fetch(`${srv.baseUrl}/api/v1/finance/overview`, {
      headers: { Authorization: `Bearer ${supToken}` },
    });
    assert.equal(deniedFinance.status, 403);

    const ownRfqs = await fetch(`${srv.baseUrl}/api/v1/suppliers/me/rfqs`, {
      headers: { Authorization: `Bearer ${supToken}` },
    });
    assert.equal(ownRfqs.status, 200);
  });
});
