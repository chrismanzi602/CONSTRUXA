import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, ChevronUp } from 'lucide-react';

const PROCUREMENT_STEPS = [
  'Site Request',
  'PM Approval',
  'RFQ Broadcast',
  'Quote Comparison',
  'PO Authorization',
  'Delivery & GRN',
];

const FAQ_ITEMS = [
  {
    q: 'Can one employee hold multiple roles such as Project Manager and Procurement Officer?',
    a: 'Yes. CONSTRUXA combines authorized roles into a single workspace without forcing users to sign out and back in. Navigation deduplicates overlapping modules while keeping each responsibility clear.',
  },
  {
    q: 'How does CONSTRUXA handle custom job titles outside predefined roles?',
    a: 'Administrators can define custom organizational positions, select required modules, configure granular permissions, and assign project scope. No unrestricted access is ever granted automatically.',
  },
  {
    q: 'Are independent engineers and material suppliers supported?',
    a: 'Yes. Private engineers receive a standalone professional workspace for calculations, drawings, and clients. Suppliers access a dedicated portal for catalogues, quotation requests, purchase orders, and delivery updates.',
  },
  {
    q: 'Does entering an expense mark it as paid?',
    a: 'No. Recording an expense only creates a submitted record awaiting authorization. Payment execution is tracked separately so financial statements never misstate unapproved commitments.',
  },
];

