/**
 * CONSTRUXA Domain API Service Layer & Endpoint Contracts
 *
 * Strictly frontend-only: zero mock data, zero localStorage business stores,
 * zero fabricated API success. Every service method calls apiRequest()
 * against the documented REST contracts below.
 */

import {
  AiMessage,
  ApprovalItem,
  AuditLogEntry,
  BankAccountRecord,
  BoqItem,
  CompanyProfile,
  ContractRecord,
  DamagedMaterialRecord,
  DocumentItem,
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
  TaskStatus,
  TrainingRecord,
  UserAccount,
  ValuationRecord,
  VariationOrder,
  WarehouseRecord,
} from '../types/construxa';
import { apiRequest, ApiResult, ListQueryParams, PaginatedResponse } from './apiClient';

export const API_ENDPOINTS = {
  auth: {
    login: 'POST /api/v1/auth/login',
    logout: 'POST /api/v1/auth/logout',
    refresh: 'POST /api/v1/auth/refresh',
    me: 'GET /api/v1/auth/me',
    currentPermissions: 'GET /api/v1/auth/me/permissions',
    forgotPassword: 'POST /api/v1/auth/forgot-password',
    resetPassword: 'POST /api/v1/auth/reset-password',
    activateAccount: 'POST /api/v1/auth/activate',
    enable2fa: 'POST /api/v1/auth/2fa/enable',
    sessions: 'GET /api/v1/auth/sessions',
    revokeSession: 'DELETE /api/v1/auth/sessions/:id',
  },
  leads: {
    demoRequest: 'POST /api/v1/leads/demo-request',
    contact: 'POST /api/v1/leads/contact',
  },
  onboarding: {
    registerCompany: 'POST /api/v1/onboarding/company',
    registerProfessional: 'POST /api/v1/onboarding/professional',
    registerSupplier: 'POST /api/v1/onboarding/supplier',
  },
  company: {
    profile: 'GET /api/v1/company',
    updateProfile: 'PATCH /api/v1/company',
  },
  roles: {
    list: 'GET /api/v1/roles',
    createCustom: 'POST /api/v1/roles/custom',
    updateCustom: 'PATCH /api/v1/roles/:id',
    deleteCustom: 'DELETE /api/v1/roles/:id',
    proposeWithAi: 'POST /api/v1/ai/propose-role',
  },
  projects: {
    list: 'GET /api/v1/projects',
    detail: 'GET /api/v1/projects/:id',
    create: 'POST /api/v1/projects',
    update: 'PATCH /api/v1/projects/:id',
    compare: 'GET /api/v1/projects/compare',
  },
  tasks: {
    list: 'GET /api/v1/tasks',
    create: 'POST /api/v1/tasks',
    updateStatus: 'PATCH /api/v1/tasks/:id/status',
    addComment: 'POST /api/v1/tasks/:id/comments',
  },
  finance: {
    overview: 'GET /api/v1/finance/overview',
    cashFlow: 'GET /api/v1/finance/cash-flow',
    expenses: 'GET /api/v1/finance/expenses',
    recordExpense: 'POST /api/v1/finance/expenses',
    recordPayment: 'POST /api/v1/finance/expenses/:id/payments',
    invoices: 'GET /api/v1/finance/invoices',
    createInvoice: 'POST /api/v1/finance/invoices',
    bankAccounts: 'GET /api/v1/finance/bank-accounts',
    budgetRevision: 'POST /api/v1/finance/budget-revisions',
  },
  procurement: {
    requests: 'GET /api/v1/procurement/requests',
    createRequest: 'POST /api/v1/procurement/requests',
    createRfq: 'POST /api/v1/procurement/rfq',
    quotations: 'GET /api/v1/procurement/quotations',
    submitQuotation: 'POST /api/v1/suppliers/quotations',
    purchaseOrders: 'GET /api/v1/procurement/purchase-orders',
    createPurchaseOrder: 'POST /api/v1/procurement/purchase-orders',
    updateDelivery: 'PATCH /api/v1/procurement/purchase-orders/:id/delivery',
    suppliers: 'GET /api/v1/suppliers',
  },
  inventory: {
    materials: 'GET /api/v1/inventory/materials',
    warehouses: 'GET /api/v1/inventory/warehouses',
    movements: 'GET /api/v1/inventory/movements',
    recordStockMovement: 'POST /api/v1/inventory/movements',
    damaged: 'GET /api/v1/inventory/damaged',
    reportDamaged: 'POST /api/v1/inventory/damaged',
  },
  workforce: {
    list: 'GET /api/v1/employees',
    invite: 'POST /api/v1/employees/invite',
    updateStatus: 'PATCH /api/v1/employees/:id/status',
    leaveRequests: 'GET /api/v1/leave',
    createLeave: 'POST /api/v1/leave',
    leaveDecision: 'POST /api/v1/leave/:id/decision',
    recruitment: 'GET /api/v1/hr/recruitment',
    performance: 'GET /api/v1/hr/performance',
    training: 'GET /api/v1/hr/training',
    payroll: 'GET /api/v1/hr/payroll',
  },
  siteOps: {
    reports: 'GET /api/v1/site-reports',
    submitReport: 'POST /api/v1/site-reports',
    incidents: 'GET /api/v1/safety-incidents',
    createIncident: 'POST /api/v1/safety-incidents',
    instructions: 'GET /api/v1/site-instructions',
    createInstruction: 'POST /api/v1/site-instructions',
    equipment: 'GET /api/v1/equipment',
    createEquipment: 'POST /api/v1/equipment',
  },
  qs: {
    boq: 'GET /api/v1/qs/boq',
    measurements: 'GET /api/v1/qs/measurements',
    rateAnalysis: 'GET /api/v1/qs/rate-analysis',
    valuations: 'GET /api/v1/qs/valuations',
    variations: 'GET /api/v1/qs/variations',
  },
  governance: {
    risks: 'GET /api/v1/risks',
    contracts: 'GET /api/v1/contracts',
    auditLogs: 'GET /api/v1/audit-logs',
  },
  documents: {
    list: 'GET /api/v1/documents',
    upload: 'POST /api/v1/documents',
  },
  communication: {
    threads: 'GET /api/v1/messages/threads',
    sendMessage: 'POST /api/v1/messages/threads/:id',
  },
  notifications: {
    list: 'GET /api/v1/notifications',
    markRead: 'PATCH /api/v1/notifications/:id/read',
    markAllRead: 'POST /api/v1/notifications/read-all',
  },
  approvals: {
    list: 'GET /api/v1/approvals',
    decide: 'POST /api/v1/approvals/:id/decision',
  },
  reports: {
    export: 'POST /api/v1/reports/export',
  },
  ai: {
    history: 'GET /api/v1/ai/messages',
    query: 'POST /api/v1/ai/query',
    approveProposedAction: 'POST /api/v1/ai/actions/:id/approve',
  },
  professional: {
    estimates: 'GET /api/v1/professional/estimates',
    createEstimate: 'POST /api/v1/professional/estimates',
    verifyEstimate: 'PATCH /api/v1/professional/estimates/:id/verify',
    invitations: 'GET /api/v1/professional/invitations',
    respondInvitation: 'POST /api/v1/professional/invitations/:id/respond',
  },
  supplierPortal: {
    addProduct: 'POST /api/v1/suppliers/me/products',
    rfqs: 'GET /api/v1/suppliers/me/rfqs',
  },
  billing: {
    subscription: 'GET /api/v1/billing/subscription',
    requestPlanChange: 'POST /api/v1/billing/change-request',
  },
} as const;

