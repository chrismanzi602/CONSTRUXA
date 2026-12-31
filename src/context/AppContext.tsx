import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BUILT_IN_ROLES } from '../config/roles';
import {
  authService,
  financeService,
  governanceService,
  inventoryService,
  procurementService,
  projectsService,
  qsService,
  siteOpsService,
  tasksService,
  workforceService,
  workspaceServices,
  WorkspaceSnapshot,
} from '../services/apiAdapter';
import {
  ApiResult,
  isApiConfigured,
  registerUnauthorizedHandler,
  setAccessToken,
} from '../services/apiClient';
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
  ModuleId,
  NotificationItem,
  PayrollRecord,
  PerformanceReview,
  PermissionKey,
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

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated';
export type DataStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

const EMPTY_COMPANY: CompanyProfile = {
  id: '',
  name: '',
  registrationNumber: '',
  companyType: '',
  industry: '',
  location: '',
  country: '',
  email: '',
  phone: '',
  website: '',
  description: '',
  size: '',
  currency: 'USD',
  dateFormat: 'YYYY-MM-DD',
  language: 'English',
  fiscalYearStart: 'January',
  logoText: 'CX',
  departments: [],
  onboardingComplete: false,
  onboardingChecklist: {
    profileComplete: false,
    departmentsSetup: false,
    employeesInvited: false,
    configComplete: false,
    firstProjectCreated: false,
  },
};

const EMPTY_SUBSCRIPTION: SubscriptionState = {
  planId: 'starter',
  planName: 'Not configured',
  status: 'pending_backend_billing',
  billingCycle: 'monthly',
  renewalDate: '',
  seatsUsed: 0,
  seatsLimit: 0,
  projectsUsed: 0,
  projectsLimit: 0,
  storageUsedGb: 0,
  storageLimitGb: 0,
};

interface WorkspaceState extends Omit<WorkspaceSnapshot, 'company' | 'subscription'> {
  company: CompanyProfile;
  subscription: SubscriptionState;
  activeRoleLens: string | 'combined';
}

function createEmptyWorkspace(): WorkspaceState {
  return {
    company: { ...EMPTY_COMPANY, departments: [] },
    roles: BUILT_IN_ROLES,
    users: [],
    projects: [],
    tasks: [],
    expenses: [],
    invoices: [],
    bankAccounts: [],
    materials: [],
    stockMovements: [],
    warehouses: [],
    damagedMaterials: [],
    materialRequests: [],
    quotations: [],
    purchaseOrders: [],
    suppliers: [],
    employees: [],
    leaveRequests: [],
    recruitment: [],
    performanceReviews: [],
    trainingRecords: [],
    payrollRecords: [],
    siteReports: [],
    equipment: [],
    safetyIncidents: [],
    siteInstructions: [],
    boqItems: [],
    measurements: [],
    rateAnalysis: [],
    valuations: [],
    variations: [],
    risks: [],
    contracts: [],
    auditLogs: [],
    engineerInvitations: [],
    documents: [],
    approvals: [],
    notifications: [],
    threads: [],
    aiMessages: [],
    engineeringEstimates: [],
    subscription: { ...EMPTY_SUBSCRIPTION },
    cashFlowSeries: [],
    activeRoleLens: 'combined',
  };
}

