import React, { useState } from 'react';
import { History, Plus, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RiskItem } from '../../types/construxa';
import {
  Button,
  EmptyState,
  IntegrationNoticeBanner,
  FilterTabs,
  FormField,
  MetricTile,
  Modal,
  Panel,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Primitives';

export const RiskCompliancePage: React.FC = () => {
  const { risks, auditLogs, projects, currentUser, hasPermission, addRisk, updateRiskStatus } = useApp();
  const canManageRisk = hasPermission('risk.manage');
  const [tab, setTab] = useState<'risks' | 'compliance' | 'audit'>('risks');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    projectName: projects[0]?.name || 'Portfolio',
    category: 'Schedule' as RiskItem['category'],
    title: '',
    probability: 'moderate' as RiskItem['probability'],
    impact: 'moderate' as RiskItem['impact'],
    owner: currentUser?.name || 'CEO',
    mitigationPlan: '',
  });

  const highRisks = risks.filter((r) => r.impact === 'high' && r.status !== 'closed').length;

  const submitRisk = (e: React.FormEvent) => {
    e.preventDefault();
    addRisk({
      ...form,
      status: 'open',
    });
    setOpen(false);
    setForm({ ...form, title: '', mitigationPlan: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Risk, Compliance & Audit Trail"
        subtitle="Portfolio risk register, regulatory compliance checklists, and live user activity logs across approvals, finance, and role changes."
        action={
          canManageRisk ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Register Risk
            </Button>
          ) : undefined
        }
      />

      <IntegrationNoticeBanner message="Tamper-evident audit logs and compliance archival require authoritative backend logging (/api/audit-logs and /api/risks/compliance)." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Open Risks" value={String(risks.filter((r) => r.status !== 'closed').length)} note={`${risks.length} total registered`} />
        <MetricTile label="High-Impact Active" value={String(highRisks)} tone={highRisks > 0 ? 'critical' : 'positive'} />
        <MetricTile label="Compliance Controls" value="0" note="Loaded from backend API" />
        <MetricTile label="Audit Events Logged" value={String(auditLogs.length)} note="Backend audit trail" />
      </div>

      <FilterTabs
        active={tab}
        onChange={(id) => setTab(id as 'risks' | 'compliance' | 'audit')}
        tabs={[
          { id: 'risks', label: 'Risk Register', count: risks.length },
          { id: 'compliance', label: 'Compliance Checklist', count: 0 },
          { id: 'audit', label: 'Audit Logs', count: auditLogs.length },
        ]}
      />

      {tab === 'risks' && (
        risks.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="w-5 h-5" />}
            title="No operational risks registered."
            description="Register schedule, financial, procurement, safety, or compliance risks to track mitigation plans."
            action={
              canManageRisk ? (
                <Button size="sm" onClick={() => setOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> Register Risk
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Code</th>
                    <th className="text-left px-5 py-3 font-medium">Risk & Mitigation Plan</th>
                    <th className="text-left px-5 py-3 font-medium">Project</th>
                    <th className="text-left px-5 py-3 font-medium">Impact</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                    <th className="text-right px-5 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {risks.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{r.code}</td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{r.title}</div>
                        <div className="text-xs text-slate-500">{r.category} · {r.mitigationPlan}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{r.projectName}</td>
                      <td className="px-5 py-3"><StatusText status={r.impact} /></td>
                      <td className="px-5 py-3"><StatusText status={r.status === 'closed' ? 'completed' : r.status === 'mitigating' ? 'in_progress' : 'pending'} /></td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {canManageRisk && r.status !== 'closed' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => updateRiskStatus(r.id, r.status === 'open' ? 'mitigating' : 'closed')}
                          >
                            {r.status === 'open' ? 'Start Mitigation' : 'Close Risk'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      {tab === 'compliance' && (
        <EmptyState
          icon={<ShieldCheck className="w-5 h-5" />}
          title="No compliance controls loaded."
          description="Regulatory compliance checklists and verified control statuses load from GET /api/risks/compliance once the backend is connected."
        />
      )}

      {tab === 'audit' && (
        auditLogs.length === 0 ? (
          <EmptyState
            icon={<History className="w-5 h-5" />}
            title="No audit events recorded."
            description="Authoritative security and workflow audit logs will appear here from GET /api/audit-logs."
          />
        ) : (
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-base font-semibold text-slate-900">Activity & Authorization Audit Log</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Timestamp</th>
                    <th className="text-left px-5 py-3 font-medium">Actor & Role</th>
                    <th className="text-left px-5 py-3 font-medium">Module</th>
                    <th className="text-left px-5 py-3 font-medium">Action & Target</th>
                    <th className="text-left px-5 py-3 font-medium">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {auditLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{a.timestamp}</td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-medium text-slate-900">{a.actor}</div>
                        <div className="text-xs text-slate-500">{a.role}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{a.module}</td>
                      <td className="px-5 py-3 text-xs text-slate-800">
                        <span className="font-medium">{a.action}</span> — {a.target}
                      </td>
                      <td className="px-5 py-3">
                        <StatusText status={a.severity === 'critical' ? 'critical' : a.severity === 'warning' ? 'moderate' : 'active'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Register Operational or Commercial Risk">
        <form onSubmit={submitRisk} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Project">
              <select value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} className={inputClass}>
                {projects.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
                <option value="Portfolio">Portfolio-wide</option>
              </select>
            </FormField>
            <FormField label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as RiskItem['category'] })} className={inputClass}>
                <option>Schedule</option>
                <option>Financial</option>
                <option>Procurement</option>
                <option>Safety</option>
                <option>Compliance</option>
                <option>Technical</option>
              </select>
            </FormField>
          </div>
          <FormField label="Risk Title" required>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Probability">
              <select value={form.probability} onChange={(e) => setForm({ ...form, probability: e.target.value as RiskItem['probability'] })} className={inputClass}>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </FormField>
            <FormField label="Impact">
              <select value={form.impact} onChange={(e) => setForm({ ...form, impact: e.target.value as RiskItem['impact'] })} className={inputClass}>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </FormField>
          </div>
          <FormField label="Mitigation Plan" required>
            <textarea required rows={3} value={form.mitigationPlan} onChange={(e) => setForm({ ...form, mitigationPlan: e.target.value })} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Add Risk</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
