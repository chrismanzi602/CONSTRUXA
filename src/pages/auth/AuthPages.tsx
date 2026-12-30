import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { authService } from '../../services/apiAdapter';
import { Button, FormField, inputClass, IntegrationNoticeBanner, Panel } from '../../components/ui/Primitives';

export const LoginPage: React.FC = () => {
  const { signInWithCredentials, apiConfigured, sessionExpired, clearSessionExpired } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionExpired();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }
    setSubmitting(true);
    setError('');
    const res = await signInWithCredentials(email.trim(), password);
    setSubmitting(false);

    if (res.ok) {
      if (from && from.startsWith('/app')) {
        navigate(from, { replace: true });
      } else {
        navigate('/app/overview', { replace: true });
      }
    } else {
      setError(res.message);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-6">
        <Panel className="p-6 sm:p-8">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold mb-2">
            <ShieldCheck className="w-4 h-4" />
            Secure Authentication
          </div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">Sign in to CONSTRUXA</h1>
          <p className="text-xs text-slate-600 mt-1">
            Access your authorized company, engineering, or supplier workspace.
          </p>

          {sessionExpired && (
            <div className="mt-4 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>Your previous session expired. Sign in again to resume securely.</span>
            </div>
          )}

          {!apiConfigured && (
            <div className="mt-4">
              <IntegrationNoticeBanner
                tone="warning"
                message="Authentication backend (POST /api/auth/login) is not yet connected. Configure VITE_API_BASE_URL to sign in with live accounts."
              />
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-5 space-y-4" noValidate>
            <FormField label="Work Email" required>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(''); }}
                className={inputClass}
                placeholder="Enter your registered email"
              />
            </FormField>
            <FormField label="Password" required>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                className={inputClass}
                placeholder="Enter your password"
              />
            </FormField>

            {error && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2" role="alert">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <Link to="/forgot-password" className="text-blue-700 hover:underline">Forgot password?</Link>
              <Link to="/activate-account" className="text-slate-600 hover:text-slate-900">Have an invite code?</Link>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? 'Authenticating...' : 'Sign In'}
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-600 text-center">
            New organization?{' '}
            <Link to="/register" className="font-medium text-blue-700 hover:underline">
              Create an account
            </Link>
          </div>
        </Panel>
      </div>

      <div className="lg:col-span-6 space-y-5 pt-2">
        <h2 className="font-display text-xl font-semibold text-slate-900">Strict Role-Based Access Control</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          CONSTRUXA enforces server-verified authentication and role isolation. Every user sees only the workspaces, projects, financial records, and approvals authorized for their assigned account.
        </p>
        <div className="space-y-3 text-sm text-slate-700 border-t border-slate-200 pt-5">
          <div>
            <div className="font-semibold text-slate-900">Company Team Accounts</div>
            <p className="text-xs text-slate-600 mt-0.5">CEO, Project Manager, Finance, Procurement, Site Manager, HR, Quantity Surveyor, Storekeeper, and field workers.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Independent Engineers</div>
            <p className="text-xs text-slate-600 mt-0.5">Standalone professional workspace isolated from internal company records.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Material Suppliers</div>
            <p className="text-xs text-slate-600 mt-0.5">Dedicated supplier portal for RFQs, quotations, purchase orders, and delivery updates.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterChoicePage: React.FC = () => {
  const [params] = useSearchParams();
  const initialType = params.get('type') || 'company';
  const [selected, setSelected] = useState<'company' | 'professional' | 'supplier' | 'invite'>(
    (['company', 'professional', 'supplier', 'invite'].includes(initialType) ? initialType : 'company') as 'company'
  );
  const navigate = useNavigate();
  const { apiConfigured } = useApp();

  const [profForm, setProfForm] = useState({ name: '', email: '', password: '', discipline: 'Structural Engineer', license: '', city: '' });
  const [supForm, setSupForm] = useState({ businessName: '', email: '', password: '', regNo: '', category: 'Structural Steel', location: '' });
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleProfessionalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    const res = await authService.registerProfessional(profForm);
    setSubmitting(false);
    setStatusMessage(
      res.ok
        ? { tone: 'success', text: 'Registration submitted. Check your email to verify your account before signing in.' }
        : { tone: 'error', text: res.message }
    );
  };

  const handleSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    const res = await authService.registerSupplier(supForm);
    setSubmitting(false);
    setStatusMessage(
      res.ok
        ? { tone: 'success', text: 'Supplier application submitted for verification review. No unverified badge is issued automatically.' }
        : { tone: 'error', text: res.message }
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">Create a CONSTRUXA Account</h1>
      <p className="text-sm text-slate-600 mt-2">Choose the account type that matches how you participate in construction projects.</p>

      {!apiConfigured && (
        <div className="mt-5">
          <IntegrationNoticeBanner
            tone="warning"
            message="Onboarding APIs are not yet connected. Forms validate inputs and preserve your entries, but account creation requires a live backend."
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
        {[
          { id: 'company', title: 'Construction Company', desc: '7-step organization onboarding & admin setup' },
          { id: 'professional', title: 'Private Engineer', desc: 'Independent engineer, architect, or QS' },
          { id: 'supplier', title: 'Material Supplier', desc: 'Catalogue, RFQs, orders & delivery tracking' },
          { id: 'invite', title: 'Accept Invitation', desc: 'Activate an employee invite token' },
        ].map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setSelected(opt.id as typeof selected);
              setStatusMessage(null);
            }}
            className={`p-4 rounded-lg border text-left transition-colors cursor-pointer ${
              selected === opt.id ? 'bg-blue-50 border-blue-700' : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">{opt.title}</div>
            <div className="text-xs text-slate-600 mt-1">{opt.desc}</div>
          </button>
        ))}
      </div>

      <Panel className="mt-6 p-6 sm:p-8">
        {statusMessage && (
          <div
            className={`mb-5 p-3.5 rounded-md border text-xs flex items-start gap-2 ${
              statusMessage.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
            role="alert"
          >
            {statusMessage.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {selected === 'company' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">Guided 7-Step Company Onboarding</h2>
              <p className="text-sm text-slate-600 mt-1 max-w-xl">
                Register your company profile, configure departments and roles, optionally invite staff, set currency preferences, and prepare your initial project structure.
              </p>
            </div>
            <Button size="lg" onClick={() => navigate('/app/company-onboarding')}>
              Start Onboarding <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        )}

        {selected === 'professional' && (
          <form onSubmit={handleProfessionalSubmit} className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">Individual Professional Registration</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Full Name" required>
                <input required value={profForm.name} onChange={(e) => setProfForm({ ...profForm, name: e.target.value })} className={inputClass} placeholder="Your full name" />
              </FormField>
              <FormField label="Email" required>
                <input required type="email" value={profForm.email} onChange={(e) => setProfForm({ ...profForm, email: e.target.value })} className={inputClass} placeholder="you@domain.com" />
              </FormField>
              <FormField label="Password" required>
                <input required type="password" minLength={8} value={profForm.password} onChange={(e) => setProfForm({ ...profForm, password: e.target.value })} className={inputClass} placeholder="Minimum 8 characters" />
              </FormField>
              <FormField label="Discipline" required>
                <select value={profForm.discipline} onChange={(e) => setProfForm({ ...profForm, discipline: e.target.value })} className={inputClass}>
                  <option>Civil Engineer</option>
                  <option>Structural Engineer</option>
                  <option>Architect</option>
                  <option>Quantity Surveyor</option>
                  <option>Construction Consultant</option>
                  <option>Independent Contractor</option>
                </select>
              </FormField>
              <FormField label="Practice / Registration No.">
                <input value={profForm.license} onChange={(e) => setProfForm({ ...profForm, license: e.target.value })} className={inputClass} placeholder="Optional credential ID" />
              </FormField>
              <FormField label="City / Country">
                <input value={profForm.city} onChange={(e) => setProfForm({ ...profForm, city: e.target.value })} className={inputClass} placeholder="Operating location" />
              </FormField>
            </div>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Professional Registration'}
            </Button>
          </form>
        )}

        {selected === 'supplier' && (
          <form onSubmit={handleSupplierSubmit} className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">Supplier Registration</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Business Name" required>
                <input required value={supForm.businessName} onChange={(e) => setSupForm({ ...supForm, businessName: e.target.value })} className={inputClass} placeholder="Registered company name" />
              </FormField>
              <FormField label="Business Email" required>
                <input required type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className={inputClass} placeholder="sales@supplier.com" />
              </FormField>
              <FormField label="Account Password" required>
                <input required type="password" minLength={8} value={supForm.password} onChange={(e) => setSupForm({ ...supForm, password: e.target.value })} className={inputClass} placeholder="Minimum 8 characters" />
              </FormField>
              <FormField label="Registration Number">
                <input value={supForm.regNo} onChange={(e) => setSupForm({ ...supForm, regNo: e.target.value })} className={inputClass} placeholder="Official business registration" />
              </FormField>
              <FormField label="Primary Category">
                <select value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} className={inputClass}>
                  <option>Structural Steel</option>
                  <option>Cement & Concrete</option>
                  <option>MEP & Piping</option>
                  <option>Aggregates</option>
                  <option>Roofing & Envelope</option>
                </select>
              </FormField>
              <FormField label="Location">
                <input value={supForm.location} onChange={(e) => setSupForm({ ...supForm, location: e.target.value })} className={inputClass} placeholder="City, Country" />
              </FormField>
            </div>
            <p className="text-xs text-slate-500">Verification status is determined exclusively by compliance review once backend services are connected.</p>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Supplier Application'}
            </Button>
          </form>
        )}

        {selected === 'invite' && (
          <div className="space-y-3 max-w-md">
            <h2 className="font-display text-lg font-semibold text-slate-900">Accept Employee Invitation</h2>
            <p className="text-sm text-slate-600">
              Use the activation screen to enter your invitation token and set your password securely.
            </p>
            <Link to="/activate-account">
              <Button>
                Open Account Activation <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        )}
      </Panel>
    </div>
  );
};

export const ActivateAccountPage: React.FC = () => {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setStatus({ tone: 'error', text: 'Password must be at least 8 characters long.' });
      return;
    }
    if (password !== confirm) {
      setStatus({ tone: 'error', text: 'Passwords do not match.' });
      return;
    }
    setSubmitting(true);
    setStatus(null);
    const res = await authService.activateAccount(token.trim(), password, name.trim() || undefined);
    setSubmitting(false);
    setStatus(
      res.ok
        ? { tone: 'success', text: 'Account activated. You may now sign in with your credentials.' }
        : { tone: 'error', text: res.message }
    );
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <Panel className="p-8">
        <KeyRound className="w-6 h-6 text-slate-700 mb-3" />
        <h1 className="font-display text-2xl font-semibold text-slate-900">Activate Invited Account</h1>
        <p className="text-sm text-slate-600 mt-1">Enter your organization invitation token and choose a secure password.</p>
        {status && (
          <div className={`mt-4 p-3 rounded-md border text-xs ${status.tone === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`} role="alert">
            {status.text}
          </div>
        )}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <FormField label="Invitation Token" required>
            <input required value={token} onChange={(e) => setToken(e.target.value)} className={inputClass} placeholder="Paste invitation token" />
          </FormField>
          <FormField label="Full Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Confirm your name" />
          </FormField>
          <FormField label="New Password" required>
            <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </FormField>
          <FormField label="Confirm Password" required>
            <input required type="password" minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
          </FormField>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Activating...' : 'Activate Account'}
          </Button>
          <Link to="/login" className="block text-center text-xs text-slate-600 hover:text-slate-900">Return to Sign In</Link>
        </form>
      </Panel>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setStatus(null);
    const res = await authService.forgotPassword(email.trim());
    setSubmitting(false);
    setStatus(
      res.ok
        ? { tone: 'success', text: 'If an account exists for that email, password reset instructions have been sent.' }
        : { tone: 'error', text: res.message }
    );
  };

  return (
    <div className="max-w-md mx-auto px-4 py-20">
      <Panel className="p-8">
        <Lock className="w-6 h-6 text-slate-700 mb-3" />
        <h1 className="font-display text-2xl font-semibold text-slate-900">Reset password</h1>
        <p className="text-sm text-slate-600 mt-1">Enter your registered email address to request recovery instructions.</p>
        {status && (
          <div className={`mt-4 p-3 rounded-md border text-xs flex items-start gap-2 ${status.tone === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`} role="alert">
            <Mail className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{status.text}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <FormField label="Email Address" required>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="you@domain.com" />
          </FormField>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Sending...' : 'Request Reset Link'}
          </Button>
          <Link to="/login" className="block text-center text-xs text-slate-600 hover:text-slate-900">Return to Sign In</Link>
        </form>
      </Panel>
    </div>
  );
};
