import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import { leadsService } from '../../services/apiAdapter';
import { Button, FilterTabs, FormField, inputClass, Panel } from '../../components/ui/Primitives';

export const AboutPage: React.FC = () => (
  <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
    <div>
      <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">About CONSTRUXA</h1>
      <p className="mt-4 text-lg text-slate-600 leading-relaxed max-w-3xl">
        CONSTRUXA replaces fragmented spreadsheets, disconnected site apps, and informal procurement chats with a single enterprise-grade system built specifically for construction execution and financial accountability.
      </p>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-slate-200 pt-10">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">Accountable Controls</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Approvals, budget revisions, expenses, and purchase orders carry traceable histories and never masquerade as completed before authorization.
        </p>
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">Built for Real Teams</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          CONSTRUXA supports combined roles, custom positions, independent engineers, and external suppliers with strict permission boundaries.
        </p>
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">Honest Intelligence</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          AI capabilities distinguish verified records from estimates and missing inputs, placing human engineers and executives in control of decisions.
        </p>
      </div>
    </div>
    <div className="flex flex-wrap gap-3 pt-4">
      <Link to="/request-demo" className="px-5 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800">
        Request a Demo
      </Link>
      <Link to="/features" className="px-5 py-2.5 text-sm font-medium border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50">
        Explore Platform Features
      </Link>
    </div>
  </div>
);

