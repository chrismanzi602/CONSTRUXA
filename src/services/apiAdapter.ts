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
    login: 'POST /api/auth/login',
    logout: 'POST /api/auth/logout',
    refresh: 'POST /api/auth/refresh',
    me: 'GET /api/auth/me',
    currentPermissions: 'GET /api/auth/me/permissions',
    forgotPassword: 'POST /api/auth/forgot-password',
    resetPassword: 'POST /api/auth/reset-password',
    activateAccount: 'POST /api/auth/activate',
    enable2fa: 'POST /api/auth/2fa/enable',
    sessions: 'GET /api/auth/sessions',
    revokeSession: 'DELETE /api/auth/sessions/:id',
  },
  leads: {
    demoRequest: 'POST /api/leads/demo-request',
    contact: 'POST /api/leads/contact',
  },
  onboarding: {
    registerCompany: 'POST /api/onboarding/company',
    registerProfessional: 'POST /api/onboarding/professional',
    registerSupplier: 'POST /api/onboarding/supplier',
  },
  company: {
    profile: 'GET /api/company',
    updateProfile: 'PATCH /api/company',
  },
  roles: {
    list: 'GET /api/roles',
    createCustom: 'POST /api/roles/custom',
    updateCustom: 'PATCH /api/roles/:id',
    deleteCustom: 'DELETE /api/roles/:id',
    proposeWithAi: 'POST /api/ai/propose-role',
  },
  projects: {
    list: 'GET /api/projects',
    detail: 'GET /api/projects/:id',
    create: 'POST /api/projects',
    update: 'PATCH /api/projects/:id',
    compare: 'GET /api/projects/compare',
  },
  tasks: {
    list: 'GET /api/tasks',
    create: 'POST /api/tasks',
    updateStatus: 'PATCH /api/tasks/:id/status',
    addComment: 'POST /api/tasks/:id/comments',
  },
  finance: {
    overview: 'GET /api/finance/overview',
    cashFlow: 'GET /api/finance/cash-flow',
    expenses: 'GET /api/finance/expenses',
    recordExpense: 'POST /api/finance/expenses',
    recordPayment: 'POST /api/finance/expenses/:id/payments',
    invoices: 'GET /api/finance/invoices',
    createInvoice: 'POST /api/finance/invoices',
    bankAccounts: 'GET /api/finance/bank-accounts',
    budgetRevision: 'POST /api/finance/budget-revisions',
  },
  procurement: {
    requests: 'GET /api/procurement/requests',
    createRequest: 'POST /api/procurement/requests',
    createRfq: 'POST /api/procurement/rfq',
    quotations: 'GET /api/procurement/quotations',
    submitQuotation: 'POST /api/suppliers/quotations',
    purchaseOrders: 'GET /api/procurement/purchase-orders',
    createPurchaseOrder: 'POST /api/procurement/purchase-orders',
    updateDelivery: 'PATCH /api/procurement/purchase-orders/:id/delivery',
    suppliers: 'GET /api/suppliers',
  },
  inventory: {
    materials: 'GET /api/inventory/materials',
    warehouses: 'GET /api/inventory/warehouses',
    movements: 'GET /api/inventory/movements',
    recordStockMovement: 'POST /api/inventory/movements',
    damaged: 'GET /api/inventory/damaged',
    reportDamaged: 'POST /api/inventory/damaged',
  },
  workforce: {
    list: 'GET /api/employees',
    invite: 'POST /api/employees/invite',
    updateStatus: 'PATCH /api/employees/:id/status',
    leaveRequests: 'GET /api/leave',
    createLeave: 'POST /api/leave',
    leaveDecision: 'POST /api/leave/:id/decision',
    recruitment: 'GET /api/hr/recruitment',
    performance: 'GET /api/hr/performance',
    training: 'GET /api/hr/training',
    payroll: 'GET /api/hr/payroll',
  },
  siteOps: {
    reports: 'GET /api/site-reports',
    submitReport: 'POST /api/site-reports',
    incidents: 'GET /api/safety-incidents',
    createIncident: 'POST /api/safety-incidents',
    instructions: 'GET /api/site-instructions',
    createInstruction: 'POST /api/site-instructions',
    equipment: 'GET /api/equipment',
    createEquipment: 'POST /api/equipment',
  },
  qs: {
    boq: 'GET /api/qs/boq',
    measurements: 'GET /api/qs/measurements',
    rateAnalysis: 'GET /api/qs/rate-analysis',
    valuations: 'GET /api/qs/valuations',
    variations: 'GET /api/qs/variations',
  },
  governance: {
    risks: 'GET /api/risks',
    contracts: 'GET /api/contracts',
    auditLogs: 'GET /api/audit-logs',
  },
  documents: {
    list: 'GET /api/documents',
    upload: 'POST /api/documents',
  },
  communication: {
    threads: 'GET /api/messages/threads',
    sendMessage: 'POST /api/messages/threads/:id',
  },
  notifications: {
    list: 'GET /api/notifications',
    markRead: 'PATCH /api/notifications/:id/read',
    markAllRead: 'POST /api/notifications/read-all',
  },
  approvals: {
    list: 'GET /api/approvals',
    decide: 'POST /api/approvals/:id/decision',
  },
  reports: {
    export: 'POST /api/reports/export',
  },
  ai: {
    history: 'GET /api/ai/messages',
    query: 'POST /api/ai/query',
    approveProposedAction: 'POST /api/ai/actions/:id/approve',
  },
  professional: {
    estimates: 'GET /api/professional/estimates',
    createEstimate: 'POST /api/professional/estimates',
    verifyEstimate: 'PATCH /api/professional/estimates/:id/verify',
    invitations: 'GET /api/professional/invitations',
    respondInvitation: 'POST /api/professional/invitations/:id/respond',
  },
  supplierPortal: {
    addProduct: 'POST /api/suppliers/me/products',
    rfqs: 'GET /api/suppliers/me/rfqs',
  },
  billing: {
    subscription: 'GET /api/billing/subscription',
    requestPlanChange: 'POST /api/billing/change-request',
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
    apiRequest<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthCallback: true,
    }),
  logout: () => apiRequest<void>('/api/auth/logout', { method: 'POST', skipAuthCallback: true }),
  me: () => apiRequest<AuthSessionResponse>('/api/auth/me', { method: 'GET', skipAuthCallback: true }),
  forgotPassword: (email: string) =>
    apiRequest<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: { email }, skipAuthCallback: true }),
  activateAccount: (token: string, password: string, name?: string) =>
    apiRequest<AuthSessionResponse>('/api/auth/activate', {
      method: 'POST',
      body: { token, password, name },
      skipAuthCallback: true,
    }),
  registerCompany: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/onboarding/company', { method: 'POST', body: payload, skipAuthCallback: true }),
  registerProfessional: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/onboarding/professional', { method: 'POST', body: payload, skipAuthCallback: true }),
  registerSupplier: (payload: Record<string, unknown>) =>
    apiRequest<AuthSessionResponse>('/api/onboarding/supplier', { method: 'POST', body: payload, skipAuthCallback: true }),
  listSessions: () => apiRequest<{ id: string; device: string; location?: string; lastActive: string; current: boolean }[]>('/api/auth/sessions'),
  revokeSession: (sessionId: string) => apiRequest<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
};

