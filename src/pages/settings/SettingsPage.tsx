import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { JOURNEY_ARCHITECTURE_MAP } from '../../config/roles';
import { ROLE_SIDEBARS } from '../../data/roleSidebars';
import { workspaceServices } from '../../services/apiAdapter';
import { ModuleId, PermissionKey } from '../../types/construxa';
import {
  Button,
  FilterTabs,
  FormField,
  inputClass,
  Panel,
  SectionHeader,
  StatusText,
} from '../../components/ui/Primitives';

const ALL_MODULES: ModuleId[] = [
  'overview', 'projects', 'finance', 'procurement', 'inventory', 'qs',
  'equipment', 'site_ops', 'contracts', 'risk', 'workforce', 'tasks',
  'documents', 'communication', 'reports', 'settings',
];

const PERMISSION_OPTIONS: { key: PermissionKey; label: string }[] = [
  { key: 'overview.view', label: 'View dashboard overview' },
  { key: 'projects.view', label: 'View projects' },
  { key: 'projects.create', label: 'Create projects' },
  { key: 'finance.view', label: 'View financial records' },
  { key: 'finance.record_expense', label: 'Record expenses' },
  { key: 'finance.approve', label: 'Approve financial records' },
  { key: 'finance.payments', label: 'Record payments' },
  { key: 'finance.payroll', label: 'Authorize payroll' },
  { key: 'procurement.view', label: 'View procurement' },
  { key: 'procurement.request_material', label: 'Submit material requests' },
  { key: 'procurement.create_po', label: 'Create purchase orders' },
  { key: 'contracts.view', label: 'View contracts' },
  { key: 'contracts.manage', label: 'Manage contracts' },
  { key: 'warehouse.manage', label: 'Manage warehouses & stock' },
  { key: 'equipment.view', label: 'View equipment fleet' },
  { key: 'equipment.manage', label: 'Manage equipment fleet' },
  { key: 'workforce.view', label: 'View workforce directory' },
  { key: 'hr.recruitment', label: 'Manage recruitment' },
  { key: 'hr.payroll', label: 'Prepare HR payroll' },
  { key: 'hr.performance', label: 'Manage performance reviews' },
  { key: 'tasks.manage', label: 'Assign & manage tasks' },
  { key: 'site_reports.submit', label: 'Submit daily site reports' },
  { key: 'safety.manage', label: 'Manage HSE & safety findings' },
  { key: 'qs.view', label: 'View Quantity Surveying' },
  { key: 'qs.manage_boq', label: 'Manage BOQ & measurements' },
  { key: 'qs.valuations', label: 'Draft valuations (IPCs)' },
  { key: 'qs.variations', label: 'Submit variation orders' },
  { key: 'risk.view', label: 'View risk register' },
  { key: 'risk.manage', label: 'Manage risks & compliance' },
  { key: 'audit.view', label: 'View audit logs' },
  { key: 'documents.upload', label: 'Upload documents' },
  { key: 'approvals.decide', label: 'Process approvals' },
  { key: 'ai.use', label: 'Use CONSTRUXA AI' },
  { key: 'reports.view', label: 'View analytics reports' },
];

const ECOSYSTEM_MODULES_TRACEABILITY = [
  { group: 'Core Workspaces', items: 'Executive Overview, Projects Portfolio, Project Workspace, Tasks, Documents, Communication, Approvals, Reports, AI, Settings & Subscription', route: '/app/overview', backend: 'GET /api/workspace/bootstrap · RBAC' },
  { group: 'Commercial / Quantity Surveying', items: 'BOQ Management, Measurements, Quick Calculator, Rate Analysis, Cost Control, Valuations (IPCs), Variation Orders', route: '/app/quantity-surveying', backend: '/api/qs/*' },
  { group: 'Inventory & Storekeeper', items: 'Warehouses, Stock Ledger, Receipts (GRN), Issues, Transfers, Replenishment, Low-Stock, Damaged Stock, Reports', route: '/app/storekeeper', backend: '/api/inventory/*' },
  { group: 'Finance & Accounting', items: 'Cash Flow, Budgets, Expenses (separated from payment), Payment Queue, Receivables, Bank Accounts, Payroll, Invoices', route: '/app/finance', backend: '/api/finance/*' },
  { group: 'Procurement & Contracts', items: 'Requisitions, Quotation Comparison, Purchase Orders, Materials, Deliveries, Supplier Directory, Contracts Register', route: '/app/procurement', backend: '/api/procurement/* · /api/contracts' },
  { group: 'Field, Site Ops & Equipment', items: 'Site Activities, Progress Tracking, Equipment Fleet, Inspections & Safety (HSE), Site Instructions, Daily Reports', route: '/app/site-operations', backend: '/api/site-reports · /api/equipment' },
  { group: 'Human Resources', items: 'Employees, Recruitment, Attendance, Leave Requests, Departments, Payroll, Performance, Training & Documents', route: '/app/workforce', backend: '/api/employees · /api/hr/*' },
  { group: 'Governance & External Portals', items: 'Risk Register, Compliance, Audit Logs, Private Engineer Workspace, Supplier Portal, Multi-Role, Custom Role Designer', route: '/app/risk-compliance', backend: '/api/risks · /api/audit-logs · /api/roles' },
];