export const HomePage: React.FC = () => {
  const [activeStep, setActiveStep] = useState(3);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewTab, setPreviewTab] = useState<'executive' | 'procurement' | 'site'>('executive');

  return (
    <div className="bg-slate-50">
      {/* 1. HERO — Single dominant focal anchor + live interactive preview */}
      <section className="relative bg-slate-900 text-white architectural-grid-dark border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6">
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.08] text-white">
                Build smarter. Control every cost.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                CONSTRUXA connects construction companies, engineers, site crews, procurement teams, finance controls, and suppliers in one accountable operational ecosystem.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/request-demo"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  Request a Demo
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-slate-800 text-white border border-slate-700 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
              </div>
              <p className="mt-4 text-xs text-slate-400">
                Built for contractors · Project managers · Finance controllers · Independent engineers · Suppliers
              </p>
            </div>

            {/* Architectural Module Preview (Zero Fictional Data) */}
            <div className="lg:col-span-6">
              <div className="bg-white text-slate-900 rounded-lg border border-slate-700 shadow-2xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-700">Platform Architecture</div>
                  <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded">
                    {(['executive', 'procurement', 'site'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setPreviewTab(tab)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer capitalize ${
                          previewTab === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                {previewTab === 'executive' && (
                  <div className="p-5 space-y-4">
                    <div className="text-xs font-semibold text-slate-700">Portfolio & Financial Control Layers</div>
                    <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100 text-xs">
                      <div>
                        <div className="text-slate-500">Role Workspaces</div>
                        <div className="font-display text-base font-semibold text-slate-900 mt-0.5">8 Company Roles</div>
                      </div>
                      <div>
                        <div className="text-slate-500">External Portals</div>
                        <div className="font-display text-base font-semibold text-slate-900 mt-0.5">Engineer · Supplier</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Access Control</div>
                        <div className="font-display text-base font-semibold text-blue-700 mt-0.5">Strict RBAC</div>
                      </div>
                    </div>
                    <div className="space-y-2.5 text-xs text-slate-700">
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <span className="font-medium text-slate-900">Expense & Payment Separation</span>
                        <span className="text-slate-500">Approval before disbursement</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <span className="font-medium text-slate-900">Schedule vs. Expenditure Tracking</span>
                        <span className="text-slate-500">Linked to live milestones</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="font-medium text-slate-900">Multi-Role Support</span>
                        <span className="text-slate-500">Combined granted permissions</span>
                      </div>
                    </div>
                  </div>
                )}

                {previewTab === 'procurement' && (
                  <div className="p-5 space-y-3 text-xs">
                    <div className="font-semibold text-slate-700">8-Stage Procurement Governance</div>
                    <div className="divide-y divide-slate-100 text-slate-700">
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">1–2. Requisition & Approval</span><span className="text-slate-500">Site Manager → PM</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">3–4. RFQ & Quote Comparison</span><span className="text-slate-500">Spec match + lead time</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">5–6. PO Authorization & Dispatch</span><span className="text-slate-500">Budget impact checked</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">7–8. Delivery & Warehouse GRN</span><span className="text-slate-500">Stock ledger updated</span></div>
                    </div>
                    <p className="text-[11px] text-slate-500 pt-1">
                      Specification mismatches are flagged prior to purchase order award.
                    </p>
                  </div>
                )}

                {previewTab === 'site' && (
                  <div className="p-5 space-y-3 text-xs">
                    <div className="font-semibold text-slate-700">Field Execution & Quality Controls</div>
                    <div className="divide-y divide-slate-100 text-slate-700">
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">Daily Site Reports</span><span className="text-slate-500">Work completed, crew, weather</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">HSE & Safety Findings</span><span className="text-slate-500">Severity & corrective actions</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">Equipment & Fleet Log</span><span className="text-slate-500">Utilization & maintenance</span></div>
                      <div className="py-2 flex justify-between"><span className="font-medium text-slate-900">Material Consumption</span><span className="text-slate-500">Reconciled with warehouse</span></div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. PROBLEMS SOLVED — Editorial asymmetric grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
            Construction projects lose margin in the gaps between disconnected tools.
          </h2>
          <p className="text-base text-slate-600 mt-3 leading-relaxed">
            Spreadsheets, chat threads, and paper site reports hide budget overruns until money is already spent. CONSTRUXA binds every operational step to the project ledger.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-slate-200 pt-10">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">01. Financial Control Without Blind Spots</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Separate expense submission, approval authorization, and actual payment execution. Compare budgets, commitments, invoices, and actual expenditure per project in real time.
            </p>
          </div>
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">02. Procurement Tied to Specifications</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Track material requisitions from site request through RFQ, multi-supplier quotation comparison, purchase order approval, and goods receipt — highlighting quality and lead-time differences.
            </p>
          </div>
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">03. Role-Specific Clarity for Every User</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Give CEOs, project managers, finance teams, site supervisors, workers, private engineers, and suppliers dedicated workspaces designed around their exact responsibilities.
            </p>
          </div>
        </div>
      </section>

      {/* 3. INTERACTIVE PROCUREMENT FLOW */}
      <section className="bg-white border-y border-slate-200 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
                End-to-end procurement workflow you can trace at every stage.
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Select any stage below to inspect responsibilities, approvals, and records updated across CONSTRUXA.
              </p>
            </div>
            <Link to="/features" className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap">
              Explore all platform features <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-8">
            {PROCUREMENT_STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                  activeStep === idx
                    ? 'bg-slate-900 text-white border-slate-900'
                    : idx < activeStep
                    ? 'bg-slate-50 text-emerald-800 border-slate-200 hover:bg-slate-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-mono text-xs opacity-70">0{idx + 1}</div>
                <div className="text-xs font-semibold mt-1">{label}</div>
              </button>
            ))}
          </div>

          <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div>
              <div className="text-xs text-slate-500 font-medium">Primary Actor</div>
              <div className="font-semibold text-slate-900 mt-1">
                {['Site Manager', 'Project Manager', 'Procurement Officer', 'Procurement & Engineer', 'CEO / Finance', 'Site Storekeeper'][activeStep]}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">Workflow Action</div>
              <div className="text-slate-700 mt-1">
                {[
                  'Submits project-linked material specification, quantity, and required date.',
                  'Verifies scope alignment and authorizes requisition before supplier outreach.',
                  'Broadcasts structured RFQ package to qualified suppliers in the directory.',
                  'Evaluates unit price, delivery cost, stock availability, and exact specification match.',
                  'Reviews budget impact and approves or requests changes prior to dispatch.',
                  'Tracks shipment progress and records goods received directly into site inventory.',
                ][activeStep]}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 font-medium">Audit Outcome</div>
              <div className="text-slate-700 mt-1">
                {[
                  'Creates REQ reference inside project workspace.',
                  'Approval history records reviewer timestamp.',
                  'Suppliers receive portal notification to submit offers.',
                  'Highlights spec deviations before award decision.',
                  'PO commitment reflects in project financial summary.',
                  'Updates stock ledger and closes procurement cycle.',
                ][activeStep]}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. PLATFORM CAPABILITIES — Asymmetric bento grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
            One connected architecture across every construction function.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 p-7 bg-white border border-slate-200 rounded-lg">
            <h3 className="font-display text-xl font-semibold text-slate-900">AI Intelligence With Evidence & Boundaries</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-2xl">
              Ask questions about portfolio budgets, schedule slippage, or quotation differences. Every response separates verified workspace data, estimates, recommendations, and missing information — and requires explicit human approval before preparing actions.
            </p>
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-xs text-slate-700">
              <div><strong className="text-slate-900 block mb-0.5">Executive Summaries</strong>Cost anomalies & delayed site flags</div>
              <div><strong className="text-slate-900 block mb-0.5">Quote Analysis</strong>Quality, spec, and lead-time context</div>
              <div><strong className="text-slate-900 block mb-0.5">Proposed Actions</strong>Human review required before execution</div>
            </div>
          </div>

          <div className="p-7 bg-slate-900 text-white border border-slate-900 rounded-lg">
            <h3 className="font-display text-xl font-semibold">Mobile-Ready Field Execution</h3>
            <p className="text-sm text-slate-300 mt-2 leading-relaxed">
              Site managers and workers log daily progress, attendance, inspections, safety notes, and material consumption straight from the field.
            </p>
          </div>

          <div className="p-7 bg-white border border-slate-200 rounded-lg">
            <h3 className="font-display text-lg font-semibold text-slate-900">Workforce & Custom Roles</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Manage employee records, shifts, leave approvals, multi-role users, and custom organizational positions with explicit permissions.
            </p>
          </div>

          <div className="p-7 bg-white border border-slate-200 rounded-lg">
            <h3 className="font-display text-lg font-semibold text-slate-900">Document Control & Approvals</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Store drawings, contracts, site reports, and invoices with version history, access scope, and connected approval trails.
            </p>
          </div>

          <div className="p-7 bg-white border border-slate-200 rounded-lg">
            <h3 className="font-display text-lg font-semibold text-slate-900">Supplier & Engineer Portals</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Dedicated onboarding and workspaces keep external suppliers and independent engineers connected without exposing internal company records.
            </p>
          </div>
        </div>
      </section>

      {/* 5. HONEST TESTIMONIALS & PROOF READINESS (No fabricated quotes) */}
      <section className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-semibold text-slate-900">Customer Case Studies & Testimonials</h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                This slot is reserved strictly for verified customer stories, project outcomes, and attributable quotes once live deployments are published. We do not display placeholder testimonials or invented performance metrics.
              </p>
            </div>
            <Link
              to="/request-demo"
              className="px-5 py-2.5 text-sm font-medium border border-slate-300 rounded-md text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Join Pilot Program
            </Link>
          </div>
        </div>
      </section>

      {/* 6. PRICING PREVIEW */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900">Plans aligned to your operation</h2>
            <p className="text-sm text-slate-600 mt-1">Final commercial pricing is confirmed during onboarding or enterprise consultation.</p>
          </div>
          <Link to="/pricing" className="text-sm font-medium text-blue-700 hover:underline whitespace-nowrap">
            Compare full matrix
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { name: 'Individual Professional', audience: 'For independent engineers & consultants', cta: 'Register as Engineer', to: '/register?type=professional', features: ['Personal project workspace', 'Technical estimates & draft vs verified labels', 'Document & drawing repository', 'Client collaboration threads'] },
            { name: 'Growth Operations', audience: 'For active construction contractors', cta: 'Start Company Onboarding', to: '/app/company-onboarding', features: ['All role-based dashboards & multi-role support', 'Full procurement, RFQ & PO tracker', 'Financial budgets, expenses & invoice ledger', 'Custom role builder & approval workflows'] },
            { name: 'Enterprise', audience: 'For multi-branch infrastructure groups', cta: 'Request Custom Quote', to: '/request-demo', features: ['Custom deployment & backend API contracts', 'Unlimited departments & project portfolios', 'Dedicated onboarding & governance controls', 'Custom AI policy & audit retention'] },
          ].map((plan, idx) => (
            <div key={plan.name} className={`p-6 rounded-lg border flex flex-col ${idx === 1 ? 'bg-white border-blue-700' : 'bg-white border-slate-200'}`}>
              <h3 className="font-display text-lg font-semibold text-slate-900">{plan.name}</h3>
              <p className="text-xs text-slate-500 mt-1">{plan.audience}</p>
              <div className="text-sm font-medium text-slate-900 mt-4 pb-4 border-b border-slate-100">
                Contact sales for confirmed rate
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-700 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link
                to={plan.to}
                className={`mt-6 text-center px-4 py-2.5 text-sm font-medium rounded-md transition-colors ${
                  idx === 1 ? 'bg-blue-700 text-white hover:bg-blue-800' : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* 7. FAQ */}
      <section className="bg-white border-t border-slate-200 py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-semibold text-slate-900 mb-6">Frequently asked questions</h2>
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {FAQ_ITEMS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 cursor-pointer"
                  >
                    <span>{item.q}</span>
                    {open ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
                  </button>
                  {open && <p className="pb-4 text-sm text-slate-600 leading-relaxed">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. FINAL CTA */}
      <section className="bg-slate-900 text-white py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-3xl font-semibold tracking-tight">Ready to connect your sites, budgets, and suppliers?</h2>
          <p className="text-slate-300 mt-3 text-sm sm:text-base max-w-2xl mx-auto">
            Walk through the live role-based frontend workspace or request a tailored demonstration for your construction company.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/request-demo" className="px-6 py-3 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
              Request a Demo
            </Link>
            <Link to="/register" className="px-6 py-3 text-sm font-medium bg-white text-slate-900 rounded-md hover:bg-slate-100 transition-colors">
              Create Company Account
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