export interface AuthSessionResponse {
  accessToken: string;
  user: UserAccount;
  company: CompanyProfile | null;
  roles: RoleDefinition[];
}

export interface WorkspaceSnapshot {
  company: CompanyProfile | null;
  roles: RoleDefinition[];
  users: UserAccount[];
  projects: Project[];
  tasks: TaskItem[];
  expenses: ExpenseRecord[];
  invoices: InvoiceRecord[];
  bankAccounts: BankAccountRecord[];
  materials: MaterialItem[];
  stockMovements: StockMovement[];
  warehouses: WarehouseRecord[];
  damagedMaterials: DamagedMaterialRecord[];
  materialRequests: MaterialRequest[];
  quotations: SupplierQuotation[];
  purchaseOrders: PurchaseOrder[];
  suppliers: SupplierProfile[];
  employees: EmployeeRecord[];
  leaveRequests: LeaveRequest[];
  recruitment: RecruitmentCandidate[];
  performanceReviews: PerformanceReview[];
  trainingRecords: TrainingRecord[];
  payrollRecords: PayrollRecord[];
  siteReports: SiteReport[];
  equipment: EquipmentItem[];
  safetyIncidents: SafetyIncident[];
  siteInstructions: SiteInstruction[];
  boqItems: BoqItem[];
  measurements: MeasurementRecord[];
  rateAnalysis: RateAnalysisItem[];
  valuations: ValuationRecord[];
  variations: VariationOrder[];
  risks: RiskItem[];
  contracts: ContractRecord[];
  auditLogs: AuditLogEntry[];
  engineerInvitations: EngineerInvitation[];
  documents: DocumentItem[];
  approvals: ApprovalItem[];
  notifications: NotificationItem[];
  threads: MessageThread[];
  aiMessages: AiMessage[];
  engineeringEstimates: EngineeringEstimate[];
  subscription: SubscriptionState | null;
  cashFlowSeries: { period: string; budget: number; actual: number; inflow: number; outflow: number }[];
}