interface AppContextValue extends WorkspaceState {
  currentUser: UserAccount | null;
  authStatus: AuthStatus;
  dataStatus: DataStatus;
  dataError: string | null;
  apiConfigured: boolean;
  sessionExpired: boolean;
  isCompanyLoaded: boolean;
  isSubscriptionLoaded: boolean;
  currentRoles: RoleDefinition[];
  effectivePermissions: Set<PermissionKey>;
  allowedModules: Set<ModuleId>;
  hasPermission: (perm: PermissionKey) => boolean;
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, description?: string, tone?: ToastNotice['tone']) => void;
  aiDrawerOpen: boolean;
  setAiDrawerOpen: (open: boolean) => void;
  aiContextProjectId: string | null;
  setAiContextProjectId: (id: string | null) => void;

  signInWithCredentials: (email: string, password: string) => Promise<ApiResult<unknown>>;
  signOut: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  setActiveRoleLens: (lens: string | 'combined') => void;
  clearSessionExpired: () => void;

  completeCompanyOnboarding: (payload: {
    adminName: string;
    adminEmail: string;
    adminPhone: string;
    password?: string;
    company: Partial<CompanyProfile>;
    customRoles?: RoleDefinition[];
    invitedEmails?: { name: string; email: string; roleId: string; department: string }[];
    firstProject?: Partial<Project>;
  }) => Promise<ApiResult<unknown>>;

  addProject: (proj: Omit<Project, 'id' | 'code' | 'lastUpdated' | 'milestones' | 'spent' | 'committed' | 'revenue' | 'materialCost' | 'laborCost' | 'equipmentCost' | 'subcontractorCost'>) => void;
  addTask: (task: Omit<TaskItem, 'id' | 'code' | 'comments' | 'attachments'>) => void;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  addTaskComment: (taskId: string, text: string) => void;
  addExpense: (exp: Omit<ExpenseRecord, 'id' | 'reference' | 'paymentRecorded' | 'status'>) => void;
  recordExpensePayment: (expenseId: string) => void;
  addInvoice: (inv: Omit<InvoiceRecord, 'id' | 'invoiceNumber'>) => void;
  addMaterialRequest: (req: Omit<MaterialRequest, 'id' | 'code' | 'stage' | 'createdAt'>) => void;
  submitSupplierQuotation: (quote: Omit<SupplierQuotation, 'id' | 'submittedAt' | 'status'>) => void;
  createPurchaseOrder: (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'status' | 'deliveryProgress' | 'createdAt'>) => void;
  updatePoDeliveryStatus: (poId: string, status: PurchaseOrder['status'], progress: number) => void;
  recordStockMovement: (mov: Omit<StockMovement, 'id' | 'date'>) => void;
  addDamagedMaterial: (dmg: Omit<DamagedMaterialRecord, 'id' | 'reportedDate'>) => void;
  addEmployee: (emp: Omit<EmployeeRecord, 'id' | 'employeeCode'>) => void;
  updateEmployeeStatus: (employeeId: string, status: EmployeeRecord['status']) => void;
  addLeaveRequest: (lv: Omit<LeaveRequest, 'id' | 'status'>) => void;
  addCandidate: (c: Omit<RecruitmentCandidate, 'id' | 'submittedDate'>) => void;
  advanceCandidateStage: (id: string, stage: RecruitmentCandidate['stage']) => void;
  advancePayrollStatus: (id: string, status: PayrollRecord['status']) => void;
  addSiteReport: (rep: Omit<SiteReport, 'id' | 'code'>) => void;
  addEquipment: (eq: Omit<EquipmentItem, 'id' | 'code'>) => void;
  addSafetyIncident: (inc: Omit<SafetyIncident, 'id' | 'reference' | 'date'>) => void;
  addSiteInstruction: (si: Omit<SiteInstruction, 'id' | 'reference' | 'dateIssued'>) => void;
  updateSiteInstructionStatus: (id: string, status: SiteInstruction['status']) => void;
  addBoqItem: (item: Omit<BoqItem, 'id' | 'plannedTotal'>) => void;
  addMeasurement: (m: Omit<MeasurementRecord, 'id' | 'reference' | 'date'>) => void;
  addVariationOrder: (vo: Omit<VariationOrder, 'id' | 'voNumber' | 'date' | 'status'>) => void;
  addValuation: (v: Omit<ValuationRecord, 'id' | 'certificateNo' | 'date' | 'netCertified'>) => void;
  addRisk: (r: Omit<RiskItem, 'id' | 'code'>) => void;
  updateRiskStatus: (id: string, status: RiskItem['status']) => void;
  addContract: (c: Omit<ContractRecord, 'id' | 'contractNumber'>) => void;
  respondEngineerInvitation: (id: string, status: 'accepted' | 'declined') => void;
  addDocument: (doc: Omit<DocumentItem, 'id' | 'updatedAt' | 'versions'>) => void;
  decideApproval: (approvalId: string, decision: 'approved' | 'rejected' | 'changes_requested', comment: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  sendMessage: (threadId: string, text: string) => void;
  addCustomRole: (role: Omit<RoleDefinition, 'id' | 'isCustom' | 'createdAt'>) => void;
  sendAiPrompt: (prompt: string, projectId?: string | null) => void;
  reviewAiAction: (messageId: string, status: 'approved_queued' | 'dismissed') => void;
  addEngineeringEstimate: (est: Omit<EngineeringEstimate, 'id' | 'updatedAt'>) => void;
  verifyEngineeringEstimate: (id: string) => void;
  requestSubscriptionChange: (planId: SubscriptionState['planId'], planName: string, billingCycle: SubscriptionState['billingCycle']) => void;
  updateCompanySettings: (patch: Partial<CompanyProfile>) => void;
  addSupplierProduct: (supplierId: string, product: SupplierProfile['products'][number]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const apiConfigured = isApiConfigured();
  const [data, setData] = useState<WorkspaceState>(() => createEmptyWorkspace());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(apiConfigured ? 'checking' : 'unauthenticated');
  const [dataStatus, setDataStatus] = useState<DataStatus>(apiConfigured ? 'idle' : 'unavailable');
  const [dataError, setDataError] = useState<string | null>(
    apiConfigured ? null : 'Backend API is not connected. Set VITE_API_BASE_URL to enable live data and authentication.'
  );
  const [sessionExpired, setSessionExpired] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiContextProjectId, setAiContextProjectId] = useState<string | null>(null);

  const pushToast = useCallback((title: string, description?: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `tst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reportApiFailure = useCallback(
    (result: ApiResult<unknown>, actionLabel: string) => {
      pushToast(
        `${actionLabel} not saved`,
        result.message,
        result.status === 'unavailable' ? 'warning' : 'error'
      );
    },
    [pushToast]
  );

  const clearSessionState = useCallback((expired = false) => {
    setAccessToken(null);
    setCurrentUser(null);
    setData(createEmptyWorkspace());
    setAuthStatus('unauthenticated');
    setSessionExpired(expired);
    setAiDrawerOpen(false);
    setAiContextProjectId(null);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!isApiConfigured()) {
      setDataStatus('unavailable');
      setDataError('Backend API is not connected. Set VITE_API_BASE_URL to load company records.');
      return;
    }
    setDataStatus('loading');
    setDataError(null);
    const res = await workspaceServices.fetchBootstrap();
    if (!res.ok || !res.data) {
      setDataStatus(res.status === 'unavailable' ? 'unavailable' : 'error');
      setDataError(res.message);
      return;
    }
    const snap = res.data;
    setData((prev) => ({
      ...prev,
      ...snap,
      company: snap.company ? { ...EMPTY_COMPANY, ...snap.company } : prev.company,
      subscription: snap.subscription ? { ...EMPTY_SUBSCRIPTION, ...snap.subscription } : prev.subscription,
      roles: snap.roles && snap.roles.length > 0 ? snap.roles : BUILT_IN_ROLES,
    }));
    setDataStatus('ready');
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSessionState(true);
      pushToast('Session expired', 'Please sign in again to continue.', 'warning');
    });
    return () => registerUnauthorizedHandler(null);
  }, [clearSessionState, pushToast]);

  useEffect(() => {
    if (!apiConfigured) return;
    let active = true;
    authService.refresh().then(async (res) => {
      if (!active) return;
      if (res.ok && res.data?.user && res.data?.accessToken) {
        setAccessToken(res.data.accessToken);
        setCurrentUser(res.data.user);
        setData((prev) => ({
          ...prev,
          company: res.data?.company ? { ...EMPTY_COMPANY, ...res.data.company } : prev.company,
          roles: res.data?.roles?.length ? res.data.roles : BUILT_IN_ROLES,
        }));
        setAuthStatus('authenticated');
        await refreshWorkspace();
      } else {
        setAuthStatus('unauthenticated');
      }
    });
    return () => {
      active = false;
    };
  }, [apiConfigured, refreshWorkspace]);

  const currentRoles = useMemo(() => {
    if (!currentUser) return [];
    return data.roles.filter((r) => currentUser.roleIds.includes(r.id));
  }, [currentUser, data.roles]);

  const effectivePermissions = useMemo(() => {
    const set = new Set<PermissionKey>();
    currentRoles.forEach((r) => r.permissions.forEach((p) => set.add(p)));
    return set;
  }, [currentRoles]);

  const allowedModules = useMemo(() => {
    const set = new Set<ModuleId>();
    currentRoles.forEach((r) => r.modules.forEach((m) => set.add(m)));
    return set;
  }, [currentRoles]);

  const hasPermission = useCallback((perm: PermissionKey) => effectivePermissions.has(perm), [effectivePermissions]);

  const setActiveRoleLens = useCallback(
    (lens: string | 'combined') => {
      if (!currentUser) return;
      if (lens !== 'combined' && !currentUser.roleIds.includes(lens)) {
        pushToast('Access restricted', 'You can only filter by roles assigned to your authenticated account.', 'error');
        return;
      }
      setData((prev) => ({ ...prev, activeRoleLens: lens }));
    },
    [currentUser, pushToast]
  );

  const signInWithCredentials = useCallback(
    async (email: string, password: string) => {
      setSessionExpired(false);
      const res = await authService.login(email, password);
      if (res.ok && res.data?.user) {
        setAccessToken(res.data.accessToken);
        setCurrentUser(res.data.user);
        setData((prev) => ({
          ...prev,
          company: res.data?.company ? { ...EMPTY_COMPANY, ...res.data.company } : prev.company,
          roles: res.data?.roles?.length ? res.data.roles : BUILT_IN_ROLES,
          activeRoleLens: 'combined',
        }));
        setAuthStatus('authenticated');
        await refreshWorkspace();
      }
      return res;
    },
    [refreshWorkspace]
  );

  const signOut = useCallback(async () => {
    if (isApiConfigured()) {
      await authService.logout();
    }
    clearSessionState(false);
    pushToast('Signed out', 'Your session has been terminated.', 'info');
  }, [clearSessionState, pushToast]);

  const completeCompanyOnboarding = useCallback(
    async (payload: {
      adminName: string;
      adminEmail: string;
      adminPhone: string;
      password?: string;
      company: Partial<CompanyProfile>;
      customRoles?: RoleDefinition[];
      invitedEmails?: { name: string; email: string; roleId: string; department: string }[];
      firstProject?: Partial<Project>;
    }) => {
      const res = await authService.registerCompany(payload);
      if (res.ok && res.data?.user) {
        setAccessToken(res.data.accessToken);
        setCurrentUser(res.data.user);
        setData((prev) => ({
          ...prev,
          company: res.data?.company ? { ...EMPTY_COMPANY, ...res.data.company } : prev.company,
          roles: res.data?.roles?.length ? res.data.roles : BUILT_IN_ROLES,
          activeRoleLens: 'combined',
        }));
        setAuthStatus('authenticated');
        await refreshWorkspace();
      } else {
        reportApiFailure(res, 'Company registration');
      }
      return res;
    },
    [refreshWorkspace, reportApiFailure]
  );

  // Domain mutation handlers — strictly backend-authoritative (no fake optimistic success)
  const addProject: AppContextValue['addProject'] = (proj) => {
    void projectsService.create(proj).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, projects: [res.data!, ...prev.projects] }));
        pushToast('Project created', `${res.data.name} saved.`, 'success');
      } else reportApiFailure(res, 'Create project');
    });
  };

  const addTask: AppContextValue['addTask'] = (task) => {
    void tasksService.create(task).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, tasks: [res.data!, ...prev.tasks] }));
        pushToast('Task created', res.data.title, 'success');
      } else reportApiFailure(res, 'Create task');
    });
  };

  const updateTaskStatus: AppContextValue['updateTaskStatus'] = (taskId, status) => {
    void tasksService.updateStatus(taskId, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, tasks: prev.tasks.map((t) => (t.id === taskId ? res.data! : t)) }));
        pushToast('Task updated', `Status changed to ${status.replace(/_/g, ' ')}.`, 'success');
      } else reportApiFailure(res, 'Update task status');
    });
  };

  const addTaskComment: AppContextValue['addTaskComment'] = (taskId, text) => {
    void tasksService.addComment(taskId, text).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, tasks: prev.tasks.map((t) => (t.id === taskId ? res.data! : t)) }));
      } else reportApiFailure(res, 'Add task comment');
    });
  };

  const addExpense: AppContextValue['addExpense'] = (exp) => {
    void financeService.recordExpense(exp).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, expenses: [res.data!, ...prev.expenses] }));
        pushToast('Expense submitted', `${res.data.reference} awaiting authorization.`, 'success');
      } else reportApiFailure(res, 'Record expense');
    });
  };

  const recordExpensePayment: AppContextValue['recordExpensePayment'] = (expenseId) => {
    void financeService.recordPayment(expenseId).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, expenses: prev.expenses.map((e) => (e.id === expenseId ? res.data! : e)) }));
        pushToast('Payment recorded', `${res.data.reference} marked paid by backend.`, 'success');
      } else reportApiFailure(res, 'Record payment');
    });
  };

  const addInvoice: AppContextValue['addInvoice'] = (inv) => {
    void financeService.createInvoice(inv).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, invoices: [res.data!, ...prev.invoices] }));
        pushToast('Invoice created', res.data.invoiceNumber, 'success');
      } else reportApiFailure(res, 'Create invoice');
    });
  };

  const addMaterialRequest: AppContextValue['addMaterialRequest'] = (req) => {
    void procurementService.createRequest(req).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, materialRequests: [res.data!, ...prev.materialRequests] }));
        pushToast('Requisition submitted', res.data.code, 'success');
      } else reportApiFailure(res, 'Material request');
    });
  };

  const submitSupplierQuotation: AppContextValue['submitSupplierQuotation'] = (quote) => {
    void procurementService.submitQuotation(quote).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, quotations: [res.data!, ...prev.quotations] }));
        pushToast('Quotation submitted', 'Recorded for buyer comparison.', 'success');
      } else reportApiFailure(res, 'Submit quotation');
    });
  };

  const createPurchaseOrder: AppContextValue['createPurchaseOrder'] = (po) => {
    void procurementService.createPo(po).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, purchaseOrders: [res.data!, ...prev.purchaseOrders] }));
        pushToast('Purchase order created', res.data.poNumber, 'success');
      } else reportApiFailure(res, 'Create purchase order');
    });
  };

  const updatePoDeliveryStatus: AppContextValue['updatePoDeliveryStatus'] = (poId, status, progress) => {
    void procurementService.updateDelivery(poId, status, progress).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, purchaseOrders: prev.purchaseOrders.map((p) => (p.id === poId ? res.data! : p)) }));
        pushToast('Delivery updated', res.data.poNumber, 'success');
      } else reportApiFailure(res, 'Update delivery status');
    });
  };

  const recordStockMovement: AppContextValue['recordStockMovement'] = (mov) => {
    void inventoryService.recordMovement(mov).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, stockMovements: [res.data!, ...prev.stockMovements] }));
        pushToast('Stock movement logged', res.data.reference, 'success');
      } else reportApiFailure(res, 'Stock movement');
    });
  };

  const addDamagedMaterial: AppContextValue['addDamagedMaterial'] = (dmg) => {
    void inventoryService.reportDamaged(dmg).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, damagedMaterials: [res.data!, ...prev.damagedMaterials] }));
        pushToast('Damage report logged', res.data.materialName, 'warning');
      } else reportApiFailure(res, 'Damage report');
    });
  };

  const addEmployee: AppContextValue['addEmployee'] = (emp) => {
    void workforceService.invite(emp).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, employees: [res.data!, ...prev.employees] }));
        pushToast('Employee invitation sent', res.data.email, 'success');
      } else reportApiFailure(res, 'Invite employee');
    });
  };

  const updateEmployeeStatus: AppContextValue['updateEmployeeStatus'] = (employeeId, status) => {
    void workforceService.updateStatus(employeeId, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, employees: prev.employees.map((e) => (e.id === employeeId ? res.data! : e)) }));
        pushToast('Employee status updated', `Account marked ${status}.`, 'success');
      } else reportApiFailure(res, 'Update employee status');
    });
  };

  const addLeaveRequest: AppContextValue['addLeaveRequest'] = (lv) => {
    void workforceService.createLeave(lv).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, leaveRequests: [res.data!, ...prev.leaveRequests] }));
        pushToast('Leave request submitted', 'Awaiting manager approval.', 'success');
      } else reportApiFailure(res, 'Submit leave request');
    });
  };

  const addCandidate: AppContextValue['addCandidate'] = (c) => {
    void workforceService.addCandidate(c).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, recruitment: [res.data!, ...prev.recruitment] }));
        pushToast('Candidate added', res.data.name, 'success');
      } else reportApiFailure(res, 'Add candidate');
    });
  };

  const advanceCandidateStage: AppContextValue['advanceCandidateStage'] = (id, stage) => {
    void workforceService.advanceCandidate(id, stage).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, recruitment: prev.recruitment.map((c) => (c.id === id ? res.data! : c)) }));
      } else reportApiFailure(res, 'Update candidate stage');
    });
  };

  const advancePayrollStatus: AppContextValue['advancePayrollStatus'] = (id, status) => {
    void workforceService.advancePayroll(id, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, payrollRecords: prev.payrollRecords.map((p) => (p.id === id ? res.data! : p)) }));
      } else reportApiFailure(res, 'Update payroll status');
    });
  };

  const addSiteReport: AppContextValue['addSiteReport'] = (rep) => {
    void siteOpsService.submitReport(rep).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, siteReports: [res.data!, ...prev.siteReports] }));
        pushToast('Site report submitted', res.data.code, 'success');
      } else reportApiFailure(res, 'Submit site report');
    });
  };

  const addEquipment: AppContextValue['addEquipment'] = (eq) => {
    void siteOpsService.addEquipment(eq).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, equipment: [res.data!, ...prev.equipment] }));
        pushToast('Equipment registered', res.data.name, 'success');
      } else reportApiFailure(res, 'Register equipment');
    });
  };

  const addSafetyIncident: AppContextValue['addSafetyIncident'] = (inc) => {
    void siteOpsService.addIncident(inc).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, safetyIncidents: [res.data!, ...prev.safetyIncidents] }));
        pushToast('Safety incident logged', res.data.reference, 'warning');
      } else reportApiFailure(res, 'Log safety incident');
    });
  };

  const addSiteInstruction: AppContextValue['addSiteInstruction'] = (si) => {
    void siteOpsService.addInstruction(si).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, siteInstructions: [res.data!, ...prev.siteInstructions] }));
        pushToast('Site instruction issued', res.data.reference, 'success');
      } else reportApiFailure(res, 'Issue site instruction');
    });
  };

  const updateSiteInstructionStatus: AppContextValue['updateSiteInstructionStatus'] = (id, status) => {
    void siteOpsService.updateInstructionStatus(id, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, siteInstructions: prev.siteInstructions.map((s) => (s.id === id ? res.data! : s)) }));
      } else reportApiFailure(res, 'Update site instruction');
    });
  };

  const addBoqItem: AppContextValue['addBoqItem'] = (item) => {
    void qsService.addBoqItem(item).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, boqItems: [res.data!, ...prev.boqItems] }));
        pushToast('BOQ item added', res.data.itemCode, 'success');
      } else reportApiFailure(res, 'Add BOQ item');
    });
  };

  const addMeasurement: AppContextValue['addMeasurement'] = (m) => {
    void qsService.addMeasurement(m).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, measurements: [res.data!, ...prev.measurements] }));
        pushToast('Measurement recorded', res.data.reference, 'success');
      } else reportApiFailure(res, 'Add measurement');
    });
  };

  const addVariationOrder: AppContextValue['addVariationOrder'] = (vo) => {
    void qsService.addVariation(vo).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, variations: [res.data!, ...prev.variations] }));
        pushToast('Variation order submitted', res.data.voNumber, 'success');
      } else reportApiFailure(res, 'Variation order');
    });
  };

  const addValuation: AppContextValue['addValuation'] = (v) => {
    void qsService.addValuation(v).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, valuations: [res.data!, ...prev.valuations] }));
        pushToast('Valuation recorded', res.data.certificateNo, 'success');
      } else reportApiFailure(res, 'Add valuation');
    });
  };

  const addRisk: AppContextValue['addRisk'] = (r) => {
    void governanceService.addRisk(r).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, risks: [res.data!, ...prev.risks] }));
        pushToast('Risk logged', res.data.code, 'success');
      } else reportApiFailure(res, 'Log risk');
    });
  };

  const updateRiskStatus: AppContextValue['updateRiskStatus'] = (id, status) => {
    void governanceService.updateRiskStatus(id, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, risks: prev.risks.map((r) => (r.id === id ? res.data! : r)) }));
      } else reportApiFailure(res, 'Update risk status');
    });
  };

  const addContract: AppContextValue['addContract'] = (c) => {
    void governanceService.addContract(c).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, contracts: [res.data!, ...prev.contracts] }));
        pushToast('Contract added', res.data.contractNumber, 'success');
      } else reportApiFailure(res, 'Add contract');
    });
  };

  const respondEngineerInvitation: AppContextValue['respondEngineerInvitation'] = (id, status) => {
    void workspaceServices.respondInvitation(id, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, engineerInvitations: prev.engineerInvitations.map((i) => (i.id === id ? res.data! : i)) }));
        pushToast(`Invitation ${status}`, res.data.projectName, 'info');
      } else reportApiFailure(res, 'Respond to invitation');
    });
  };

  const addDocument: AppContextValue['addDocument'] = (doc) => {
    void workspaceServices.uploadDocument(doc).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, documents: [res.data!, ...prev.documents] }));
        pushToast('Document uploaded', res.data.title, 'success');
      } else reportApiFailure(res, 'Upload document');
    });
  };

  const decideApproval: AppContextValue['decideApproval'] = (approvalId, decision, comment) => {
    void workspaceServices.decideApproval(approvalId, decision, comment).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, approvals: prev.approvals.map((a) => (a.id === approvalId ? res.data! : a)) }));
        pushToast('Decision recorded', `${res.data.reference} marked ${decision.replace(/_/g, ' ')}.`, 'success');
      } else reportApiFailure(res, 'Approval decision');
    });
  };

  const markNotificationRead: AppContextValue['markNotificationRead'] = (id) => {
    void workspaceServices.markNotificationRead(id).then((res) => {
      if (res.ok) {
        setData((prev) => ({ ...prev, notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
      }
    });
  };

  const markAllNotificationsRead: AppContextValue['markAllNotificationsRead'] = () => {
    void workspaceServices.markAllNotificationsRead().then((res) => {
      if (res.ok) {
        setData((prev) => ({ ...prev, notifications: prev.notifications.map((n) => ({ ...n, read: true })) }));
      } else reportApiFailure(res, 'Mark notifications read');
    });
  };

  const sendMessage: AppContextValue['sendMessage'] = (threadId, text) => {
    void workspaceServices.sendMessage(threadId, text).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, threads: prev.threads.map((t) => (t.id === threadId ? res.data! : t)) }));
      } else reportApiFailure(res, 'Send message');
    });
  };

  const addCustomRole: AppContextValue['addCustomRole'] = (role) => {
    void workspaceServices.createCustomRole(role).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, roles: [...prev.roles, res.data!] }));
        pushToast('Custom role created', res.data.name, 'success');
      } else reportApiFailure(res, 'Create custom role');
    });
  };

  const sendAiPrompt: AppContextValue['sendAiPrompt'] = (prompt, projectId) => {
    void workspaceServices.sendAiQuery(prompt, projectId).then((res) => {
      if (res.ok && res.data) {
        const userEntry: AiMessage = {
          id: `ai-u-${Date.now()}`,
          role: 'user',
          content: prompt,
          timestamp: new Date().toISOString().slice(11, 16),
        };
        setData((prev) => ({ ...prev, aiMessages: [...prev.aiMessages, userEntry, res.data!] }));
      } else reportApiFailure(res, 'AI query');
    });
  };

  const reviewAiAction: AppContextValue['reviewAiAction'] = (messageId, status) => {
    void workspaceServices.reviewAiAction(messageId, status).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, aiMessages: prev.aiMessages.map((m) => (m.id === messageId ? res.data! : m)) }));
      } else reportApiFailure(res, 'Review AI action');
    });
  };

  const addEngineeringEstimate: AppContextValue['addEngineeringEstimate'] = (est) => {
    void workspaceServices.addEstimate(est).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, engineeringEstimates: [res.data!, ...prev.engineeringEstimates] }));
        pushToast('Estimate saved', res.data.projectName, 'success');
      } else reportApiFailure(res, 'Save estimate');
    });
  };

  const verifyEngineeringEstimate: AppContextValue['verifyEngineeringEstimate'] = (id) => {
    void workspaceServices.verifyEstimate(id).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({
          ...prev,
          engineeringEstimates: prev.engineeringEstimates.map((e) => (e.id === id ? res.data! : e)),
        }));
        pushToast('Estimate verified', res.data.projectName, 'success');
      } else reportApiFailure(res, 'Verify estimate');
    });
  };

  const requestSubscriptionChange: AppContextValue['requestSubscriptionChange'] = (planId, planName, billingCycle) => {
    void workspaceServices.requestPlanChange(planId, planName, billingCycle).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, subscription: res.data! }));
        pushToast('Subscription request recorded', 'Awaiting billing service confirmation.', 'info');
      } else reportApiFailure(res, 'Plan change request');
    });
  };

  const updateCompanySettings: AppContextValue['updateCompanySettings'] = (patch) => {
    void workspaceServices.companyUpdate(patch).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({ ...prev, company: { ...EMPTY_COMPANY, ...res.data! } }));
        pushToast('Company settings updated', 'Changes persisted by backend.', 'success');
      } else reportApiFailure(res, 'Update company settings');
    });
  };

  const addSupplierProduct: AppContextValue['addSupplierProduct'] = (_supplierId, product) => {
    void workspaceServices.addSupplierProduct(product).then((res) => {
      if (res.ok && res.data) {
        setData((prev) => ({
          ...prev,
          suppliers: prev.suppliers.some((s) => s.id === res.data!.id)
            ? prev.suppliers.map((s) => (s.id === res.data!.id ? res.data! : s))
            : [res.data!, ...prev.suppliers],
        }));
        pushToast('Catalogue item saved', product.name, 'success');
      } else reportApiFailure(res, 'Add supplier product');
    });
  };

  const isCompanyLoaded = Boolean(data.company.id);
  const isSubscriptionLoaded = Boolean(data.subscription.renewalDate || data.subscription.seatsLimit > 0);

  return (
    <AppContext.Provider
      value={{
        ...data,
        currentUser,
        authStatus,
        dataStatus,
        dataError,
        apiConfigured,
        sessionExpired,
        isCompanyLoaded,
        isSubscriptionLoaded,
        currentRoles,
        effectivePermissions,
        allowedModules,
        hasPermission,
        toasts,
        dismissToast,
        pushToast,
        aiDrawerOpen,
        setAiDrawerOpen,
        aiContextProjectId,
        setAiContextProjectId,
        signInWithCredentials,
        signOut,
        refreshWorkspace,
        setActiveRoleLens,
        clearSessionExpired: () => setSessionExpired(false),
        completeCompanyOnboarding,
        addProject,
        addTask,
        updateTaskStatus,
        addTaskComment,
        addExpense,
        recordExpensePayment,
        addInvoice,
        addMaterialRequest,
        submitSupplierQuotation,
        createPurchaseOrder,
        updatePoDeliveryStatus,
        recordStockMovement,
        addDamagedMaterial,
        addEmployee,
        updateEmployeeStatus,
        addLeaveRequest,
        addCandidate,
        advanceCandidateStage,
        advancePayrollStatus,
        addSiteReport,
        addEquipment,
        addSafetyIncident,
        addSiteInstruction,
        updateSiteInstructionStatus,
        addBoqItem,
        addMeasurement,
        addVariationOrder,
        addValuation,
        addRisk,
        updateRiskStatus,
        addContract,
        respondEngineerInvitation,
        addDocument,
        decideApproval,
        markNotificationRead,
        markAllNotificationsRead,
        sendMessage,
        addCustomRole,
        sendAiPrompt,
        reviewAiAction,
        addEngineeringEstimate,
        verifyEngineeringEstimate,
        requestSubscriptionChange,
        updateCompanySettings,
        addSupplierProduct,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
