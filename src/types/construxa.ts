/**
 * CONSTRUXA Domain Models & Type Contracts
 *
 * Compatible with future REST/GraphQL backend integration.
 * All financial, approval, and permission fields mirror authoritative backend contracts.
 */

export type AccountType = 'company' | 'professional' | 'supplier';

export type BuiltInRoleId =
  | 'ceo'
  | 'project_manager'
  | 'procurement_officer'
  | 'site_manager'
  | 'finance_manager'
  | 'hr_manager'
  | 'quantity_surveyor'
  | 'storekeeper'
  | 'employee'
  | 'private_engineer'
  | 'supplier';

export type PermissionKey =
  | 'overview.view'
  | 'projects.view'
  | 'projects.create'
  | 'projects.edit'
  | 'projects.compare'
  | 'finance.view'
  | 'finance.record_expense'
  | 'finance.manage_budget'
  | 'finance.approve'
  | 'finance.invoices'
  | 'finance.payments'
  | 'finance.payroll'
  | 'procurement.view'
  | 'procurement.request_material'
  | 'procurement.manage_rfq'
  | 'procurement.create_po'
  | 'procurement.approve_po'
  | 'contracts.view'
  | 'contracts.manage'
  | 'materials.manage_stock'
  | 'warehouse.manage'
  | 'suppliers.view'
  | 'suppliers.manage_own'
  | 'equipment.view'
  | 'equipment.manage'
  | 'workforce.view'
  | 'workforce.manage'
  | 'workforce.approve_leave'
  | 'hr.recruitment'
  | 'hr.payroll'
  | 'hr.performance'
  | 'tasks.view'
  | 'tasks.manage'
  | 'tasks.update_own'
  | 'site_reports.view'
  | 'site_reports.submit'
  | 'safety.manage'
  | 'qs.view'
  | 'qs.manage_boq'
  | 'qs.valuations'
  | 'qs.variations'
  | 'risk.view'
  | 'risk.manage'
  | 'audit.view'
  | 'documents.view'
  | 'documents.upload'
  | 'documents.approve'
  | 'communication.view'
  | 'reports.view'
  | 'approvals.view'
  | 'approvals.decide'
  | 'ai.use'
  | 'settings.company'
  | 'settings.roles'
  | 'subscription.manage';

export type ModuleId =
  | 'overview'
  | 'projects'
  | 'finance'
  | 'procurement'
  | 'workforce'
  | 'tasks'
  | 'documents'
  | 'communication'
  | 'reports'
  | 'settings'
  | 'qs'
  | 'inventory'
  | 'equipment'
  | 'site_ops'
  | 'contracts'
  | 'risk';

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  isCustom: boolean;
  department?: string;
  permissions: PermissionKey[];
  modules: ModuleId[];
  projectScope: 'all' | 'assigned';
  createdAt?: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  accountType: AccountType;
  roleIds: string[];
  department: string;
  assignedProjectIds: string[];
  companyId?: string;
  avatarInitials: string;
  status: 'active' | 'invited' | 'suspended';
  emailVerified: boolean;
}

export interface CompanyProfile {
  id: string;
  name: string;
  registrationNumber: string;
  companyType: string;
  industry: string;
  location: string;
  country: string;
  email: string;
  phone: string;
  website: string;
  description: string;
  size: string;
  currency: string;
  dateFormat: string;
  language: string;
  fiscalYearStart: string;
  logoText: string;
  departments: DepartmentConfig[];
  onboardingComplete: boolean;
  onboardingChecklist: {
    profileComplete: boolean;
    departmentsSetup: boolean;
    employeesInvited: boolean;
    configComplete: boolean;
    firstProjectCreated: boolean;
  };
}

export interface DepartmentConfig {
  id: string;
  name: string;
  headName: string;
  headRole: string;
  budgetAllocation: number;
  memberCount: number;
}

export type ProjectStatus = 'planning' | 'active' | 'at_risk' | 'delayed' | 'completed';

export interface ProjectMilestone {
  id: string;
  title: string;
  phase: string;
  startDate: string;
  dueDate: string;
  progress: number;
  status: 'completed' | 'in_progress' | 'delayed' | 'upcoming';
  owner: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  client: string;
  location: string;
  classification: string;
  description: string;
  managerId: string;
  managerName: string;
  teamMemberIds: string[];
  budget: number;
  spent: number;
  committed: number;
  revenue: number;
  status: ProjectStatus;
  progress: number;
  plannedProgress: number;
  startDate: string;
  expectedCompletion: string;
  actualCompletion?: string;
  riskLevel: 'low' | 'moderate' | 'high';
  milestones: ProjectMilestone[];
  materialCost: number;
  laborCost: number;
  equipmentCost: number;
  subcontractorCost: number;
  lastUpdated: string;
}

