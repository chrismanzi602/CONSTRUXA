import React, { useState } from 'react';
import { ArrowUpRight, Paperclip, Send, Check, X as XIcon, AlertCircle, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button, EmptyState, inputClass } from '../ui/Primitives';

const ROLE_PROMPTS: Record<string, string[]> = {
  ceo: [
    'Which project is consuming the most money?',
    'Which projects are behind schedule?',
    'What are our biggest financial risks?',
    'Summarize BOQ overruns and variations',
  ],
  project_manager: [
    'Which projects are behind schedule?',
    'Summarize delayed project tasks',
    'Draft risk mitigation checklist',
  ],
  procurement_officer: [
    'Compare supplier quotations for rebar 16mm',
    'Highlight specification mismatches',
    'Check low stock warehouse items',
  ],
  site_manager: [
    'Summarize open safety findings',
    'Check low stock warehouse items',
    'Draft daily site progress summary',
  ],
  finance_manager: [
    'What are our biggest financial risks?',
    'Summarize pending payroll batches',
    'Review overdue client receivables',
  ],
  hr_manager: [
    'Summarize recruitment pipeline',
    'Summarize pending payroll batches',
    'Review pending leave requests',
  ],
  quantity_surveyor: [
    'Summarize BOQ overruns and variations',
    'Compare planned vs actual BOQ costs',
    'Draft valuation certification checklist',
  ],
  storekeeper: [
    'Check low stock warehouse items',
    'Summarize recent stock movements',
    'List pending replenishment requests',
  ],
};

const DEFAULT_PROMPTS = [
  'Which project is consuming the most money?',
  'Which projects are behind schedule?',
  'Compare supplier quotations for rebar 16mm',
  'What are our biggest financial risks?',
];