export const leadsService = {
  submitDemoRequest: (payload: Record<string, string>) =>
    apiRequest<{ id: string }>('/api/leads/demo-request', { method: 'POST', body: payload, skipAuthCallback: true }),
  submitContact: (payload: { email: string; message: string; name?: string }) =>
    apiRequest<{ id: string }>('/api/leads/contact', { method: 'POST', body: payload, skipAuthCallback: true }),
};

export const projectsService = {
  list: (query?: ListQueryParams) => apiRequest<PaginatedResponse<Project>>('/api/projects', { query }),
  detail: (id: string) => apiRequest<Project>(`/api/projects/${encodeURIComponent(id)}`),
  create: (payload: Partial<Project>) => apiRequest<Project>('/api/projects', { method: 'POST', body: payload }),
};

export const tasksService = {
  list: (query?: ListQueryParams) => apiRequest<PaginatedResponse<TaskItem>>('/api/tasks', { query }),
  create: (payload: Partial<TaskItem>) => apiRequest<TaskItem>('/api/tasks', { method: 'POST', body: payload }),
  updateStatus: (id: string, status: TaskStatus) =>
    apiRequest<TaskItem>(`/api/tasks/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  addComment: (id: string, text: string) =>
    apiRequest<TaskItem>(`/api/tasks/${encodeURIComponent(id)}/comments`, { method: 'POST', body: { text } }),
};

export const financeService = {
  overview: () => apiRequest<{ cashFlowSeries: WorkspaceSnapshot['cashFlowSeries']; bankAccounts: BankAccountRecord[] }>('/api/finance/overview'),
  recordExpense: (payload: Partial<ExpenseRecord>) => apiRequest<ExpenseRecord>('/api/finance/expenses', { method: 'POST', body: payload }),
  recordPayment: (expenseId: string) => apiRequest<ExpenseRecord>(`/api/finance/expenses/${encodeURIComponent(expenseId)}/payments`, { method: 'POST' }),
  createInvoice: (payload: Partial<InvoiceRecord>) => apiRequest<InvoiceRecord>('/api/finance/invoices', { method: 'POST', body: payload }),
};

export const procurementService = {
  createRequest: (payload: Partial<MaterialRequest>) => apiRequest<MaterialRequest>('/api/procurement/requests', { method: 'POST', body: payload }),
  submitQuotation: (payload: Partial<SupplierQuotation>) => apiRequest<SupplierQuotation>('/api/suppliers/quotations', { method: 'POST', body: payload }),
  createPo: (payload: Partial<PurchaseOrder>) => apiRequest<PurchaseOrder>('/api/procurement/purchase-orders', { method: 'POST', body: payload }),
  updateDelivery: (poId: string, status: PurchaseOrder['status'], progress: number) =>
    apiRequest<PurchaseOrder>(`/api/procurement/purchase-orders/${encodeURIComponent(poId)}/delivery`, {
      method: 'PATCH',
      body: { status, progress },
    }),
};

export const inventoryService = {
  recordMovement: (payload: Partial<StockMovement>) => apiRequest<StockMovement>('/api/inventory/movements', { method: 'POST', body: payload }),
  reportDamaged: (payload: Partial<DamagedMaterialRecord>) => apiRequest<DamagedMaterialRecord>('/api/inventory/damaged', { method: 'POST', body: payload }),
};

export const workforceService = {
  invite: (payload: Partial<EmployeeRecord>) => apiRequest<EmployeeRecord>('/api/employees/invite', { method: 'POST', body: payload }),
  updateStatus: (id: string, status: EmployeeRecord['status']) =>
    apiRequest<EmployeeRecord>(`/api/employees/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  createLeave: (payload: Partial<LeaveRequest>) => apiRequest<LeaveRequest>('/api/leave', { method: 'POST', body: payload }),
  addCandidate: (payload: Partial<RecruitmentCandidate>) => apiRequest<RecruitmentCandidate>('/api/hr/recruitment', { method: 'POST', body: payload }),
  advanceCandidate: (id: string, stage: RecruitmentCandidate['stage']) =>
    apiRequest<RecruitmentCandidate>(`/api/hr/recruitment/${encodeURIComponent(id)}`, { method: 'PATCH', body: { stage } }),
  advancePayroll: (id: string, status: PayrollRecord['status']) =>
    apiRequest<PayrollRecord>(`/api/hr/payroll/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

export const siteOpsService = {
  submitReport: (payload: Partial<SiteReport>) => apiRequest<SiteReport>('/api/site-reports', { method: 'POST', body: payload }),
  addEquipment: (payload: Partial<EquipmentItem>) => apiRequest<EquipmentItem>('/api/equipment', { method: 'POST', body: payload }),
  addIncident: (payload: Partial<SafetyIncident>) => apiRequest<SafetyIncident>('/api/safety-incidents', { method: 'POST', body: payload }),
  addInstruction: (payload: Partial<SiteInstruction>) => apiRequest<SiteInstruction>('/api/site-instructions', { method: 'POST', body: payload }),
  updateInstructionStatus: (id: string, status: SiteInstruction['status']) =>
    apiRequest<SiteInstruction>(`/api/site-instructions/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
};

export const qsService = {
  addBoqItem: (payload: Partial<BoqItem>) => apiRequest<BoqItem>('/api/qs/boq', { method: 'POST', body: payload }),
  addMeasurement: (payload: Partial<MeasurementRecord>) => apiRequest<MeasurementRecord>('/api/qs/measurements', { method: 'POST', body: payload }),
  addVariation: (payload: Partial<VariationOrder>) => apiRequest<VariationOrder>('/api/qs/variations', { method: 'POST', body: payload }),
  addValuation: (payload: Partial<ValuationRecord>) => apiRequest<ValuationRecord>('/api/qs/valuations', { method: 'POST', body: payload }),
};

export const governanceService = {
  addRisk: (payload: Partial<RiskItem>) => apiRequest<RiskItem>('/api/risks', { method: 'POST', body: payload }),
  updateRiskStatus: (id: string, status: RiskItem['status']) =>
    apiRequest<RiskItem>(`/api/risks/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
  addContract: (payload: Partial<ContractRecord>) => apiRequest<ContractRecord>('/api/contracts', { method: 'POST', body: payload }),
};

export const workspaceServices = {
  companyUpdate: (patch: Partial<CompanyProfile>) => apiRequest<CompanyProfile>('/api/company', { method: 'PATCH', body: patch }),
  createCustomRole: (role: Partial<RoleDefinition>) => apiRequest<RoleDefinition>('/api/roles/custom', { method: 'POST', body: role }),
  proposeRoleWithAi: (description: string) =>
    apiRequest<{ roleName: string; modules: string[]; permissions: string[]; rationale: string }>('/api/ai/propose-role', {
      method: 'POST',
      body: { description },
    }),
  uploadDocument: (doc: Partial<DocumentItem>) => apiRequest<DocumentItem>('/api/documents', { method: 'POST', body: doc }),
  decideApproval: (id: string, decision: 'approved' | 'rejected' | 'changes_requested', comment: string) =>
    apiRequest<ApprovalItem>(`/api/approvals/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision, comment } }),
  markNotificationRead: (id: string) => apiRequest<void>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => apiRequest<void>('/api/notifications/read-all', { method: 'POST' }),
  sendMessage: (threadId: string, text: string) =>
    apiRequest<MessageThread>(`/api/messages/threads/${encodeURIComponent(threadId)}`, { method: 'POST', body: { text } }),
  sendAiQuery: (prompt: string, projectId?: string | null) =>
    apiRequest<AiMessage>('/api/ai/query', { method: 'POST', body: { prompt, projectId } }),
  reviewAiAction: (messageId: string, status: 'approved_queued' | 'dismissed') =>
    apiRequest<AiMessage>(`/api/ai/actions/${encodeURIComponent(messageId)}/approve`, { method: 'POST', body: { status } }),
  addEstimate: (est: Partial<EngineeringEstimate>) =>
    apiRequest<EngineeringEstimate>('/api/professional/estimates', { method: 'POST', body: est }),
  verifyEstimate: (id: string) =>
    apiRequest<EngineeringEstimate>(`/api/professional/estimates/${encodeURIComponent(id)}/verify`, { method: 'PATCH' }),
  respondInvitation: (id: string, status: 'accepted' | 'declined') =>
    apiRequest<EngineerInvitation>(`/api/professional/invitations/${encodeURIComponent(id)}/respond`, { method: 'POST', body: { status } }),
  addSupplierProduct: (product: SupplierProfile['products'][number]) =>
    apiRequest<SupplierProfile>('/api/suppliers/me/products', { method: 'POST', body: product }),
  requestPlanChange: (planId: SubscriptionState['planId'], planName: string, billingCycle: SubscriptionState['billingCycle']) =>
    apiRequest<SubscriptionState>('/api/billing/change-request', { method: 'POST', body: { planId, planName, billingCycle } }),
  exportReport: (reportType: string, format: 'pdf' | 'csv' | 'xlsx') =>
    apiRequest<{ downloadUrl?: string; jobId?: string }>('/api/reports/export', { method: 'POST', body: { reportType, format } }),
  fetchBootstrap: (): Promise<ApiResult<Partial<WorkspaceSnapshot>>> => apiRequest<Partial<WorkspaceSnapshot>>('/api/workspace/bootstrap'),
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
