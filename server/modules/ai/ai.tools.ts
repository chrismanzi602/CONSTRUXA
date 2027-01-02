/**
 * CONSTRUXA AI — Typed, Controlled Tool Registry
 *
 * Security invariants:
 * - Zero direct PostgreSQL connections; zero arbitrary SQL.
 * - Every tool calls typed backend repository interfaces exclusively.
 * - Every tool runs through evaluateToolPolicy() before execution.
 * - When PostgreSQL is disconnected, tools return honest { status: 'unavailable', errorCode: 'DATABASE_NOT_CONNECTED' }.
 */

import { AppError } from '../../core/errors';
import { roundMoney } from '../../core/helpers';
import { getRepositories, isDatabaseConnected } from '../../repositories/registry';
import { evaluateToolPolicy, type AuthSnapshot } from './ai.policy';
import type { AgentToolDescriptor, ToolExecutionResult } from './ai.types';

export interface ToolExecutionContext {
  auth: AuthSnapshot;
  projectId?: string | null;
}

interface RegisteredTool extends AgentToolDescriptor {
  execute(ctx: ToolExecutionContext): Promise<unknown>;
}

function scopeOf(auth: AuthSnapshot) {
  return { mode: auth.projectScope, allowedProjectIds: auth.assignedProjectIds };
}

