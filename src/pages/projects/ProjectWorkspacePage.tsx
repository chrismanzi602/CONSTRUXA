import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCompactCurrency, formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  FilterTabs,
  MetricTile,
  Panel,
  ProgressBar,
  StatusText,
} from '../../components/ui/Primitives';

const VALID_PROJECT_TABS = new Set(['overview', 'timeline', 'financials', 'tasks', 'procurement', 'reports', 'workforce', 'documents', 'approvals']);

export const ProjectWorkspacePage: React.FC = () => {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    projects,
    tasks,
    expenses,
    materialRequests,
    purchaseOrders,
    siteReports,
    documents,
    approvals,
    employees,
    hasPermission,
    setAiContextProjectId,
    setAiDrawerOpen,
  } = useApp();

  const canViewFinance = hasPermission('finance.view');
  const canViewProcurement = hasPermission('procurement.view');

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState(initialTab && VALID_PROJECT_TABS.has(initialTab) ? initialTab : 'overview');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_PROJECT_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const handleTabChange = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const project = projects.find((p) => p.id === id);
  if (!project) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-lg text-center space-y-3">
        <h1 className="font-display text-lg font-semibold text-slate-900">Project not found</h1>
        <p className="text-sm text-slate-600">This project does not exist or is outside your authorized workspace.</p>
        <Link to="/app/projects" className="inline-block text-sm font-medium text-blue-700 hover:underline">
          Back to Projects Portfolio
        </Link>
      </div>
    );
  }

  const pTasks = tasks.filter((t) => t.projectId === project.id);
  const pExpenses = expenses.filter((e) => e.projectId === project.id);
  const pRequests = materialRequests.filter((m) => m.projectId === project.id);
  const pPos = purchaseOrders.filter((p) => p.projectId === project.id);
  const pReports = siteReports.filter((r) => r.projectId === project.id);
  const pDocs = documents.filter((d) => d.projectId === project.id);
  const pApprovals = approvals.filter((a) => a.projectId === project.id);
  const pTeam = employees.filter((e) => e.assignedProjectIds.includes(project.id));

  return (
    <div className="space-y-6">
      <div>
        <Link to="/app/projects" className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 mb-3">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Projects Portfolio
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500 font-mono">
              {project.code} · {project.classification} · {project.location}
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 mt-1">{project.name}</h1>
            <p className="text-sm text-slate-600 mt-1">Client: {project.client} · Project Manager: {project.managerName} · <StatusText status={project.status} /></p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setAiContextProjectId(project.id);
              setAiDrawerOpen(true);
            }}
          >
            <Sparkles className="w-4 h-4 text-blue-700" />
            Analyze With AI
          </Button>
        </div>
      </div>

      <FilterTabs
        active={tab}
        onChange={handleTabChange}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'timeline', label: 'Timeline' },
          { id: 'financials', label: 'Financials' },
          { id: 'tasks', label: 'Tasks', count: pTasks.length },
          { id: 'procurement', label: 'Procurement', count: pRequests.length },
          { id: 'reports', label: 'Site Reports', count: pReports.length },
          { id: 'workforce', label: 'Team', count: pTeam.length },
          { id: 'documents', label: 'Documents', count: pDocs.length },
          { id: 'approvals', label: 'Approvals', count: pApprovals.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile label="Budget Utilization" value={`${Math.round((project.spent / Math.max(project.budget, 1)) * 100)}%`} note={`${formatCompactCurrency(project.spent)} of ${formatCompactCurrency(project.budget)}`} />
            <MetricTile label="Committed (POs)" value={formatCompactCurrency(project.committed)} note="Open obligations" />
            <MetricTile label="Progress vs Plan" value={`${project.progress}% / ${project.plannedProgress}%`} tone={project.progress < project.plannedProgress - 5 ? 'critical' : 'default'} />
            <MetricTile label="Pending Approvals" value={`${pApprovals.filter((a) => a.status === 'pending').length}`} tone={pApprovals.some((a) => a.status === 'pending') ? 'warning' : 'default'} />
          </div>

          <Panel className="p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">Scope & Cost Breakdown</h2>
            <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">{project.description}</p>
            <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div><span className="text-xs text-slate-500 block">Materials</span><span className="font-mono font-semibold tabular-nums">{formatCurrency(project.materialCost)}</span></div>
              <div><span className="text-xs text-slate-500 block">Labor</span><span className="font-mono font-semibold tabular-nums">{formatCurrency(project.laborCost)}</span></div>
              <div><span className="text-xs text-slate-500 block">Equipment</span><span className="font-mono font-semibold tabular-nums">{formatCurrency(project.equipmentCost)}</span></div>
              <div><span className="text-xs text-slate-500 block">Subcontractors</span><span className="font-mono font-semibold tabular-nums">{formatCurrency(project.subcontractorCost)}</span></div>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'timeline' && (
        <Panel className="p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-5">Milestones & Schedule (Gantt-Style View)</h2>
          <div className="space-y-5">
            {project.milestones.map((ms) => (
              <div key={ms.id} className="pb-4 border-b border-slate-100 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div>
                    <span className="font-mono text-xs text-slate-500 mr-2">{ms.phase}</span>
                    <span className="text-sm font-medium text-slate-900">{ms.title}</span>
                  </div>
                  <StatusText status={ms.status} />
                </div>
                <ProgressBar value={ms.progress} tone={ms.status === 'delayed' ? 'critical' : ms.status === 'completed' ? 'positive' : 'brand'} />
                <div className="mt-1.5 flex flex-wrap justify-between text-xs text-slate-500 font-mono">
                  <span>{ms.startDate} → {ms.dueDate}</span>
                  <span>Owner: {ms.owner} · {ms.progress}%</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'financials' && (
        <Panel className="p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Project Expenses</h2>
            {canViewFinance && (
              <Link to="/app/finance" className="text-xs font-medium text-blue-700 hover:underline">Open full finance ledger</Link>
            )}
          </div>
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 font-medium">Reference</th>
                <th className="py-2 font-medium">Description</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 font-medium">Payment</th>
                <th className="py-2 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pExpenses.map((e) => (
                <tr key={e.id}>
                  <td className="py-2.5 font-mono text-xs">{e.reference}</td>
                  <td className="py-2.5">{e.description}</td>
                  <td className="py-2.5"><StatusText status={e.status} /></td>
                  <td className="py-2.5 text-xs text-slate-600">{e.paymentRecorded ? 'Paid' : 'Unpaid'}</td>
                  <td className="py-2.5 font-mono tabular-nums text-right">{formatCurrency(e.amount)}</td>
                </tr>
              ))}
              {pExpenses.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-xs text-slate-500">No expenses logged for this project yet.</td></tr>}
            </tbody>
          </table>
        </Panel>
      )}

      {tab === 'tasks' && (
        <Panel className="p-5 divide-y divide-slate-100">
          {pTasks.map((t) => (
            <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-slate-900">{t.code} · {t.title}</div>
                <div className="text-xs text-slate-500">{t.assigneeName} · Due {t.dueDate}</div>
              </div>
              <StatusText status={t.status} />
            </div>
          ))}
          {pTasks.length === 0 && <p className="text-sm text-slate-500">No tasks assigned yet.</p>}
        </Panel>
      )}

      {tab === 'procurement' && (
        <Panel className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-display text-base font-semibold">Material Requests & POs</h2>
            {canViewProcurement && (
              <Link to="/app/procurement" className="text-xs text-blue-700 hover:underline">Manage procurement</Link>
            )}
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {pRequests.map((m) => (
              <div key={m.id} className="py-3 flex justify-between gap-3">
                <div><strong>{m.code}</strong> · {m.materialName} ({m.quantity} {m.unit})</div>
                <StatusText status={m.stage} />
              </div>
            ))}
            {pPos.map((po) => (
              <div key={po.id} className="py-3 flex justify-between gap-3">
                <div><strong>{po.poNumber}</strong> · {po.supplierName} — {formatCurrency(po.totalAmount)}</div>
                <StatusText status={po.status} />
              </div>
            ))}
            {pRequests.length === 0 && pPos.length === 0 && (
              <p className="py-4 text-xs text-slate-500">No material requests or purchase orders linked to this project.</p>
            )}
          </div>
        </Panel>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          {pReports.map((r) => (
            <Panel key={r.id} className="p-5 text-sm">
              <div className="flex justify-between gap-2 mb-2">
                <strong>{r.code} · {r.reportType} Report ({r.date})</strong>
                <StatusText status={r.inspectionStatus} />
              </div>
              <p className="text-slate-700"><strong>Completed:</strong> {r.workCompleted}</p>
              <p className="text-slate-700 mt-1"><strong>Materials used:</strong> {r.materialsUsed}</p>
              <p className="text-slate-700 mt-1"><strong>Issues / Delays:</strong> {r.delaysOrIssues}</p>
              <p className="text-xs text-slate-500 mt-2">Submitted by {r.submittedBy} · {r.workersPresent} crew · {r.weather}</p>
            </Panel>
          ))}
          {pReports.length === 0 && <Panel className="p-6 text-sm text-slate-500">No site reports logged yet.</Panel>}
        </div>
      )}

      {tab === 'workforce' && (
        <Panel className="p-5 divide-y divide-slate-100 text-sm">
          {pTeam.map((e) => (
            <div key={e.id} className="py-3 flex justify-between items-center">
              <div><strong className="text-slate-900">{e.name}</strong><div className="text-xs text-slate-500">{e.position} · {e.department}</div></div>
              <span className="font-mono text-xs text-slate-600">{e.shift}</span>
            </div>
          ))}
          {pTeam.length === 0 && <p className="text-sm text-slate-500">No employees assigned to this project yet.</p>}
        </Panel>
      )}

      {tab === 'documents' && (
        <Panel className="p-5 divide-y divide-slate-100 text-sm">
          {pDocs.map((d) => (
            <div key={d.id} className="py-3 flex justify-between items-center">
              <div><strong className="text-slate-900">{d.title}</strong><div className="text-xs text-slate-500">{d.category} · {d.version} · {d.size}</div></div>
              <StatusText status={d.approvalStatus} />
            </div>
          ))}
          {pDocs.length === 0 && <p className="text-sm text-slate-500">No documents linked to this project yet.</p>}
        </Panel>
      )}

      {tab === 'approvals' && (
        <Panel className="p-5 divide-y divide-slate-100 text-sm">
          {pApprovals.map((a) => (
            <Link key={a.id} to="/app/approvals" className="py-3 flex justify-between items-center hover:text-blue-700">
              <div><strong>{a.reference}</strong> · {a.title}</div>
              <StatusText status={a.status} />
            </Link>
          ))}
          {pApprovals.length === 0 && <p className="text-sm text-slate-500">No approvals linked to this project yet.</p>}
        </Panel>
      )}
    </div>
  );
};
