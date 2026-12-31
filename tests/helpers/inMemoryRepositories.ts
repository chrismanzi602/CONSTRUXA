/**
 * TEST-ONLY in-memory DatabaseAdapter used exclusively by automated tests under tests/.
 * NEVER import or register this file from server.ts or production code.
 */
import { newUuid } from '../../server/core/crypto';
import { getBuiltInRoles } from '../../server/core/roles';
import type {
  AuditWriteInput,
  AuthActionTokenRecord,
  AuthSessionRecord,
  BudgetRevisionRecord,
  CashFlowPoint,
  CreateUserInput,
  DatabaseAdapter,
  LeadSubmissionRecord,
  PaginationInput,
  ProjectScopeFilter,
  RepositorySet,
  RfqRecord,
  StoredDocumentRecord,
  StoredUserRecord,
  UnitOfWork,
} from '../../server/repositories/contracts';
import type {
  AiMessage,
  ApprovalItem,
  AuditLogEntry,
  BankAccountRecord,
  BoqItem,
  CompanyProfile,
  ContractRecord,
  DamagedMaterialRecord,
  EmployeeRecord,
  EngineeringEstimate,
  EngineerInvitation,
  EquipmentItem,
  ExpenseRecord,
  InvoiceRecord,
  LeaveRequest,
  MaterialItem,
  MaterialRequest,
  MeasurementRecord,
  MessageThread,
  NotificationItem,
  PayrollRecord,
  PerformanceReview,
  Project,
  PurchaseOrder,
  RateAnalysisItem,
  RecruitmentCandidate,
  RiskItem,
  RoleDefinition,
  SafetyIncident,
  SiteInstruction,
  SiteReport,
  StockMovement,
  SubscriptionState,
  SupplierProfile,
  SupplierQuotation,
  TaskItem,
  TrainingRecord,
  ValuationRecord,
  VariationOrder,
  WarehouseRecord,
} from '../../src/types/construxa';

type Scoped<T> = T & { companyId: string };

export interface InMemoryTestStore {
  users: Map<string, StoredUserRecord>;
  sessions: Map<string, AuthSessionRecord>;
  actionTokens: Map<string, AuthActionTokenRecord>;
  leads: LeadSubmissionRecord[];
  companies: Map<string, CompanyProfile>;
  subscriptions: Map<string, SubscriptionState>;
  customRoles: Map<string, Scoped<RoleDefinition>>;
  projects: Map<string, Scoped<Project>>;
  tasks: Map<string, Scoped<TaskItem>>;
  expenses: Map<string, Scoped<ExpenseRecord>>;
  invoices: Map<string, Scoped<InvoiceRecord>>;
  bankAccounts: Map<string, Scoped<BankAccountRecord>>;
  budgetRevisions: Map<string, BudgetRevisionRecord>;
  cashFlowSeries: Map<string, CashFlowPoint[]>;
  materialRequests: Map<string, Scoped<MaterialRequest>>;
  rfqs: Map<string, RfqRecord>;
  quotations: Map<string, Scoped<SupplierQuotation>>;
  purchaseOrders: Map<string, Scoped<PurchaseOrder>>;
  suppliers: Map<string, SupplierProfile & { userId: string }>;
  materials: Map<string, Scoped<MaterialItem>>;
  warehouses: Map<string, Scoped<WarehouseRecord>>;
  movements: Map<string, Scoped<StockMovement>>;
  damaged: Map<string, Scoped<DamagedMaterialRecord>>;
  employees: Map<string, Scoped<EmployeeRecord>>;
  leaveRequests: Map<string, Scoped<LeaveRequest>>;
  candidates: Map<string, Scoped<RecruitmentCandidate>>;
  performanceReviews: Map<string, Scoped<PerformanceReview>>;
  trainingRecords: Map<string, Scoped<TrainingRecord>>;
  payrollRecords: Map<string, Scoped<PayrollRecord>>;
  siteReports: Map<string, Scoped<SiteReport>>;
  safetyIncidents: Map<string, Scoped<SafetyIncident>>;
  siteInstructions: Map<string, Scoped<SiteInstruction>>;
  equipment: Map<string, Scoped<EquipmentItem>>;
  boqItems: Map<string, Scoped<BoqItem>>;
  measurements: Map<string, Scoped<MeasurementRecord>>;
  rateAnalysis: Map<string, Scoped<RateAnalysisItem>>;
  valuations: Map<string, Scoped<ValuationRecord>>;
  variations: Map<string, Scoped<VariationOrder>>;
  risks: Map<string, Scoped<RiskItem>>;
  contracts: Map<string, Scoped<ContractRecord>>;
  documents: Map<string, Scoped<StoredDocumentRecord>>;
  threads: Map<string, Scoped<MessageThread>>;
  notifications: Map<string, NotificationItem & { companyId: string | null; userId: string | null }>;
  approvals: Map<string, Scoped<ApprovalItem>>;
  aiMessages: Map<string, AiMessage & { companyId: string | null; userId: string }>;
  estimates: Map<string, EngineeringEstimate & { userId: string }>;
  invitations: Map<string, EngineerInvitation & { userId: string }>;
  auditLogs: (AuditLogEntry & { companyId: string | null })[];
}

function cloneStore(store: InMemoryTestStore): InMemoryTestStore {
  return structuredClone(store);
}