export const FeaturesPage: React.FC = () => {
  const modules = [
    { title: 'Executive & Role-Based Dashboards', desc: 'Distinct interfaces for CEOs, Project Managers, Finance Managers, Procurement Officers, Site Managers, HR, Quantity Surveyors, Storekeepers, Workers, Private Engineers, and Suppliers.' },
    { title: 'Project Management & Timeline', desc: 'Portfolio comparison, milestones, planned vs actual progress, contextual project workspaces, and risk flags.' },
    { title: 'Financial Control Ledger', desc: 'Project budgets, variance tracking, expense submission separated from payment execution, invoices, receivables/payables, and audit trails.' },
    { title: 'Procurement & Material Tracking', desc: '8-stage requisition tracker, supplier RFQs, specification-aware quotation comparison, purchase orders, inventory levels, and stock movements.' },
    { title: 'Workforce & HR Operations', desc: 'Employee directory, onboarding invitations, attendance records, leave approvals, project allocation, and custom role builder.' },
    { title: 'Site Reporting & Field Tasks', desc: 'Mobile-friendly daily logs, safety observations, inspection status, Kanban/List/Calendar task views, and comment threads.' },
    { title: 'Document Management & Approvals', desc: 'Centralized repository with version history, access scope, and unified approval center across POs, expenses, leave, and changes.' },
    { title: 'CONSTRUXA AI Interface', desc: 'Context-aware assistant panel with uncertainty indicators, evidence labels, and human-in-the-loop proposed action review.' },
  ];
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="max-w-2xl mb-12">
        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">Platform Capabilities</h1>
        <p className="mt-3 text-base text-slate-600 leading-relaxed">
          Every module connects to the same project, budget, approval, and document backbone — eliminating duplicate data entry.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {modules.map((m, i) => (
          <Panel key={m.title} className="p-6">
            <div className="font-mono text-xs text-slate-500">0{i + 1}</div>
            <h2 className="font-display text-lg font-semibold text-slate-900 mt-1">{m.title}</h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{m.desc}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-12 p-8 bg-slate-900 text-white rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h2 className="font-display text-2xl font-semibold">Ready to onboard your organization?</h2>
          <p className="text-sm text-slate-300 mt-1">Sign in to an authorized account or register your construction company.</p>
        </div>
        <Link to="/register" className="px-5 py-2.5 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0">
          Get Started
        </Link>
      </div>
    </div>
  );
};

export const SolutionsPage: React.FC = () => {
  const [segment, setSegment] = useState('companies');
  const content: Record<string, { title: string; summary: string; points: string[]; cta: string; to: string }> = {
    companies: {
      title: 'For Construction Companies',
      summary: 'Gain executive clarity across all active projects, budgets, cash flow, procurement risks, and approvals without waiting for end-of-month spreadsheets.',
      points: ['Portfolio-wide budget vs actual comparison', 'Multi-level authorization workflows for POs and expenses', 'Department structure & custom role permissions', 'Executive AI intelligence summary'],
      cta: 'Start Company Onboarding',
      to: '/app/company-onboarding',
    },
    contractors: {
      title: 'For General Contractors',
      summary: 'Keep field teams, subcontractors, material deliveries, and daily site reports aligned on every active site.',
      points: ['Mobile-first daily site reports & safety observations', 'Material consumption logging tied directly to inventory', 'Subcontractor variation tracking & approvals', 'Overdue task escalation'],
      cta: 'Request Contractor Demo',
      to: '/request-demo',
    },
    pms: {
      title: 'For Project Managers',
      summary: 'Manage schedules, milestones, assigned teams, material requests, and site communications from one contextual project workspace.',
      points: ['Integrated project milestones & timelines', 'Kanban, list, and calendar task views', 'Direct material requisition to procurement', 'Project risk & delay monitoring'],
      cta: 'Sign In to Workspace',
      to: '/login',
    },
    engineers: {
      title: 'For Independent Engineers & Consultants',
      summary: 'Work independently without being forced into a company employee account. Manage personal projects, technical estimates, and client documentation.',
      points: ['Standalone professional workspace', 'Clear distinction between verified calculations & AI drafts', 'CAD/drawing version tracking', 'Client collaboration threads'],
      cta: 'Register as Engineer',
      to: '/register?type=professional',
    },
  };
  const current = content[segment];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">Solutions by Role</h1>
      <p className="mt-3 text-base text-slate-600 max-w-2xl">
        Explore how CONSTRUXA adapts to each stakeholder in the construction lifecycle.
      </p>
      <div className="mt-8">
        <FilterTabs
          active={segment}
          onChange={setSegment}
          tabs={[
            { id: 'companies', label: 'Construction Companies' },
            { id: 'contractors', label: 'Contractors' },
            { id: 'pms', label: 'Project Managers' },
            { id: 'engineers', label: 'Engineers' },
          ]}
        />
      </div>
      <Panel className="mt-6 p-8 grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">{current.title}</h2>
          <p className="text-sm text-slate-600 mt-3 leading-relaxed">{current.summary}</p>
          <Link to={current.to} className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800">
            {current.cta} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <ul className="space-y-3 text-sm text-slate-700">
          {current.points.map((pt) => (
            <li key={pt} className="flex items-start gap-2.5 pb-3 border-b border-slate-100 last:border-0">
              <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
};

export const PublicSuppliersPage: React.FC = () => (
  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
    <div className="max-w-3xl">
      <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">CONSTRUXA Supplier Ecosystem</h1>
      <p className="mt-4 text-base text-slate-600 leading-relaxed">
        Connect directly with construction companies looking for structural steel, cement, aggregates, MEP components, and specialty building materials. Respond to structured quotation requests and manage delivery schedules cleanly.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link to="/register?type=supplier" className="px-5 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800">
          Register as Supplier
        </Link>
        <Link to="/login" className="px-5 py-2.5 text-sm font-medium border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50">
          Supplier Sign In
        </Link>
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-4 gap-6 border-t border-slate-200 pt-10">
      {[
        { step: '01', title: 'Register & List Catalogue', desc: 'Enter business registration, supplied material categories, specifications, and indicative prices.' },
        { step: '02', title: 'Document Verification', desc: 'Submit compliance documents for transparent review status — no fabricated trust badges.' },
        { step: '03', title: 'Respond to RFQs', desc: 'Receive clear specifications, quantities, and delivery windows; submit competitive offers.' },
        { step: '04', title: 'Fulfill Purchase Orders', desc: 'Track authorized orders, update shipment progress, and review transaction history.' },
      ].map((s) => (
        <div key={s.step}>
          <div className="font-mono text-xs text-blue-700 font-medium">{s.step}</div>
          <h2 className="font-display text-base font-semibold text-slate-900 mt-1">{s.title}</h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{s.desc}</p>
        </div>
      ))}
    </div>
  </div>
);

export const PricingPage: React.FC = () => {
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">Pricing & Subscription Plans</h1>
          <p className="mt-2 text-sm text-slate-600 max-w-2xl">
            Final subscription rates and payment gateway processing are activated via the production backend. Request a quote to confirm regional commercial terms.
          </p>
        </div>
        <FilterTabs
          active={cycle}
          onChange={(v) => setCycle(v as 'monthly' | 'annual')}
          tabs={[
            { id: 'monthly', label: 'Monthly Billing' },
            { id: 'annual', label: 'Annual Billing' },
          ]}
        />
      </div>

      <Panel className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left">
              <th className="p-4 font-semibold text-slate-700">Capability</th>
              <th className="p-4 font-semibold text-slate-900">Starter / Individual</th>
              <th className="p-4 font-semibold text-blue-700">Growth Operations</th>
              <th className="p-4 font-semibold text-slate-900">Enterprise</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="p-4 text-slate-600">Billing status ({cycle})</td>
              <td className="p-4 font-medium">Quote on onboarding</td>
              <td className="p-4 font-medium">Quote on onboarding</td>
              <td className="p-4 font-medium">Custom agreement</td>
            </tr>
            <tr>
              <td className="p-4 text-slate-600">Active Projects</td>
              <td className="p-4 font-mono tabular-nums">Up to 5</td>
              <td className="p-4 font-mono tabular-nums">Up to 25</td>
              <td className="p-4 font-mono tabular-nums">Unlimited</td>
            </tr>
            <tr>
              <td className="p-4 text-slate-600">User Seats</td>
              <td className="p-4 font-mono tabular-nums">1–5 seats</td>
              <td className="p-4 font-mono tabular-nums">Up to 50 seats</td>
              <td className="p-4 font-mono tabular-nums">Unlimited</td>
            </tr>
            <tr>
              <td className="p-4 text-slate-600">Role-Based & Multi-Role Access</td>
              <td className="p-4">Standard roles</td>
              <td className="p-4">All + Multi-Role</td>
              <td className="p-4">All + Custom RBAC</td>
            </tr>
            <tr>
              <td className="p-4 text-slate-600">Procurement, RFQs & Supplier Portal</td>
              <td className="p-4">Material requests</td>
              <td className="p-4">Full RFQ & PO lifecycle</td>
              <td className="p-4">Multi-company sourcing</td>
            </tr>
            <tr>
              <td className="p-4 text-slate-600">CONSTRUXA AI Interface</td>
              <td className="p-4">Contextual Q&A</td>
              <td className="p-4">Portfolio + Quote Review</td>
              <td className="p-4">Custom API Policies</td>
            </tr>
          </tbody>
        </table>
      </Panel>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/request-demo" className="px-6 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800">
          Request Commercial Proposal
        </Link>
        <Link to="/app/company-onboarding" className="px-6 py-2.5 text-sm font-medium border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50">
          Begin Onboarding
        </Link>
      </div>
    </div>
  );
};

export const RequestDemoPage: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', company: '', size: '25–120 employees', interest: 'Full Construction Operations', notes: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Full name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid work email.';
    if (!form.company.trim()) errs.company = 'Company name is required.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    setSubmitError('');
    const res = await leadsService.submitDemoRequest(form);
    setSubmitting(false);
    if (res.ok) {
      setSubmitted(true);
    } else {
      setSubmitError(res.message);
    }
  };

  if (submitted) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <Panel className="p-8">
          <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto mb-3" />
          <h1 className="font-display text-2xl font-semibold text-slate-900">Demo request received</h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Thank you, {form.name}. Your request for {form.company} has been recorded. You may also begin company onboarding directly.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
            <Button onClick={() => navigate('/app/company-onboarding')}>Proceed to Company Onboarding</Button>
            <Button variant="outline" onClick={() => navigate('/login')}>Sign In</Button>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
      <div className="lg:col-span-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">Request a Demonstration</h1>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          See how CONSTRUXA connects executives, project managers, procurement teams, site supervisors, and finance controls in one platform.
        </p>
        <div className="mt-6 pt-6 border-t border-slate-200 space-y-3 text-sm text-slate-700">
          <div>1. Tailored walkthrough around your active project structure.</div>
          <div>2. Review of multi-role and custom permission setups.</div>
          <div>3. Clear onboarding checklist and backend integration guide.</div>
        </div>
      </div>

      <Panel className="lg:col-span-7 p-6 sm:p-8">
        {submitError && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            <span>{submitError}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name" required error={errors.name}>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} placeholder="Your full name" />
            </FormField>
            <FormField label="Work Email" required error={errors.email}>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} placeholder="you@company.com" />
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Company Name" required error={errors.company}>
              <input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={inputClass} placeholder="Registered company name" />
            </FormField>
            <FormField label="Phone Number">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} placeholder="International format" />
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Company Size">
              <select value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className={inputClass}>
                <option>Independent Professional</option>
                <option>1–25 employees</option>
                <option>25–120 employees</option>
                <option>120–250 employees</option>
                <option>250+ employees</option>
              </select>
            </FormField>
            <FormField label="Primary Focus">
              <select value={form.interest} onChange={(e) => setForm({ ...form, interest: e.target.value })} className={inputClass}>
                <option>Full Construction Operations</option>
                <option>Financial & Budget Controls</option>
                <option>Procurement & Supplier Network</option>
                <option>Site Reporting & Field Workforce</option>
              </select>
            </FormField>
          </div>
          <FormField label="Project or Workflow Notes">
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} placeholder="Optional details about your active sites or team structure..." />
          </FormField>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Submit Demo Request'}
          </Button>
        </form>
      </Panel>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !msg.trim()) return;
    setSubmitting(true);
    setError('');
    const res = await leadsService.submitContact({ email: email.trim(), message: msg.trim() });
    setSubmitting(false);
    if (res.ok) setSent(true);
    else setError(res.message);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 md:grid-cols-2 gap-10">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900">Contact CONSTRUXA</h1>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          Reach our product and onboarding team regarding enterprise rollouts, supplier verification workflows, or API integration contracts.
        </p>
        <div className="mt-6 space-y-2 text-xs text-slate-500">
          <div>Submission endpoint: <span className="font-mono">POST /api/leads/contact</span></div>
          <div>Official contact email is configured per production deployment.</div>
        </div>
      </div>
      <Panel className="p-6">
        {sent ? (
          <div className="text-center py-6">
            <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
            <div className="font-semibold text-slate-900">Message sent</div>
            <p className="text-xs text-slate-600 mt-1">Our team will follow up at {email}.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800" role="alert">
                {error}
              </div>
            )}
            <FormField label="Email Address" required>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="you@company.com" />
            </FormField>
            <FormField label="Message" required>
              <textarea required rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} className={inputClass} placeholder="How can we help?" />
            </FormField>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send Message'}
            </Button>
          </form>
        )}
      </Panel>
    </div>
  );
};

export const LegalPage: React.FC<{ kind: 'privacy' | 'terms' }> = ({ kind }) => (
  <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
    <h1 className="font-display text-3xl font-bold text-slate-900">
      {kind === 'privacy' ? 'Privacy Policy (Template)' : 'Terms of Service (Template)'}
    </h1>
    <p className="text-sm text-slate-600 leading-relaxed">
      This route reserves space for CONSTRUXA’s final legal counsel copy prior to production launch.
    </p>
    <div className="space-y-4 text-sm text-slate-700 leading-relaxed border-t border-slate-200 pt-6">
      <p>
        {kind === 'privacy'
          ? 'CONSTRUXA enforces role-based visibility and company isolation so employee records, financial data, and supplier pricing remain scoped strictly to authorized accounts.'
          : 'Authoritative access control, billing transactions, approvals, and audit records are enforced server-side once production backend services are connected.'}
      </p>
      <p>
        Authentication tokens are kept strictly in runtime memory and are never persisted in browser localStorage or sessionStorage.
      </p>
    </div>
  </div>
);
