import { Router } from 'express';
import { getProjectScope } from '../../core/helpers';
import { sendSuccess } from '../../core/response';
import { sanitizeUserAccount } from '../../core/roles';
import { authenticate } from '../../middleware/authenticate';
import { getRepositories } from '../../repositories/registry';
import type { CashFlowPoint } from '../../repositories/contracts';
import type {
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
  TrainingRecord,
  UserAccount,
  ValuationRecord,
  VariationOrder,
  WarehouseRecord,
} from '../../../src/types/construxa';

interface BootstrapSnapshot {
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
  cashFlowSeries: CashFlowPoint[];
}

export const workspaceRouter = Router();

workspaceRouter.use(authenticate);

// GET /api/v1/workspace/bootstrap — strictly permission-scoped snapshot
workspaceRouter.get('/bootstrap', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const repos = getRepositories();
    const snapshot: Partial<BootstrapSnapshot> = {
      roles: auth.roles,
      notifications: await repos.notifications.list(auth.companyId, auth.userId),
      aiMessages: auth.permissions.has('ai.use') ? await repos.ai.listMessages(auth.companyId, auth.userId) : [],
    };

    if (auth.accountType === 'company' && auth.companyId) {
      const companyId = auth.companyId;
      const scope = getProjectScope(req);
      const perms = auth.permissions;

      snapshot.company = await repos.companies.findById(companyId);
      snapshot.roles = await repos.roles.listForCompany(companyId);

      if (perms.has('settings.roles') || perms.has('workforce.view')) {
        snapshot.users = (await repos.users.listByCompany(companyId)).map(sanitizeUserAccount);
      }
      if (perms.has('projects.view')) {
        snapshot.projects = (await repos.projects.list(companyId, scope, { page: 1, pageSize: 100, sortBy: 'name', sortOrder: 'asc' })).items;
      }
      if (perms.has('tasks.view') || perms.has('tasks.manage') || perms.has('tasks.update_own')) {
        snapshot.tasks = (await repos.tasks.list(companyId, scope, { page: 1, pageSize: 100, sortBy: 'dueDate', sortOrder: 'asc' })).items;
      }
      if (perms.has('finance.view')) {
        snapshot.expenses = (await repos.finance.listExpenses(companyId, scope)).items;
        snapshot.invoices = (await repos.finance.listInvoices(companyId, scope)).items;
        snapshot.bankAccounts = await repos.finance.listBankAccounts(companyId);
        snapshot.cashFlowSeries = await repos.finance.getCashFlowSeries(companyId);
      }
      if (perms.has('materials.manage_stock') || perms.has('warehouse.manage')) {
        snapshot.materials = await repos.inventory.listMaterials(companyId);
        snapshot.stockMovements = await repos.inventory.listMovements(companyId);
        snapshot.warehouses = await repos.inventory.listWarehouses(companyId);
        snapshot.damagedMaterials = await repos.inventory.listDamaged(companyId);
      }
      if (perms.has('procurement.view') || perms.has('procurement.request_material')) {
        snapshot.materialRequests = await repos.procurement.listRequests(companyId, scope);
        snapshot.quotations = await repos.procurement.listQuotations(companyId);
        snapshot.purchaseOrders = await repos.procurement.listPurchaseOrders(companyId, scope);
      }
      if (perms.has('suppliers.view') || perms.has('procurement.view')) {
        snapshot.suppliers = await repos.procurement.listSuppliers();
      }
      if (perms.has('workforce.view') || perms.has('workforce.manage')) {
        snapshot.employees = await repos.workforce.listEmployees(companyId);
        snapshot.leaveRequests = await repos.workforce.listLeaveRequests(companyId);
        snapshot.performanceReviews = await repos.workforce.listPerformanceReviews(companyId);
        snapshot.trainingRecords = await repos.workforce.listTrainingRecords(companyId);
      }
      if (perms.has('hr.recruitment')) {
        snapshot.recruitment = await repos.workforce.listCandidates(companyId);
      }
      if (perms.has('hr.payroll') || perms.has('finance.payroll')) {
        snapshot.payrollRecords = await repos.workforce.listPayrollRecords(companyId);
      }
      if (perms.has('site_reports.view') || perms.has('site_reports.submit')) {
        snapshot.siteReports = await repos.siteOps.listSiteReports(companyId, scope);
        snapshot.siteInstructions = await repos.siteOps.listSiteInstructions(companyId, scope);
      }
      if (perms.has('safety.manage') || perms.has('site_reports.view')) {
        snapshot.safetyIncidents = await repos.siteOps.listSafetyIncidents(companyId, scope);
      }
      if (perms.has('equipment.view') || perms.has('equipment.manage')) {
        snapshot.equipment = await repos.siteOps.listEquipment(companyId);
      }
      if (perms.has('qs.view') || perms.has('qs.manage_boq')) {
        snapshot.boqItems = await repos.qs.listBoqItems(companyId, scope);
        snapshot.measurements = await repos.qs.listMeasurements(companyId, scope);
        snapshot.rateAnalysis = await repos.qs.listRateAnalysis(companyId);
        snapshot.valuations = await repos.qs.listValuations(companyId, scope);
        snapshot.variations = await repos.qs.listVariations(companyId, scope);
      }
      if (perms.has('risk.view') || perms.has('risk.manage')) {
        snapshot.risks = await repos.governance.listRisks(companyId, scope);
      }
      if (perms.has('contracts.view') || perms.has('contracts.manage')) {
        snapshot.contracts = await repos.governance.listContracts(companyId);
      }
      if (perms.has('audit.view')) {
        snapshot.auditLogs = (await repos.audit.list(companyId, { page: 1, pageSize: 100, sortBy: 'timestamp', sortOrder: 'desc' })).items;
      }
      if (perms.has('documents.view') || perms.has('documents.upload')) {
        snapshot.documents = await repos.documents.list(companyId, scope);
      }
      if (perms.has('approvals.view') || perms.has('approvals.decide')) {
        snapshot.approvals = await repos.approvals.list(companyId, scope);
      }
      if (perms.has('communication.view')) {
        snapshot.threads = await repos.communication.listThreads(companyId);
      }
      if (perms.has('subscription.manage')) {
        snapshot.subscription = await repos.companies.getSubscription(companyId);
      }
    } else if (auth.accountType === 'professional') {
      snapshot.engineeringEstimates = await repos.professional.listEstimates(auth.userId);
      snapshot.engineerInvitations = await repos.professional.listInvitations(auth.userId);
    } else if (auth.accountType === 'supplier') {
      const own = await repos.procurement.findSupplierByUserId(auth.userId);
      snapshot.suppliers = own ? [own] : [];
    }

    sendSuccess(res, snapshot, 'Workspace bootstrap loaded.');
  } catch (err) {
    next(err);
  }
});