export type TaskStatus =
  | 'not_started'
  | 'in_progress'
  | 'under_review'
  | 'completed'
  | 'delayed'
  | 'cancelled';

export interface TaskComment {
  id: string;
  author: string;
  role: string;
  text: string;
  timestamp: string;
}

export interface TaskItem {
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  assigneeId: string;
  assigneeName: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: TaskStatus;
  startDate: string;
  dueDate: string;
  progress: number;
  attachments: string[];
  comments: TaskComment[];
}

export type ExpenseStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'changes_requested' | 'paid';

export interface ExpenseRecord {
  id: string;
  reference: string;
  projectId: string;
  projectName: string;
  category: 'Materials' | 'Labor' | 'Equipment' | 'Subcontractor' | 'Permits' | 'Transport' | 'Site Ops';
  description: string;
  amount: number;
  date: string;
  submittedBy: string;
  receiptName?: string;
  status: ExpenseStatus;
  paymentRecorded: boolean;
  notes?: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  type: 'receivable' | 'payable';
  counterparty: string;
  projectId: string;
  projectName: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue';
  paidAmount: number;
  description: string;
}

export interface BankAccountRecord {
  id: string;
  accountName: string;
  bankName: string;
  accountNumberMasked: string;
  currency: string;
  balance: number;
  accountType: 'Operating' | 'Project Escrow' | 'Payroll' | 'Reserve';
  lastReconciled: string;
}

export interface MaterialItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  specification: string;
  unit: string;
  availableQty: number;
  requiredQty: number;
  reorderLevel: number;
  unitEstimate: number;
  location: string;
  warehouseId?: string;
  lastMovement: string;
}

export interface StockMovement {
  id: string;
  materialId: string;
  materialName: string;
  type: 'receipt' | 'issuance' | 'transfer' | 'consumption';
  quantity: number;
  unit: string;
  projectName: string;
  fromLocation?: string;
  toLocation?: string;
  date: string;
  recordedBy: string;
  reference: string;
}

export interface WarehouseRecord {
  id: string;
  name: string;
  location: string;
  managerName: string;
  capacityPercent: number;
  skuCount: number;
  status: 'active' | 'maintenance';
}

export interface DamagedMaterialRecord {
  id: string;
  materialName: string;
  sku: string;
  quantity: number;
  unit: string;
  warehouseName: string;
  cause: string;
  reportedDate: string;
  reportedBy: string;
  status: 'quarantined' | 'written_off' | 'claim_pending';
}

export type ProcurementStage =
  | 'requested'
  | 'manager_approved'
  | 'rfq_sent'
  | 'quotes_received'
  | 'po_pending_approval'
  | 'ordered'
  | 'in_transit'
  | 'received';

export interface MaterialRequest {
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  requestedBy: string;
  materialName: string;
  specification: string;
  quantity: number;
  unit: string;
  neededBy: string;
  estimatedTotal: number;
  stage: ProcurementStage;
  notes: string;
  createdAt: string;
}

export interface SupplierQuotation {
  id: string;
  requestId: string;
  supplierId: string;
  supplierName: string;
  materialName: string;
  specificationMatch: 'exact' | 'equivalent' | 'partial_diff';
  specNotes: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  deliveryCost: number;
  totalPrice: number;
  deliveryDays: number;
  availability: 'in_stock' | 'limited' | 'backorder';
  validUntil: string;
  qualityCertification: string;
  submittedAt: string;
  status: 'pending' | 'submitted' | 'shortlisted' | 'awarded' | 'declined';
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  requestId: string;
  projectId: string;
  projectName: string;
  supplierId: string;
  supplierName: string;
  materialSummary: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  deliveryCost: number;
  totalAmount: number;
  deliveryLocation: string;
  expectedDelivery: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'dispatched' | 'in_transit' | 'delivered' | 'changes_requested';
  deliveryProgress: number;
  createdAt: string;
  createdBy: string;
}

