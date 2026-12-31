import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, FileText, HardHat, Plus, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SafetyIncident } from '../../types/construxa';
import {
  Button,
  EmptyState,
  IntegrationNoticeBanner,
  FilterTabs,
  FormField,
  MetricTile,
  Modal,
  Panel,
  ProgressBar,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Primitives';

const VALID_TABS = new Set(['activities', 'progress', 'safety', 'issues', 'reports']);

export const SiteOperationsPage: React.FC = () => {
  const {
    projects,
    tasks,
    siteReports,
    safetyIncidents,
    siteInstructions,
    currentUser,
    hasPermission,
    pushToast,
    addSiteReport,
    addSafetyIncident,
    addSiteInstruction,
    updateSiteInstructionStatus,
  } = useApp();

  const canSubmitReport = hasPermission('site_reports.submit');
  const canManageSafety = hasPermission('safety.manage');

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<string>(initialTab && VALID_TABS.has(initialTab) ? initialTab : 'activities');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q && VALID_TABS.has(q) && q !== tab) setTab(q);
  }, [searchParams, tab]);

  const changeTab = (next: string) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const [reportOpen, setReportOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [siOpen, setSiOpen] = useState(false);

  const [repForm, setRepForm] = useState({
    projectId: projects[0]?.id || '',
    reportType: 'Daily' as 'Daily' | 'Weekly' | 'Monthly',
    weather: '',
    workersPresent: '',
    workCompleted: '',
    workRemaining: '',
    materialsUsed: '',
    safetyObservations: '',
    delaysOrIssues: '',
  });

  const [safForm, setSafForm] = useState({
    projectId: projects[0]?.id || '',
    type: 'Inspection Finding' as SafetyIncident['type'],
    severity: 'moderate' as SafetyIncident['severity'],
    description: '',
    correctiveAction: '',
  });

  const [siForm, setSiForm] = useState({
    projectId: projects[0]?.id || '',
    title: '',
    assignedTo: '',
    dueDate: '',
    details: '',
  });

  const openSafety = safetyIncidents.filter((s) => s.status !== 'closed').length;
  const openSi = siteInstructions.filter((s) => s.status !== 'completed').length;

  const effectiveRepProjectId = projects.some((p) => p.id === repForm.projectId) ? repForm.projectId : projects[0]?.id || '';
  const effectiveSafProjectId = projects.some((p) => p.id === safForm.projectId) ? safForm.projectId : projects[0]?.id || '';
  const effectiveSiProjectId = projects.some((p) => p.id === siForm.projectId) ? siForm.projectId : projects[0]?.id || '';

  const submitReport = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveRepProjectId);
    if (!proj) {
      pushToast('Project required', 'Create or assign a project before submitting a site report.', 'warning');
      return;
    }
    addSiteReport({
      projectId: proj.id,
      projectName: proj.name,
      reportType: repForm.reportType,
      date: new Date().toISOString().slice(0, 10),
      submittedBy: currentUser?.name || 'Site Manager',
      weather: repForm.weather,
      workersPresent: Number(repForm.workersPresent) || 0,
      workCompleted: repForm.workCompleted,
      workRemaining: repForm.workRemaining,
      materialsUsed: repForm.materialsUsed,
      safetyObservations: repForm.safetyObservations,
      delaysOrIssues: repForm.delaysOrIssues,
      inspectionStatus: 'passed',
      photoLabels: [],
    });
    setReportOpen(false);
    setRepForm({ ...repForm, workCompleted: '', workRemaining: '', materialsUsed: '' });
  };

  const submitSafety = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveSafProjectId);
    if (!proj) {
      pushToast('Project required', 'Create or assign a project before logging an HSE finding.', 'warning');
      return;
    }
    addSafetyIncident({
      projectId: proj.id,
      projectName: proj.name,
      type: safForm.type,
      severity: safForm.severity,
      description: safForm.description,
      reportedBy: currentUser?.name || 'Site Manager',
      correctiveAction: safForm.correctiveAction,
      status: 'open',
    });
    setSafetyOpen(false);
    setSafForm({ ...safForm, description: '', correctiveAction: '' });
  };

  const submitSi = (e: React.FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === effectiveSiProjectId);
    if (!proj) {
      pushToast('Project required', 'Create or assign a project before issuing a site instruction.', 'warning');
      return;
    }
    addSiteInstruction({
      projectId: proj.id,
      projectName: proj.name,
      title: siForm.title,
      issuedBy: currentUser?.name || 'Site Manager',
      assignedTo: siForm.assignedTo,
      dueDate: siForm.dueDate,
      details: siForm.details,
      status: 'open',
    });
    setSiOpen(false);
    setSiForm({ ...siForm, title: '', details: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Site Operations, Safety & Instructions"
        subtitle="Coordinate field activities, planned vs. actual progress, HSE inspections, site instructions, and daily progress reports."
        action={
          <>
            {canManageSafety && (
              <Button variant="outline" size="sm" onClick={() => setSafetyOpen(true)}>
                <ShieldAlert className="w-3.5 h-3.5" /> Log HSE Finding
              </Button>
            )}
            {canSubmitReport && (
              <Button variant="outline" size="sm" onClick={() => setSiOpen(true)}>
                <AlertTriangle className="w-3.5 h-3.5" /> Issue Instruction
              </Button>
            )}
            {canSubmitReport && (
              <Button size="sm" onClick={() => setReportOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Daily Site Report
              </Button>
            )}
          </>
        }
      />

      <IntegrationNoticeBanner message="Daily site reports, photo uploads, and HSE findings persist server-side via /api/site-reports and /api/safety-incidents." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Active Field Tasks" value={String(tasks.filter((t) => t.status === 'in_progress').length)} note={`${tasks.length} total tasks`} />
        <MetricTile label="Daily Reports Logged" value={String(siteReports.length)} note="All projects" />
        <MetricTile label="Open Safety Findings" value={String(openSafety)} tone={openSafety > 0 ? 'warning' : 'positive'} />
        <MetricTile label="Open Site Instructions" value={String(openSi)} tone={openSi > 0 ? 'warning' : 'default'} />
      </div>

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'activities', label: 'Site Activities', count: tasks.length },
          { id: 'progress', label: 'Progress Tracking', count: projects.length },
          { id: 'safety', label: 'Inspections & Safety', count: safetyIncidents.length },
          { id: 'issues', label: 'Issues & Instructions', count: siteInstructions.length },
          { id: 'reports', label: 'Daily Reports', count: siteReports.length },
        ]}
      />

      {tab === 'activities' && (
        tasks.length === 0 ? (
          <EmptyState
            icon={<HardHat className="w-5 h-5" />}
            title="No field activities scheduled."
            description="Assigned site tasks and progress tracking will appear here once created."
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Code</th>
                    <th className="text-left px-5 py-3 font-medium">Activity & Project</th>
                    <th className="text-left px-5 py-3 font-medium">Owner</th>
                    <th className="text-left px-5 py-3 font-medium w-40">Progress</th>
                    <th className="text-left px-5 py-3 font-medium">Due</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">{t.code}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{t.title}</div>
                        <div className="text-xs text-slate-500">{t.projectName}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{t.assigneeName}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <ProgressBar value={t.progress} tone={t.status === 'delayed' ? 'critical' : 'brand'} />
                          <span className="font-mono text-xs text-slate-600 w-9 text-right">{t.progress}%</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs font-mono text-slate-500">{t.dueDate}</td>
                      <td className="px-5 py-3"><StatusText status={t.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'progress' && (
        projects.length === 0 ? (
          <EmptyState
            icon={<HardHat className="w-5 h-5" />}
            title="No active projects to track."
            description="Project planned vs actual progress cards appear here once projects are created."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => {
              const variance = p.progress - p.plannedProgress;
              return (
                <Panel key={p.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-mono text-xs text-slate-500">{p.code}</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">{p.name}</h3>
                      <div className="text-xs text-slate-500">{p.location} · Manager: {p.managerName}</div>
                    </div>
                    <StatusText status={p.status} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">Actual vs Planned Progress</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {p.progress}% / {p.plannedProgress}% ({variance >= 0 ? `+${variance}` : variance}%)
                      </span>
                    </div>
                    <ProgressBar value={p.progress} planned={p.plannedProgress} tone={variance < -5 ? 'warning' : 'brand'} />
                  </div>
                </Panel>
              );
            })}
          </div>
        )
      )}

      {tab === 'safety' && (
        safetyIncidents.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="w-5 h-5" />}
            title="No HSE findings or incidents logged."
            description="Site inspections, near-misses, and corrective actions will appear here."
            action={canManageSafety ? <Button variant="outline" size="sm" onClick={() => setSafetyOpen(true)}><ShieldAlert className="w-3.5 h-3.5" /> Log HSE Finding</Button> : undefined}
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Reference</th>
                    <th className="text-left px-5 py-3 font-medium">Finding & Corrective Action</th>
                    <th className="text-left px-5 py-3 font-medium">Project</th>
                    <th className="text-left px-5 py-3 font-medium">Severity</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {safetyIncidents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{s.reference}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{s.type}: {s.description}</div>
                        <div className="text-xs text-slate-500">Action: {s.correctiveAction}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{s.projectName}</td>
                      <td className="px-5 py-3"><StatusText status={s.severity} /></td>
                      <td className="px-5 py-3"><StatusText status={s.status === 'closed' ? 'completed' : s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'issues' && (
        siteInstructions.length === 0 ? (
          <EmptyState
            icon={<AlertTriangle className="w-5 h-5" />}
            title="No site instructions issued."
            description="Formal site instructions and issue tracking appear here once issued."
            action={canSubmitReport ? <Button variant="outline" size="sm" onClick={() => setSiOpen(true)}><AlertTriangle className="w-3.5 h-3.5" /> Issue Instruction</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {siteInstructions.map((si) => (
              <Panel key={si.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="font-mono text-slate-500">{si.reference}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">{si.projectName}</span>
                    <span className="text-slate-400">·</span>
                    <StatusText status={si.status === 'completed' ? 'completed' : si.status === 'acknowledged' ? 'in_progress' : 'pending'} />
                  </div>
                  <h3 className="font-medium text-slate-900">{si.title}</h3>
                  <p className="text-xs text-slate-600">{si.details}</p>
                  <div className="text-xs text-slate-500">Assigned to {si.assignedTo} · Due {si.dueDate}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {si.status === 'open' && (
                    <Button variant="outline" size="sm" onClick={() => updateSiteInstructionStatus(si.id, 'acknowledged')}>
                      Acknowledge
                    </Button>
                  )}
                  {si.status !== 'completed' && (
                    <Button size="sm" onClick={() => updateSiteInstructionStatus(si.id, 'completed')}>
                      Mark Completed
                    </Button>
                  )}
                </div>
              </Panel>
            ))}
          </div>
        )
      )}

      {tab === 'reports' && (
        siteReports.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="No daily site reports submitted."
            description="Field progress logs, weather, workforce counts, and material usage reports appear here."
            action={canSubmitReport ? <Button size="sm" onClick={() => setReportOpen(true)}><Plus className="w-3.5 h-3.5" /> Daily Site Report</Button> : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {siteReports.map((r) => (
              <Panel key={r.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{r.code} · {r.date}</div>
                    <h3 className="font-display text-base font-semibold text-slate-900">{r.projectName}</h3>
                    <div className="text-xs text-slate-500">{r.reportType} Report · {r.submittedBy} · {r.weather}</div>
                  </div>
                  <StatusText status={r.inspectionStatus} />
                </div>
                <div className="text-xs space-y-1.5 text-slate-700 border-t border-slate-100 pt-3">
                  <div><span className="font-medium text-slate-900">Work Completed:</span> {r.workCompleted}</div>
                  <div><span className="font-medium text-slate-900">Workers Present:</span> {r.workersPresent}</div>
                  <div><span className="font-medium text-slate-900">Safety:</span> {r.safetyObservations}</div>
                  <div><span className="font-medium text-slate-900">Issues / Delays:</span> {r.delaysOrIssues}</div>
                </div>
              </Panel>
            ))}
          </div>
        )
      )}

      {/* Modals */}
      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Submit Daily Site Report">
        <form onSubmit={submitReport} className="space-y-4">
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet. Create or assign a project first.
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Project" required>
              <select value={effectiveRepProjectId} disabled={projects.length === 0} onChange={(e) => setRepForm({ ...repForm, projectId: e.target.value })} className={inputClass}>
                {projects.length === 0 && <option value="">No projects available</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Workers Present">
              <input type="number" min="0" value={repForm.workersPresent} onChange={(e) => setRepForm({ ...repForm, workersPresent: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Work Completed" required>
            <textarea required rows={2} value={repForm.workCompleted} onChange={(e) => setRepForm({ ...repForm, workCompleted: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Materials Consumed">
            <input value={repForm.materialsUsed} onChange={(e) => setRepForm({ ...repForm, materialsUsed: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Safety Observations">
            <input value={repForm.safetyObservations} onChange={(e) => setRepForm({ ...repForm, safetyObservations: e.target.value })} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Submit Report</Button>
          </div>
        </form>
      </Modal>

      <Modal open={safetyOpen} onClose={() => setSafetyOpen(false)} title="Log HSE Observation / Incident">
        <form onSubmit={submitSafety} className="space-y-4">
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet. Create or assign a project first.
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Project" required>
              <select value={effectiveSafProjectId} disabled={projects.length === 0} onChange={(e) => setSafForm({ ...safForm, projectId: e.target.value })} className={inputClass}>
                {projects.length === 0 && <option value="">No projects available</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Severity">
              <select value={safForm.severity} onChange={(e) => setSafForm({ ...safForm, severity: e.target.value as SafetyIncident['severity'] })} className={inputClass}>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </FormField>
          </div>
          <FormField label="Finding Description" required>
            <textarea required rows={2} value={safForm.description} onChange={(e) => setSafForm({ ...safForm, description: e.target.value })} className={inputClass} />
          </FormField>
          <FormField label="Corrective Action" required>
            <input required value={safForm.correctiveAction} onChange={(e) => setSafForm({ ...safForm, correctiveAction: e.target.value })} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setSafetyOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Log Finding</Button>
          </div>
        </form>
      </Modal>

      <Modal open={siOpen} onClose={() => setSiOpen(false)} title="Issue Site Instruction">
        <form onSubmit={submitSi} className="space-y-4">
          {projects.length === 0 && (
            <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
              No projects are available yet. Create or assign a project first.
            </div>
          )}
          <FormField label="Project" required>
            <select value={effectiveSiProjectId} disabled={projects.length === 0} onChange={(e) => setSiForm({ ...siForm, projectId: e.target.value })} className={inputClass}>
              {projects.length === 0 && <option value="">No projects available</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Instruction Title" required>
            <input required value={siForm.title} onChange={(e) => setSiForm({ ...siForm, title: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Assigned To">
              <input value={siForm.assignedTo} onChange={(e) => setSiForm({ ...siForm, assignedTo: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Due Date">
              <input type="date" value={siForm.dueDate} onChange={(e) => setSiForm({ ...siForm, dueDate: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Details" required>
            <textarea required rows={3} value={siForm.details} onChange={(e) => setSiForm({ ...siForm, details: e.target.value })} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setSiOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={projects.length === 0}>Issue Instruction</Button>
          </div>
        </form>
      </Modal>
      <span className="hidden"><HardHat /><FileText /></span>
    </div>
  );
};