export const authService = {
  login: (email: string, password: string) =>
    apiRequest<AuthSessionResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthCallback: true,
    }),
  logout: () => apiRequest<void>('/api/v1/auth/logout', { method: 'POST', skipAuthCallback: true }),
  refresh: () => apiRequest<AuthSessionResponse>('/api/v1/auth/refresh', { method: 'POST', skipAuthCallback: true }),
  me: () => apiRequest<AuthSessionResponse>('/api/v1/auth/me', { method: 'GET', skipAuthCallback: true }),
  forgotPassword: (email: string) =>
    apiRequest<{ message: string }>('/api/v1/auth/forgot-password', { method: 'POST', body: { email }, skipAuthCallback: true }),
  activateAccount: (token: string, password: string, name?: string) =>
    apiRequest<AuthSessionResponse>('/api/v1/auth/activate', {
      method: 'POST',
      body: { token, password, name },
      skipAuthCallback: true,
    }),
  registerCompany: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/v1/onboarding/company', { method: 'POST', body: payload, skipAuthCallback: true }),
  registerProfessional: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/v1/onboarding/professional', { method: 'POST', body: payload, skipAuthCallback: true }),
  registerSupplier: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/v1/onboarding/supplier', { method: 'POST', body: payload, skipAuthCallback: true }),
  listSessions: () => apiRequest<{ id: string; device: string; location?: string; lastActive: string; current: boolean }[]>('/api/v1/auth/sessions'),
  revokeSession: (sessionId: string) => apiRequest<void>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
};

export const leadsService = {
  submitDemoRequest: (payload: Record<string, string>) =>
    apiRequest<{ id: string }>('/api/v1/leads/demo-request', { method: 'POST', body: payload, skipAuthCallback: true }),
  submitContact: (payload: { email: string; message: string; name?: string }) =>
    apiRequest<{ id: string }>('/api/v1/leads/contact', { method: 'POST', body: payload, skipAuthCallback: true }),
};

export const projectsService = {
  list: (query?: ListQueryParams) => apiRequest<PaginatedResponse<Project>>('/api/v1/projects', { query }),
  detail: (id: string) => apiRequest<Project>(`/api/v1/projects/${encodeURIComponent(id)}`),
  create: (payload: Partial<Project>) => apiRequest<Project>('/api/v1/projects', { method: 'POST', body: payload }),
};