export interface SupplierProfile {
  id: string;
  businessName: string;
  registrationNumber: string;
  location: string;
  contactName: string;
  email: string;
  phone: string;
  categories: string[];
  deliveryCapability: string;
  verificationStatus: 'pending_review' | 'unverified_demo' | 'documents_submitted';
  products: {
    id: string;
    name: string;
    specification: string;
    unit: string;
    indicativePrice: number;
    stockStatus: 'in_stock' | 'made_to_order' | 'limited';
  }[];
  documents: string[];
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  position: string;
  department: string;
  roleIds: string[];
  assignedProjectIds: string[];
  status: 'active' | 'on_leave' | 'invited' | 'inactive';
  attendanceRate: number;
  shift: string;
  joinDate: string;
  documents: string[];
  monthlySalary?: number;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  type: 'Annual' | 'Sick' | 'Emergency' | 'Unpaid';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface RecruitmentCandidate {
  id: string;
  name: string;
  roleApplied: string;
  department: string;
  stage: 'applied' | 'screening' | 'interview' | 'offer' | 'hired';
  experienceYears: number;
  email: string;
  submittedDate: string;
}

export interface PerformanceReview {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  period: string;
  reviewer: string;
  rating: 'Exceeds Expectations' | 'Meets Expectations' | 'Needs Development';
  notes: string;
  status: 'completed' | 'in_review';
}

export interface TrainingRecord {
  id: string;
  title: string;
  category: 'Safety' | 'Technical' | 'Compliance' | 'Leadership';
  participants: number;
  scheduledDate: string;
  provider: string;
  status: 'upcoming' | 'completed' | 'in_progress';
}

export interface PayrollRecord {
  id: string;
  period: string;
  department: string;
  headcount: number;
  grossAmount: number;
  deductions: number;
  netPayable: number;
  status: 'draft' | 'hr_prepared' | 'finance_approved' | 'paid';
}

export interface SiteReport {
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  reportType: 'Daily' | 'Weekly' | 'Monthly';
  date: string;
  submittedBy: string;
  weather: string;
  workersPresent: number;
  workCompleted: string;
  workRemaining: string;
  materialsUsed: string;
  safetyObservations: string;
  delaysOrIssues: string;
  inspectionStatus: 'passed' | 'attention_needed' | 'pending';
  photoLabels: string[];
  managerFeedback?: string;
}

export interface EquipmentItem {
  id: string;
  code: string;
  name: string;
  category: 'Heavy Plant' | 'Lifting' | 'Concrete' | 'Power & Tools' | 'Vehicles';
  assignedProject: string;
  operator: string;
  utilizationPercent: number;
  nextMaintenance: string;
  status: 'active' | 'maintenance' | 'idle' | 'delayed';
}

export interface SafetyIncident {
  id: string;
  reference: string;
  projectId: string;
  projectName: string;
  type: 'Near Miss' | 'Inspection Finding' | 'PPE Breach' | 'Minor Injury' | 'Equipment Hazard';
  severity: 'low' | 'moderate' | 'high';
  description: string;
  reportedBy: string;
  date: string;
  correctiveAction: string;
  status: 'open' | 'in_progress' | 'closed';
}

export interface SiteInstruction {
  id: string;
  reference: string;
  projectId: string;
  projectName: string;
  title: string;
  issuedBy: string;
  assignedTo: string;
  dateIssued: string;
  dueDate: string;
  details: string;
  status: 'open' | 'acknowledged' | 'completed';
}

export interface BoqItem {
  id: string;
  itemCode: string;
  projectId: string;
  projectName: string;
  section: string;
  description: string;
  unit: string;
  plannedQty: number;
  measuredQty: number;
  unitRate: number;
  plannedTotal: number;
  actualCost: number;
  status: 'on_track' | 'overrun' | 'pending_measurement';
}

export interface MeasurementRecord {
  id: string;
  reference: string;
  projectId: string;
  projectName: string;
  boqCode: string;
  description: string;
  dimensionSpec: string;
  quantity: number;
  unit: string;
  measuredBy: string;
  date: string;
  status: 'draft' | 'verified' | 'submitted';
}

export interface RateAnalysisItem {
  id: string;
  code: string;
  trade: string;
  description: string;
  unit: string;
  materialCost: number;
  laborCost: number;
  equipmentCost: number;
  overheadPct: number;
  totalRate: number;
  lastUpdated: string;
}

export interface ValuationRecord {
  id: string;
  certificateNo: string;
  projectId: string;
  projectName: string;
  period: string;
  grossWorkDone: number;
  retentionAmount: number;
  previousCertified: number;
  netCertified: number;
  status: 'draft' | 'submitted' | 'certified' | 'paid';
  date: string;
}

export interface VariationOrder {
  id: string;
  voNumber: string;
  projectId: string;
  projectName: string;
  title: string;
  reason: string;
  costImpact: number;
  scheduleImpactDays: number;
  submittedBy: string;
  date: string;
  status: 'draft' | 'pending_review' | 'approved' | 'rejected';
}

export interface RiskItem {
  id: string;
  code: string;
  projectId?: string;
  projectName: string;
  category: 'Schedule' | 'Financial' | 'Procurement' | 'Safety' | 'Compliance' | 'Technical';
  title: string;
  probability: 'low' | 'moderate' | 'high';
  impact: 'low' | 'moderate' | 'high';
  owner: string;
  mitigationPlan: string;
  status: 'open' | 'mitigating' | 'closed';
}

export interface ContractRecord {
  id: string;
  contractNumber: string;
  title: string;
  type: 'Client Main Contract' | 'Supplier Framework' | 'Subcontractor Agreement' | 'Consultant';
  counterparty: string;
  projectName: string;
  value: number;
  startDate: string;
  endDate: string;
  status: 'active' | 'pending_review' | 'expiring_soon' | 'closed';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  module: string;
  action: string;
  target: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface EngineerInvitation {
  id: string;
  companyName: string;
  projectName: string;
  scope: string;
  invitedBy: string;
  date: string;
  feeArrangement: string;
  status: 'pending' | 'accepted' | 'declined';
}

export interface DocumentItem {
  id: string;
  title: string;
  category:
    | 'Contracts'
    | 'Drawings'
    | 'Technical Specifications'
    | 'Invoices'
    | 'Purchase Orders'
    | 'Receipts'
    | 'Site Reports'
    | 'Employee Documents'
    | 'Project Documents'
    | 'Supplier Documents'
    | 'Financial Reports'
    | 'BOQ & Valuations';
  projectId?: string;
  projectName?: string;
  version: string;
  uploadedBy: string;
  updatedAt: string;
  size: string;
  accessLevel: 'Executive' | 'Project Team' | 'Finance Only' | 'Public Client';
  approvalStatus: 'approved' | 'pending_review' | 'draft';
  fileType: string;
  versions: { version: string; date: string; author: string; note: string }[];
}

export type ApprovalType =
  | 'purchase_order'
  | 'expense'
  | 'material_request'
  | 'budget_revision'
  | 'leave_request'
  | 'document'
  | 'project_change'
  | 'variation_order'
  | 'payroll';

export interface ApprovalHistoryItem {
  actor: string;
  action: string;
  comment: string;
  timestamp: string;
}

export interface ApprovalItem {
  id: string;
  reference: string;
  type: ApprovalType;
  title: string;
  description: string;
  requester: string;
  projectId?: string;
  projectName?: string;
  amount?: number;
  supportingDocs: string[];
  submittedAt: string;
  requiredApproverRole: string;
  status: 'pending' | 'approved' | 'rejected' | 'changes_requested';
  linkedEntityId?: string;
  history: ApprovalHistoryItem[];
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'approval' | 'project' | 'procurement' | 'finance' | 'task' | 'system' | 'hr' | 'inventory' | 'qs';
  timestamp: string;
  read: boolean;
  targetRoute: string;
}

export interface MessageThread {
  id: string;
  title: string;
  channel: 'project' | 'procurement' | 'supplier' | 'announcement' | 'direct';
  projectName?: string;
  participants: string[];
  messages: {
    id: string;
    sender: string;
    role: string;
    text: string;
    timestamp: string;
  }[];
  unreadCount: number;
}

export interface AiSourceClaim {
  label: string;
  kind: 'verified' | 'user_provided' | 'estimated' | 'recommendation' | 'missing';
}

export interface AiProposedAction {
  id: string;
  title: string;
  actionType: 'create_task' | 'prepare_material_request' | 'draft_expense' | 'generate_report' | 'project_summary';
  reason: string;
  affectedProject: string;
  relevantData: string;
  expectedConsequence: string;
  status: 'pending_review' | 'approved_queued' | 'dismissed';
  payload?: Record<string, string | number>;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  contextLabel?: string;
  findings?: string[];
  claims?: AiSourceClaim[];
  proposedAction?: AiProposedAction;
}

export interface EngineeringEstimate {
  id: string;
  projectName: string;
  clientName: string;
  elementType: string;
  volumeOrArea: string;
  status: 'verified_by_engineer' | 'ai_draft_needs_review';
  estimatedCost: number;
  notes: string;
  updatedAt: string;
}

export interface SubscriptionState {
  planId: 'starter' | 'growth' | 'enterprise';
  planName: string;
  status: 'trial_demo' | 'pending_backend_billing' | 'active';
  billingCycle: 'monthly' | 'annual';
  renewalDate: string;
  seatsUsed: number;
  seatsLimit: number;
  projectsUsed: number;
  projectsLimit: number;
  storageUsedGb: number;
  storageLimitGb: number;
}

export interface JourneySpec {
  id: number;
  title: string;
  userType: string;
  entryPoint: string;
  startingRoute: string;
  requiredInfo: string;
  keyActions: string[];
  destinationRoutes: string[];
  backendContract: string;
  permissions: string;
  notifications: string;
  successState: string;
  failureState: string;
  nextAction: string;
}
