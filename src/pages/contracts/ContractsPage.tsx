import React, { useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ContractRecord } from '../../types/construxa';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  IntegrationNoticeBanner,
  FormField,
  MetricTile,
  Modal,
  Panel,
  SectionHeader,
  StatusText,
  inputClass,
} from '../../components/ui/Primitives';

export const ContractsPage: React.FC = () => {
  const { contracts, projects, company, hasPermission, addContract } = useApp();
  const canManageContracts = hasPermission('contracts.manage');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    title: '',
    type: 'Supplier Framework' as ContractRecord['type'],
    counterparty: '',
    projectName: projects[0]?.name || 'Portfolio',
    value: '',
    startDate: '',
    endDate: '',
    status: 'pending_review' as ContractRecord['status'],
  });

  const totalValue = contracts.reduce((sum, c) => sum + c.value, 0);
  const expiring = contracts.filter((c) => c.status === 'expiring_soon').length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    addContract({
      ...form,
      value: Number(form.value) || 0,
    });
    setOpen(false);
    setForm({ ...form, title: '', counterparty: '' });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Contracts & Agreements"
        subtitle="Track client main contracts, subcontractor agreements, supplier frameworks, expiry dates, and review status."
        action={
          canManageContracts ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Register Contract
            </Button>
          ) : undefined
        }
      />

      <IntegrationNoticeBanner message="Contract records, executed PDFs, and legal e-signatures connect via /api/contracts and document signing services." />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Contract Value" value={formatCurrency(totalValue, company.currency)} note={`${contracts.length} agreements`} />
        <MetricTile label="Active Contracts" value={String(contracts.filter((c) => c.status === 'active').length)} tone="positive" />
        <MetricTile label="Expiring Soon" value={String(expiring)} tone={expiring > 0 ? 'warning' : 'default'} />
        <MetricTile label="Pending Review" value={String(contracts.filter((c) => c.status === 'pending_review').length)} />
      </div>

      {contracts.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="w-5 h-5" />}
          title="No contracts registered."
          description="Main client contracts, subcontractor agreements, and supplier frameworks will appear here once registered."
          action={
            canManageContracts ? (
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Register Contract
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
                  <th className="text-left px-5 py-3 font-medium">Contract No.</th>
                  <th className="text-left px-5 py-3 font-medium">Title & Type</th>
                  <th className="text-left px-5 py-3 font-medium">Counterparty</th>
                  <th className="text-left px-5 py-3 font-medium">Project</th>
                  <th className="text-right px-5 py-3 font-medium">Value</th>
                  <th className="text-left px-5 py-3 font-medium">Term</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{c.contractNumber}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 flex items-center gap-2">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                        {c.title}
                      </div>
                      <div className="text-xs text-slate-500">{c.type}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">{c.counterparty}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{c.projectName}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(c.value, company.currency)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {c.startDate} → {c.endDate}
                    </td>
                    <td className="px-5 py-3">
                      <StatusText status={c.status === 'expiring_soon' ? 'at_risk' : c.status === 'closed' ? 'completed' : c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Register Contract Agreement">
        <form onSubmit={submit} className="space-y-4">
          <FormField label="Contract Title" required>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Contract Type">
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ContractRecord['type'] })} className={inputClass}>
                <option>Client Main Contract</option>
                <option>Supplier Framework</option>
                <option>Subcontractor Agreement</option>
                <option>Consultant</option>
              </select>
            </FormField>
            <FormField label="Counterparty" required>
              <input required value={form.counterparty} onChange={(e) => setForm({ ...form, counterparty: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Contract Value">
              <input type="number" min="0" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="Start Date">
              <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} />
            </FormField>
            <FormField label="End Date">
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputClass} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Contract</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
