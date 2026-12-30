import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button, FormField, inputClass, IntegrationNoticeBanner, Panel, WorkflowStepper } from '../../components/ui/Primitives';

const STEPS = [
  { id: 'account', label: 'Account' },
  { id: 'company', label: 'Company' },
  { id: 'org', label: 'Org Setup' },
  { id: 'invite', label: 'Invite Team' },
  { id: 'config', label: 'Preferences' },
  { id: 'project', label: 'First Project' },
  { id: 'complete', label: 'Review' },
];

export const CompanyOnboarding: React.FC = () => {
  const { completeCompanyOnboarding, apiConfigured } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  // Step 1
  const [admin, setAdmin] = useState({ name: '', email: '', phone: '', password: '' });
  // Step 2
  const [comp, setComp] = useState({
    name: '',
    registrationNumber: '',
    companyType: 'General Contractor',
    location: '',
    country: '',
    email: '',
    phone: '',
    description: '',
    size: '25–120 employees',
  });
  // Step 3
  const [departments, setDepartments] = useState(['Operations', 'Finance', 'Procurement', 'Field Crew']);
  const [newDept, setNewDept] = useState('');
  const [customPosition, setCustomPosition] = useState('');
  // Step 4 (skippable)
  const [invites, setInvites] = useState<{ name: string; email: string; roleId: string; department: string }[]>([]);
  const [inviteDraft, setInviteDraft] = useState({ name: '', email: '', roleId: 'project_manager', department: 'Operations' });
  const [skippedInvites, setSkippedInvites] = useState(false);
  // Step 5
  const [prefs, setPrefs] = useState({ currency: 'USD', dateFormat: 'YYYY-MM-DD', language: 'English', fiscalYearStart: 'January' });
  // Step 6 (skippable)
  const [firstProj, setFirstProj] = useState({
    name: '',
    client: '',
    location: '',
    classification: 'Commercial Build',
    budget: '',
    startDate: '',
    expectedCompletion: '',
  });
  const [skippedProject, setSkippedProject] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validateAndNext = () => {
    setError('');
    if (step === 0) {
      if (!admin.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin.email.trim())) {
        setError('Enter administrator full name and a valid email address.');
        return;
      }
      if (admin.password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
    }
    if (step === 1 && (!comp.name.trim() || !comp.location.trim())) {
      setError('Enter company name and operating location to continue.');
      return;
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const finishOnboarding = async () => {
    setError('');
    setSubmitting(true);
    const res = await completeCompanyOnboarding({
      adminName: admin.name.trim(),
      adminEmail: admin.email.trim(),
      adminPhone: admin.phone.trim(),
      password: admin.password,
      company: {
        name: comp.name.trim(),
        registrationNumber: comp.registrationNumber.trim(),
        companyType: comp.companyType,
        location: comp.location.trim(),
        country: comp.country.trim(),
        email: comp.email.trim() || admin.email.trim(),
        phone: comp.phone.trim() || admin.phone.trim(),
        description: comp.description.trim(),
        size: comp.size,
        currency: prefs.currency,
        dateFormat: prefs.dateFormat,
        language: prefs.language,
        fiscalYearStart: prefs.fiscalYearStart,
        departments: departments.map((d, i) => ({
          id: `dept-onb-${i}`,
          name: d,
          headName: admin.name.trim(),
          headRole: 'Department Head',
          budgetAllocation: 0,
          memberCount: 0,
        })),
      },
      invitedEmails: skippedInvites ? [] : invites,
      firstProject:
        !skippedProject && firstProj.name.trim()
          ? {
              name: firstProj.name.trim(),
              client: firstProj.client.trim(),
              location: firstProj.location.trim(),
              classification: firstProj.classification,
              budget: Number(firstProj.budget) || 0,
              startDate: firstProj.startDate,
              expectedCompletion: firstProj.expectedCompletion,
            }
          : undefined,
    });
    setSubmitting(false);

    if (res.ok) {
      navigate('/app/overview', { replace: true });
    } else {
      setError(res.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="font-display text-lg font-bold text-slate-900">CONSTRUXA</div>
            <div className="text-xs text-slate-500">Guided Company Onboarding</div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/')}>Exit to Website</Button>
        </div>

        {!apiConfigured && (
          <IntegrationNoticeBanner
            tone="warning"
            message="Onboarding backend (POST /api/onboarding/company) is not connected. You may complete validation steps, but company creation will not fake success without a live backend."
          />
        )}

        <Panel className="p-5 sm:p-8">
          <WorkflowStepper steps={STEPS} currentIndex={step} onStepClick={(i) => i <= step && setStep(i)} />

          {error && (
            <div className="mt-4 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-start gap-2" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6">
            {step === 0 && (
              <div className="space-y-4">
                <h1 className="font-display text-2xl font-semibold text-slate-900">Step 1 — Create Administrator Account</h1>
                <p className="text-sm text-slate-600">This account becomes the initial company administrator once verified by the backend.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <FormField label="Full Name" required>
                    <input value={admin.name} onChange={(e) => setAdmin({ ...admin, name: e.target.value })} className={inputClass} placeholder="Administrator full name" />
                  </FormField>
                  <FormField label="Work Email" required>
                    <input type="email" value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} className={inputClass} placeholder="admin@yourcompany.com" />
                  </FormField>
                  <FormField label="Phone Number">
                    <input value={admin.phone} onChange={(e) => setAdmin({ ...admin, phone: e.target.value })} className={inputClass} placeholder="International format" />
                  </FormField>
                  <FormField label="Password" required>
                    <input type="password" value={admin.password} onChange={(e) => setAdmin({ ...admin, password: e.target.value })} className={inputClass} placeholder="Minimum 8 characters" />
                  </FormField>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <h1 className="font-display text-2xl font-semibold text-slate-900">Step 2 — Register Construction Company</h1>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <FormField label="Company Name" required>
                    <input value={comp.name} onChange={(e) => setComp({ ...comp, name: e.target.value })} className={inputClass} placeholder="Registered legal name" />
                  </FormField>
                  <FormField label="Registration Number">
                    <input value={comp.registrationNumber} onChange={(e) => setComp({ ...comp, registrationNumber: e.target.value })} className={inputClass} placeholder="Business registration ID" />
                  </FormField>
                  <FormField label="Company Type">
                    <select value={comp.companyType} onChange={(e) => setComp({ ...comp, companyType: e.target.value })} className={inputClass}>
                      <option>General Contractor</option>
                      <option>Civil Engineering Firm</option>
                      <option>Subcontractor / Specialist</option>
                      <option>Property Developer</option>
                    </select>
                  </FormField>
                  <FormField label="Company Size">
                    <select value={comp.size} onChange={(e) => setComp({ ...comp, size: e.target.value })} className={inputClass}>
                      <option>1–25 employees</option>
                      <option>25–120 employees</option>
                      <option>120–250 employees</option>
                      <option>250+ employees</option>
                    </select>
                  </FormField>
                  <FormField label="City / District Location" required>
                    <input value={comp.location} onChange={(e) => setComp({ ...comp, location: e.target.value })} className={inputClass} placeholder="Headquarters city" />
                  </FormField>
                  <FormField label="Country">
                    <input value={comp.country} onChange={(e) => setComp({ ...comp, country: e.target.value })} className={inputClass} placeholder="Country" />
                  </FormField>
                </div>
                <FormField label="Business Description">
                  <textarea rows={2} value={comp.description} onChange={(e) => setComp({ ...comp, description: e.target.value })} className={inputClass} placeholder="Optional summary of construction sectors and capabilities" />
                </FormField>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <h1 className="font-display text-2xl font-semibold text-slate-900">Step 3 — Organizational Setup</h1>
                <p className="text-sm text-slate-600">Define departments and optional custom positions. Detailed permissions can be configured in Settings.</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {departments.map((d) => (
                    <div key={d} className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-md text-xs font-medium text-slate-800">
                      <span>{d}</span>
                      {departments.length > 1 && (
                        <button type="button" onClick={() => setDepartments(departments.filter((x) => x !== d))} className="text-slate-400 hover:text-red-700 cursor-pointer" aria-label={`Remove ${d}`}>
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 max-w-sm">
                  <input value={newDept} onChange={(e) => setNewDept(e.target.value)} className={inputClass} placeholder="Add department" />
                  <Button variant="outline" onClick={() => { if (newDept.trim() && !departments.includes(newDept.trim())) { setDepartments([...departments, newDept.trim()]); setNewDept(''); } }}>
                    <Plus className="w-4 h-4" /> Add
                  </Button>
                </div>
                <FormField label="Optional Custom Position Title" hint="Configure exact permissions after registration in Roles & Access.">
                  <input value={customPosition} onChange={(e) => setCustomPosition(e.target.value)} className={inputClass} placeholder="Custom role title" />
                </FormField>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="font-display text-2xl font-semibold text-slate-900">Step 4 — Invite Employees (Optional)</h1>
                  <Button variant="ghost" size="sm" onClick={() => { setSkippedInvites(true); setStep(4); }}>Skip for now</Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input value={inviteDraft.name} onChange={(e) => setInviteDraft({ ...inviteDraft, name: e.target.value })} className={inputClass} placeholder="Name" />
                  <input type="email" value={inviteDraft.email} onChange={(e) => setInviteDraft({ ...inviteDraft, email: e.target.value })} className={inputClass} placeholder="Work email" />
                  <select value={inviteDraft.roleId} onChange={(e) => setInviteDraft({ ...inviteDraft, roleId: e.target.value })} className={inputClass}>
                    <option value="project_manager">Project Manager</option>
                    <option value="finance_manager">Finance Manager</option>
                    <option value="procurement_officer">Procurement Officer</option>
                    <option value="site_manager">Site Manager</option>
                    <option value="hr_manager">HR Manager</option>
                    <option value="quantity_surveyor">Quantity Surveyor</option>
                    <option value="storekeeper">Storekeeper</option>
                    <option value="employee">Employee / Worker</option>
                  </select>
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (inviteDraft.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteDraft.email.trim())) {
                        setSkippedInvites(false);
                        setInvites([...invites, { ...inviteDraft, name: inviteDraft.name.trim(), email: inviteDraft.email.trim() }]);
                        setInviteDraft({ name: '', email: '', roleId: 'project_manager', department: departments[0] || 'Operations' });
                      }
                    }}
                  >
                    Add Invite
                  </Button>
                </div>
                {invites.length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {invites.map((inv, idx) => (
                      <div key={idx} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <div><strong className="text-slate-900">{inv.name}</strong> · <span className="text-slate-600">{inv.email}</span></div>
                        <span className="text-slate-500 capitalize">{inv.roleId.replace(/_/g, ' ')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <h1 className="font-display text-2xl font-semibold text-slate-900">Step 5 — Company Configuration</h1>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <FormField label="Base Currency">
                    <select value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })} className={inputClass}>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="RWF">RWF</option>
                      <option value="KES">KES</option>
                    </select>
                  </FormField>
                  <FormField label="Date Format">
                    <select value={prefs.dateFormat} onChange={(e) => setPrefs({ ...prefs, dateFormat: e.target.value })} className={inputClass}>
                      <option>YYYY-MM-DD</option>
                      <option>DD/MM/YYYY</option>
                      <option>MM/DD/YYYY</option>
                    </select>
                  </FormField>
                  <FormField label="Primary Language">
                    <select value={prefs.language} onChange={(e) => setPrefs({ ...prefs, language: e.target.value })} className={inputClass}>
                      <option>English</option>
                      <option>French</option>
                    </select>
                  </FormField>
                  <FormField label="Fiscal Year Start">
                    <select value={prefs.fiscalYearStart} onChange={(e) => setPrefs({ ...prefs, fiscalYearStart: e.target.value })} className={inputClass}>
                      <option>January</option>
                      <option>April</option>
                      <option>July</option>
                      <option>October</option>
                    </select>
                  </FormField>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="font-display text-2xl font-semibold text-slate-900">Step 6 — Create First Project (Optional)</h1>
                  <Button variant="ghost" size="sm" onClick={() => { setSkippedProject(true); setStep(6); }}>Skip for now</Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <FormField label="Project Name">
                    <input value={firstProj.name} onChange={(e) => { setSkippedProject(false); setFirstProj({ ...firstProj, name: e.target.value }); }} className={inputClass} placeholder="Project title" />
                  </FormField>
                  <FormField label="Client">
                    <input value={firstProj.client} onChange={(e) => setFirstProj({ ...firstProj, client: e.target.value })} className={inputClass} placeholder="Client organization" />
                  </FormField>
                  <FormField label="Location">
                    <input value={firstProj.location} onChange={(e) => setFirstProj({ ...firstProj, location: e.target.value })} className={inputClass} placeholder="Site location" />
                  </FormField>
                  <FormField label="Approved Budget">
                    <input type="number" min="0" value={firstProj.budget} onChange={(e) => setFirstProj({ ...firstProj, budget: e.target.value })} className={inputClass} placeholder="0" />
                  </FormField>
                  <FormField label="Start Date">
                    <input type="date" value={firstProj.startDate} onChange={(e) => setFirstProj({ ...firstProj, startDate: e.target.value })} className={inputClass} />
                  </FormField>
                  <FormField label="Expected Completion">
                    <input type="date" value={firstProj.expectedCompletion} onChange={(e) => setFirstProj({ ...firstProj, expectedCompletion: e.target.value })} className={inputClass} />
                  </FormField>
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-8 h-8 text-blue-700" />
                  <div>
                    <h1 className="font-display text-2xl font-semibold text-slate-900">Review Registration Details</h1>
                    <p className="text-sm text-slate-600">Submit to <span className="font-mono text-xs">POST /api/onboarding/company</span> to create your company workspace.</p>
                  </div>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md text-sm">
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">Administrator</span><span className="font-medium text-slate-900">{admin.name} ({admin.email})</span></div>
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">Company profile</span><span className="font-medium text-slate-900">{comp.name}</span></div>
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">Departments</span><span className="font-mono">{departments.length}</span></div>
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">Employee invitations</span><span className="font-medium">{skippedInvites ? 'Skipped (add later)' : `${invites.length} queued`}</span></div>
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">Base currency & locale</span><span className="font-mono">{prefs.currency} · {prefs.dateFormat}</span></div>
                  <div className="p-3.5 flex justify-between gap-4"><span className="text-slate-600">First project</span><span className="font-medium">{!skippedProject && firstProj.name ? firstProj.name : 'Skipped (create later)'}</span></div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
            <Button variant="outline" disabled={step === 0 || submitting} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            {step < 6 ? (
              <Button onClick={validateAndNext}>
                Continue <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button onClick={finishOnboarding} disabled={submitting}>
                {submitting ? 'Submitting Registration...' : 'Submit Company Registration'}
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
};
