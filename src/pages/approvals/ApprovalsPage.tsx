import React, { useState } from 'react';
import { Check, CheckSquare, RotateCcw, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../services/apiAdapter';
import {
  Button,
  EmptyState,
  FilterTabs,
  FormField,
  inputClass,
  Panel,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

export const ApprovalsPage: React.FC = () => {
  const { approvals, decideApproval, hasPermission, pushToast } = useApp();
  const [filter, setFilter] = useState('pending');
  const [comments, setComments] = useState<Record<string, string>>({});
  const canDecide = hasPermission('approvals.decide');

  const handleDecision = (id: string, decision: 'approved' | 'changes_requested' | 'rejected') => {
    const note = (comments[id] || '').trim();
    if (decision !== 'approved' && !note) {
      pushToast(
        'Comment required',
        decision === 'rejected'
          ? 'Please provide a reason before rejecting this request.'
          : 'Please specify what changes are requested before returning this item.',
        'error'
      );
      return;
    }
    decideApproval(id, decision, note || 'Approved');
  };

  const filtered = approvals.filter((a) => filter === 'all' || a.status === filter);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Approvals & Authorization Center"
        subtitle="Unified decision queue for purchase orders, expenses, material requests, budget revisions, and leave requests."
      />

      <FilterTabs
        active={filter}
        onChange={setFilter}
        tabs={[
          { id: 'pending', label: 'Pending Review', count: approvals.filter((a) => a.status === 'pending').length },
          { id: 'approved', label: 'Approved', count: approvals.filter((a) => a.status === 'approved').length },
          { id: 'changes_requested', label: 'Changes Requested', count: approvals.filter((a) => a.status === 'changes_requested').length },
          { id: 'rejected', label: 'Rejected', count: approvals.filter((a) => a.status === 'rejected').length },
          { id: 'all', label: 'All History', count: approvals.length },
        ]}
      />

      <div className="space-y-4">
        {filtered.length === 0 && (
          <EmptyState
            icon={<CheckSquare className="w-5 h-5" />}
            title="No approvals match this filter."
            description="Pending purchase orders, expenses, variation orders, and leave requests awaiting authorization will appear here."
          />
        )}

        {filtered.map((apr) => (
          <Panel key={apr.id} className="p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="font-mono text-xs text-slate-500">
                  {apr.reference} · {apr.type.replace('_', ' ')} · Submitted {apr.submittedAt}
                </div>
                <h2 className="font-display text-lg font-semibold text-slate-900 mt-1">{apr.title}</h2>
                <p className="text-sm text-slate-600 mt-1">{apr.description}</p>
                <div className="mt-2 text-xs text-slate-500">
                  Requester: <strong className="text-slate-700">{apr.requester}</strong>
                  {apr.projectName && <> · Project: <strong className="text-slate-700">{apr.projectName}</strong></>}
                  <> · Required Approver: {apr.requiredApproverRole}</>
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0">
                {apr.amount !== undefined && (
                  <div className="font-display text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {formatCurrency(apr.amount)}
                  </div>
                )}
                <StatusText status={apr.status} />
              </div>
            </div>

            {apr.supportingDocs.length > 0 && (
              <div className="mt-3 text-xs text-slate-600">
                Supporting attachments: {apr.supportingDocs.join(' · ')}
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-700 mb-2">Approval History</div>
              <div className="space-y-1.5">
                {apr.history.map((h, i) => (
                  <div key={i} className="text-xs text-slate-600">
                    <strong className="text-slate-800">{h.actor}</strong> — {h.action} ({h.timestamp}): {h.comment}
                  </div>
                ))}
              </div>
            </div>

            {apr.status === 'pending' && canDecide && (
              <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <FormField label="Decision Comment (optional for approve)">
                    <input
                      value={comments[apr.id] || ''}
                      onChange={(e) => setComments({ ...comments, [apr.id]: e.target.value })}
                      className={inputClass}
                      placeholder="Add rationale, condition, or requested revision..."
                    />
                  </FormField>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => handleDecision(apr.id, 'approved')}>
                    <Check className="w-3.5 h-3.5" /> Approve
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleDecision(apr.id, 'changes_requested')}>
                    <RotateCcw className="w-3.5 h-3.5" /> Request Changes
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => handleDecision(apr.id, 'rejected')}>
                    <X className="w-3.5 h-3.5" /> Reject
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        ))}
      </div>
    </div>
  );
};
