/**
 * CONSTRUXA Central Backend — Repository & UnitOfWork Contracts
 *
 * The separate database developer implements these interfaces against PostgreSQL
 * and registers the adapter via registerDatabaseAdapter() in registry.ts.
 *
 * Security rules for every implementation:
 * - Use parameterized SQL queries exclusively.
 * - Always scope company-owned lookups and mutations by companyId.
 * - Never return passwordHash or refreshTokenHash to controllers/clients.
 * - Run multi-step mutations inside UnitOfWork.withTransaction().
 */

import type {
  AccountType,
  AiMessage,
  AiProposedAction,
  ApprovalHistoryItem,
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
  ModuleId,
  NotificationItem,
  PayrollRecord,
  PerformanceReview,
  PermissionKey,
  Project,
  ProjectMilestone,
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
  TaskComment,
  TaskItem,
  TaskStatus,
  TrainingRecord,
  UserAccount,
  ValuationRecord,
  VariationOrder,
  WarehouseRecord,
} from '../../src/types/construxa';

export interface PaginationInput {
  page: number;
  pageSize: number;
  search?: string;
  sortBy?: string;
  sortOrder: 'asc' | 'desc';
  filters?: Record<string, string | number | boolean | undefined>;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectScopeFilter {
  mode: 'all' | 'assigned';
  allowedProjectIds: string[];
}

export interface StoredUserRecord extends UserAccount {
  passwordHash: string;
  twoFactorEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  companyId: string | null;
  refreshTokenHash: string;
  tokenFamilyId: string;
  previousTokenHash: string | null;
  device: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  lastActiveAt: string;
  createdAt: string;
}

export type AuthActionTokenPurpose = 'email_verify' | 'password_reset' | 'account_activate';

export interface AuthActionTokenRecord {
  id: string;
  userId: string;
  purpose: AuthActionTokenPurpose;
  tokenHash: string;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface AuditWriteInput {
  companyId: string | null;
  actorUserId: string | null;
  actorEmail: string;
  actorRoleSnapshot: string;
  module: string;
  action: string;
  targetType: string;
  targetId: string;
  severity: AuditLogEntry['severity'];
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  requestId?: string | null;
}

export interface CreateUserInput {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  title: string;
  accountType: AccountType;
  department: string;
  companyId?: string | null;
  roleIds: string[];
  assignedProjectIds?: string[];
  avatarInitials: string;
  status: UserAccount['status'];
  emailVerified?: boolean;
}

export interface LeadSubmissionRecord {
  id: string;
  type: 'demo_request' | 'contact';
  name: string;
  email: string;
  company?: string;
  phone?: string;
  projectCount?: string;
  message?: string;
  source?: string;
  createdAt: string;
}

export interface CashFlowPoint {
  period: string;
  budget: number;
  actual: number;
  inflow: number;
  outflow: number;
}

export interface BudgetRevisionRecord {
  id: string;
  companyId: string;
  projectId: string;
  projectName: string;
  previousBudget: number;
  proposedBudget: number;
  delta: number;
  reason: string;
  requestedBy: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  createdAt: string;
}

export interface RfqRecord {
  id: string;
  rfqNumber: string;
  companyId: string;
  requestId: string;
  materialName: string;
  specification: string;
  quantity: number;
  unit: string;
  dueDate: string;
  supplierIds: string[];
  status: 'open' | 'closed' | 'awarded';
  createdBy: string;
  createdAt: string;
}

export interface StoredDocumentRecord extends DocumentItem {
  storageKey?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface IUserRepository {
  findById(id: string): Promise<StoredUserRecord | null>;
  findByEmail(email: string): Promise<StoredUserRecord | null>;
  listByCompany(companyId: string): Promise<StoredUserRecord[]>;
  create(input: CreateUserInput): Promise<StoredUserRecord>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  updateStatus(userId: string, status: UserAccount['status']): Promise<StoredUserRecord | null>;
  markEmailVerified(userId: string): Promise<void>;
  enableTwoFactor(userId: string): Promise<void>;
  assignRoles(userId: string, companyId: string | null, roleIds: string[], grantedBy: string | null): Promise<void>;
}

export interface ISessionRepository {
  create(session: Omit<AuthSessionRecord, 'createdAt' | 'lastActiveAt' | 'revokedAt' | 'revokeReason'>): Promise<AuthSessionRecord>;
  findById(sessionId: string): Promise<AuthSessionRecord | null>;
  findByRefreshTokenHash(hash: string): Promise<AuthSessionRecord | null>;
  findByPreviousTokenHash(hash: string): Promise<AuthSessionRecord | null>;
  rotateToken(sessionId: string, previousHash: string, newHash: string, newExpiresAt: string): Promise<AuthSessionRecord>;
  revokeSession(sessionId: string, reason: string): Promise<void>;
  revokeFamily(tokenFamilyId: string, reason: string): Promise<void>;
  revokeAllForUser(userId: string, reason: string): Promise<void>;
  listActiveForUser(userId: string): Promise<AuthSessionRecord[]>;
}

export interface IAuthActionTokenRepository {
  create(input: Omit<AuthActionTokenRecord, 'id' | 'consumedAt' | 'createdAt'>): Promise<AuthActionTokenRecord>;
  findValidByHash(tokenHash: string, purpose: AuthActionTokenPurpose): Promise<AuthActionTokenRecord | null>;
  markConsumed(id: string): Promise<void>;
}

export interface ILeadRepository {
  create(input: Omit<LeadSubmissionRecord, 'id' | 'createdAt'>): Promise<LeadSubmissionRecord>;
}

export interface ICompanyRepository {
  findById(companyId: string): Promise<CompanyProfile | null>;
  create(input: Partial<CompanyProfile> & { name: string }): Promise<CompanyProfile>;
  update(companyId: string, patch: Partial<CompanyProfile>): Promise<CompanyProfile | null>;
  getSubscription(companyId: string): Promise<SubscriptionState | null>;
  saveSubscription(companyId: string, subscription: SubscriptionState): Promise<SubscriptionState>;
}

export interface IRoleRepository {
  listForCompany(companyId: string | null): Promise<RoleDefinition[]>;
  findById(companyId: string | null, roleId: string): Promise<RoleDefinition | null>;
  findByIds(companyId: string | null, roleIds: string[]): Promise<RoleDefinition[]>;
  createCustom(companyId: string, role: {
    name: string;
    description: string;
    department?: string;
    projectScope: 'all' | 'assigned';
    modules: ModuleId[];
    permissions: PermissionKey[];
  }): Promise<RoleDefinition>;
  updateCustom(companyId: string, roleId: string, patch: {
    name?: string;
    description?: string;
    department?: string;
    projectScope?: 'all' | 'assigned';
    modules?: ModuleId[];
    permissions?: PermissionKey[];
  }): Promise<RoleDefinition | null>;
  deleteCustom(companyId: string, roleId: string): Promise<boolean>;
}

export interface IProjectRepository {
  list(companyId: string, scope: ProjectScopeFilter, pagination: PaginationInput): Promise<PaginatedResult<Project>>;
  findById(companyId: string, projectId: string): Promise<Project | null>;
  isMember(companyId: string, projectId: string, userId: string): Promise<boolean>;
  create(companyId: string, input: Omit<Project, 'id' | 'lastUpdated'>): Promise<Project>;
  update(companyId: string, projectId: string, patch: Partial<Project>): Promise<Project | null>;
  archive(companyId: string, projectId: string): Promise<Project | null>;
  addMilestone(companyId: string, projectId: string, milestone: Omit<ProjectMilestone, 'id'>): Promise<Project | null>;
  addMember(companyId: string, projectId: string, userId: string): Promise<Project | null>;
  removeMember(companyId: string, projectId: string, userId: string): Promise<Project | null>;
}

export interface ITaskRepository {
  list(companyId: string, scope: ProjectScopeFilter, pagination: PaginationInput): Promise<PaginatedResult<TaskItem>>;
  findById(companyId: string, taskId: string): Promise<TaskItem | null>;
  create(companyId: string, input: Omit<TaskItem, 'id' | 'comments'>): Promise<TaskItem>;
  updateStatus(companyId: string, taskId: string, status: TaskStatus): Promise<TaskItem | null>;
  addComment(companyId: string, taskId: string, comment: Omit<TaskComment, 'id'>): Promise<TaskItem | null>;
}

export interface IFinanceRepository {
  listExpenses(companyId: string, scope: ProjectScopeFilter, pagination?: PaginationInput): Promise<PaginatedResult<ExpenseRecord>>;
  findExpenseById(companyId: string, expenseId: string): Promise<ExpenseRecord | null>;
  createExpense(companyId: string, input: Omit<ExpenseRecord, 'id'>): Promise<ExpenseRecord>;
  updateExpenseStatus(companyId: string, expenseId: string, status: ExpenseRecord['status']): Promise<ExpenseRecord | null>;
  markExpensePaid(companyId: string, expenseId: string): Promise<ExpenseRecord | null>;
  listInvoices(companyId: string, scope: ProjectScopeFilter, pagination?: PaginationInput): Promise<PaginatedResult<InvoiceRecord>>;
  createInvoice(companyId: string, input: Omit<InvoiceRecord, 'id'>): Promise<InvoiceRecord>;
  listBankAccounts(companyId: string): Promise<BankAccountRecord[]>;
  listBudgetRevisions(companyId: string, scope: ProjectScopeFilter): Promise<BudgetRevisionRecord[]>;
  createBudgetRevision(companyId: string, input: Omit<BudgetRevisionRecord, 'id' | 'companyId' | 'createdAt'>): Promise<BudgetRevisionRecord>;
  getCashFlowSeries(companyId: string): Promise<CashFlowPoint[]>;
}

export interface IProcurementRepository {
  listRequests(companyId: string, scope: ProjectScopeFilter): Promise<MaterialRequest[]>;
  findRequestById(companyId: string, requestId: string): Promise<MaterialRequest | null>;
  createRequest(companyId: string, input: Omit<MaterialRequest, 'id' | 'createdAt'>): Promise<MaterialRequest>;
  updateRequestStage(companyId: string, requestId: string, stage: MaterialRequest['stage']): Promise<MaterialRequest | null>;
  listRfqs(companyId: string): Promise<RfqRecord[]>;
  listRfqsForSupplier(supplierId: string): Promise<RfqRecord[]>;
  createRfq(companyId: string, input: Omit<RfqRecord, 'id' | 'companyId' | 'createdAt'>): Promise<RfqRecord>;
  listQuotations(companyId: string): Promise<SupplierQuotation[]>;
  createQuotation(companyId: string, input: Omit<SupplierQuotation, 'id' | 'submittedAt'>): Promise<SupplierQuotation>;
  listPurchaseOrders(companyId: string, scope: ProjectScopeFilter): Promise<PurchaseOrder[]>;
  findPurchaseOrderById(companyId: string, poId: string): Promise<PurchaseOrder | null>;
  createPurchaseOrder(companyId: string, input: Omit<PurchaseOrder, 'id' | 'createdAt'>): Promise<PurchaseOrder>;
  updatePurchaseOrderStatus(companyId: string, poId: string, status: PurchaseOrder['status']): Promise<PurchaseOrder | null>;
  updatePurchaseOrderDelivery(companyId: string, poId: string, status: PurchaseOrder['status'], progress: number): Promise<PurchaseOrder | null>;
  listSuppliers(): Promise<SupplierProfile[]>;
  findSupplierById(supplierId: string): Promise<SupplierProfile | null>;
  findSupplierByUserId(userId: string): Promise<SupplierProfile | null>;
  createSupplier(userId: string, input: Omit<SupplierProfile, 'id'>): Promise<SupplierProfile>;
  addSupplierProduct(supplierId: string, product: SupplierProfile['products'][number]): Promise<SupplierProfile | null>;
}

export interface IInventoryRepository {
  listMaterials(companyId: string): Promise<MaterialItem[]>;
  findMaterialById(companyId: string, materialId: string): Promise<MaterialItem | null>;
  createMaterial(companyId: string, input: Omit<MaterialItem, 'id' | 'lastMovement'>): Promise<MaterialItem>;
  adjustMaterialQty(companyId: string, materialId: string, newQty: number, lastMovement: string): Promise<MaterialItem | null>;
  listWarehouses(companyId: string): Promise<WarehouseRecord[]>;
  listMovements(companyId: string): Promise<StockMovement[]>;
  createMovement(companyId: string, input: Omit<StockMovement, 'id'>): Promise<StockMovement>;
  listDamaged(companyId: string): Promise<DamagedMaterialRecord[]>;
  createDamaged(companyId: string, input: Omit<DamagedMaterialRecord, 'id'>): Promise<DamagedMaterialRecord>;
}

export interface IWorkforceRepository {
  listEmployees(companyId: string): Promise<EmployeeRecord[]>;
  findEmployeeById(companyId: string, employeeId: string): Promise<EmployeeRecord | null>;
  createEmployee(companyId: string, input: Omit<EmployeeRecord, 'id'>): Promise<EmployeeRecord>;
  updateEmployeeStatus(companyId: string, employeeId: string, status: EmployeeRecord['status']): Promise<EmployeeRecord | null>;
  listLeaveRequests(companyId: string): Promise<LeaveRequest[]>;
  findLeaveRequestById(companyId: string, leaveId: string): Promise<LeaveRequest | null>;
  createLeaveRequest(companyId: string, input: Omit<LeaveRequest, 'id'>): Promise<LeaveRequest>;
  updateLeaveStatus(companyId: string, leaveId: string, status: LeaveRequest['status']): Promise<LeaveRequest | null>;
  listCandidates(companyId: string): Promise<RecruitmentCandidate[]>;
  createCandidate(companyId: string, input: Omit<RecruitmentCandidate, 'id'>): Promise<RecruitmentCandidate>;
  updateCandidateStage(companyId: string, candidateId: string, stage: RecruitmentCandidate['stage']): Promise<RecruitmentCandidate | null>;
  listPerformanceReviews(companyId: string): Promise<PerformanceReview[]>;
  listTrainingRecords(companyId: string): Promise<TrainingRecord[]>;
  listPayrollRecords(companyId: string): Promise<PayrollRecord[]>;
  findPayrollById(companyId: string, payrollId: string): Promise<PayrollRecord | null>;
  updatePayrollStatus(companyId: string, payrollId: string, status: PayrollRecord['status']): Promise<PayrollRecord | null>;
}

export interface ISiteOpsRepository {
  listSiteReports(companyId: string, scope: ProjectScopeFilter): Promise<SiteReport[]>;
  createSiteReport(companyId: string, input: Omit<SiteReport, 'id'>): Promise<SiteReport>;
  listSafetyIncidents(companyId: string, scope: ProjectScopeFilter): Promise<SafetyIncident[]>;
  createSafetyIncident(companyId: string, input: Omit<SafetyIncident, 'id'>): Promise<SafetyIncident>;
  listSiteInstructions(companyId: string, scope: ProjectScopeFilter): Promise<SiteInstruction[]>;
  findSiteInstructionById(companyId: string, instructionId: string): Promise<SiteInstruction | null>;
  createSiteInstruction(companyId: string, input: Omit<SiteInstruction, 'id'>): Promise<SiteInstruction>;
  updateSiteInstructionStatus(companyId: string, instructionId: string, status: SiteInstruction['status']): Promise<SiteInstruction | null>;
  listEquipment(companyId: string): Promise<EquipmentItem[]>;
  createEquipment(companyId: string, input: Omit<EquipmentItem, 'id'>): Promise<EquipmentItem>;
}

export interface IQsRepository {
  listBoqItems(companyId: string, scope: ProjectScopeFilter): Promise<BoqItem[]>;
  createBoqItem(companyId: string, input: Omit<BoqItem, 'id'>): Promise<BoqItem>;
  listMeasurements(companyId: string, scope: ProjectScopeFilter): Promise<MeasurementRecord[]>;
  createMeasurement(companyId: string, input: Omit<MeasurementRecord, 'id'>): Promise<MeasurementRecord>;
  listRateAnalysis(companyId: string): Promise<RateAnalysisItem[]>;
  listValuations(companyId: string, scope: ProjectScopeFilter): Promise<ValuationRecord[]>;
  createValuation(companyId: string, input: Omit<ValuationRecord, 'id'>): Promise<ValuationRecord>;
  listVariations(companyId: string, scope: ProjectScopeFilter): Promise<VariationOrder[]>;
  findVariationById(companyId: string, variationId: string): Promise<VariationOrder | null>;
  createVariation(companyId: string, input: Omit<VariationOrder, 'id'>): Promise<VariationOrder>;
  updateVariationStatus(companyId: string, variationId: string, status: VariationOrder['status']): Promise<VariationOrder | null>;
}

export interface IGovernanceRepository {
  listRisks(companyId: string, scope: ProjectScopeFilter): Promise<RiskItem[]>;
  findRiskById(companyId: string, riskId: string): Promise<RiskItem | null>;
  createRisk(companyId: string, input: Omit<RiskItem, 'id'>): Promise<RiskItem>;
  updateRiskStatus(companyId: string, riskId: string, status: RiskItem['status']): Promise<RiskItem | null>;
  listContracts(companyId: string): Promise<ContractRecord[]>;
  createContract(companyId: string, input: Omit<ContractRecord, 'id'>): Promise<ContractRecord>;
}

export interface IDocumentRepository {
  list(companyId: string, scope: ProjectScopeFilter): Promise<StoredDocumentRecord[]>;
  findById(companyId: string, documentId: string): Promise<StoredDocumentRecord | null>;
  create(companyId: string, input: Omit<StoredDocumentRecord, 'id'>): Promise<StoredDocumentRecord>;
  updateApprovalStatus(companyId: string, documentId: string, status: DocumentItem['approvalStatus']): Promise<StoredDocumentRecord | null>;
}

export interface ICommunicationRepository {
  listThreads(companyId: string): Promise<MessageThread[]>;
  findThreadById(companyId: string, threadId: string): Promise<MessageThread | null>;
  appendMessage(companyId: string, threadId: string, message: Omit<MessageThread['messages'][number], 'id'>): Promise<MessageThread | null>;
}

export interface INotificationRepository {
  list(companyId: string | null, userId: string): Promise<NotificationItem[]>;
  create(companyId: string | null, userId: string | null, input: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>): Promise<NotificationItem>;
  markRead(companyId: string | null, userId: string, notificationId: string): Promise<NotificationItem | null>;
  markAllRead(companyId: string | null, userId: string): Promise<number>;
}

export interface IApprovalRepository {
  list(companyId: string, scope: ProjectScopeFilter): Promise<ApprovalItem[]>;
  findById(companyId: string, approvalId: string): Promise<ApprovalItem | null>;
  create(companyId: string, input: Omit<ApprovalItem, 'id' | 'submittedAt'>): Promise<ApprovalItem>;
  decide(companyId: string, approvalId: string, status: ApprovalItem['status'], historyEntry: ApprovalHistoryItem): Promise<ApprovalItem | null>;
}

export interface IAiRepository {
  listMessages(companyId: string | null, userId: string): Promise<AiMessage[]>;
  findMessageById(companyId: string | null, userId: string, messageId: string): Promise<AiMessage | null>;
  createMessage(companyId: string | null, userId: string, input: Omit<AiMessage, 'id' | 'timestamp'>): Promise<AiMessage>;
  updateProposedActionStatus(
    companyId: string | null,
    userId: string,
    messageId: string,
    status: AiProposedAction['status']
  ): Promise<AiMessage | null>;
}

export interface IProfessionalRepository {
  listEstimates(userId: string): Promise<EngineeringEstimate[]>;
  findEstimateById(userId: string, estimateId: string): Promise<EngineeringEstimate | null>;
  createEstimate(userId: string, input: Omit<EngineeringEstimate, 'id' | 'updatedAt'>): Promise<EngineeringEstimate>;
  verifyEstimate(userId: string, estimateId: string): Promise<EngineeringEstimate | null>;
  listInvitations(userId: string): Promise<EngineerInvitation[]>;
  findInvitationById(userId: string, invitationId: string): Promise<EngineerInvitation | null>;
  respondInvitation(userId: string, invitationId: string, status: 'accepted' | 'declined'): Promise<EngineerInvitation | null>;
}

export interface IAuditRepository {
  record(entry: AuditWriteInput): Promise<AuditLogEntry>;
  list(companyId: string, pagination: PaginationInput): Promise<PaginatedResult<AuditLogEntry>>;
}

export interface RepositorySet {
  users: IUserRepository;
  sessions: ISessionRepository;
  actionTokens: IAuthActionTokenRepository;
  leads: ILeadRepository;
  companies: ICompanyRepository;
  roles: IRoleRepository;
  projects: IProjectRepository;
  tasks: ITaskRepository;
  finance: IFinanceRepository;
  procurement: IProcurementRepository;
  inventory: IInventoryRepository;
  workforce: IWorkforceRepository;
  siteOps: ISiteOpsRepository;
  qs: IQsRepository;
  governance: IGovernanceRepository;
  documents: IDocumentRepository;
  communication: ICommunicationRepository;
  notifications: INotificationRepository;
  approvals: IApprovalRepository;
  ai: IAiRepository;
  professional: IProfessionalRepository;
  audit: IAuditRepository;
}

export interface UnitOfWork {
  withTransaction<T>(fn: (repos: RepositorySet) => Promise<T>): Promise<T>;
}

export interface DatabaseAdapter {
  readonly name: string;
  readonly isConnected: boolean;
  readonly repositories: RepositorySet;
  readonly unitOfWork: UnitOfWork;
  healthCheck(): Promise<{ connected: boolean; latencyMs?: number; details?: string }>;
}