export const tasksService = {
  list: (query?: ListQueryParams) => apiRequest<PaginatedResponse<TaskItem>>('/api/v1/tasks', { query }),
  create: (payload: Partial<TaskItem>) => apiRequest<TaskItem>('/api/v1/tasks', { method: 'POST', body: payload }),
  updateStatus: (id: string, status: TaskStatus) =>
    apiRequest<TaskItem>(`/api/v1/tasks/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  addComment: (id: string, text: string) =>
    apiRequest<TaskItem>(`/api/v1/tasks/${encodeURIComponent(id)}/comments`, { method: 'POST', body: { text } }),
};

export const financeService = {
  overview: () => apiRequest<{ cashFlowSeries: WorkspaceSnapshot['cashFlowSeries']; bankAccounts: BankAccountRecord[] }>('/api/v1/finance/overview'),
  recordExpense: (payload: Partial<ExpenseRecord>) => apiRequest<ExpenseRecord>('/api/v1/finance/expenses', { method: 'POST', body: payload }),
  recordPayment: (expenseId: string) => apiRequest<ExpenseRecord>(`/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/payments`, { method: 'POST' }),
  createInvoice: (payload: Partial<InvoiceRecord>) => apiRequest<InvoiceRecord>('/api/v1/finance/invoices', { method: 'POST', body: payload }),
};

export const procurementService = {
  createRequest: (payload: Partial<MaterialRequest>) => apiRequest<MaterialRequest>('/api/v1/procurement/requests', { method: 'POST', body: payload }),
  submitQuotation: (payload: Partial<SupplierQuotation>) => apiRequest<SupplierQuotation>('/api/v1/suppliers/quotations', { method: 'POST', body: payload }),
  createPo: (payload: Partial<PurchaseOrder>) => apiRequest<PurchaseOrder>('/api/v1/procurement/purchase-orders', { method: 'POST', body: payload }),
  updateDelivery: (poId: string, status: PurchaseOrder['status'], progress: number) =>
    apiRequest<PurchaseOrder>(`/api/v1/procurement/purchase-orders/${encodeURIComponent(poId)}/delivery`, {
      method: 'PATCH',
      body: { status, progress },
    }),
};

export const inventoryService = {
  recordMovement: (payload: Partial<StockMovement>) => apiRequest<StockMovement>('/api/v1/inventory/movements', { method: 'POST', body: payload }),
  reportDamaged: (payload: Partial<DamagedMaterialRecord>) => apiRequest<DamagedMaterialRecord>('/api/v1/inventory/damaged', { method: 'POST', body: payload }),
};

export const workforceService = {
  invite: (payload: Partial<EmployeeRecord>) => apiRequest<EmployeeRecord>('/api/v1/employees/invite', { method: 'POST', body: payload }),
  updateStatus: (id: string, status: EmployeeRecord['status']) =>
    apiRequest<EmployeeRecord>(`/api/v1/employees/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  createLeave: (payload: Partial<LeaveRequest>) => apiRequest<LeaveRequest>('/api/v1/leave', { method: 'POST', body: payload }),
  addCandidate: (payload: Partial<RecruitmentCandidate>) => apiRequest<RecruitmentCandidate>('/api/v1/hr/recruitment', { method: 'POST', body: payload }),
  advanceCandidate: (id: string, stage: RecruitmentCandidate['stage']) =>
    apiRequest<RecruitmentCandidate>(`/api/v1/hr/recruitment/${encodeURIComponent(id)}`, { method: 'PATCH', body: { stage } }),
  advancePayroll: (id: string, status: PayrollRecord['status']) =>
    apiRequest<PayrollRecord>(`/api/v1/hr/payroll/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

export const siteOpsService = {
  submitReport: (payload: Partial<SiteReport>) => apiRequest<SiteReport>('/api/v1/site-reports', { method: 'POST', body: payload }),
  addEquipment: (payload: Partial<EquipmentItem>) => apiRequest<EquipmentItem>('/api/v1/equipment', { method: 'POST', body: payload }),
  addIncident: (payload: Partial<SafetyIncident>) => apiRequest<SafetyIncident>('/api/v1/safety-incidents', { method: 'POST', body: payload }),
  addInstruction: (payload: Partial<SiteInstruction>) => apiRequest<SiteInstruction>('/api/v1/site-instructions', { method: 'POST', body: payload }),
  updateInstructionStatus: (id: string, status: SiteInstruction['status']) =>
    apiRequest<SiteInstruction>(`/api/v1/site-instructions/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

export const qsService = {
  addBoqItem: (payload: Partial<BoqItem>) => apiRequest<BoqItem>('/api/v1/qs/boq', { method: 'POST', body: payload }),
  addMeasurement: (payload: Partial<MeasurementRecord>) => apiRequest<MeasurementRecord>('/api/v1/qs/measurements', { method: 'POST', body: payload }),
  addVariation: (payload: Partial<VariationOrder>) => apiRequest<VariationOrder>('/api/v1/qs/variations', { method: 'POST', body: payload }),
  addValuation: (payload: Partial<ValuationRecord>) => apiRequest<ValuationRecord>('/api/v1/qs/valuations', { method: 'POST', body: payload }),
};

export const governanceService = {
  addRisk: (payload: Partial<RiskItem>) => apiRequest<RiskItem>('/api/v1/risks', { method: 'POST', body: payload }),
  updateRiskStatus: (id: string, status: RiskItem['status']) =>
    apiRequest<RiskItem>(`/api/v1/risks/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
  addContract: (payload: Partial<ContractRecord>) => apiRequest<ContractRecord>('/api/v1/contracts', { method: 'POST', body: payload }),
};

export const workspaceServices = {
  companyUpdate: (patch: Partial<CompanyProfile>) => apiRequest<CompanyProfile>('/api/v1/company', { method: 'PATCH', body: patch }),
  createCustomRole: (role: Partial<RoleDefinition>) => apiRequest<RoleDefinition>('/api/v1/roles/custom', { method: 'POST', body: role }),
  proposeRoleWithAi: (description: string) =>
    apiRequest<{ roleName: string; modules: string[]; permissions: string[]; rationale: string }>('/api/v1/ai/propose-role', {
      method: 'POST',
      body: { description },
    }),
  uploadDocument: (doc: Partial<DocumentItem>) => apiRequest<DocumentItem>('/api/v1/documents', { method: 'POST', body: doc }),
  decideApproval: (id: string, decision: 'approved' | 'rejected' | 'changes_requested', comment: string) =>
    apiRequest<ApprovalItem>(`/api/v1/approvals/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision, comment } }),
  markNotificationRead: (id: string) => apiRequest<void>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => apiRequest<void>('/api/v1/notifications/read-all', { method: 'POST' }),
  sendMessage: (threadId: string, text: string) =>
    apiRequest<MessageThread>(`/api/v1/messages/threads/${encodeURIComponent(threadId)}`, { method: 'POST', body: { text } }),
  sendAiQuery: (prompt: string, projectId?: string | null) =>
    apiRequest<AiMessage>('/api/v1/ai/query', { method: 'POST', body: { prompt, projectId } }),
  reviewAiAction: (messageId: string, status: 'approved_queued' | 'dismissed') =>
    apiRequest<AiMessage>(`/api/v1/ai/actions/${encodeURIComponent(messageId)}/approve`, { method: 'POST', body: { status } }),
  addEstimate: (est: Partial<EngineeringEstimate>) =>
    apiRequest<EngineeringEstimate>('/api/v1/professional/estimates', { method: 'POST', body: est }),
  verifyEstimate: (id: string) =>
    apiRequest<EngineeringEstimate>(`/api/v1/professional/estimates/${encodeURIComponent(id)}/verify`, { method: 'PATCH' }),
  respondInvitation: (id: string, status: 'accepted' | 'declined') =>
    apiRequest<EngineerInvitation>(`/api/v1/professional/invitations/${encodeURIComponent(id)}/respond`, { method: 'POST', body: { status } }),
  addSupplierProduct: (product: SupplierProfile['products'][number]) =>
    apiRequest<SupplierProfile>('/api/v1/suppliers/me/products', { method: 'POST', body: product }),
  requestPlanChange: (planId: SubscriptionState['planId'], planName: string, billingCycle: SubscriptionState['billingCycle']) =>
    apiRequest<SubscriptionState>('/api/v1/billing/change-request', { method: 'POST', body: { planId, planName, billingCycle } }),
  exportReport: (reportType: string, format: 'pdf' | 'csv' | 'xlsx') =>
    apiRequest<{ downloadUrl?: string; jobId?: string }>('/api/v1/reports/export', { method: 'POST', body: { reportType, format } }),
  fetchBootstrap: (): Promise<ApiResult<Partial<WorkspaceSnapshot>>> => apiRequest<Partial<WorkspaceSnapshot>>('/api/v1/workspace/bootstrap'),
};

export function formatCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

export function formatCompactCurrency(amount: number, currency = 'USD'): string {
  if (Math.abs(amount) >= 1_000_000) {
    return `${currency === 'USD' ? '$' : currency + ' '}${(amount / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `${currency === 'USD' ? '$' : currency + ' '}${(amount / 1_000).toFixed(0)}K`;
  }
  return formatCurrency(amount, currency);
}