export const SettingsPage: React.FC<{ defaultTab?: string }> = ({ defaultTab = 'company' }) => {
  const {
    company,
    roles,
    currentUser,
    isSubscriptionLoaded,
    hasPermission,
    updateCompanySettings,
    addCustomRole,
    subscription,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState(defaultTab);
  const [compDraft, setCompDraft] = useState({
    name: company.name,
    location: company.location,
    currency: company.currency,
    dateFormat: company.dateFormat,
    language: company.language,
    email: company.email,
  });

  useEffect(() => {
    setCompDraft({
      name: company.name,
      location: company.location,
      currency: company.currency,
      dateFormat: company.dateFormat,
      language: company.language,
      email: company.email,
    });
  }, [company.name, company.location, company.currency, company.dateFormat, company.language, company.email]);

  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [roleDept, setRoleDept] = useState(company.departments[0]?.name || 'Operations');
  const [roleScope, setRoleScope] = useState<'all' | 'assigned'>('assigned');
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>(['overview', 'projects', 'documents']);
  const [selectedPerms, setSelectedPerms] = useState<PermissionKey[]>(['overview.view', 'projects.view', 'documents.view']);
  const [roleError, setRoleError] = useState('');
  const [aiSuggestionNote, setAiSuggestionNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const toggleModule = (m: ModuleId) =>
    setSelectedModules((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));

  const togglePerm = (p: PermissionKey) =>
    setSelectedPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const requestAiRoleProposal = async () => {
    if (!roleName.trim() && !roleDesc.trim()) {
      setRoleError('Enter a position name or responsibilities description before requesting an AI proposal.');
      return;
    }
    setRoleError('');
    setAiLoading(true);
    const res = await workspaceServices.proposeRoleWithAi(`${roleName}: ${roleDesc}`);
    setAiLoading(false);
    if (res.ok && res.data) {
      setSelectedModules(res.data.modules as ModuleId[]);
      setSelectedPerms(res.data.permissions as PermissionKey[]);
      setAiSuggestionNote(res.data.rationale);
      pushToast('AI role proposal loaded', 'Review all proposed permissions before saving.', 'info');
    } else {
      setAiSuggestionNote(res.message);
      pushToast('AI service unavailable', res.message, 'warning');
    }
  };

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) {
      setRoleError('Enter a position name.');
      return;
    }
    if (selectedPerms.length === 0) {
      setRoleError('Select at least one explicit permission. Unrestricted roles are never auto-granted.');
      return;
    }
    setRoleError('');
    addCustomRole({
      name: roleName.trim(),
      description: roleDesc.trim() || 'Custom organizational position.',
      department: roleDept,
      modules: selectedModules.length ? selectedModules : ['overview'],
      permissions: selectedPerms,
      projectScope: roleScope,
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings & Access Management"
        subtitle="Company configuration, security settings, custom role management, and backend API integration traceability."
      />

      <FilterTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'company', label: 'Company' },
          ...(hasPermission('settings.roles') ? [{ id: 'roles', label: 'Roles & Permissions', count: roles.length }] : []),
          { id: 'profile', label: 'Profile & Security' },
          { id: 'traceability', label: 'API Contracts' },
          { id: 'journeys', label: 'Journey Map (16)' },
        ]}
      />

      {tab === 'company' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Panel className="lg:col-span-8 p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">Company Configuration & Localization</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateCompanySettings(compDraft);
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Company Name">
                  <input value={compDraft.name} onChange={(e) => setCompDraft({ ...compDraft, name: e.target.value })} className={inputClass} placeholder="Not configured" />
                </FormField>
                <FormField label="Primary Email">
                  <input type="email" value={compDraft.email} onChange={(e) => setCompDraft({ ...compDraft, email: e.target.value })} className={inputClass} placeholder="Not configured" />
                </FormField>
                <FormField label="Location">
                  <input value={compDraft.location} onChange={(e) => setCompDraft({ ...compDraft, location: e.target.value })} className={inputClass} placeholder="Not configured" />
                </FormField>
                <FormField label="Base Currency">
                  <select value={compDraft.currency} onChange={(e) => setCompDraft({ ...compDraft, currency: e.target.value })} className={inputClass}>
                    <option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option><option value="RWF">RWF</option><option value="KES">KES</option>
                  </select>
                </FormField>
                <FormField label="Date Format">
                  <select value={compDraft.dateFormat} onChange={(e) => setCompDraft({ ...compDraft, dateFormat: e.target.value })} className={inputClass}>
                    <option>YYYY-MM-DD</option><option>DD/MM/YYYY</option><option>MM/DD/YYYY</option>
                  </select>
                </FormField>
                <FormField label="Language">
                  <select value={compDraft.language} onChange={(e) => setCompDraft({ ...compDraft, language: e.target.value })} className={inputClass}>
                    <option>English</option><option>French</option>
                  </select>
                </FormField>
              </div>
              <Button type="submit" disabled={!hasPermission('settings.company')}>Save Configuration</Button>
            </form>
          </Panel>

          <Panel className="lg:col-span-4 p-6 space-y-3 text-sm">
            <h2 className="font-display text-base font-semibold text-slate-900">Subscription Snapshot</h2>
            {isSubscriptionLoaded ? (
              <>
                <div className="text-slate-600">Current tier: <strong className="text-slate-900">{subscription.planName}</strong></div>
                <div><StatusText status={subscription.status} /></div>
                <div className="text-xs text-slate-500">Seats: {subscription.seatsUsed} / {subscription.seatsLimit} · Projects: {subscription.projectsUsed} / {subscription.projectsLimit}</div>
              </>
            ) : (
              <p className="text-xs text-slate-500">Billing and subscription data will appear once connected to <span className="font-mono">GET /api/billing/subscription</span>.</p>
            )}
            <Link to="/app/subscription" className="inline-block pt-2 text-xs font-medium text-blue-700 hover:underline">
              Manage Subscription & Billing →
            </Link>
          </Panel>
        </div>
      )}

      {tab === 'roles' && hasPermission('settings.roles') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Panel className="lg:col-span-7 p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">Custom Role & Permission Builder</h2>
            <p className="text-xs text-slate-600 mt-1 mb-4">
              Define least-privilege organizational roles. Self-assigned elevation and unrestricted defaults are blocked client- and server-side.
            </p>
            {roleError && <div className="mb-3 p-2.5 text-xs bg-red-50 border border-red-200 text-red-700 rounded">{roleError}</div>}
            {aiSuggestionNote && (
              <div className="mb-3 p-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded">
                {aiSuggestionNote}
              </div>
            )}
            <form onSubmit={handleCreateRole} className="space-y-4">
              <FormField label="Position Name" required>
                <input value={roleName} onChange={(e) => setRoleName(e.target.value)} className={inputClass} placeholder="e.g. Safety & Compliance Officer" />
              </FormField>
              <FormField label="Responsibilities & Duties">
                <textarea rows={2} value={roleDesc} onChange={(e) => setRoleDesc(e.target.value)} className={inputClass} placeholder="Describe exact duties and scope..." />
              </FormField>
              <div>
                <Button type="button" variant="outline" size="sm" onClick={requestAiRoleProposal} disabled={aiLoading}>
                  <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                  {aiLoading ? 'Contacting AI Service...' : 'Request AI Least-Privilege Proposal'}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Department">
                  <select value={roleDept} onChange={(e) => setRoleDept(e.target.value)} className={inputClass}>
                    {company.departments.length > 0 ? (
                      company.departments.map((d) => <option key={d.id}>{d.name}</option>)
                    ) : (
                      <option value="Operations">Operations</option>
                    )}
                  </select>
                </FormField>
                <FormField label="Project Access Scope">
                  <select value={roleScope} onChange={(e) => setRoleScope(e.target.value as 'all' | 'assigned')} className={inputClass}>
                    <option value="assigned">Assigned Projects Only</option>
                    <option value="all">All Company Projects</option>
                  </select>
                </FormField>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">Allowed Modules ({selectedModules.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_MODULES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleModule(m)}
                      className={`px-2.5 py-1 text-xs rounded border capitalize cursor-pointer ${
                        selectedModules.includes(m) ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {m.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">Explicit Permissions ({selectedPerms.length} selected)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-2.5 bg-slate-50 border border-slate-200 rounded">
                  {PERMISSION_OPTIONS.map((p) => (
                    <label key={p.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={selectedPerms.includes(p.key)} onChange={() => togglePerm(p.key)} />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <Button type="submit"><Plus className="w-4 h-4" /> Submit Custom Role</Button>
            </form>
          </Panel>

          <Panel className="lg:col-span-5 p-5 divide-y divide-slate-100">
            <h2 className="font-display text-base font-semibold text-slate-900 pb-3">Role Templates ({roles.length})</h2>
            {roles.map((r) => (
              <div key={r.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900">{r.name}</strong>
                  <span className="text-xs text-slate-500">{r.isCustom ? 'Custom' : 'Built-in'} · {r.permissions.length} perms</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{r.description}</p>
              </div>
            ))}
          </Panel>
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel className="p-6 space-y-4 text-sm">
            <h2 className="font-display text-base font-semibold text-slate-900">Personal Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div><span className="text-xs text-slate-500 block">Full Name</span><strong>{currentUser?.name}</strong></div>
              <div><span className="text-xs text-slate-500 block">Email</span><span>{currentUser?.email}</span></div>
              <div><span className="text-xs text-slate-500 block">Title</span><span>{currentUser?.title}</span></div>
              <div><span className="text-xs text-slate-500 block">Account Type</span><span className="capitalize">{currentUser?.accountType}</span></div>
              <div><span className="text-xs text-slate-500 block">Department</span><span>{currentUser?.department || '—'}</span></div>
              <div>
                <span className="text-xs text-slate-500 block">Email Verification</span>
                <span className={`font-medium ${currentUser?.emailVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {currentUser?.emailVerified ? 'Verified' : 'Pending Verification'}
                </span>
              </div>
            </div>
          </Panel>

          <Panel className="p-6 space-y-4 text-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">Security & Sessions</h2>
            </div>
            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Token Storage Protection</div>
                <p className="mt-1">Access tokens are held strictly in runtime memory and never written to browser localStorage or sessionStorage.</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Two-Factor Authentication (2FA)</div>
                <p className="mt-1">Integration endpoint ready: <span className="font-mono">POST /api/auth/2fa/enable</span>. Enrollment activates once backend auth is connected.</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="font-semibold text-slate-900">Active Sessions & Device Revocation</div>
                <p className="mt-1">Connects to <span className="font-mono">GET /api/auth/sessions</span> and <span className="font-mono">DELETE /api/auth/sessions/:id</span>.</p>
              </div>
            </div>
            <Link to="/forgot-password" className="inline-block text-xs font-medium text-blue-700 hover:underline">
              Request Password Reset →
            </Link>
          </Panel>
        </div>
      )}

      {tab === 'traceability' && (
        <div className="space-y-6">
          <Panel className="p-5 overflow-x-auto">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-1">8 Role-Specific Company Sidebars</h2>
            <p className="text-xs text-slate-500 mb-4">Navigation structure defined in <span className="font-mono">src/data/roleSidebars.ts</span>.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {[
                { key: 'ceo', title: '1. CEO / Managing Director' },
                { key: 'project_manager', title: '2. Project Manager' },
                { key: 'procurement_officer', title: '3. Procurement Officer' },
                { key: 'site_manager', title: '4. Site Manager' },
                { key: 'finance_manager', title: '5. Finance Manager' },
                { key: 'hr_manager', title: '6. HR Manager' },
                { key: 'quantity_surveyor', title: '7. Quantity Surveyor' },
                { key: 'storekeeper', title: '8. Storekeeper' },
              ].map((pos) => (
                <div key={pos.key} className="p-3.5 border border-slate-200 rounded-md space-y-1.5">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    {pos.title} ({ROLE_SIDEBARS[pos.key]?.length || 0} items)
                  </div>
                  <div className="text-slate-600">
                    {(ROLE_SIDEBARS[pos.key] || []).map((i) => i.label).join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Backend Integration Contracts</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Domain Group</th>
                    <th className="text-left px-5 py-3 font-medium">Frontend Modules</th>
                    <th className="text-left px-5 py-3 font-medium">Backend Endpoints</th>
                    <th className="text-right px-5 py-3 font-medium">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ECOSYSTEM_MODULES_TRACEABILITY.map((row) => (
                    <tr key={row.group}>
                      <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">{row.group}</td>
                      <td className="px-5 py-3 text-slate-600">{row.items}</td>
                      <td className="px-5 py-3 font-mono text-slate-500">{row.backend}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <Link to={row.route} className="text-blue-700 hover:underline">Open →</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'journeys' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            End-to-end architecture mapping all 16 user journeys, backend contracts, permissions, and honest failure states.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {JOURNEY_ARCHITECTURE_MAP.map((j) => (
              <Panel key={j.id} className="p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900">{j.id}. {j.title}</strong>
                  <Link to={j.startingRoute} className="text-blue-700 hover:underline shrink-0">Open →</Link>
                </div>
                <div className="text-slate-600"><strong>User:</strong> {j.userType} · <strong>Entry:</strong> {j.entryPoint}</div>
                <div className="text-slate-600"><strong>Backend:</strong> <span className="font-mono">{j.backendContract}</span></div>
                <div className="text-slate-600"><strong>Permissions:</strong> {j.permissions}</div>
                <div className="text-slate-600"><strong>Success:</strong> {j.successState}</div>
                <div className="text-slate-600"><strong>Failure:</strong> {j.failureState}</div>
              </Panel>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