const TOOL_DEFINITIONS: RegisteredTool[] = [
  {
    id: 'get_authorized_projects',
    name: 'Get Authorized Projects',
    description: 'Retrieves projects within the caller company and project scope.',
    requiredPermissions: ['projects.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'project',
    async execute({ auth, projectId }) {
      const result = await getRepositories().projects.list(auth.companyId!, scopeOf(auth), {
        page: 1,
        pageSize: 50,
        sortBy: 'name',
        sortOrder: 'asc',
      });
      const list = projectId ? result.items.filter((p) => p.id === projectId) : result.items;
      return list.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        status: p.status,
        progress: p.progress,
        plannedProgress: p.plannedProgress,
        riskLevel: p.riskLevel,
        expectedCompletion: p.expectedCompletion,
        ...(auth.permissions.has('finance.view') ? { budget: p.budget, spent: p.spent, committed: p.committed } : {}),
      }));
    },
  },
  {
    id: 'get_project_budget_summary',
    name: 'Get Project Budget Summary',
    description: 'Aggregates authorized budget, spent, committed, and remaining totals.',
    requiredPermissions: ['finance.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'financial',
    async execute({ auth, projectId }) {
      const projects = (
        await getRepositories().projects.list(auth.companyId!, scopeOf(auth), {
          page: 1,
          pageSize: 100,
          sortBy: 'name',
          sortOrder: 'asc',
        })
      ).items;
      const filtered = projectId ? projects.filter((p) => p.id === projectId) : projects;
      const totalBudget = roundMoney(filtered.reduce((s, p) => s + p.budget, 0));
      const totalSpent = roundMoney(filtered.reduce((s, p) => s + p.spent, 0));
      const totalCommitted = roundMoney(filtered.reduce((s, p) => s + p.committed, 0));
      return {
        projectCount: filtered.length,
        totalBudget,
        totalSpent,
        totalCommitted,
        remainingBudget: roundMoney(totalBudget - totalSpent - totalCommitted),
        topConsumer: filtered.slice().sort((a, b) => b.spent - a.spent)[0]?.name ?? null,
      };
    },
  },
  {
    id: 'get_project_tasks',
    name: 'Get Project Tasks',
    description: 'Retrieves authorized tasks including delayed and critical items.',
    requiredPermissions: ['tasks.view', 'tasks.manage', 'tasks.update_own'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'project',
    async execute({ auth, projectId }) {
      const result = await getRepositories().tasks.list(auth.companyId!, scopeOf(auth), {
        page: 1,
        pageSize: 50,
        sortBy: 'dueDate',
        sortOrder: 'asc',
        filters: projectId ? { projectId } : undefined,
      });
      return {
        total: result.total,
        delayedCount: result.items.filter((t) => t.status === 'delayed').length,
        items: result.items.slice(0, 30).map((t) => ({
          code: t.code,
          title: t.title,
          projectName: t.projectName,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
        })),
      };
    },
  },
  {
    id: 'get_expense_summary',
    name: 'Get Expense Summary',
    description: 'Summarizes submitted, approved, and paid expenses within authorized scope.',
    requiredPermissions: ['finance.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'financial',
    async execute({ auth, projectId }) {
      const result = await getRepositories().finance.listExpenses(auth.companyId!, scopeOf(auth));
      const items = projectId ? result.items.filter((e) => e.projectId === projectId) : result.items;
      const submitted = items.filter((e) => e.status === 'submitted');
      return {
        totalCount: items.length,
        pendingApprovalCount: submitted.length,
        pendingAmount: roundMoney(submitted.reduce((s, e) => s + e.amount, 0)),
        paidAmount: roundMoney(items.filter((e) => e.status === 'paid').reduce((s, e) => s + e.amount, 0)),
      };
    },
  },
  {
    id: 'compare_supplier_quotations',
    name: 'Compare Supplier Quotations',
    description: 'Compares submitted supplier quotations including landed cost, lead time, and spec match.',
    requiredPermissions: ['procurement.view', 'procurement.manage_rfq'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'procurement',
    async execute({ auth }) {
      const quotes = await getRepositories().procurement.listQuotations(auth.companyId!);
      return {
        count: quotes.length,
        quotations: quotes.slice(0, 30).map((q) => ({
          supplierName: q.supplierName,
          materialName: q.materialName,
          specificationMatch: q.specificationMatch,
          quantity: q.quantity,
          unit: q.unit,
          unitPrice: q.unitPrice,
          deliveryCost: q.deliveryCost,
          totalPrice: q.totalPrice,
          deliveryDays: q.deliveryDays,
          status: q.status,
        })),
      };
    },
  },
  {
    id: 'get_material_availability',
    name: 'Get Material Availability',
    description: 'Lists warehouse materials and highlights items at or below reorder level.',
    requiredPermissions: ['materials.manage_stock', 'warehouse.manage', 'procurement.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'inventory',
    async execute({ auth }) {
      const materials = await getRepositories().inventory.listMaterials(auth.companyId!);
      const lowStock = materials.filter((m) => m.availableQty <= m.reorderLevel);
      return {
        totalSkus: materials.length,
        lowStockCount: lowStock.length,
        lowStock: lowStock.map((m) => ({
          sku: m.sku,
          name: m.name,
          availableQty: m.availableQty,
          reorderLevel: m.reorderLevel,
          unit: m.unit,
        })),
      };
    },
  },
  {
    id: 'get_workforce_summary',
    name: 'Get Workforce Summary',
    description: 'Provides aggregate workforce, leave, and (when authorized) payroll counts.',
    requiredPermissions: ['workforce.view', 'hr.recruitment', 'hr.payroll', 'finance.payroll'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'workforce',
    async execute({ auth }) {
      const repos = getRepositories();
      const employees = auth.permissions.has('workforce.view') ? await repos.workforce.listEmployees(auth.companyId!) : [];
      const leaves = auth.permissions.has('workforce.view') ? await repos.workforce.listLeaveRequests(auth.companyId!) : [];
      const payrollAllowed = auth.permissions.has('hr.payroll') || auth.permissions.has('finance.payroll');
      const payroll = payrollAllowed ? await repos.workforce.listPayrollRecords(auth.companyId!) : undefined;
      return {
        employeeCount: employees.length,
        activeCount: employees.filter((e) => e.status === 'active').length,
        pendingLeaveCount: leaves.filter((l) => l.status === 'pending').length,
        ...(payroll ? { pendingPayrollBatches: payroll.filter((p) => p.status !== 'paid').length } : {}),
      };
    },
  },
  {
    id: 'get_site_operations_summary',
    name: 'Get Site Operations Summary',
    description: 'Summarizes recent site reports, open safety findings, and equipment status.',
    requiredPermissions: ['site_reports.view', 'site_reports.submit', 'safety.manage', 'equipment.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'site_operations',
    async execute({ auth, projectId }) {
      const repos = getRepositories();
      const scope = scopeOf(auth);
      const reports = (await repos.siteOps.listSiteReports(auth.companyId!, scope)).filter((r) => !projectId || r.projectId === projectId);
      const incidents = (await repos.siteOps.listSafetyIncidents(auth.companyId!, scope)).filter((i) => !projectId || i.projectId === projectId);
      const equipment = auth.permissions.has('equipment.view') ? await repos.siteOps.listEquipment(auth.companyId!) : [];
      return {
        reportCount: reports.length,
        openSafetyIncidents: incidents.filter((i) => i.status !== 'closed').length,
        highSeverityIncidents: incidents.filter((i) => i.severity === 'high' && i.status !== 'closed').length,
        equipmentMaintenanceCount: equipment.filter((e) => e.status === 'maintenance').length,
      };
    },
  },
  {
    id: 'get_qs_summary',
    name: 'Get Quantity Surveying Summary',
    description: 'Summarizes BOQ overruns, pending variations, and valuations.',
    requiredPermissions: ['qs.view', 'qs.manage_boq', 'qs.valuations', 'qs.variations'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'quantity_surveying',
    async execute({ auth, projectId }) {
      const repos = getRepositories();
      const scope = scopeOf(auth);
      const boq = (await repos.qs.listBoqItems(auth.companyId!, scope)).filter((b) => !projectId || b.projectId === projectId);
      const variations = (await repos.qs.listVariations(auth.companyId!, scope)).filter((v) => !projectId || v.projectId === projectId);
      return {
        boqCount: boq.length,
        overrunCount: boq.filter((b) => b.status === 'overrun').length,
        pendingVariations: variations.filter((v) => v.status === 'pending_review').length,
        variationCostImpact: roundMoney(variations.reduce((s, v) => s + v.costImpact, 0)),
      };
    },
  },
  {
    id: 'get_risk_and_governance_summary',
    name: 'Get Risk & Governance Summary',
    description: 'Summarizes open project risks and expiring contracts.',
    requiredPermissions: ['risk.view', 'contracts.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'risk_governance',
    async execute({ auth, projectId }) {
      const repos = getRepositories();
      const risks = auth.permissions.has('risk.view')
        ? (await repos.governance.listRisks(auth.companyId!, scopeOf(auth))).filter((r) => !projectId || r.projectId === projectId)
        : [];
      const contracts = auth.permissions.has('contracts.view') ? await repos.governance.listContracts(auth.companyId!) : [];
      return {
        openRisks: risks.filter((r) => r.status !== 'closed').length,
        expiringContracts: contracts.filter((c) => c.status === 'expiring_soon').length,
      };
    },
  },
  {
    id: 'get_pending_approvals',
    name: 'Get Pending Approvals',
    description: 'Lists pending approval requests awaiting authorized review.',
    requiredPermissions: ['approvals.view', 'approvals.decide'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'risk_governance',
    async execute({ auth, projectId }) {
      const items = (await getRepositories().approvals.list(auth.companyId!, scopeOf(auth)))
        .filter((a) => a.status === 'pending')
        .filter((a) => !projectId || a.projectId === projectId);
      return {
        count: items.length,
        items: items.slice(0, 20).map((a) => ({
          reference: a.reference,
          type: a.type,
          title: a.title,
          amount: a.amount,
          projectName: a.projectName,
        })),
      };
    },
  },
  {
    id: 'get_executive_overview',
    name: 'Get Executive Overview',
    description: 'Aggregates high-level KPIs across projects and budgets for executives.',
    requiredPermissions: ['overview.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'executive',
    async execute({ auth }) {
      const projects = (
        await getRepositories().projects.list(auth.companyId!, scopeOf(auth), {
          page: 1,
          pageSize: 100,
          sortBy: 'name',
          sortOrder: 'asc',
        })
      ).items;
      return {
        projectCount: projects.length,
        atRiskOrDelayed: projects.filter((p) => p.status === 'at_risk' || p.status === 'delayed').length,
        completedCount: projects.filter((p) => p.status === 'completed').length,
      };
    },
  },
  {
    id: 'get_professional_estimates',
    name: 'Get Professional Estimates',
    description: 'Retrieves engineering estimates owned by the signed-in professional engineer.',
    requiredPermissions: ['ai.use'],
    allowedAccountTypes: ['professional'],
    companyScoped: false,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'professional_engineer',
    async execute({ auth }) {
      const estimates = await getRepositories().professional.listEstimates(auth.userId);
      return {
        count: estimates.length,
        verifiedCount: estimates.filter((e) => e.status === 'verified_by_engineer').length,
        items: estimates.slice(0, 20),
      };
    },
  },
  {
    id: 'get_supplier_portal_summary',
    name: 'Get Supplier Portal Summary',
    description: 'Retrieves the signed-in supplier profile and assigned RFQs only.',
    requiredPermissions: ['suppliers.manage_own'],
    allowedAccountTypes: ['supplier'],
    companyScoped: false,
    projectScoped: false,
    requiresApproval: false,
    mutating: false,
    riskLevel: 'low',
    module: 'procurement',
    async execute({ auth }) {
      const repos = getRepositories();
      const supplier = await repos.procurement.findSupplierByUserId(auth.userId);
      if (!supplier) return { profileFound: false, openRfqs: 0 };
      const rfqs = await repos.procurement.listRfqsForSupplier(supplier.id);
      return {
        profileFound: true,
        businessName: supplier.businessName,
        categories: supplier.categories,
        productCount: supplier.products.length,
        openRfqs: rfqs.filter((r) => r.status === 'open').length,
      };
    },
  },
  // Mutating tools — registered for transparency and approval-gate enforcement only (never auto-executed by AI)
  {
    id: 'prepare_draft_task',
    name: 'Prepare Draft Task',
    description: 'Proposes a new task for human review before creation.',
    requiredPermissions: ['tasks.manage'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: true,
    mutating: true,
    riskLevel: 'low',
    module: 'project',
    async execute() {
      throw new AppError({ statusCode: 409, code: 'FORBIDDEN', message: 'Mutating tools require explicit human approval.' });
    },
  },
  {
    id: 'prepare_material_request',
    name: 'Prepare Material Request',
    description: 'Proposes a material request draft for human approval.',
    requiredPermissions: ['procurement.request_material'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: true,
    mutating: true,
    riskLevel: 'medium',
    module: 'procurement',
    async execute() {
      throw new AppError({ statusCode: 409, code: 'FORBIDDEN', message: 'Mutating tools require explicit human approval.' });
    },
  },
  {
    id: 'prepare_draft_expense',
    name: 'Prepare Draft Expense',
    description: 'Proposes a submitted expense draft for human approval.',
    requiredPermissions: ['finance.record_expense'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: true,
    mutating: true,
    riskLevel: 'high',
    module: 'financial',
    async execute() {
      throw new AppError({ statusCode: 409, code: 'FORBIDDEN', message: 'Mutating tools require explicit human approval.' });
    },
  },
  {
    id: 'prepare_project_report',
    name: 'Prepare Project Report',
    description: 'Prepares a report export request descriptor after human review.',
    requiredPermissions: ['reports.view'],
    allowedAccountTypes: ['company'],
    companyScoped: true,
    projectScoped: true,
    requiresApproval: true,
    mutating: true,
    riskLevel: 'low',
    module: 'executive',
    async execute() {
      throw new AppError({ statusCode: 409, code: 'FORBIDDEN', message: 'Mutating tools require explicit human approval.' });
    },
  },
];

export function listToolsForAuth(auth: AuthSnapshot): AgentToolDescriptor[] {
  return TOOL_DEFINITIONS.filter((tool) => evaluateToolPolicy(auth, tool).allowed).map(({ execute: _exec, ...desc }) => desc);
}

export async function runReadTool(toolId: string, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
  const start = Date.now();
  const tool = TOOL_DEFINITIONS.find((t) => t.id === toolId);
  if (!tool) {
    return {
      toolId,
      status: 'error',
      summary: `Tool "${toolId}" is not registered.`,
      errorCode: 'NOT_FOUND',
      durationMs: Date.now() - start,
    };
  }

  if (tool.mutating) {
    return {
      toolId,
      status: 'denied',
      summary: `Tool "${toolId}" is mutating and cannot be auto-executed.`,
      errorCode: 'APPROVAL_REQUIRED',
      durationMs: Date.now() - start,
    };
  }

  const policy = evaluateToolPolicy(ctx.auth, tool, ctx.projectId);
  if (!policy.allowed) {
    return {
      toolId,
      status: 'denied',
      summary: policy.reason,
      errorCode: 'FORBIDDEN',
      durationMs: Date.now() - start,
    };
  }

  if (!isDatabaseConnected()) {
    return {
      toolId,
      status: 'unavailable',
      summary: 'PostgreSQL database adapter is not connected (DATABASE_NOT_CONNECTED).',
      errorCode: 'DATABASE_NOT_CONNECTED',
      durationMs: Date.now() - start,
    };
  }

  try {
    const data = await tool.execute(ctx);
    return {
      toolId,
      status: 'ok',
      data,
      summary: `${tool.name} completed successfully.`,
      durationMs: Date.now() - start,
    };
  } catch (err) {
    const isDbError = err instanceof AppError && err.code === 'DATABASE_NOT_CONNECTED';
    return {
      toolId,
      status: isDbError ? 'unavailable' : 'error',
      summary: err instanceof Error ? err.message : 'Tool execution failed.',
      errorCode: err instanceof AppError ? err.code : 'TOOL_EXECUTION_FAILURE',
      durationMs: Date.now() - start,
    };
  }
}
