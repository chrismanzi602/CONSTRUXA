import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { formatCompactCurrency, formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  MetricTile,
  Panel,
  ProgressBar,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

const RoleAiQuickBar: React.FC<{ prompts: string[]; title?: string }> = ({ prompts, title = 'Ask CONSTRUXA AI' }) => {
  const { sendAiPrompt, setAiDrawerOpen } = useApp();
  const ask = (q: string) => {
    sendAiPrompt(q);
    setAiDrawerOpen(true);
  };
  return (
    <Panel className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 shrink-0">
        <Sparkles className="w-4 h-4 text-blue-700" />
        <span>{title}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {prompts.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => ask(q)}
            className="text-xs px-3 py-1.5 bg-white border border-slate-200 hover:border-blue-700 hover:text-blue-700 text-slate-700 rounded-md cursor-pointer transition-colors"
          >
            {q}
          </button>
        ))}
      </div>
    </Panel>
  );
};

export const OverviewDashboardRouter: React.FC = () => {
  const { currentUser, currentRoles, activeRoleLens, setActiveRoleLens } = useApp();
  if (!currentUser) return null;

  const effectiveRoleId =
    activeRoleLens !== 'combined'
      ? activeRoleLens
      : currentRoles.length > 1
      ? 'combined'
      : currentRoles[0]?.id || 'employee';

  return (
    <div>
      {currentRoles.length > 1 && (
        <div className="mb-6 p-4 bg-white border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-blue-700">Combined Multi-Role Workspace</div>
            <div className="text-sm text-slate-700 mt-0.5">
              Active roles: <strong>{currentRoles.map((r) => r.name).join(' + ')}</strong>. Switch focus below without signing out.
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveRoleLens('combined')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                activeRoleLens === 'combined' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Combined View
            </button>
            {currentRoles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveRoleLens(r.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  activeRoleLens === r.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {effectiveRoleId === 'ceo' && <CeoDashboard />}
      {effectiveRoleId === 'combined' && <CombinedMultiRoleDashboard />}
      {effectiveRoleId === 'project_manager' && <ProjectManagerDashboard />}
      {effectiveRoleId === 'finance_manager' && <FinanceDashboardOverview />}
      {effectiveRoleId === 'procurement_officer' && <ProcurementDashboardOverview />}
      {effectiveRoleId === 'site_manager' && <SiteManagerDashboard />}
      {effectiveRoleId === 'hr_manager' && <HrDashboardOverview />}
      {effectiveRoleId === 'quantity_surveyor' && <QuantitySurveyorDashboard />}
      {effectiveRoleId === 'storekeeper' && <StorekeeperDashboard />}
      {effectiveRoleId === 'employee' && <EmployeeDashboard />}
      {![
        'ceo',
        'combined',
        'project_manager',
        'finance_manager',
        'procurement_officer',
        'site_manager',
        'hr_manager',
        'quantity_surveyor',
        'storekeeper',
        'employee',
      ].includes(effectiveRoleId) && (
        <CustomRoleDashboard roleName={currentRoles.find((r) => r.id === effectiveRoleId)?.name || 'Custom Role'} />
      )}
    </div>
  );
};

/* 1. CEO / MANAGING DIRECTOR DASHBOARD */
const CeoDashboard: React.FC = () => {
  const {
    projects,
    approvals,
    invoices,
    employees,
    materials,
    purchaseOrders,
    risks,
    setAiDrawerOpen,
    sendAiPrompt,
    company,
    cashFlowSeries,
  } = useApp();
  const navigate = useNavigate();
  const [aiQuestion, setAiQuestion] = useState('');

  const activeProjects = projects.filter((p) => p.status !== 'completed');
  const delayedProjects = projects.filter((p) => p.status === 'delayed' || p.status === 'at_risk');
  const totalBudget = projects.reduce((s, p) => s + p.budget, 0);
  const totalSpent = projects.reduce((s, p) => s + p.spent, 0);
  const totalRevenue = projects.reduce((s, p) => s + p.revenue, 0);
  const netProfit = totalRevenue - totalSpent;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const receivables = invoices.filter((i) => i.type === 'receivable').reduce((s, i) => s + (i.amount - i.paidAmount), 0);
  const payables = invoices.filter((i) => i.type === 'payable').reduce((s, i) => s + (i.amount - i.paidAmount), 0);
  const lowStockCount = materials.filter((m) => m.availableQty <= m.reorderLevel).length;
  const inventoryValue = materials.reduce((s, m) => s + m.availableQty * m.unitEstimate, 0);
  const highRisks = risks.filter((r) => r.impact === 'high' && r.status !== 'closed');

  const askQuick = (q: string) => {
    sendAiPrompt(q);
    setAiDrawerOpen(true);
    setAiQuestion('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={company.name ? `${company.name} — Executive Overview` : 'Executive Overview'}
        subtitle="Company-wide portfolio health, profitability, cash flow, procurement, inventory, operational risks, and executive decisions."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/tasks')}>
              Tasks
            </Button>
            <Button variant="outline" onClick={() => navigate('/app/risk-compliance')}>
              Risks ({highRisks.length} high)
            </Button>
            <Button variant="outline" onClick={() => navigate('/app/approvals')}>
              <ClipboardCheck className="w-4 h-4" />
              Approvals ({pendingApprovals.length})
            </Button>
            <Button onClick={() => navigate('/app/projects')}>View All Projects</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Active / Completed Projects"
          value={`${activeProjects.length} / ${projects.filter((p) => p.status === 'completed').length}`}
          note={`${delayedProjects.length} flagged delayed or at risk`}
          tone={delayedProjects.length > 0 ? 'warning' : 'default'}
        />
        <MetricTile
          label="Total Portfolio Budget"
          value={formatCompactCurrency(totalBudget)}
          note={`${formatCompactCurrency(totalSpent)} spent (${Math.round((totalSpent / Math.max(totalBudget, 1)) * 100)}%)`}
        />
        <MetricTile
          label="Estimated Net Position"
          value={formatCompactCurrency(netProfit)}
          note={`Revenue ${formatCompactCurrency(totalRevenue)} · Receivables ${formatCompactCurrency(receivables)}`}
          tone={netProfit >= 0 ? 'positive' : 'warning'}
        />
        <MetricTile
          label="Pending Executive Approvals"
          value={`${pendingApprovals.length}`}
          note={`${employees.filter((e) => e.status === 'active').length} active personnel`}
          tone={pendingApprovals.length > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Cross-Department Executive Snapshot */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/app/finance" className="block">
          <Panel className="p-4 hover:border-blue-700 transition-colors">
            <div className="text-xs font-medium text-slate-500">Finance · Receivables vs Payables</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">AR {formatCompactCurrency(receivables)}</span>
              <span className="font-mono text-sm font-semibold text-amber-700 tabular-nums">AP {formatCompactCurrency(payables)}</span>
            </div>
          </Panel>
        </Link>
        <Link to="/app/procurement" className="block">
          <Panel className="p-4 hover:border-blue-700 transition-colors">
            <div className="text-xs font-medium text-slate-500">Procurement Performance</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{purchaseOrders.length} Active POs</span>
              <span className="text-xs text-slate-600">{purchaseOrders.filter((p) => p.status === 'in_transit').length} in transit</span>
            </div>
          </Panel>
        </Link>
        <Link to="/app/storekeeper" className="block">
          <Panel className="p-4 hover:border-blue-700 transition-colors">
            <div className="text-xs font-medium text-slate-500">Inventory & Warehouse Value</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{formatCompactCurrency(inventoryValue)}</span>
              <span className={`text-xs font-medium ${lowStockCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {lowStockCount} low-stock alerts
              </span>
            </div>
          </Panel>
        </Link>
      </div>

      {/* Executive AI Panel */}
      <Panel className="p-6 bg-slate-900 text-white border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="flex-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
              <Sparkles className="w-4 h-4" />
              CONSTRUXA AI — Executive Summary (From Local Workspace Data)
            </div>
            <h2 className="font-display text-xl font-semibold mt-2">Management Attention Summary</h2>
            {projects.length === 0 ? (
              <p className="mt-3 text-sm text-slate-200">
                No projects have been recorded yet. Create your first project or connect the backend API to generate live executive summaries across schedule, procurement, cash flow, and inventory.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-slate-200 list-disc pl-5">
                <li>
                  <strong>Schedule risk:</strong> {delayedProjects.length} projects require attention — review milestones and resource allocation.
                </li>
                <li>
                  <strong>Procurement & QS:</strong> {purchaseOrders.length} active purchase orders tracked; review pending quotations and variation orders.
                </li>
                <li>
                  <strong>Cash-flow & Inventory:</strong> {formatCompactCurrency(receivables)} outstanding receivables; {lowStockCount} SKUs at or below reorder threshold.
                </li>
              </ul>
            )}
            <p className="text-[11px] text-slate-400 mt-3">
              Boundary note: Live backend AI inference is not connected yet. All findings strictly reflect authorized workspace records.
            </p>
          </div>
          <div className="lg:w-96 shrink-0 space-y-2.5">
            <div className="text-xs font-medium text-slate-300">Ask CONSTRUXA AI</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (aiQuestion.trim()) askQuick(aiQuestion.trim());
              }}
              className="flex gap-2"
            >
              <input
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Which project is consuming the most?"
                className="flex-1 px-3 py-2 text-xs bg-slate-800 border border-slate-700 rounded-md text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              <Button type="submit" size="sm">Ask</Button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Which projects are behind schedule?',
                'Summarize BOQ overruns and variations',
                'Check low stock warehouse items',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askQuick(q)}
                  className="text-[11px] px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel className="lg:col-span-7 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Project Performance Comparison</h2>
            <Link to="/app/projects" className="text-xs font-medium text-blue-700 hover:underline">Open portfolio</Link>
          </div>
          <div className="space-y-4">
            {projects.map((p) => {
              const pctBudget = Math.round((p.spent / Math.max(p.budget, 1)) * 100);
              return (
                <Link
                  key={p.id}
                  to={`/app/projects/${p.id}`}
                  className="block pb-4 border-b border-slate-100 last:border-0 last:pb-0 hover:bg-slate-50/80 -mx-2 px-2 py-1 rounded transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="min-w-0">
                      <span className="font-medium text-sm text-slate-900">{p.name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500">{p.code}</span>
                    </div>
                    <StatusText status={p.status} />
                  </div>
                  <ProgressBar
                    value={p.progress}
                    planned={p.plannedProgress}
                    tone={p.status === 'delayed' ? 'critical' : p.status === 'at_risk' ? 'warning' : p.status === 'completed' ? 'positive' : 'brand'}
                  />
                  <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-slate-600 tabular-nums">
                    <span>Progress: {p.progress}% (planned {p.plannedProgress}%)</span>
                    <span>Spend: {formatCompactCurrency(p.spent)} / {formatCompactCurrency(p.budget)} ({pctBudget}%)</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </Panel>

        <Panel className="lg:col-span-5 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Budget vs Actual Spend</h2>
            <Link to="/app/finance" className="text-xs font-medium text-blue-700 hover:underline">Finance</Link>
          </div>
          <div className="h-60 w-full">
            {cashFlowSeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md px-4 text-center">
                No cash flow or budget trend data available yet. Connect finance records to populate this chart.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cashFlowSeries} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `$${v / 1000}k`} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0))} />
                  <Bar dataKey="budget" name="Budget" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="actual" name="Actual Spend" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-900">Next Pending Approvals</h3>
              <Link to="/app/approvals" className="text-xs text-blue-700 hover:underline">Review all</Link>
            </div>
            <div className="space-y-2">
              {pendingApprovals.slice(0, 3).map((apr) => (
                <Link key={apr.id} to="/app/approvals" className="flex items-center justify-between gap-2 text-xs py-1.5 hover:text-blue-700">
                  <span className="truncate text-slate-800">{apr.reference} · {apr.title}</span>
                  {apr.amount !== undefined && <span className="font-mono tabular-nums text-slate-900 shrink-0">{formatCompactCurrency(apr.amount)}</span>}
                </Link>
              ))}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
};

/* GENERIC COMBINED MULTI-ROLE DASHBOARD (PM + Procurement, PM + Site Manager, or any combo) */
const CombinedMultiRoleDashboard: React.FC = () => {
  const { currentRoles, projects, tasks, materialRequests, quotations, purchaseOrders, siteReports, safetyIncidents } = useApp();
  const roleIds = new Set(currentRoles.map((r) => r.id));
  const hasPm = roleIds.has('project_manager');
  const hasProc = roleIds.has('procurement_officer');
  const hasSite = roleIds.has('site_manager');

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`Combined Workspace — ${currentRoles.map((r) => r.name).join(' + ')}`}
        subtitle="Unified overview combining your active operational responsibilities — switch to a dedicated role lens above anytime without logging out."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {hasPm && <MetricTile label="Assigned Projects (PM)" value={`${projects.filter((p) => p.status !== 'completed').length}`} note="Active builds" />}
        {hasPm && <MetricTile label="Open Tasks (PM)" value={`${tasks.filter((t) => t.status !== 'completed').length}`} note={`${tasks.filter((t) => t.status === 'delayed').length} overdue`} tone="warning" />}
        {hasProc && <MetricTile label="Active Requisitions (Proc.)" value={`${materialRequests.length}`} note={`${quotations.length} quotes received`} />}
        {hasProc && <MetricTile label="Active POs (Proc.)" value={`${purchaseOrders.length}`} note="Tracked deliveries" />}
        {hasSite && <MetricTile label="Daily Site Reports (Site)" value={`${siteReports.length}`} note="Field submissions" />}
        {hasSite && <MetricTile label="Open Safety Findings (Site)" value={`${safetyIncidents.filter((s) => s.status !== 'closed').length}`} tone="warning" />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {hasPm && (
          <Panel className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Project Manager Queue</h2>
              <Link to="/app/projects" className="text-xs text-blue-700 hover:underline">All projects</Link>
            </div>
            <div className="space-y-3">
              {projects.slice(0, 3).map((p) => (
                <Link key={p.id} to={`/app/projects/${p.id}`} className="block pb-3 border-b border-slate-100 last:border-0">
                  <div className="flex justify-between items-center text-sm mb-1">
                    <span className="font-medium text-slate-900">{p.name}</span>
                    <StatusText status={p.status} />
                  </div>
                  <ProgressBar value={p.progress} planned={p.plannedProgress} tone={p.status === 'delayed' ? 'critical' : 'brand'} />
                </Link>
              ))}
            </div>
          </Panel>
        )}

        {hasProc && (
          <Panel className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Procurement Officer Queue</h2>
              <Link to="/app/procurement" className="text-xs text-blue-700 hover:underline">Open tracker</Link>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {materialRequests.map((mr) => (
                <div key={mr.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{mr.code} · {mr.materialName}</div>
                    <div className="text-slate-500">{mr.projectName} · {mr.quantity} {mr.unit}</div>
                  </div>
                  <StatusText status={mr.stage} />
                </div>
              ))}
            </div>
          </Panel>
        )}

        {hasSite && (
          <Panel className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Site Manager Field Queue</h2>
              <Link to="/app/site-operations" className="text-xs text-blue-700 hover:underline">Site Operations</Link>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {safetyIncidents.slice(0, 4).map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">{s.type} · {s.projectName}</div>
                    <div className="text-slate-500">{s.description}</div>
                  </div>
                  <StatusText status={s.severity} />
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
};

/* 2. PROJECT MANAGER DASHBOARD */
const ProjectManagerDashboard: React.FC = () => {
  const { projects, tasks, siteReports } = useApp();
  const navigate = useNavigate();
  return (
    <div className="space-y-6">
      <SectionHeader
        title="Project Manager Dashboard"
        subtitle="Track milestones, overdue tasks, material requisitions, equipment, risks, and field reports across assigned builds."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/projects')}>Planning & Schedule</Button>
            <Button onClick={() => navigate('/app/tasks')}><Plus className="w-4 h-4" /> Assign Activity</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="PM AI Prompts"
        prompts={['Summarize delayed project tasks', 'Which projects are behind schedule?', 'Draft risk mitigation checklist']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Assigned Projects" value={`${projects.length}`} note="Active portfolio" />
        <MetricTile label="Delayed Tasks" value={`${tasks.filter((t) => t.status === 'delayed').length}`} tone="critical" note="Requires escalation" />
        <MetricTile label="Pending Site Reviews" value={`${siteReports.filter((r) => r.inspectionStatus === 'attention_needed').length}`} tone="warning" />
        <MetricTile label="Open Tasks" value={`${tasks.filter((t) => t.status !== 'completed').length}`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5">
          <h2 className="font-display text-base font-semibold mb-4">Project Progress & Timelines</h2>
          <div className="space-y-4">
            {projects.map((p) => (
              <Link key={p.id} to={`/app/projects/${p.id}`} className="block pb-3 border-b border-slate-100 last:border-0">
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium text-slate-900">{p.name}</span>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">{p.progress}% / {p.expectedCompletion}</span>
                </div>
                <ProgressBar value={p.progress} planned={p.plannedProgress} tone={p.status === 'delayed' ? 'critical' : 'brand'} />
              </Link>
            ))}
          </div>
        </Panel>
        <Panel className="p-5">
          <h2 className="font-display text-base font-semibold mb-4">Recent Site Reports</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {siteReports.map((r) => (
              <div key={r.id} className="py-3">
                <div className="flex justify-between">
                  <strong className="text-slate-900">{r.code} · {r.projectName}</strong>
                  <StatusText status={r.inspectionStatus} />
                </div>
                <p className="text-slate-600 mt-1">{r.workCompleted}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
};

/* 3. PROCUREMENT OFFICER DASHBOARD */
const ProcurementDashboardOverview: React.FC = () => {
  const { materialRequests, quotations, purchaseOrders, materials, contracts } = useApp();
  const navigate = useNavigate();
  const lowStock = materials.filter((m) => m.availableQty <= m.reorderLevel);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Procurement Officer Dashboard"
        subtitle="Manage requisitions, supplier RFQs, specification-aware quotation comparisons, purchase orders, deliveries, and contracts."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/contracts')}>Contracts ({contracts.length})</Button>
            <Button onClick={() => navigate('/app/procurement')}>Open Procurement Workspace</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="Procurement AI Prompts"
        prompts={['Compare supplier quotations', 'Highlight specification mismatches', 'List low stock materials']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Open Material Requests" value={`${materialRequests.length}`} />
        <MetricTile label="Active Quotations" value={`${quotations.length}`} note="Ready for comparison" />
        <MetricTile label="Purchase Orders" value={`${purchaseOrders.length}`} note={`${purchaseOrders.filter((p) => p.status === 'in_transit').length} in transit`} />
        <MetricTile label="Low Stock Alerts" value={`${lowStock.length}`} tone={lowStock.length > 0 ? 'warning' : 'default'} />
      </div>
      <Panel className="p-5">
        <h2 className="font-display text-base font-semibold mb-3">Material Requests Pipeline</h2>
        <div className="divide-y divide-slate-100 text-sm">
          {materialRequests.map((mr) => (
            <div key={mr.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-900">{mr.code} · {mr.materialName}</div>
                <div className="text-xs text-slate-500">{mr.projectName} · {mr.quantity} {mr.unit} · Needed {mr.neededBy}</div>
              </div>
              <StatusText status={mr.stage} />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
};

/* 4. SITE MANAGER DASHBOARD */
const SiteManagerDashboard: React.FC = () => {
  const { projects, tasks, materials, safetyIncidents, addSiteReport, currentUser, hasPermission, pushToast } = useApp();
  const navigate = useNavigate();
  const activeProjects = projects.filter((p) => p.status !== 'completed');
  const [projectId, setProjectId] = useState(activeProjects[0]?.id || '');
  const [workers, setWorkers] = useState('');
  const [completed, setCompleted] = useState('');
  const [issues, setIssues] = useState('');
  const [materialsUsed, setMaterialsUsed] = useState('');
  const canRequestMaterial = hasPermission('procurement.request_material') || hasPermission('materials.manage_stock');
  const effectiveProjectId = activeProjects.some((x) => x.id === projectId) ? projectId : activeProjects[0]?.id || '';

  const submitQuickLog = (e: React.FormEvent) => {
    e.preventDefault();
    const p = activeProjects.find((x) => x.id === effectiveProjectId);
    if (!p) {
      pushToast('Project required', 'No active project is assigned yet. Create or assign a project before submitting a site report.', 'warning');
      return;
    }
    if (!completed.trim()) {
      pushToast('Summary required', 'Describe the work completed today before submitting.', 'warning');
      return;
    }
    addSiteReport({
      projectId: p.id,
      projectName: p.name,
      reportType: 'Daily',
      date: new Date().toISOString().slice(0, 10),
      submittedBy: currentUser?.name || 'Site Manager',
      weather: '',
      workersPresent: Number(workers) || 0,
      workCompleted: completed.trim(),
      workRemaining: '',
      materialsUsed: materialsUsed.trim(),
      safetyObservations: '',
      delaysOrIssues: issues.trim(),
      inspectionStatus: issues.trim() ? 'attention_needed' : 'passed',
      photoLabels: [],
    });
    setCompleted('');
    setIssues('');
    setMaterialsUsed('');
    setWorkers('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Site Manager Field Dashboard"
        subtitle="Mobile-ready log for daily progress, crew attendance, material consumption, safety checks, equipment, and site instructions."
        action={
          <Button variant="outline" onClick={() => navigate('/app/site-operations')}>
            Open Site Operations
          </Button>
        }
      />
      <RoleAiQuickBar
        title="Site AI Prompts"
        prompts={['Summarize open safety findings', 'Check equipment maintenance status', 'Draft daily site progress summary']}
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="Active Tasks" value={`${tasks.filter((t) => t.status === 'in_progress').length}`} />
        <MetricTile label="Open Safety Items" value={`${safetyIncidents.filter((s) => s.status !== 'closed').length}`} tone="warning" />
        <MetricTile label="Low Material Alerts" value={`${materials.filter((m) => m.availableQty <= m.reorderLevel).length}`} tone="warning" />
        <MetricTile label="Crew Logged Today" value={workers || '—'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel className="lg:col-span-6 p-5">
          <h2 className="font-display text-base font-semibold mb-4 flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-blue-700" />
            Quick Daily Site Report
          </h2>
          <form onSubmit={submitQuickLog} className="space-y-3">
            {activeProjects.length === 0 && (
              <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
                No active projects are available yet. Once a project is assigned, you can log daily site reports here.
              </div>
            )}
            <select
              value={effectiveProjectId}
              disabled={activeProjects.length === 0}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md"
            >
              {activeProjects.length === 0 && <option value="">No active projects available</option>}
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input type="number" min="0" value={workers} onChange={(e) => setWorkers(e.target.value)} placeholder="Workers present" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md" />
            <textarea required rows={3} value={completed} onChange={(e) => setCompleted(e.target.value)} placeholder="Work completed today..." className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md" />
            <input value={materialsUsed} onChange={(e) => setMaterialsUsed(e.target.value)} placeholder="Materials consumed (optional)" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md" />
            <input value={issues} onChange={(e) => setIssues(e.target.value)} placeholder="Delays, safety notes, or blockers (optional)" className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md" />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="flex-1" disabled={activeProjects.length === 0}>Submit Daily Report</Button>
              {canRequestMaterial && (
                <Link to="/app/storekeeper?tab=requests" className="px-4 py-2.5 text-sm font-medium border border-slate-300 rounded-md text-slate-800 hover:bg-slate-50 flex items-center gap-1.5">
                  <Upload className="w-4 h-4" /> Request Material
                </Link>
              )}
            </div>
          </form>
        </Panel>

        <Panel className="lg:col-span-6 p-5">
          <h2 className="font-display text-base font-semibold mb-4">Active Site Tasks</h2>
          <div className="divide-y divide-slate-100">
            {tasks.slice(0, 5).map((t) => (
              <Link key={t.id} to="/app/tasks" className="block py-3 hover:bg-slate-50/70 -mx-2 px-2 rounded">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900">{t.title}</span>
                  <StatusText status={t.status} />
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{t.projectName} · Due {t.dueDate}</div>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
};

/* 5. FINANCE MANAGER DASHBOARD */
const FinanceDashboardOverview: React.FC = () => {
  const { projects, expenses, invoices, bankAccounts, payrollRecords } = useApp();
  const navigate = useNavigate();
  const totalBudget = projects.reduce((s, p) => s + p.budget, 0);
  const totalSpent = projects.reduce((s, p) => s + p.spent, 0);
  const totalCash = bankAccounts.reduce((s, b) => s + b.balance, 0);
  const ar = invoices.filter((i) => i.type === 'receivable').reduce((s, i) => s + (i.amount - i.paidAmount), 0);
  const ap = invoices.filter((i) => i.type === 'payable').reduce((s, i) => s + (i.amount - i.paidAmount), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Finance Manager Dashboard"
        subtitle="Control budgets, expenses, payments, receivables, bank accounts, payroll batches, and cash flow."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/finance?tab=payments')}>Payments Queue</Button>
            <Button onClick={() => navigate('/app/finance')}>Open Financial Ledger</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="Finance AI Prompts"
        prompts={['What are our biggest financial risks?', 'Summarize pending payroll batches', 'Review overdue client receivables']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Bank Balances" value={formatCompactCurrency(totalCash)} note={`${bankAccounts.length} accounts`} tone="positive" />
        <MetricTile label="Remaining Budget" value={formatCompactCurrency(totalBudget - totalSpent)} note={`of ${formatCompactCurrency(totalBudget)}`} />
        <MetricTile label="Accounts Receivable" value={formatCompactCurrency(ar)} note="Outstanding client invoices" />
        <MetricTile label="Accounts Payable" value={formatCompactCurrency(ap)} note={`${payrollRecords.length} payroll batches tracked`} tone="warning" />
      </div>
      <Panel className="p-5">
        <h2 className="font-display text-base font-semibold mb-4">Recent Expense Submissions (Payment Status Separated)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 font-medium">Reference</th>
                <th className="py-2 font-medium">Project</th>
                <th className="py-2 font-medium">Approval Status</th>
                <th className="py-2 font-medium">Payment Executed</th>
                <th className="py-2 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td className="py-2.5 font-mono text-xs">{e.reference}</td>
                  <td className="py-2.5">{e.projectName}</td>
                  <td className="py-2.5"><StatusText status={e.status} /></td>
                  <td className="py-2.5 text-xs text-slate-600">{e.paymentRecorded ? 'Yes — Paid' : 'No — Awaiting execution'}</td>
                  <td className="py-2.5 font-mono tabular-nums text-right">{formatCurrency(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};

/* 6. HR MANAGER DASHBOARD */
const HrDashboardOverview: React.FC = () => {
  const { employees, leaveRequests, recruitment, trainingRecords, company } = useApp();
  const navigate = useNavigate();
  const pendingLeave = leaveRequests.filter((l) => l.status === 'pending');

  return (
    <div className="space-y-6">
      <SectionHeader
        title="HR Manager Dashboard"
        subtitle="Workforce roster, recruitment pipeline, attendance, leave approvals, payroll preparation, performance, and training."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/workforce?tab=recruitment')}>Recruitment ({recruitment.length})</Button>
            <Button onClick={() => navigate('/app/workforce')}>Manage Workforce</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="HR AI Prompts"
        prompts={['Summarize recruitment pipeline', 'Check upcoming payroll readiness', 'Review pending leave requests']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Registered Employees" value={`${employees.length}`} note={`${company.departments.length} departments`} />
        <MetricTile label="Open Candidates" value={`${recruitment.filter((c) => c.stage !== 'hired').length}`} note="Active pipeline" />
        <MetricTile label="Pending Leave Requests" value={`${pendingLeave.length}`} tone={pendingLeave.length > 0 ? 'warning' : 'default'} />
        <MetricTile label="Active Trainings" value={`${trainingRecords.length}`} note="Safety & technical" />
      </div>
      <Panel className="p-5">
        <h2 className="font-display text-base font-semibold mb-3">Pending Leave Requests</h2>
        <div className="divide-y divide-slate-100 text-sm">
          {leaveRequests.map((lv) => (
            <div key={lv.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-900">{lv.employeeName} · {lv.type} ({lv.days} days)</div>
                <div className="text-xs text-slate-500">{lv.startDate} to {lv.endDate} — {lv.reason}</div>
              </div>
              <StatusText status={lv.status} />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
};

/* 7. QUANTITY SURVEYOR DASHBOARD */
const QuantitySurveyorDashboard: React.FC = () => {
  const { boqItems, measurements, valuations, variations, company } = useApp();
  const navigate = useNavigate();
  const totalBoq = boqItems.reduce((s, b) => s + b.plannedTotal, 0);
  const totalActual = boqItems.reduce((s, b) => s + b.actualCost, 0);
  const overruns = boqItems.filter((b) => b.status === 'overrun');
  const pendingVos = variations.filter((v) => v.status === 'pending_review');
  const netCertified = valuations.reduce((s, v) => s + v.netCertified, 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Quantity Surveyor Dashboard"
        subtitle="Commercial oversight across BOQ quantities, site take-offs, unit rates, interim valuations, and variation orders."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/quantity-surveying?tab=variations')}>Variations ({pendingVos.length})</Button>
            <Button onClick={() => navigate('/app/quantity-surveying')}>Open QS Workspace</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="QS AI Prompts"
        prompts={['Summarize BOQ overruns and variations', 'Compare planned vs actual BOQ costs', 'Draft valuation certification checklist']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Planned BOQ Baseline" value={formatCompactCurrency(totalBoq)} note={`${boqItems.length} BOQ items`} />
        <MetricTile label="Actual Cost Measured" value={formatCompactCurrency(totalActual)} note={`${overruns.length} items over budget`} tone={overruns.length > 0 ? 'warning' : 'positive'} />
        <MetricTile label="Net Certified IPCs" value={formatCompactCurrency(netCertified)} note={`${valuations.length} valuation certificates`} />
        <MetricTile label="Pending Variations" value={`${pendingVos.length}`} note={`${measurements.length} measurement sheets`} tone={pendingVos.length > 0 ? 'warning' : 'default'} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold">BOQ Variance Watchlist</h2>
            <Link to="/app/quantity-surveying?tab=boq" className="text-xs text-blue-700 hover:underline">Full BOQ</Link>
          </div>
          <div className="space-y-3">
            {boqItems.slice(0, 5).map((b) => {
              const pct = b.plannedTotal > 0 ? Math.round((b.actualCost / b.plannedTotal) * 100) : 0;
              return (
                <div key={b.id} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-900">{b.itemCode} · {b.description}</span>
                    <span className="font-mono tabular-nums text-slate-600">{formatCurrency(b.actualCost, company.currency)} ({pct}%)</span>
                  </div>
                  <ProgressBar value={pct} tone={pct > 100 ? 'critical' : pct > 85 ? 'warning' : 'brand'} />
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold">Variation Orders Queue</h2>
            <Link to="/app/quantity-surveying?tab=variations" className="text-xs text-blue-700 hover:underline">Manage VOs</Link>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {variations.map((vo) => (
              <div key={vo.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">{vo.voNumber} · {vo.title}</div>
                  <div className="text-slate-500">{vo.projectName} · {formatCurrency(vo.costImpact, company.currency)} · +{vo.scheduleImpactDays}d</div>
                </div>
                <StatusText status={vo.status} />
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
};

/* 8. STOREKEEPER DASHBOARD */
const StorekeeperDashboard: React.FC = () => {
  const { materials, warehouses, damagedMaterials, stockMovements, materialRequests } = useApp();
  const navigate = useNavigate();
  const lowStock = materials.filter((m) => m.availableQty <= m.reorderLevel);
  const stockValue = materials.reduce((s, m) => s + m.availableQty * m.unitEstimate, 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Storekeeper & Inventory Dashboard"
        subtitle="Daily warehouse balance, reorder alerts, goods receipts, site material issues, transfers, and damaged stock control."
        action={
          <>
            <Button variant="outline" onClick={() => navigate('/app/storekeeper?tab=monitoring')}>Low Stock ({lowStock.length})</Button>
            <Button onClick={() => navigate('/app/storekeeper')}>Open Inventory</Button>
          </>
        }
      />
      <RoleAiQuickBar
        title="Warehouse AI Prompts"
        prompts={['Check low stock warehouse items', 'Summarize recent stock movements', 'List pending replenishment requests']}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Estimated Stock Value" value={formatCompactCurrency(stockValue)} note={`${materials.length} SKUs tracked`} />
        <MetricTile label="Active Warehouses" value={`${warehouses.length}`} note="Central & site depots" />
        <MetricTile label="Low-Stock Alerts" value={`${lowStock.length}`} tone={lowStock.length > 0 ? 'critical' : 'positive'} note="Reorder attention" />
        <MetricTile label="Damaged / Quarantined" value={`${damagedMaterials.length}`} tone={damagedMaterials.length > 0 ? 'warning' : 'default'} note={`${materialRequests.length} open requests`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold">Warehouse Utilization</h2>
            <Link to="/app/storekeeper" className="text-xs text-blue-700 hover:underline">Manage stores</Link>
          </div>
          <div className="space-y-4">
            {warehouses.map((w) => (
              <div key={w.id} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-900">{w.name} ({w.location})</span>
                  <span className="font-mono tabular-nums text-slate-600">{w.capacityPercent}% · {w.skuCount} SKUs</span>
                </div>
                <ProgressBar value={w.capacityPercent} tone={w.capacityPercent > 85 ? 'warning' : 'brand'} />
              </div>
            ))}
          </div>
        </Panel>
        <Panel className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold">Recent Stock Movements</h2>
            <Link to="/app/storekeeper?tab=receipts" className="text-xs text-blue-700 hover:underline">View ledger</Link>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {stockMovements.slice(0, 5).map((sm) => (
              <div key={sm.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-900 capitalize">{sm.type}: {sm.materialName}</div>
                  <div className="text-slate-500">{sm.projectName} · {sm.reference}</div>
                </div>
                <span className="font-mono tabular-nums font-medium text-slate-800">{sm.quantity} {sm.unit}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
};

/* EMPLOYEE / WORKER DASHBOARD */
const EmployeeDashboard: React.FC = () => {
  const { currentUser, tasks, updateTaskStatus, notifications } = useApp();
  const firstName = currentUser?.name?.trim().split(' ')[0] || '';
  const myTasks = tasks.filter(
    (t) =>
      (Boolean(currentUser?.id) && t.assigneeId === currentUser?.id) ||
      (!t.assigneeId && Boolean(firstName) && t.assigneeName.toLowerCase().includes(firstName.toLowerCase()))
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionHeader
        title={`Hello, ${currentUser?.name.split(' ')[0]}`}
        subtitle="Your assigned tasks, deadlines, schedule, and project announcements."
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricTile label="My Active Tasks" value={`${myTasks.filter((t) => t.status !== 'completed').length}`} />
        <MetricTile label="Completed" value={`${myTasks.filter((t) => t.status === 'completed').length}`} tone="positive" />
        <MetricTile label="Unread Notices" value={`${notifications.filter((n) => !n.read).length}`} />
      </div>

      <Panel className="p-5">
        <h2 className="font-display text-base font-semibold mb-4">My Assigned Tasks</h2>
        <div className="space-y-3">
          {myTasks.length === 0 ? (
            <p className="text-sm text-slate-600">No tasks assigned directly right now.</p>
          ) : (
            myTasks.map((t) => (
              <div key={t.id} className="p-4 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{t.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{t.projectName} · Due {t.dueDate}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={t.status} />
                  {t.status !== 'completed' && (
                    <Button size="sm" variant="outline" onClick={() => updateTaskStatus(t.id, 'completed')}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Done
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
};

/* CUSTOM ROLE DYNAMIC DASHBOARD */
const CustomRoleDashboard: React.FC<{ roleName: string }> = ({ roleName }) => {
  const { currentRoles, allowedModules } = useApp();
  const routeMap: Record<string, string> = {
    qs: '/app/quantity-surveying',
    inventory: '/app/storekeeper',
    site_ops: '/app/site-operations',
    risk: '/app/risk-compliance',
  };
  return (
    <div className="space-y-6">
      <SectionHeader
        title={`${roleName} Workspace`}
        subtitle="Dynamically assembled from authorized module grants configured in Custom Roles."
      />
      <Panel className="p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">Authorized Modules</h2>
        <p className="text-xs text-slate-600 mt-1 mb-4">
          {currentRoles.map((r) => r.description).join(' ')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {Array.from(allowedModules).map((m) => (
            <Link key={m} to={routeMap[m] || `/app/${m}`} className="p-4 border border-slate-200 rounded-md hover:border-blue-700 flex items-center justify-between text-sm font-medium capitalize text-slate-900">
              <span>{m.replace('_', ' ')}</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </Link>
          ))}
        </div>
      </Panel>
    </div>
  );
};