export const ConstruxaAiPanel: React.FC<{
  compact?: boolean;
  onExpandFull?: () => void;
}> = ({ compact = false, onExpandFull }) => {
  const {
    aiMessages,
    sendAiPrompt,
    reviewAiAction,
    projects,
    aiContextProjectId,
    setAiContextProjectId,
    currentUser,
    currentRoles,
    activeRoleLens,
  } = useApp();

  const effectiveRole = activeRoleLens !== 'combined' ? activeRoleLens : currentRoles[0]?.id || 'ceo';
  const suggestedPrompts = ROLE_PROMPTS[effectiveRole] || DEFAULT_PROMPTS;

  const [input, setInput] = useState('');
  const [attachedName, setAttachedName] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = attachedName ? `${input.trim()} [Attached: ${attachedName}]` : input.trim();
    sendAiPrompt(text, aiContextProjectId);
    setInput('');
    setAttachedName(null);
  };

  const claimLabel: Record<string, { text: string; cls: string }> = {
    verified: { text: 'Verified data', cls: 'text-emerald-700' },
    user_provided: { text: 'User-provided', cls: 'text-slate-700' },
    estimated: { text: 'Estimated', cls: 'text-amber-700' },
    recommendation: { text: 'Recommendation', cls: 'text-blue-700' },
    missing: { text: 'Missing data', cls: 'text-red-700' },
  };

  return (
    <div className="flex flex-col h-full min-h-[420px]">
      {/* Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-500">Context:</span>
          <select
            value={aiContextProjectId || ''}
            onChange={(e) => setAiContextProjectId(e.target.value || null)}
            className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-800"
          >
            <option value="">All Authorized Projects ({currentUser?.title})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
            ))}
          </select>
        </div>
        {compact && onExpandFull && (
          <button
            type="button"
            onClick={onExpandFull}
            className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            Full Workspace
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Integration boundary notice */}
      <div className="mb-4 px-3 py-2 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-600 flex items-start gap-2">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
        <span>
          Frontend interface ready for <span className="font-mono">POST /api/v1/ai/query</span>. Recommendations remain separate from executed operations until explicitly approved and confirmed by backend.
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-5 pr-1">
        {aiMessages.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title="AI insights will appear when sufficient project information becomes available."
            description="Once the backend AI service is connected and project records are populated, role-scoped analyses and action proposals will appear here."
          />
        ) : (
          aiMessages.map((msg) => (
            <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : ''}>
              <div
                className={`max-w-[92%] rounded-lg px-4 py-3 text-sm ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                {msg.contextLabel && (
                  <div className={`text-[11px] mb-1.5 ${msg.role === 'user' ? 'text-slate-300' : 'text-slate-500'}`}>
                    {msg.contextLabel} · {msg.timestamp}
                  </div>
                )}
                <p className="leading-relaxed">{msg.content}</p>

                {msg.findings && msg.findings.length > 0 && (
                  <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs text-slate-700 list-disc pl-4">
                    {msg.findings.map((f, i) => (
                      <li key={i} className="leading-relaxed">{f}</li>
                    ))}
                  </ul>
                )}

                {msg.claims && msg.claims.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1">
                    {msg.claims.map((c, i) => (
                      <div key={i} className="text-xs flex items-baseline gap-2">
                        <span className={`font-semibold shrink-0 ${claimLabel[c.kind].cls}`}>
                          {claimLabel[c.kind].text}:
                        </span>
                        <span className="text-slate-600">{c.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.proposedAction && (
                  <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                    <div className="text-xs font-semibold text-slate-900">
                      Proposed Action — {msg.proposedAction.status === 'pending_review' ? 'Requires Approval' : msg.proposedAction.status === 'approved_queued' ? 'Approved (Queued for Backend)' : 'Dismissed'}
                    </div>
                  <div className="text-sm font-medium text-slate-900 mt-1">{msg.proposedAction.title}</div>
                  <dl className="mt-2 space-y-1 text-xs text-slate-600">
                    <div><dt className="inline font-medium text-slate-800">Reason: </dt><dd className="inline">{msg.proposedAction.reason}</dd></div>
                    <div><dt className="inline font-medium text-slate-800">Project: </dt><dd className="inline">{msg.proposedAction.affectedProject}</dd></div>
                    <div><dt className="inline font-medium text-slate-800">Data basis: </dt><dd className="inline">{msg.proposedAction.relevantData}</dd></div>
                    <div><dt className="inline font-medium text-slate-800">Expected impact: </dt><dd className="inline">{msg.proposedAction.expectedConsequence}</dd></div>
                  </dl>
                  {msg.proposedAction.status === 'pending_review' && (
                    <div className="mt-3 flex items-center gap-2">
                      <Button size="sm" onClick={() => reviewAiAction(msg.id, 'approved_queued')}>
                        <Check className="w-3.5 h-3.5" />
                        Approve Action
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => reviewAiAction(msg.id, 'dismissed')}>
                        <XIcon className="w-3.5 h-3.5" />
                        Dismiss
                      </Button>
                    </div>
                  )}
                </div>
              )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Suggested prompts */}
      <div className="pt-3 mt-3 border-t border-slate-200">
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {suggestedPrompts.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => sendAiPrompt(sp, aiContextProjectId)}
              className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors cursor-pointer"
            >
              {sp}
            </button>
          ))}
        </div>

        {attachedName && (
          <div className="text-xs text-slate-600 mb-2 flex items-center gap-2">
            <Paperclip className="w-3.5 h-3.5" />
            <span>{attachedName}</span>
            <button type="button" onClick={() => setAttachedName(null)} className="text-red-700 hover:underline cursor-pointer">
              Remove
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label className="p-2 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0" title="Attach document for analysis">
            <Paperclip className="w-4 h-4 text-slate-600" />
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setAttachedName(file.name);
              }}
            />
          </label>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about budgets, delays, supplier quotes, or project risks..."
            className={inputClass}
          />
          <Button type="submit" disabled={!input.trim()}>
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </div>
    </div>
  );
};
