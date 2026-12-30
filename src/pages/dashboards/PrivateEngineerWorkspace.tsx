import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, FileSpreadsheet, Mail, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  FilterTabs,
  FormField,
  inputClass,
  IntegrationNoticeBanner,
  MetricTile,
  Modal,
  Panel,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

export const PrivateEngineerWorkspace: React.FC = () => {
  const {
    engineeringEstimates,
    addEngineeringEstimate,
    verifyEngineeringEstimate,
    engineerInvitations,
    respondEngineerInvitation,
    projects,
    documents,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'estimates' | 'invitations'>(initialTab === 'invitations' ? 'invitations' : 'estimates');

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q === 'invitations' || q === 'estimates') setTab(q);
  }, [searchParams]);

  const changeTab = (next: string) => {
    const t = next === 'invitations' ? 'invitations' : 'estimates';
    setTab(t);
    setSearchParams({ tab: t });
  };

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    projectName: '',
    clientName: '',
    elementType: '',
    volumeOrArea: '',
    estimatedCost: '',
    status: 'ai_draft_needs_review' as 'ai_draft_needs_review' | 'verified_by_engineer',
    notes: '',
  });

  const pendingInvites = engineerInvitations.filter((i) => i.status === 'pending').length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    addEngineeringEstimate({
      projectName: form.projectName,
      clientName: form.clientName,
      elementType: form.elementType,
      volumeOrArea: form.volumeOrArea,
      estimatedCost: Number(form.estimatedCost) || 0,
      status: form.status,
      notes: form.notes,
    });
    setOpen(false);
    setForm({ projectName: '', clientName: '', elementType: '', volumeOrArea: '', estimatedCost: '', status: 'ai_draft_needs_review', notes: '' });
  };

  return (
    <div className="space-y-6">
      <IntegrationNoticeBanner message="Standalone Private Engineer workspace — independent professionals remain isolated from internal company records. Connects via GET/POST /api/professional/estimates." />

      <SectionHeader
        title="Private Engineer Workspace"
        subtitle="Manage independent assignments, technical estimates, BOQ collaboration, company invitations, and structural drawings."
        action={
          <>
            <Link
              to="/app/quantity-surveying?tab=boq"
              className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Open BOQ & Estimates
            </Link>
            <Button onClick={() => setOpen(true)}><Plus className="w-4 h-4" /> New Estimate</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Assigned Client Projects" value={projects.length ? `${projects.length}` : '—'} note="Independent & invited scopes" />
        <MetricTile label="Verified Calculations" value={engineeringEstimates.length ? `${engineeringEstimates.filter((e) => e.status === 'verified_by_engineer').length}` : '—'} tone="positive" />
        <MetricTile label="Company Invitations" value={engineerInvitations.length ? `${pendingInvites}` : '—'} note={`${engineerInvitations.length} total invitations`} tone={pendingInvites > 0 ? 'warning' : 'default'} />
        <MetricTile label="Technical Drawings" value={documents.length ? `${documents.filter((d) => d.category === 'Drawings').length}` : '—'} />
      </div>

      <FilterTabs
        active={tab}
        onChange={changeTab}
        tabs={[
          { id: 'estimates', label: 'Engineering Estimates', count: engineeringEstimates.length },
          { id: 'invitations', label: 'Company Invitations', count: engineerInvitations.length },
        ]}
      />

      {tab === 'estimates' && (
        engineeringEstimates.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No technical estimates recorded yet"
            description="Create a structural or civil engineering calculation to track draft vs engineer-verified sign-off."
            action={<Button onClick={() => setOpen(true)}><Plus className="w-4 h-4" /> New Estimate</Button>}
          />
        ) : (
          <Panel className="p-5">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">Engineering Calculations & Material Estimates</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-2 font-medium">Element / Scope</th>
                    <th className="py-2 font-medium">Project & Client</th>
                    <th className="py-2 font-medium">Measure</th>
                    <th className="py-2 font-medium">Verification Status</th>
                    <th className="py-2 font-medium text-right">Estimate</th>
                    <th className="py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {engineeringEstimates.map((est) => (
                    <tr key={est.id}>
                      <td className="py-3">
                        <div className="font-medium text-slate-900">{est.elementType}</div>
                        <div className="text-xs text-slate-500">{est.notes}</div>
                      </td>
                      <td className="py-3 text-xs">
                        <div className="font-medium text-slate-800">{est.projectName}</div>
                        <div className="text-slate-500">{est.clientName}</div>
                      </td>
                      <td className="py-3 font-mono text-xs">{est.volumeOrArea}</td>
                      <td className="py-3"><StatusText status={est.status} /></td>
                      <td className="py-3 font-mono tabular-nums text-right">{formatCurrency(est.estimatedCost)}</td>
                      <td className="py-3 text-right">
                        {est.status === 'ai_draft_needs_review' ? (
                          <Button size="sm" variant="outline" onClick={() => verifyEngineeringEstimate(est.id)}>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Sign Off
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">Signed</span>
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

      {tab === 'invitations' && (
        engineerInvitations.length === 0 ? (
          <EmptyState
            icon={<Mail className="w-5 h-5" />}
            title="No company invitations"
            description="When construction companies invite you to collaborate on a project scope, invitations appear here."
          />
        ) : (
          <div className="space-y-4">
            {engineerInvitations.map((inv) => (
              <Panel key={inv.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{inv.companyName}</span>
                    <span>·</span>
                    <span className="font-mono">{inv.date}</span>
                    <span>·</span>
                    <StatusText status={inv.status === 'accepted' ? 'approved' : inv.status === 'declined' ? 'rejected' : 'pending'} />
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900">{inv.projectName}</h3>
                  <p className="text-xs text-slate-600">{inv.scope}</p>
                  <div className="text-xs text-slate-500">Invited by {inv.invitedBy} · Fee: {inv.feeArrangement}</div>
                </div>
                {inv.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => respondEngineerInvitation(inv.id, 'declined')}>Decline</Button>
                    <Button size="sm" onClick={() => respondEngineerInvitation(inv.id, 'accepted')}>Accept Invitation</Button>
                  </div>
                )}
              </Panel>
            ))}
          </div>
        )
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Technical Estimate">
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Project" required><input required value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Client Name" required><input required value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className={inputClass} /></FormField>
          <FormField label="Element / Calculation Type" required><input required value={form.elementType} onChange={(e) => setForm({ ...form, elementType: e.target.value })} className={inputClass} placeholder="e.g. Retaining Wall Footing Volume" /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Volume / Area"><input value={form.volumeOrArea} onChange={(e) => setForm({ ...form, volumeOrArea: e.target.value })} className={inputClass} /></FormField>
            <FormField label="Estimated Cost (USD)"><input type="number" min="0" value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })} className={inputClass} /></FormField>
          </div>
          <FormField label="Classification">
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })} className={inputClass}>
              <option value="ai_draft_needs_review">Preliminary Draft (Requires Verification)</option>
              <option value="verified_by_engineer">Verified by Engineer</option>
            </select>
          </FormField>
          <FormField label="Engineering Notes"><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} /></FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Estimate</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
