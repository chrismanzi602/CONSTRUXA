import React from 'react';
import { ConstruxaAiPanel } from '../../components/ai/ConstruxaAiPanel';
import { useApp } from '../../context/AppContext';
import { Panel, SectionHeader } from '../../components/ui/Primitives';

const CAPABILITIES = [
  { title: 'Analyze a Project', prompt: 'Summarize schedule and cost performance across active projects.' },
  { title: 'Analyze Company Finances', prompt: 'Which project is consuming the most money and what are our biggest financial risks?' },
  { title: 'Compare Quotations', prompt: 'Compare supplier quotations for rebar 16mm and flag spec differences.' },
  { title: 'Identify Operational Risks', prompt: 'Which projects are behind schedule and require management attention?' },
];

export const AiWorkspacePage: React.FC = () => {
  const { sendAiPrompt, aiContextProjectId } = useApp();

  return (
    <div className="space-y-6">
      <SectionHeader
        title="CONSTRUXA AI Workspace"
        subtitle="Authorized construction intelligence interface with evidence labels, uncertainty indicators, and human-approved proposed actions."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 space-y-3">
          <Panel className="p-4">
            <h2 className="text-xs font-semibold text-slate-900 mb-3">Quick Workflows</h2>
            <div className="space-y-2">
              {CAPABILITIES.map((c) => (
                <button
                  key={c.title}
                  type="button"
                  onClick={() => sendAiPrompt(c.prompt, aiContextProjectId)}
                  className="w-full text-left p-2.5 rounded-md border border-slate-200 hover:border-blue-700 hover:bg-blue-50/40 text-xs font-medium text-slate-800 transition-colors cursor-pointer"
                >
                  {c.title}
                </button>
              ))}
            </div>
          </Panel>

          <Panel className="p-4 text-xs text-slate-600 space-y-2">
            <div className="font-semibold text-slate-900">Information Confidence Key</div>
            <div><strong className="text-emerald-700">Verified data:</strong> Direct record in workspace.</div>
            <div><strong className="text-slate-800">User-provided:</strong> Uploaded document or note.</div>
            <div><strong className="text-amber-700">Estimated:</strong> Calculated projection requiring review.</div>
            <div><strong className="text-blue-700">Recommendation:</strong> Suggested next action.</div>
            <div><strong className="text-red-700">Missing data:</strong> Not available or unverified.</div>
          </Panel>
        </div>

        <Panel className="lg:col-span-9 p-5 min-h-[560px] flex flex-col">
          <ConstruxaAiPanel />
        </Panel>
      </div>
    </div>
  );
};
