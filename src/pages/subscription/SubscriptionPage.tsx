import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button, FilterTabs, IntegrationNoticeBanner, MetricTile, Panel, SectionHeader, StatusText } from '../../components/ui/Primitives';

export const SubscriptionPage: React.FC = () => {
  const { subscription, isSubscriptionLoaded, hasPermission, requestSubscriptionChange } = useApp();
  const canManageSubscription = hasPermission('subscription.manage');
  const [cycle, setCycle] = useState<'monthly' | 'annual'>(subscription.billingCycle);

  const plans: { id: 'starter' | 'growth' | 'enterprise'; name: string; audience: string; limits: string; features: string[] }[] = [
    { id: 'starter', name: 'Starter / Individual', audience: 'Up to 5 seats · 5 projects', limits: '50 GB storage', features: ['Core project & task tracking', 'Material requests', 'Document repository'] },
    { id: 'growth', name: 'Growth Operations', audience: 'Up to 50 seats · 25 projects', limits: '250 GB storage', features: ['All role-based & multi-role dashboards', 'Full RFQ, PO & inventory lifecycle', 'Finance ledger & approvals', 'Custom role builder'] },
    { id: 'enterprise', name: 'Enterprise', audience: 'Unlimited seats & portfolios', limits: 'Custom storage', features: ['Dedicated backend & API policies', 'Multi-branch consolidation', 'Custom governance & audit logs'] },
  ];

  return (
    <div className="space-y-6">
      <IntegrationNoticeBanner message="Billing and payment gateway integration is pending (GET /api/billing/subscription · POST /api/billing/change-request). Plan changes never imply payment success without backend confirmation." />

      <SectionHeader
        title="Subscription & Billing"
        subtitle="Inspect current limits and submit plan change requests."
        action={
          <FilterTabs
            active={cycle}
            onChange={(v) => setCycle(v as 'monthly' | 'annual')}
            tabs={[
              { id: 'monthly', label: 'Monthly' },
              { id: 'annual', label: 'Annual' },
            ]}
          />
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label="Current Plan"
          value={isSubscriptionLoaded ? subscription.planName : '—'}
          note={isSubscriptionLoaded ? `Cycle: ${subscription.billingCycle}` : 'Awaiting billing API'}
        />
        <MetricTile
          label="Billing Status"
          value={isSubscriptionLoaded ? subscription.status.replace(/_/g, ' ') : 'Not connected'}
          tone="warning"
        />
        <MetricTile
          label="Seats Used"
          value={isSubscriptionLoaded ? `${subscription.seatsUsed} / ${subscription.seatsLimit}` : '—'}
        />
        <MetricTile
          label="Active Projects"
          value={isSubscriptionLoaded ? `${subscription.projectsUsed} / ${subscription.projectsLimit}` : '—'}
          note={isSubscriptionLoaded ? `${subscription.storageUsedGb} GB / ${subscription.storageLimitGb} GB used` : undefined}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((p) => {
          const isCurrent = isSubscriptionLoaded && p.id === subscription.planId;
          return (
            <Panel key={p.id} className={`p-6 flex flex-col ${isCurrent ? 'border-blue-700' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-slate-900">{p.name}</h2>
                {isCurrent && <StatusText status="active" />}
              </div>
              <p className="text-xs text-slate-500 mt-1">{p.audience} · {p.limits}</p>
              <div className="text-sm font-medium text-slate-900 mt-4 pb-3 border-b border-slate-100">
                Commercial rate confirmed via billing API ({cycle})
              </div>
              <ul className="mt-4 space-y-2 text-sm text-slate-700 flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="mt-6 w-full"
                variant={isCurrent ? 'outline' : 'primary'}
                disabled={!canManageSubscription || (isCurrent && cycle === subscription.billingCycle)}
                onClick={() => requestSubscriptionChange(p.id, p.name, cycle)}
              >
                {!canManageSubscription
                  ? 'Billing Permission Required'
                  : isCurrent && cycle === subscription.billingCycle
                  ? 'Current Plan'
                  : `Request ${p.name}`}
              </Button>
            </Panel>
          );
        })}
      </div>
    </div>
  );
};