export function createInMemoryTestAdapter(): { adapter: DatabaseAdapter; store: InMemoryTestStore } {
  let store: InMemoryTestStore = {
    users: new Map(),
    sessions: new Map(),
    actionTokens: new Map(),
    leads: [],
    companies: new Map(),
    subscriptions: new Map(),
    customRoles: new Map(),
    projects: new Map(),
    tasks: new Map(),
    expenses: new Map(),
    invoices: new Map(),
    bankAccounts: new Map(),
    budgetRevisions: new Map(),
    cashFlowSeries: new Map(),
    materialRequests: new Map(),
    rfqs: new Map(),
    quotations: new Map(),
    purchaseOrders: new Map(),
    suppliers: new Map(),
    materials: new Map(),
    warehouses: new Map(),
    movements: new Map(),
    damaged: new Map(),
    employees: new Map(),
    leaveRequests: new Map(),
    candidates: new Map(),
    performanceReviews: new Map(),
    trainingRecords: new Map(),
    payrollRecords: new Map(),
    siteReports: new Map(),
    safetyIncidents: new Map(),
    siteInstructions: new Map(),
    equipment: new Map(),
    boqItems: new Map(),
    measurements: new Map(),
    rateAnalysis: new Map(),
    valuations: new Map(),
    variations: new Map(),
    risks: new Map(),
    contracts: new Map(),
    documents: new Map(),
    threads: new Map(),
    notifications: new Map(),
    approvals: new Map(),
    aiMessages: new Map(),
    estimates: new Map(),
    invitations: new Map(),
    auditLogs: [],
  };

  const paginate = <T>(items: T[], input?: PaginationInput) => {
    const page = input?.page ?? 1;
    const pageSize = input?.pageSize ?? Math.max(25, items.length);
    const start = (page - 1) * pageSize;
    return {
      items: items.slice(start, start + pageSize),
      total: items.length,
      page,
      pageSize,
    };
  };

  const inScope = (projectId: string | undefined, scope: ProjectScopeFilter) => {
    if (scope.mode === 'all') return true;
    if (!projectId) return false;
    return scope.allowedProjectIds.includes(projectId);
  };

  const stripCompany = <T extends { companyId?: string }>(item: T): Omit<T, 'companyId'> => {
    const copy = { ...item };
    delete copy.companyId;
    return copy;
  };

  const repositories: RepositorySet = {
    users: {
      findById: async (id) => store.users.get(id) ?? null,
      findByEmail: async (email) => {
        const lower = email.toLowerCase();
        for (const u of store.users.values()) {
          if (u.email.toLowerCase() === lower) return u;
        }
        return null;
      },
      listByCompany: async (companyId) =>
        Array.from(store.users.values()).filter((u) => u.companyId === companyId),
      create: async (input: CreateUserInput) => {
        const now = new Date().toISOString();
        const user: StoredUserRecord = {
          id: newUuid(),
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          passwordHash: input.passwordHash,
          title: input.title,
          accountType: input.accountType,
          roleIds: [...input.roleIds],
          department: input.department,
          assignedProjectIds: [...(input.assignedProjectIds ?? [])],
          companyId: input.companyId ?? undefined,
          avatarInitials: input.avatarInitials,
          status: input.status,
          emailVerified: input.emailVerified ?? false,
          twoFactorEnabled: false,
          createdAt: now,
          updatedAt: now,
        };
        store.users.set(user.id, user);
        return user;
      },
      updatePassword: async (userId, passwordHash) => {
        const user = store.users.get(userId);
        if (user) {
          user.passwordHash = passwordHash;
          user.updatedAt = new Date().toISOString();
        }
      },
      updateStatus: async (userId, status) => {
        const user = store.users.get(userId);
        if (!user) return null;
        user.status = status;
        user.updatedAt = new Date().toISOString();
        return user;
      },
      markEmailVerified: async (userId) => {
        const user = store.users.get(userId);
        if (user) {
          user.emailVerified = true;
          user.updatedAt = new Date().toISOString();
        }
      },
      enableTwoFactor: async (userId) => {
        const user = store.users.get(userId);
        if (user) {
          user.twoFactorEnabled = true;
          user.updatedAt = new Date().toISOString();
        }
      },
      assignRoles: async (userId, companyId, roleIds) => {
        const user = store.users.get(userId);
        if (user && (companyId === null || user.companyId === companyId)) {
          user.roleIds = [...roleIds];
          user.updatedAt = new Date().toISOString();
        }
      },
    },
    sessions: {
      create: async (session) => {
        const now = new Date().toISOString();
        const record: AuthSessionRecord = {
          ...session,
          createdAt: now,
          lastActiveAt: now,
          revokedAt: null,
          revokeReason: null,
        };
        store.sessions.set(record.id, record);
        return record;
      },
      findById: async (sessionId) => store.sessions.get(sessionId) ?? null,
      findByRefreshTokenHash: async (hash) => {
        for (const s of store.sessions.values()) {
          if (s.refreshTokenHash === hash) return s;
        }
        return null;
      },
      findByPreviousTokenHash: async (hash) => {
        for (const s of store.sessions.values()) {
          if (s.previousTokenHash === hash) return s;
        }
        return null;
      },
      rotateToken: async (sessionId, previousHash, newHash, newExpiresAt) => {
        const session = store.sessions.get(sessionId);
        if (!session) throw new Error('Session not found in test store');
        session.previousTokenHash = previousHash;
        session.refreshTokenHash = newHash;
        session.expiresAt = newExpiresAt;
        session.lastActiveAt = new Date().toISOString();
        return session;
      },
      revokeSession: async (sessionId, reason) => {
        const session = store.sessions.get(sessionId);
        if (session && !session.revokedAt) {
          session.revokedAt = new Date().toISOString();
          session.revokeReason = reason;
        }
      },
      revokeFamily: async (tokenFamilyId, reason) => {
        const now = new Date().toISOString();
        for (const s of store.sessions.values()) {
          if (s.tokenFamilyId === tokenFamilyId && !s.revokedAt) {
            s.revokedAt = now;
            s.revokeReason = reason;
          }
        }
      },
      revokeAllForUser: async (userId, reason) => {
        const now = new Date().toISOString();
        for (const s of store.sessions.values()) {
          if (s.userId === userId && !s.revokedAt) {
            s.revokedAt = now;
            s.revokeReason = reason;
          }
        }
      },
      listActiveForUser: async (userId) => {
        const now = Date.now();
        return Array.from(store.sessions.values()).filter(
          (s) => s.userId === userId && !s.revokedAt && new Date(s.expiresAt).getTime() > now
        );
      },
    },
    actionTokens: {
      create: async (input) => {
        const record: AuthActionTokenRecord = {
          ...input,
          id: newUuid(),
          consumedAt: null,
          createdAt: new Date().toISOString(),
        };
        store.actionTokens.set(record.id, record);
        return record;
      },
      findValidByHash: async (tokenHash, purpose) => {
        const now = Date.now();
        for (const t of store.actionTokens.values()) {
          if (t.tokenHash === tokenHash && t.purpose === purpose && !t.consumedAt && new Date(t.expiresAt).getTime() > now) {
            return t;
          }
        }
        return null;
      },
      markConsumed: async (id) => {
        const t = store.actionTokens.get(id);
        if (t) t.consumedAt = new Date().toISOString();
      },
    },
    leads: {
      create: async (input) => {
        const record: LeadSubmissionRecord = {
          ...input,
          id: newUuid(),
          createdAt: new Date().toISOString(),
        };
        store.leads.push(record);
        return record;
      },
    },
    companies: {
      findById: async (companyId) => store.companies.get(companyId) ?? null,
      create: async (input) => {
        const company: CompanyProfile = {
          id: newUuid(),
          name: input.name,
          registrationNumber: input.registrationNumber ?? '',
          companyType: input.companyType ?? '',
          industry: input.industry ?? '',
          location: input.location ?? '',
          country: input.country ?? '',
          email: input.email ?? '',
          phone: input.phone ?? '',
          website: input.website ?? '',
          description: input.description ?? '',
          size: input.size ?? '',
          currency: input.currency ?? 'USD',
          dateFormat: input.dateFormat ?? 'YYYY-MM-DD',
          language: input.language ?? 'English',
          fiscalYearStart: input.fiscalYearStart ?? 'January',
          logoText: input.logoText ?? 'CX',
          departments: input.departments ?? [],
          onboardingComplete: input.onboardingComplete ?? false,
          onboardingChecklist: input.onboardingChecklist ?? {
            profileComplete: false,
            departmentsSetup: false,
            employeesInvited: false,
            configComplete: false,
            firstProjectCreated: false,
          },
        };
        store.companies.set(company.id, company);
        return company;
      },
      update: async (companyId, patch) => {
        const existing = store.companies.get(companyId);
        if (!existing) return null;
        const updated = { ...existing, ...patch, id: existing.id };
        store.companies.set(companyId, updated);
        return updated;
      },
      getSubscription: async (companyId) => store.subscriptions.get(companyId) ?? null,
      saveSubscription: async (companyId, subscription) => {
        store.subscriptions.set(companyId, subscription);
        return subscription;
      },
    },
    roles: {
      listForCompany: async (companyId) => {
        const builtIns = getBuiltInRoles();
        const customs = companyId
          ? Array.from(store.customRoles.values()).filter((r) => r.companyId === companyId).map((r) => stripCompany(r) as RoleDefinition)
          : [];
        return [...builtIns, ...customs];
      },
      findById: async (companyId, roleId) => {
        const builtIn = getBuiltInRoles().find((r) => r.id === roleId);
        if (builtIn) return builtIn;
        if (!companyId) return null;
        const custom = store.customRoles.get(roleId);
        if (!custom || custom.companyId !== companyId) return null;
        return stripCompany(custom) as RoleDefinition;
      },
      findByIds: async (companyId, roleIds) => {
        const all = await repositories.roles.listForCompany(companyId);
        const set = new Set(roleIds);
        return all.filter((r) => set.has(r.id));
      },
      createCustom: async (companyId, role) => {
        const record: Scoped<RoleDefinition> = {
          id: `custom_${newUuid().slice(0, 8)}`,
          companyId,
          name: role.name,
          description: role.description,
          department: role.department,
          isCustom: true,
          projectScope: role.projectScope,
          modules: [...role.modules],
          permissions: [...role.permissions],
          createdAt: new Date().toISOString(),
        };
        store.customRoles.set(record.id, record);
        return stripCompany(record) as RoleDefinition;
      },
      updateCustom: async (companyId, roleId, patch) => {
        const existing = store.customRoles.get(roleId);
        if (!existing || existing.companyId !== companyId) return null;
        const updated: Scoped<RoleDefinition> = {
          ...existing,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.department !== undefined ? { department: patch.department } : {}),
          ...(patch.projectScope !== undefined ? { projectScope: patch.projectScope } : {}),
          ...(patch.modules !== undefined ? { modules: [...patch.modules] } : {}),
          ...(patch.permissions !== undefined ? { permissions: [...patch.permissions] } : {}),
        };
        store.customRoles.set(roleId, updated);
        return stripCompany(updated) as RoleDefinition;
      },
      deleteCustom: async (companyId, roleId) => {
        const existing = store.customRoles.get(roleId);
        if (!existing || existing.companyId !== companyId) return false;
        store.customRoles.delete(roleId);
        return true;
      },
    },
    projects: {
      list: async (companyId, scope, pagination) => {
        let items = Array.from(store.projects.values())
          .filter((p) => p.companyId === companyId)
          .filter((p) => inScope(p.id, scope));
        if (pagination.search) {
          const q = pagination.search.toLowerCase();
          items = items.filter((p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || p.client.toLowerCase().includes(q));
        }
        return paginate(items.map((p) => stripCompany(p) as Project), pagination);
      },
      findById: async (companyId, projectId) => {
        const p = store.projects.get(projectId);
        if (!p || p.companyId !== companyId) return null;
        return stripCompany(p) as Project;
      },
      isMember: async (companyId, projectId, userId) => {
        const p = store.projects.get(projectId);
        if (!p || p.companyId !== companyId) return false;
        return p.teamMemberIds.includes(userId) || p.managerId === userId;
      },
      create: async (companyId, input) => {
        const record: Scoped<Project> = {
          ...input,
          id: newUuid(),
          companyId,
          lastUpdated: new Date().toISOString(),
        };
        store.projects.set(record.id, record);
        return stripCompany(record) as Project;
      },
      update: async (companyId, projectId, patch) => {
        const existing = store.projects.get(projectId);
        if (!existing || existing.companyId !== companyId) return null;
        const updated: Scoped<Project> = { ...existing, ...patch, id: projectId, companyId, lastUpdated: new Date().toISOString() };
        store.projects.set(projectId, updated);
        return stripCompany(updated) as Project;
      },
      archive: async (companyId, projectId) => {
        const existing = store.projects.get(projectId);
        if (!existing || existing.companyId !== companyId) return null;
        const updated: Scoped<Project> = { ...existing, status: 'completed', lastUpdated: new Date().toISOString() };
        store.projects.set(projectId, updated);
        return stripCompany(updated) as Project;
      },
      addMilestone: async (companyId, projectId, milestone) => {
        const existing = store.projects.get(projectId);
        if (!existing || existing.companyId !== companyId) return null;
        existing.milestones = [...existing.milestones, { ...milestone, id: newUuid() }];
        existing.lastUpdated = new Date().toISOString();
        return stripCompany(existing) as Project;
      },
      addMember: async (companyId, projectId, userId) => {
        const existing = store.projects.get(projectId);
        if (!existing || existing.companyId !== companyId) return null;
        if (!existing.teamMemberIds.includes(userId)) existing.teamMemberIds.push(userId);
        existing.lastUpdated = new Date().toISOString();
        return stripCompany(existing) as Project;
      },
      removeMember: async (companyId, projectId, userId) => {
        const existing = store.projects.get(projectId);
        if (!existing || existing.companyId !== companyId) return null;
        existing.teamMemberIds = existing.teamMemberIds.filter((id) => id !== userId);
        existing.lastUpdated = new Date().toISOString();
        return stripCompany(existing) as Project;
      },
    },
    tasks: {
      list: async (companyId, scope, pagination) => {
        let items = Array.from(store.tasks.values())
          .filter((t) => t.companyId === companyId)
          .filter((t) => inScope(t.projectId, scope));
        if (pagination.filters?.projectId) {
          items = items.filter((t) => t.projectId === pagination.filters?.projectId);
        }
        return paginate(items.map((t) => stripCompany(t) as TaskItem), pagination);
      },
      findById: async (companyId, taskId) => {
        const t = store.tasks.get(taskId);
        if (!t || t.companyId !== companyId) return null;
        return stripCompany(t) as TaskItem;
      },
      create: async (companyId, input) => {
        const record: Scoped<TaskItem> = { ...input, id: newUuid(), comments: [], companyId };
        store.tasks.set(record.id, record);
        return stripCompany(record) as TaskItem;
      },
      updateStatus: async (companyId, taskId, status) => {
        const t = store.tasks.get(taskId);
        if (!t || t.companyId !== companyId) return null;
        t.status = status;
        if (status === 'completed') t.progress = 100;
        return stripCompany(t) as TaskItem;
      },
      addComment: async (companyId, taskId, comment) => {
        const t = store.tasks.get(taskId);
        if (!t || t.companyId !== companyId) return null;
        t.comments = [...t.comments, { ...comment, id: newUuid() }];
        return stripCompany(t) as TaskItem;
      },
    },
    finance: {
      listExpenses: async (companyId, scope, pagination) => {
        const items = Array.from(store.expenses.values())
          .filter((e) => e.companyId === companyId && inScope(e.projectId, scope))
          .map((e) => stripCompany(e) as ExpenseRecord);
        return paginate(items, pagination);
      },
      findExpenseById: async (companyId, expenseId) => {
        const e = store.expenses.get(expenseId);
        if (!e || e.companyId !== companyId) return null;
        return stripCompany(e) as ExpenseRecord;
      },
      createExpense: async (companyId, input) => {
        const record: Scoped<ExpenseRecord> = { ...input, id: newUuid(), companyId };
        store.expenses.set(record.id, record);
        return stripCompany(record) as ExpenseRecord;
      },
      updateExpenseStatus: async (companyId, expenseId, status) => {
        const e = store.expenses.get(expenseId);
        if (!e || e.companyId !== companyId) return null;
        e.status = status;
        return stripCompany(e) as ExpenseRecord;
      },
      markExpensePaid: async (companyId, expenseId) => {
        const e = store.expenses.get(expenseId);
        if (!e || e.companyId !== companyId) return null;
        e.status = 'paid';
        e.paymentRecorded = true;
        return stripCompany(e) as ExpenseRecord;
      },
      listInvoices: async (companyId, scope, pagination) => {
        const items = Array.from(store.invoices.values())
          .filter((i) => i.companyId === companyId && inScope(i.projectId, scope))
          .map((i) => stripCompany(i) as InvoiceRecord);
        return paginate(items, pagination);
      },
      createInvoice: async (companyId, input) => {
        const record: Scoped<InvoiceRecord> = { ...input, id: newUuid(), companyId };
        store.invoices.set(record.id, record);
        return stripCompany(record) as InvoiceRecord;
      },
      listBankAccounts: async (companyId) =>
        Array.from(store.bankAccounts.values()).filter((b) => b.companyId === companyId).map((b) => stripCompany(b) as BankAccountRecord),
      listBudgetRevisions: async (companyId, scope) =>
        Array.from(store.budgetRevisions.values()).filter((r) => r.companyId === companyId && inScope(r.projectId, scope)),
      createBudgetRevision: async (companyId, input) => {
        const record: BudgetRevisionRecord = { ...input, id: newUuid(), companyId, createdAt: new Date().toISOString() };
        store.budgetRevisions.set(record.id, record);
        return record;
      },
      getCashFlowSeries: async (companyId) => store.cashFlowSeries.get(companyId) ?? [],
    },
    procurement: {
      listRequests: async (companyId, scope) =>
        Array.from(store.materialRequests.values()).filter((r) => r.companyId === companyId && inScope(r.projectId, scope)).map((r) => stripCompany(r) as MaterialRequest),
      findRequestById: async (companyId, requestId) => {
        const r = store.materialRequests.get(requestId);
        if (!r || r.companyId !== companyId) return null;
        return stripCompany(r) as MaterialRequest;
      },
      createRequest: async (companyId, input) => {
        const record: Scoped<MaterialRequest> = { ...input, id: newUuid(), companyId, createdAt: new Date().toISOString() };
        store.materialRequests.set(record.id, record);
        return stripCompany(record) as MaterialRequest;
      },
      updateRequestStage: async (companyId, requestId, stage) => {
        const r = store.materialRequests.get(requestId);
        if (!r || r.companyId !== companyId) return null;
        r.stage = stage;
        return stripCompany(r) as MaterialRequest;
      },
      listRfqs: async (companyId) => Array.from(store.rfqs.values()).filter((r) => r.companyId === companyId),
      listRfqsForSupplier: async (supplierId) =>
        Array.from(store.rfqs.values()).filter((r) => r.supplierIds.includes(supplierId) || r.supplierIds.length === 0),
      createRfq: async (companyId, input) => {
        const record: RfqRecord = { ...input, id: newUuid(), companyId, createdAt: new Date().toISOString() };
        store.rfqs.set(record.id, record);
        return record;
      },
      listQuotations: async (companyId) =>
        Array.from(store.quotations.values()).filter((q) => q.companyId === companyId).map((q) => stripCompany(q) as SupplierQuotation),
      createQuotation: async (companyId, input) => {
        const record: Scoped<SupplierQuotation> = { ...input, id: newUuid(), companyId, submittedAt: new Date().toISOString() };
        store.quotations.set(record.id, record);
        return stripCompany(record) as SupplierQuotation;
      },
      listPurchaseOrders: async (companyId, scope) =>
        Array.from(store.purchaseOrders.values()).filter((p) => p.companyId === companyId && inScope(p.projectId, scope)).map((p) => stripCompany(p) as PurchaseOrder),
      findPurchaseOrderById: async (companyId, poId) => {
        const p = store.purchaseOrders.get(poId);
        if (!p || p.companyId !== companyId) return null;
        return stripCompany(p) as PurchaseOrder;
      },
      createPurchaseOrder: async (companyId, input) => {
        const record: Scoped<PurchaseOrder> = { ...input, id: newUuid(), companyId, createdAt: new Date().toISOString() };
        store.purchaseOrders.set(record.id, record);
        return stripCompany(record) as PurchaseOrder;
      },
      updatePurchaseOrderStatus: async (companyId, poId, status) => {
        const p = store.purchaseOrders.get(poId);
        if (!p || p.companyId !== companyId) return null;
        p.status = status;
        return stripCompany(p) as PurchaseOrder;
      },
      updatePurchaseOrderDelivery: async (companyId, poId, status, progress) => {
        const p = store.purchaseOrders.get(poId);
        if (!p || p.companyId !== companyId) return null;
        p.status = status;
        p.deliveryProgress = progress;
        return stripCompany(p) as PurchaseOrder;
      },
      listSuppliers: async () =>
        Array.from(store.suppliers.values()).map(({ userId: _u, ...rest }) => rest),
      findSupplierById: async (supplierId) => {
        const s = store.suppliers.get(supplierId);
        if (!s) return null;
        const { userId: _u, ...rest } = s;
        return rest;
      },
      findSupplierByUserId: async (userId) => {
        for (const s of store.suppliers.values()) {
          if (s.userId === userId) {
            const { userId: _u, ...rest } = s;
            return rest;
          }
        }
        return null;
      },
      createSupplier: async (userId, input) => {
        const record = { ...input, id: newUuid(), userId };
        store.suppliers.set(record.id, record);
        const { userId: _u, ...rest } = record;
        return rest;
      },
      addSupplierProduct: async (supplierId, product) => {
        const s = store.suppliers.get(supplierId);
        if (!s) return null;
        s.products = [...s.products, { ...product, id: product.id || newUuid() }];
        const { userId: _u, ...rest } = s;
        return rest;
      },
    },
    inventory: {
      listMaterials: async (companyId) =>
        Array.from(store.materials.values()).filter((m) => m.companyId === companyId).map((m) => stripCompany(m) as MaterialItem),
      findMaterialById: async (companyId, materialId) => {
        const m = store.materials.get(materialId);
        if (!m || m.companyId !== companyId) return null;
        return stripCompany(m) as MaterialItem;
      },
      createMaterial: async (companyId, input) => {
        const record: Scoped<MaterialItem> = { ...input, id: newUuid(), companyId, lastMovement: new Date().toISOString() };
        store.materials.set(record.id, record);
        return stripCompany(record) as MaterialItem;
      },
      adjustMaterialQty: async (companyId, materialId, newQty, lastMovement) => {
        const m = store.materials.get(materialId);
        if (!m || m.companyId !== companyId) return null;
        m.availableQty = newQty;
        m.lastMovement = lastMovement;
        return stripCompany(m) as MaterialItem;
      },
      listWarehouses: async (companyId) =>
        Array.from(store.warehouses.values()).filter((w) => w.companyId === companyId).map((w) => stripCompany(w) as WarehouseRecord),
      listMovements: async (companyId) =>
        Array.from(store.movements.values()).filter((m) => m.companyId === companyId).map((m) => stripCompany(m) as StockMovement),
      createMovement: async (companyId, input) => {
        const record: Scoped<StockMovement> = { ...input, id: newUuid(), companyId };
        store.movements.set(record.id, record);
        return stripCompany(record) as StockMovement;
      },
      listDamaged: async (companyId) =>
        Array.from(store.damaged.values()).filter((d) => d.companyId === companyId).map((d) => stripCompany(d) as DamagedMaterialRecord),
      createDamaged: async (companyId, input) => {
        const record: Scoped<DamagedMaterialRecord> = { ...input, id: newUuid(), companyId };
        store.damaged.set(record.id, record);
        return stripCompany(record) as DamagedMaterialRecord;
      },
    },
    workforce: {
      listEmployees: async (companyId) =>
        Array.from(store.employees.values()).filter((e) => e.companyId === companyId).map((e) => stripCompany(e) as EmployeeRecord),
      findEmployeeById: async (companyId, employeeId) => {
        const e = store.employees.get(employeeId);
        if (!e || e.companyId !== companyId) return null;
        return stripCompany(e) as EmployeeRecord;
      },
      createEmployee: async (companyId, input) => {
        const record: Scoped<EmployeeRecord> = { ...input, id: newUuid(), companyId };
        store.employees.set(record.id, record);
        return stripCompany(record) as EmployeeRecord;
      },
      updateEmployeeStatus: async (companyId, employeeId, status) => {
        const e = store.employees.get(employeeId);
        if (!e || e.companyId !== companyId) return null;
        e.status = status;
        return stripCompany(e) as EmployeeRecord;
      },
      listLeaveRequests: async (companyId) =>
        Array.from(store.leaveRequests.values()).filter((l) => l.companyId === companyId).map((l) => stripCompany(l) as LeaveRequest),
      findLeaveRequestById: async (companyId, leaveId) => {
        const l = store.leaveRequests.get(leaveId);
        if (!l || l.companyId !== companyId) return null;
        return stripCompany(l) as LeaveRequest;
      },
      createLeaveRequest: async (companyId, input) => {
        const record: Scoped<LeaveRequest> = { ...input, id: newUuid(), companyId };
        store.leaveRequests.set(record.id, record);
        return stripCompany(record) as LeaveRequest;
      },
      updateLeaveStatus: async (companyId, leaveId, status) => {
        const l = store.leaveRequests.get(leaveId);
        if (!l || l.companyId !== companyId) return null;
        l.status = status;
        return stripCompany(l) as LeaveRequest;
      },
      listCandidates: async (companyId) =>
        Array.from(store.candidates.values()).filter((c) => c.companyId === companyId).map((c) => stripCompany(c) as RecruitmentCandidate),
      createCandidate: async (companyId, input) => {
        const record: Scoped<RecruitmentCandidate> = { ...input, id: newUuid(), companyId };
        store.candidates.set(record.id, record);
        return stripCompany(record) as RecruitmentCandidate;
      },
      updateCandidateStage: async (companyId, candidateId, stage) => {
        const c = store.candidates.get(candidateId);
        if (!c || c.companyId !== companyId) return null;
        c.stage = stage;
        return stripCompany(c) as RecruitmentCandidate;
      },
      listPerformanceReviews: async (companyId) =>
        Array.from(store.performanceReviews.values()).filter((r) => r.companyId === companyId).map((r) => stripCompany(r) as PerformanceReview),
      listTrainingRecords: async (companyId) =>
        Array.from(store.trainingRecords.values()).filter((r) => r.companyId === companyId).map((r) => stripCompany(r) as TrainingRecord),
      listPayrollRecords: async (companyId) =>
        Array.from(store.payrollRecords.values()).filter((r) => r.companyId === companyId).map((r) => stripCompany(r) as PayrollRecord),
      findPayrollById: async (companyId, payrollId) => {
        const r = store.payrollRecords.get(payrollId);
        if (!r || r.companyId !== companyId) return null;
        return stripCompany(r) as PayrollRecord;
      },
      updatePayrollStatus: async (companyId, payrollId, status) => {
        const r = store.payrollRecords.get(payrollId);
        if (!r || r.companyId !== companyId) return null;
        r.status = status;
        return stripCompany(r) as PayrollRecord;
      },
    },
    siteOps: {
      listSiteReports: async (companyId, scope) =>
        Array.from(store.siteReports.values()).filter((r) => r.companyId === companyId && inScope(r.projectId, scope)).map((r) => stripCompany(r) as SiteReport),
      createSiteReport: async (companyId, input) => {
        const record: Scoped<SiteReport> = { ...input, id: newUuid(), companyId };
        store.siteReports.set(record.id, record);
        return stripCompany(record) as SiteReport;
      },
      listSafetyIncidents: async (companyId, scope) =>
        Array.from(store.safetyIncidents.values()).filter((i) => i.companyId === companyId && inScope(i.projectId, scope)).map((i) => stripCompany(i) as SafetyIncident),
      createSafetyIncident: async (companyId, input) => {
        const record: Scoped<SafetyIncident> = { ...input, id: newUuid(), companyId };
        store.safetyIncidents.set(record.id, record);
        return stripCompany(record) as SafetyIncident;
      },
      listSiteInstructions: async (companyId, scope) =>
        Array.from(store.siteInstructions.values()).filter((i) => i.companyId === companyId && inScope(i.projectId, scope)).map((i) => stripCompany(i) as SiteInstruction),
      findSiteInstructionById: async (companyId, instructionId) => {
        const i = store.siteInstructions.get(instructionId);
        if (!i || i.companyId !== companyId) return null;
        return stripCompany(i) as SiteInstruction;
      },
      createSiteInstruction: async (companyId, input) => {
        const record: Scoped<SiteInstruction> = { ...input, id: newUuid(), companyId };
        store.siteInstructions.set(record.id, record);
        return stripCompany(record) as SiteInstruction;
      },
      updateSiteInstructionStatus: async (companyId, instructionId, status) => {
        const i = store.siteInstructions.get(instructionId);
        if (!i || i.companyId !== companyId) return null;
        i.status = status;
        return stripCompany(i) as SiteInstruction;
      },
      listEquipment: async (companyId) =>
        Array.from(store.equipment.values()).filter((e) => e.companyId === companyId).map((e) => stripCompany(e) as EquipmentItem),
      createEquipment: async (companyId, input) => {
        const record: Scoped<EquipmentItem> = { ...input, id: newUuid(), companyId };
        store.equipment.set(record.id, record);
        return stripCompany(record) as EquipmentItem;
      },
    },
    qs: {
      listBoqItems: async (companyId, scope) =>
        Array.from(store.boqItems.values()).filter((b) => b.companyId === companyId && inScope(b.projectId, scope)).map((b) => stripCompany(b) as BoqItem),
      createBoqItem: async (companyId, input) => {
        const record: Scoped<BoqItem> = { ...input, id: newUuid(), companyId };
        store.boqItems.set(record.id, record);
        return stripCompany(record) as BoqItem;
      },
      listMeasurements: async (companyId, scope) =>
        Array.from(store.measurements.values()).filter((m) => m.companyId === companyId && inScope(m.projectId, scope)).map((m) => stripCompany(m) as MeasurementRecord),
      createMeasurement: async (companyId, input) => {
        const record: Scoped<MeasurementRecord> = { ...input, id: newUuid(), companyId };
        store.measurements.set(record.id, record);
        return stripCompany(record) as MeasurementRecord;
      },
      listRateAnalysis: async (companyId) =>
        Array.from(store.rateAnalysis.values()).filter((r) => r.companyId === companyId).map((r) => stripCompany(r) as RateAnalysisItem),
      listValuations: async (companyId, scope) =>
        Array.from(store.valuations.values()).filter((v) => v.companyId === companyId && inScope(v.projectId, scope)).map((v) => stripCompany(v) as ValuationRecord),
      createValuation: async (companyId, input) => {
        const record: Scoped<ValuationRecord> = { ...input, id: newUuid(), companyId };
        store.valuations.set(record.id, record);
        return stripCompany(record) as ValuationRecord;
      },
      listVariations: async (companyId, scope) =>
        Array.from(store.variations.values()).filter((v) => v.companyId === companyId && inScope(v.projectId, scope)).map((v) => stripCompany(v) as VariationOrder),
      findVariationById: async (companyId, variationId) => {
        const v = store.variations.get(variationId);
        if (!v || v.companyId !== companyId) return null;
        return stripCompany(v) as VariationOrder;
      },
      createVariation: async (companyId, input) => {
        const record: Scoped<VariationOrder> = { ...input, id: newUuid(), companyId };
        store.variations.set(record.id, record);
        return stripCompany(record) as VariationOrder;
      },
      updateVariationStatus: async (companyId, variationId, status) => {
        const v = store.variations.get(variationId);
        if (!v || v.companyId !== companyId) return null;
        v.status = status;
        return stripCompany(v) as VariationOrder;
      },
    },
    governance: {
      listRisks: async (companyId, scope) =>
        Array.from(store.risks.values()).filter((r) => r.companyId === companyId && (scope.mode === 'all' || inScope(r.projectId, scope))).map((r) => stripCompany(r) as RiskItem),
      findRiskById: async (companyId, riskId) => {
        const r = store.risks.get(riskId);
        if (!r || r.companyId !== companyId) return null;
        return stripCompany(r) as RiskItem;
      },
      createRisk: async (companyId, input) => {
        const record: Scoped<RiskItem> = { ...input, id: newUuid(), companyId };
        store.risks.set(record.id, record);
        return stripCompany(record) as RiskItem;
      },
      updateRiskStatus: async (companyId, riskId, status) => {
        const r = store.risks.get(riskId);
        if (!r || r.companyId !== companyId) return null;
        r.status = status;
        return stripCompany(r) as RiskItem;
      },
      listContracts: async (companyId) =>
        Array.from(store.contracts.values()).filter((c) => c.companyId === companyId).map((c) => stripCompany(c) as ContractRecord),
      createContract: async (companyId, input) => {
        const record: Scoped<ContractRecord> = { ...input, id: newUuid(), companyId };
        store.contracts.set(record.id, record);
        return stripCompany(record) as ContractRecord;
      },
    },
    documents: {
      list: async (companyId, scope) =>
        Array.from(store.documents.values()).filter((d) => d.companyId === companyId && (scope.mode === 'all' || !d.projectId || inScope(d.projectId, scope))).map((d) => stripCompany(d) as StoredDocumentRecord),
      findById: async (companyId, documentId) => {
        const d = store.documents.get(documentId);
        if (!d || d.companyId !== companyId) return null;
        return stripCompany(d) as StoredDocumentRecord;
      },
      create: async (companyId, input) => {
        const record: Scoped<StoredDocumentRecord> = { ...input, id: newUuid(), companyId };
        store.documents.set(record.id, record);
        return stripCompany(record) as StoredDocumentRecord;
      },
      updateApprovalStatus: async (companyId, documentId, status) => {
        const d = store.documents.get(documentId);
        if (!d || d.companyId !== companyId) return null;
        d.approvalStatus = status;
        return stripCompany(d) as StoredDocumentRecord;
      },
    },
    communication: {
      listThreads: async (companyId) =>
        Array.from(store.threads.values()).filter((t) => t.companyId === companyId).map((t) => stripCompany(t) as MessageThread),
      findThreadById: async (companyId, threadId) => {
        const t = store.threads.get(threadId);
        if (!t || t.companyId !== companyId) return null;
        return stripCompany(t) as MessageThread;
      },
      appendMessage: async (companyId, threadId, message) => {
        const t = store.threads.get(threadId);
        if (!t || t.companyId !== companyId) return null;
        t.messages = [...t.messages, { ...message, id: newUuid() }];
        return stripCompany(t) as MessageThread;
      },
    },
    notifications: {
      list: async (companyId, userId) =>
        Array.from(store.notifications.values())
          .filter((n) => n.companyId === companyId && (n.userId === null || n.userId === userId))
          .map(({ companyId: _c, userId: _u, ...rest }) => rest),
      create: async (companyId, userId, input) => {
        const record = {
          ...input,
          id: newUuid(),
          timestamp: new Date().toISOString(),
          read: false,
          companyId,
          userId,
        };
        store.notifications.set(record.id, record);
        const { companyId: _c, userId: _u, ...rest } = record;
        return rest;
      },
      markRead: async (companyId, userId, notificationId) => {
        const n = store.notifications.get(notificationId);
        if (!n || n.companyId !== companyId || (n.userId !== null && n.userId !== userId)) return null;
        n.read = true;
        const { companyId: _c, userId: _u, ...rest } = n;
        return rest;
      },
      markAllRead: async (companyId, userId) => {
        let count = 0;
        for (const n of store.notifications.values()) {
          if (n.companyId === companyId && (n.userId === null || n.userId === userId) && !n.read) {
            n.read = true;
            count += 1;
          }
        }
        return count;
      },
    },
    approvals: {
      list: async (companyId, scope) =>
        Array.from(store.approvals.values()).filter((a) => a.companyId === companyId && (scope.mode === 'all' || !a.projectId || inScope(a.projectId, scope))).map((a) => stripCompany(a) as ApprovalItem),
      findById: async (companyId, approvalId) => {
        const a = store.approvals.get(approvalId);
        if (!a || a.companyId !== companyId) return null;
        return stripCompany(a) as ApprovalItem;
      },
      create: async (companyId, input) => {
        const record: Scoped<ApprovalItem> = { ...input, id: newUuid(), submittedAt: new Date().toISOString(), companyId };
        store.approvals.set(record.id, record);
        return stripCompany(record) as ApprovalItem;
      },
      decide: async (companyId, approvalId, status, historyEntry) => {
        const a = store.approvals.get(approvalId);
        if (!a || a.companyId !== companyId) return null;
        a.status = status;
        a.history = [...a.history, historyEntry];
        return stripCompany(a) as ApprovalItem;
      },
    },
    ai: {
      listMessages: async (companyId, userId) =>
        Array.from(store.aiMessages.values())
          .filter((m) => m.companyId === companyId && m.userId === userId)
          .map(({ companyId: _c, userId: _u, ...rest }) => rest),
      findMessageById: async (companyId, userId, messageId) => {
        const m = store.aiMessages.get(messageId);
        if (!m || m.companyId !== companyId || m.userId !== userId) return null;
        const { companyId: _c, userId: _u, ...rest } = m;
        return rest;
      },
      createMessage: async (companyId, userId, input) => {
        const record = { ...input, id: newUuid(), timestamp: new Date().toISOString(), companyId, userId };
        store.aiMessages.set(record.id, record);
        const { companyId: _c, userId: _u, ...rest } = record;
        return rest;
      },
      updateProposedActionStatus: async (companyId, userId, messageId, status) => {
        const m = store.aiMessages.get(messageId);
        if (!m || m.companyId !== companyId || m.userId !== userId || !m.proposedAction) return null;
        m.proposedAction = { ...m.proposedAction, status };
        const { companyId: _c, userId: _u, ...rest } = m;
        return rest;
      },
    },
    professional: {
      listEstimates: async (userId) =>
        Array.from(store.estimates.values()).filter((e) => e.userId === userId).map(({ userId: _u, ...rest }) => rest),
      findEstimateById: async (userId, estimateId) => {
        const e = store.estimates.get(estimateId);
        if (!e || e.userId !== userId) return null;
        const { userId: _u, ...rest } = e;
        return rest;
      },
      createEstimate: async (userId, input) => {
        const record = { ...input, id: newUuid(), updatedAt: new Date().toISOString(), userId };
        store.estimates.set(record.id, record);
        const { userId: _u, ...rest } = record;
        return rest;
      },
      verifyEstimate: async (userId, estimateId) => {
        const e = store.estimates.get(estimateId);
        if (!e || e.userId !== userId) return null;
        e.status = 'verified_by_engineer';
        e.updatedAt = new Date().toISOString();
        const { userId: _u, ...rest } = e;
        return rest;
      },
      listInvitations: async (userId) =>
        Array.from(store.invitations.values()).filter((i) => i.userId === userId).map(({ userId: _u, ...rest }) => rest),
      findInvitationById: async (userId, invitationId) => {
        const i = store.invitations.get(invitationId);
        if (!i || i.userId !== userId) return null;
        const { userId: _u, ...rest } = i;
        return rest;
      },
      respondInvitation: async (userId, invitationId, status) => {
        const i = store.invitations.get(invitationId);
        if (!i || i.userId !== userId) return null;
        i.status = status;
        const { userId: _u, ...rest } = i;
        return rest;
      },
    },
    audit: {
      record: async (entry: AuditWriteInput) => {
        const log: AuditLogEntry & { companyId: string | null } = {
          id: newUuid(),
          companyId: entry.companyId,
          timestamp: new Date().toISOString(),
          actor: entry.actorEmail,
          role: entry.actorRoleSnapshot,
          module: entry.module,
          action: entry.action,
          target: `${entry.targetType}:${entry.targetId}`,
          severity: entry.severity,
        };
        store.auditLogs.unshift(log);
        const { companyId: _c, ...publicLog } = log;
        return publicLog;
      },
      list: async (companyId, pagination) => {
        const filtered = store.auditLogs
          .filter((l) => l.companyId === companyId)
          .map(({ companyId: _c, ...rest }) => rest);
        return paginate(filtered, pagination);
      },
    },
  };

  // True rollback-capable UnitOfWork so tests catch rollback bugs immediately!
  const unitOfWork: UnitOfWork = {
    withTransaction: async (fn) => {
      const snapshot = cloneStore(store);
      try {
        return await fn(repositories);
      } catch (err) {
        store = snapshot;
        throw err;
      }
    },
  };

  const adapter: DatabaseAdapter = {
    name: 'test-in-memory',
    isConnected: true,
    repositories,
    unitOfWork,
    healthCheck: async () => ({ connected: true, latencyMs: 0, details: 'Test-only in-memory adapter' }),
  };

  // Return a proxy getter for store so callers always see latest snapshot reference after rollbacks
  const liveStoreProxy = new Proxy(store, {
    get(_target, prop) {
      return Reflect.get(store, prop);
    },
  });

  return { adapter, store: liveStoreProxy };
}
