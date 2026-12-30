import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizes = {
    sm: 'text-xs px-3 py-1.5 min-h-[32px]',
    md: 'text-sm px-4 py-2 min-h-[38px]',
    lg: 'text-sm px-6 py-2.5 min-h-[44px]',
  };
  const variants = {
    primary: 'bg-blue-700 text-white hover:bg-blue-800',
    secondary: 'bg-slate-900 text-white hover:bg-slate-800',
    outline: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 hover:border-slate-400',
    ghost: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
    danger: 'bg-red-700 text-white hover:bg-red-800',
  };
  return <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 mb-6">
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {subtitle && <p className="text-sm text-slate-600 mt-1 max-w-3xl">{subtitle}</p>}
    </div>
    {action && <div className="flex items-center gap-2.5 flex-wrap">{action}</div>}
  </div>
);

export const Panel: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`bg-white border border-slate-200 rounded-lg ${className}`}>{children}</div>
);

export const MetricTile: React.FC<{
  label: string;
  value: string;
  note?: string;
  tone?: 'default' | 'positive' | 'warning' | 'critical';
}> = ({ label, value, note, tone = 'default' }) => {
  const toneClass = {
    default: 'text-slate-900',
    positive: 'text-emerald-700',
    warning: 'text-amber-700',
    critical: 'text-red-700',
  }[tone];

  return (
    <div className="py-4 px-5 bg-white border border-slate-200 rounded-lg">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`font-display text-2xl font-semibold tracking-tight tabular-nums mt-1.5 ${toneClass}`}>{value}</div>
      {note && <div className="text-xs text-slate-500 mt-1">{note}</div>}
    </div>
  );
};

/**
 * Unboxed semantic status text (NO pill boxes / bordered chips).
 * Always pairs semantic color with explicit text label for accessibility.
 */
export const StatusText: React.FC<{
  status: string;
  className?: string;
}> = ({ status, className = '' }) => {
  const norm = status.toLowerCase();
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  let color = 'text-slate-700';
  if (
    ['completed', 'approved', 'paid', 'active', 'in_stock', 'passed', 'verified_by_engineer', 'exact', 'delivered', 'awarded', 'received'].includes(norm)
  ) {
    color = 'text-emerald-700';
  } else if (
    ['pending', 'pending_review', 'pending_approval', 'submitted', 'at_risk', 'moderate', 'changes_requested', 'limited', 'partially_paid', 'in_transit', 'attention_needed', 'ai_draft_needs_review', 'partial_diff', 'documents_submitted', 'po_pending_approval', 'on_leave', 'pending_backend_billing', 'trial_demo'].includes(norm)
  ) {
    color = 'text-amber-700';
  } else if (['delayed', 'rejected', 'overdue', 'critical', 'high', 'cancelled', 'suspended', 'backorder'].includes(norm)) {
    color = 'text-red-700';
  } else if (['in_progress', 'under_review', 'rfq_sent', 'quotes_received', 'dispatched', 'sent', 'manager_approved', 'equivalent', 'shortlisted'].includes(norm)) {
    color = 'text-blue-700';
  }

  return <span className={`text-xs font-semibold whitespace-nowrap ${color} ${className}`}>{label}</span>;
};

export const ProgressBar: React.FC<{
  value: number;
  planned?: number;
  tone?: 'brand' | 'positive' | 'warning' | 'critical';
  className?: string;
}> = ({ value, planned, tone = 'brand', className = '' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const fill = {
    brand: 'bg-blue-700',
    positive: 'bg-emerald-700',
    warning: 'bg-amber-600',
    critical: 'bg-red-700',
  }[tone];

  return (
    <div className={`relative w-full h-2 bg-slate-100 rounded-sm overflow-hidden ${className}`}>
      <div className={`h-full ${fill} transition-transform duration-200 origin-left`} style={{ width: `${clamped}%` }} />
      {planned !== undefined && (
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
          style={{ left: `${Math.max(0, Math.min(100, planned))}%` }}
          title={`Planned: ${planned}%`}
        />
      )}
    </div>
  );
};

export const FilterTabs: React.FC<{
  tabs: { id: string; label: string; count?: number }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, active, onChange, className = '' }) => (
  <div className={`inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full ${className}`} role="tablist">
    {tabs.map((tab) => {
      const isActive = tab.id === active;
      return (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={isActive}
          onClick={() => onChange(tab.id)}
          className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isActive ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className={`ml-1.5 font-mono tabular-nums ${isActive ? 'text-blue-700' : 'text-slate-400'}`}>
              {tab.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const WorkflowStepper: React.FC<{
  steps: { id: string; label: string }[];
  currentIndex: number;
  onStepClick?: (index: number) => void;
}> = ({ steps, currentIndex, onStepClick }) => (
  <div className="flex items-center gap-2 overflow-x-auto pb-2" aria-label="Workflow progress">
    {steps.map((step, idx) => {
      const done = idx < currentIndex;
      const active = idx === currentIndex;
      return (
        <React.Fragment key={step.id}>
          <button
            type="button"
            disabled={!onStepClick}
            onClick={() => onStepClick?.(idx)}
            className={`flex items-center gap-2 shrink-0 text-left transition-colors ${
              onStepClick ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-md text-xs font-mono font-medium flex items-center justify-center shrink-0 ${
                done
                  ? 'bg-emerald-700 text-white'
                  : active
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {idx + 1}
            </span>
            <span
              className={`text-xs whitespace-nowrap ${
                active ? 'font-semibold text-slate-900' : done ? 'font-medium text-emerald-700' : 'text-slate-500'
              }`}
            >
              {step.label}
            </span>
          </button>
          {idx < steps.length - 1 && <div className={`h-px w-6 shrink-0 ${done ? 'bg-emerald-600' : 'bg-slate-300'}`} />}
        </React.Fragment>
      );
    })}
  </div>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="py-12 px-6 text-center bg-white border border-slate-200 rounded-lg">
    <div className="w-10 h-10 mx-auto mb-3 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center">
      {icon}
    </div>
    <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
    <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'md', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const maxW = { md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]" role="dialog" aria-modal="true">
      <div className={`w-full ${maxW} bg-white border border-slate-200 rounded-lg shadow-xl max-h-[90vh] flex flex-col animate-fade-in`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: 'md' | 'lg';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, width = 'md', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const w = width === 'lg' ? 'max-w-xl' : 'max-w-md';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" role="dialog" aria-modal="true">
      <div className={`w-full ${w} h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col`}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Close panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

export const FormField: React.FC<{
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}> = ({ label, error, hint, required, children }) => (
  <label className="block">
    <span className="block text-xs font-medium text-slate-700 mb-1">
      {label} {required && <span className="text-red-700">*</span>}
    </span>
    {children}
    {hint && !error && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    {error && <span className="block text-xs text-red-700 mt-1">{error}</span>}
  </label>
);

export const inputClass =
  'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700';

export const IntegrationNoticeBanner: React.FC<{ message?: string; tone?: 'info' | 'warning' }> = ({
  message,
  tone = 'info',
}) => (
  <div
    className={`mb-5 px-4 py-2.5 rounded-md flex items-start sm:items-center gap-2.5 text-xs border ${
      tone === 'warning'
        ? 'bg-amber-50 border-amber-200 text-amber-900'
        : 'bg-slate-100 border-slate-200 text-slate-700'
    }`}
  >
    {tone === 'warning' ? (
      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
    ) : (
      <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
    )}
    <span>
      {message ||
        'Backend API connection required for authoritative persistence. Empty records reflect an unpopulated or disconnected backend.'}
    </span>
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading records...' }) => (
  <div className="py-12 px-6 text-center bg-white border border-slate-200 rounded-lg" role="status" aria-live="polite">
    <div className="w-6 h-6 mx-auto mb-3 border-2 border-slate-300 border-t-blue-700 rounded-full animate-spin" />
    <p className="text-sm text-slate-600">{label}</p>
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load records', message, onRetry }) => (
  <div className="py-10 px-6 text-center bg-white border border-red-200 rounded-lg" role="alert">
    <div className="w-10 h-10 mx-auto mb-3 rounded-md bg-red-50 text-red-700 flex items-center justify-center">
      <AlertCircle className="w-5 h-5" />
    </div>
    <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
    <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">{message}</p>
    {onRetry && (
      <div className="mt-4">
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry Request
        </Button>
      </div>
    )}
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}) => (
  <Modal open={open} onClose={onCancel} title={title} size="md">
    <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
    <div className="mt-6 flex items-center justify-end gap-2.5">
      <Button variant="outline" onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);

export const ToastStack: React.FC<{
  toasts: { id: string; title: string; description?: string; tone: 'success' | 'info' | 'warning' | 'error' }[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'warning'
            ? AlertTriangle
            : t.tone === 'error'
            ? AlertCircle
            : Info;
        const iconColor =
          t.tone === 'success'
            ? 'text-emerald-700'
            : t.tone === 'warning'
            ? 'text-amber-700'
            : t.tone === 'error'
            ? 'text-red-700'
            : 'text-blue-700';
        return (
          <div
            key={t.id}
            className="pointer-events-auto bg-white border border-slate-200 shadow-lg rounded-md px-4 py-3 flex items-start gap-3 animate-fade-in"
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-slate-900">{t.title}</div>
              {t.description && <div className="text-xs text-slate-600 mt-0.5">{t.description}</div>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
