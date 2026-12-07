'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  Check,
  CheckCircle2,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { foundationClient } from '@/lib/foundation-client';
import { formatDateTime } from '@/lib/display';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Input, PageHeading, Select } from './ui';
import { AccountPlanEditor } from './account-plan-editor';

type BillingPlan = {
  id: string;
  name: string;
  description: string;
  unitLimit: number | null;
  priceMonthly: number | null;
  priceYearly: number | null;
  currency: string;
  isActive: boolean;
  isFeatured: boolean;
  isContactOnly: boolean;
  sortOrder: number;
  subscriberCount: number;
};

type BillingSettings = {
  upgradeWarningThresholdPercent: number;
  trialDays: number;
  pastDueGraceDays: number;
};

type SubscriptionRow = {
  accountId: string;
  accountName: string;
  accountState: string;
  planId: string | null;
  planName: string;
  status: string | null;
  usage: number;
  effectiveLimit: number | null;
  unitLimitOverride: number | null;
  billingInterval: string | null;
  priceAtSignup: number | null;
  currency: string | null;
  endsAt: string | null;
  isTestBackfill: boolean;
  version: number;
  readOnly: boolean;
  nearLimit: boolean;
  lastPaymentReference: string | null;
};

type AuditRow = {
  id: number;
  actor: 'manual' | 'migration' | 'system' | 'landlord';
  actorEmail: string | null;
  actorName: string | null;
  entity: string;
  entityId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  requestId: string;
  createdAt: string;
  denialCount: number | null;
  hourUtc: string | null;
};

const INCLUDED_FEATURES = [
  'Building and room management',
  'Tenant and lease management',
  'Rent billing and collection',
  'Deposits and expenses',
  'Financial reporting',
  'Multiple owners and access control',
];

function yearlyMonthsFree(monthly: number | null, yearly: number | null): string | null {
  if (monthly == null || yearly == null || monthly <= 0) return null;
  const saved = Math.round(12 - yearly / monthly);
  return saved >= 1 ? `${saved} ${saved === 1 ? 'month' : 'months'} free` : null;
}

function yearlyWarning(plan: { isContactOnly: boolean; priceMonthly: number | null; priceYearly: number | null }) {
  if (plan.isContactOnly || plan.priceMonthly == null || plan.priceYearly == null || plan.priceMonthly <= 0) return null;
  const expected = plan.priceMonthly * 10;
  if (Math.abs(plan.priceYearly - expected) / expected > 0.01) {
    return `Yearly price (${plan.priceYearly.toLocaleString('en')}) differs materially from 10x monthly (${expected.toLocaleString('en')}).`;
  }
  return null;
}

const emptyNewPlan = {
  id: '',
  name: '',
  description: '',
  unitLimit: '50',
  unlimited: false,
  priceMonthly: '120000',
  priceYearly: '1200000',
  currency: 'UGX',
  isActive: true,
  isFeatured: false,
  isContactOnly: false,
};

export function PlatformBilling() {
  const [subTab, setSubTab] = useState<'plans' | 'subscriptions' | 'preview' | 'settings' | 'audit'>('plans');
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [settings, setSettings] = useState<BillingSettings | null>(null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditActor, setAuditActor] = useState<string>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Modals / Drawers
  const [creating, setCreating] = useState(false);
  const [newPlan, setNewPlan] = useState(emptyNewPlan);
  const [editing, setEditing] = useState<BillingPlan | null>(null);
  const [lowerConfirm, setLowerConfirm] = useState<{
    planId: string;
    affectedCount: number;
    affectedAccounts: { accountId: string; accountName: string; activeUnits: number }[];
  } | null>(null);
  const [selectedSubAccount, setSelectedSubAccount] = useState<{ id: string; name: string } | null>(null);

  const loadPlans = useCallback(async () => {
    const res = await foundationClient.request<{ plans: BillingPlan[] }>('/platform/billing/plans');
    setPlans(res.plans);
  }, []);

  const loadSettings = useCallback(async () => {
    const res = await foundationClient.request<BillingSettings>('/platform/billing/settings');
    setSettings(res);
  }, []);

  const loadSubscriptions = useCallback(async () => {
    const res = await foundationClient.request<{ items: SubscriptionRow[] }>('/platform/billing/subscriptions');
    setSubscriptions(res.items);
  }, []);

  const loadAudit = useCallback(async (actorFilter: string) => {
    const qs = actorFilter ? `?actor=${encodeURIComponent(actorFilter)}` : '';
    const res = await foundationClient.request<{ items: AuditRow[] }>('/platform/billing/audit' + qs);
    setAuditRows(res.items);
  }, []);

  useEffect(() => {
    setError('');
    if (subTab === 'plans' || subTab === 'preview') void loadPlans().catch((e) => setError((e as Error).message));
    if (subTab === 'settings') void loadSettings().catch((e) => setError((e as Error).message));
    if (subTab === 'subscriptions') void loadSubscriptions().catch((e) => setError((e as Error).message));
    if (subTab === 'audit') void loadAudit(auditActor).catch((e) => setError((e as Error).message));
  }, [subTab, auditActor, loadPlans, loadSettings, loadSubscriptions, loadAudit]);

  async function movePlan(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= plans.length) return;
    const reordered = [...plans];
    const [item] = reordered.splice(index, 1);
    reordered.splice(target, 0, item);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await foundationClient.request<{ plans: BillingPlan[] }>('/platform/billing/plans/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: reordered.map((p) => p.id) }),
      });
      setPlans(res.plans);
      setNotice('Plan order updated.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(plan: BillingPlan) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await foundationClient.request<{ plans: BillingPlan[] }>(
        `/platform/billing/plans/${encodeURIComponent(plan.id)}`,
        { method: 'PATCH', body: JSON.stringify({ isActive: !plan.isActive }) },
      );
      setPlans(res.plans);
      setNotice(`Plan "${plan.name}" ${plan.isActive ? 'disabled' : 'enabled'}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function savePlanEdit(plan: BillingPlan, confirmLowerLimit = false) {
    setBusy(true);
    setError('');
    setNotice('');
    setWarnings([]);
    const payload = {
      name: plan.name,
      description: plan.description,
      unitLimit: plan.unitLimit,
      priceMonthly: plan.isContactOnly ? null : plan.priceMonthly,
      priceYearly: plan.isContactOnly ? null : plan.priceYearly,
      currency: plan.currency,
      isActive: plan.isActive,
      isFeatured: plan.isFeatured,
      isContactOnly: plan.isContactOnly,
      ...(confirmLowerLimit ? { confirmLowerLimit: true } : {}),
    };
    try {
      const original = plans.find((p) => p.id === plan.id);
      const lowering =
        !confirmLowerLimit &&
        plan.unitLimit !== null &&
        original &&
        (original.unitLimit === null || plan.unitLimit < original.unitLimit);
      if (lowering) {
        const affected = await foundationClient.request<{
          affectedCount: number;
          affectedAccounts: { accountId: string; accountName: string; activeUnits: number }[];
        }>(`/platform/billing/plans/${encodeURIComponent(plan.id)}/affected?unitLimit=${plan.unitLimit}`);
        if (affected.affectedCount > 0) {
          setLowerConfirm({
            planId: plan.id,
            affectedCount: affected.affectedCount,
            affectedAccounts: affected.affectedAccounts,
          });
          setBusy(false);
          return;
        }
      }
      const res = await foundationClient.request<{ plans: BillingPlan[]; warnings?: string[] }>(
        `/platform/billing/plans/${encodeURIComponent(plan.id)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
      );
      setPlans(res.plans);
      setEditing(null);
      setLowerConfirm(null);
      setWarnings(res.warnings ?? []);
      setNotice(`Plan "${plan.name}" updated.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createNewPlan() {
    setBusy(true);
    setError('');
    setNotice('');
    setWarnings([]);
    try {
      const payload = {
        id: newPlan.id.trim().toLowerCase(),
        name: newPlan.name.trim(),
        description: newPlan.description.trim(),
        unitLimit: newPlan.unlimited ? null : Number(newPlan.unitLimit),
        priceMonthly: newPlan.isContactOnly ? null : Number(newPlan.priceMonthly),
        priceYearly: newPlan.isContactOnly ? null : Number(newPlan.priceYearly),
        currency: newPlan.currency,
        isActive: newPlan.isActive,
        isFeatured: newPlan.isFeatured,
        isContactOnly: newPlan.isContactOnly,
      };
      const res = await foundationClient.request<{ plans: BillingPlan[]; warnings?: string[] }>(
        '/platform/billing/plans',
        { method: 'POST', body: JSON.stringify(payload) },
      );
      setPlans(res.plans);
      setCreating(false);
      setNewPlan(emptyNewPlan);
      setWarnings(res.warnings ?? []);
      setNotice(`Plan "${payload.name}" created.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePlan(plan: BillingPlan) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await foundationClient.request<{ plans: BillingPlan[] }>(
        `/platform/billing/plans/${encodeURIComponent(plan.id)}`,
        { method: 'DELETE' },
      );
      setPlans(res.plans);
      setNotice(`Plan "${plan.name}" deleted.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const activePlans = plans.filter((p) => p.isActive);
  const subStats = {
    total: subscriptions.length,
    activeOrTrial: subscriptions.filter((s) => s.status === 'active' || s.status === 'trial').length,
    nearLimit: subscriptions.filter((s) => s.nearLimit).length,
    pastDueOrCancelled: subscriptions.filter((s) => s.status === 'past_due' || s.status === 'cancelled').length,
  };

  return (
    <section aria-label="Platform billing administration">
      <div className="between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <PageHeading
          title={
            subTab === 'plans'
              ? 'Subscription Plans'
              : subTab === 'subscriptions'
                ? 'Landlord Subscriptions'
                : subTab === 'preview'
                  ? 'Live Pricing Card Preview'
                  : subTab === 'settings'
                    ? 'Billing Settings'
                    : 'Billing Audit Log'
          }
          description={
            subTab === 'plans'
              ? 'Create and manage the pricing tiers offered to landlords. Every plan includes all platform features.'
              : subTab === 'subscriptions'
                ? 'Manage individual landlord subscriptions, room overrides, and manual renewals across the platform.'
                : subTab === 'preview'
                  ? 'Review the pricing and details shown for active plans.'
                  : subTab === 'settings'
                    ? 'Configure upgrade warning thresholds, default trial length, and past-due grace period.'
                    : 'Immutable audit trail for manual admin edits, backfill events, and landlord capacity blocks.'
          }
        />
        {subTab === 'plans' && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setNewPlan(emptyNewPlan);
              setCreating(true);
              setError('');
            }}
          >
            <Plus size={15} /> New Plan
          </Button>
        )}
      </div>

      <div className="inline-actions" style={{ marginBottom: 18 }}>
        {(
          [
            ['plans', 'Plans'],
            ['subscriptions', 'Landlord Subscriptions'],
            ['preview', 'Card Preview'],
            ['settings', 'Settings'],
            ['audit', 'Audit Log'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={subTab === key ? 'primary' : 'secondary'}
            onClick={() => {
              setSubTab(key);
              setError('');
              setNotice('');
              setWarnings([]);
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      {warnings.map((w, i) => (
        <Alert key={i}>{w}</Alert>
      ))}

      {subTab === 'plans' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
            gap: 20,
            alignItems: 'stretch',
          }}
        >
          {plans.map((plan, idx) => (
            <article
              key={plan.id}
              style={{
                background: '#ffffff',
                border: plan.isFeatured ? '2px solid var(--teal)' : '1px solid #dfe7ea',
                borderRadius: 16,
                padding: 22,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
                position: 'relative',
                minWidth: 0,
                overflowWrap: 'anywhere',
                boxShadow: plan.isFeatured ? '0 8px 24px #087a6d14' : '0 1px 3px #102d3608',
              }}
            >
              <div>
                <div className="between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 18, color: '#102d36' }}>{plan.name}</h3>
                    {plan.isFeatured && <Badge tone="green">Most popular</Badge>}
                  </div>
                  <Badge tone={plan.isActive ? 'green' : 'neutral'}>{plan.isActive ? 'Active' : 'Disabled'}</Badge>
                </div>

                <div style={{ margin: '10px 0 4px' }}>
                  {plan.isContactOnly ? (
                    <span style={{ fontSize: 26, fontWeight: 700, color: '#102d36' }}>Custom</span>
                  ) : plan.priceMonthly !== null ? (
                    <>
                      <span style={{ fontSize: 26, fontWeight: 700, color: '#102d36' }}>
                        {plan.currency} {plan.priceMonthly.toLocaleString('en')}
                      </span>
                      <span style={{ fontSize: 13, color: '#5b727d' }}> / month</span>
                    </>
                  ) : (
                    <span style={{ fontSize: 18, fontWeight: 600, color: '#5b727d' }}>Price pending</span>
                  )}
                </div>
                <p className="muted" style={{ margin: '0 0 16px', fontSize: 13 }}>
                  {plan.description}
                </p>

                <dl style={{ margin: 0, display: 'grid', gap: 9, fontSize: 13.5 }}>
                  {[
                    [
                      'Annual price',
                      plan.isContactOnly
                        ? 'Contact sales'
                        : plan.priceYearly !== null
                          ? `${plan.currency} ${plan.priceYearly.toLocaleString('en')} / yr`
                          : 'Not set',
                    ],
                    ['Active room limit', plan.unitLimit === null ? 'Unlimited' : `${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`],
                    ['All features', 'Included'],
                    ['Currency', plan.currency],
                    ['Subscribers', String(plan.subscriberCount)],
                    ['Order', `#${idx + 1} (sort ${plan.sortOrder})`],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                        borderBottom: '1px solid #f1f5f7',
                        paddingBottom: 6,
                      }}
                    >
                      <dt style={{ color: '#5b727d', margin: 0 }}>{k}</dt>
                      <dd style={{ margin: 0, fontWeight: 600, color: '#102d36', textAlign: 'right' }}>{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="inline-actions" style={{ gap: 6, paddingTop: 6 }}>
                <Button
                  variant="secondary"
                  disabled={busy}
                  style={{ paddingInline: 10 }}
                  onClick={() => {
                    setEditing({ ...plan });
                    setLowerConfirm(null);
                    setError('');
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant={plan.isActive ? 'danger' : 'secondary'}
                  disabled={busy}
                  style={{ paddingInline: 10 }}
                  onClick={() => void toggleActive(plan)}
                >
                  {plan.isActive ? 'Disable' : 'Enable'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy || idx === 0}
                  aria-label={`Move ${plan.name} up`}
                  title="Move up"
                  style={{ width: 44, paddingInline: 0 }}
                  onClick={() => void movePlan(idx, -1)}
                >
                  <ArrowUp size={14} />
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy || idx === plans.length - 1}
                  aria-label={`Move ${plan.name} down`}
                  title="Move down"
                  style={{ width: 44, paddingInline: 0 }}
                  onClick={() => void movePlan(idx, 1)}
                >
                  <ArrowDown size={14} />
                </Button>
                {plan.subscriberCount === 0 && (
                  <Button
                    variant="danger"
                    disabled={busy}
                    aria-label={`Delete ${plan.name}`}
                    title="Delete unused plan"
                    style={{ width: 44, paddingInline: 0 }}
                    onClick={() => void deletePlan(plan)}
                  >
                    <Trash2 size={14} />
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {subTab === 'subscriptions' && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 16,
              marginBottom: 18,
            }}
          >
            {[
              { label: 'Total Subscriptions', value: subStats.total, icon: Briefcase, tint: '#eef2ff', color: '#4338ca' },
              { label: 'Active / Trial', value: subStats.activeOrTrial, icon: CheckCircle2, tint: '#e7f6f2', color: '#087a6d' },
              { label: 'Near Room Limit', value: subStats.nearLimit, icon: AlertTriangle, tint: '#fff7ed', color: '#c2410c' },
              { label: 'Past Due / Cancelled', value: subStats.pastDueOrCancelled, icon: XCircle, tint: '#fef2f2', color: '#b91c1c' },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  style={{
                    background: '#fff',
                    border: '1px solid #e2eaee',
                    borderRadius: 14,
                    padding: '18px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, color: '#5b727d', marginBottom: 6 }}>{kpi.label}</div>
                    <div style={{ fontSize: 28, fontWeight: 700, color: '#102d36', lineHeight: 1.1 }}>{kpi.value}</div>
                  </div>
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 999,
                      background: kpi.tint,
                      color: kpi.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                </div>
              );
            })}
          </div>

          <Card
            title="Landlord subscriptions"
            action={
              <Button variant="secondary" disabled={busy} onClick={() => void loadSubscriptions()}>
                Refresh
              </Button>
            }
          >
            <DataTable
              rows={subscriptions.map((s) => ({ ...s, id: s.accountId }))}
              columns={[
                {
                  label: 'Landlord Account',
                  render: (s) => (
                    <span>
                      <strong>{s.accountName}</strong>
                      {s.isTestBackfill && <small>Test backfill</small>}
                    </span>
                  ),
                },
                {
                  label: 'Plan',
                  render: (s) => <strong>{s.planName}</strong>,
                },
                {
                  label: 'Status',
                  render: (s) => (
                    <Badge tone={s.readOnly || s.status === 'past_due' ? 'red' : 'green'}>
                      {s.status ?? 'unassigned'}
                    </Badge>
                  ),
                },
                {
                  label: 'Rooms Used',
                  render: (s) => (
                    <span>
                      {s.usage} / {s.effectiveLimit === null ? 'Unlimited' : s.effectiveLimit}
                      {s.unitLimitOverride != null && <small> (override)</small>}
                    </span>
                  ),
                },
                {
                  label: 'Saved Price',
                  render: (s) =>
                    s.priceAtSignup != null
                      ? `${s.currency ?? 'UGX'} ${s.priceAtSignup.toLocaleString('en')} (${s.billingInterval ?? 'monthly'})`
                      : '—',
                },
                {
                  label: 'Renewal / End',
                  render: (s) => (s.endsAt ? formatDateTime(s.endsAt) : '—'),
                },
                {
                  label: 'Action',
                  render: (s) => (
                    <Button
                      variant="secondary"
                      onClick={() => setSelectedSubAccount({ id: s.accountId, name: s.accountName })}
                    >
                      Manage / Renew
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      {subTab === 'preview' && (
        <Card title="Public pricing card preview">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 16,
            }}
          >
            {activePlans.map((plan) => {
              const dark = plan.isContactOnly;
              const monthsFree = yearlyMonthsFree(plan.priceMonthly, plan.priceYearly);
              return (
                <div
                  key={plan.id}
                  style={{
                    border: plan.isFeatured ? '2px solid var(--teal)' : '1px solid var(--line)',
                    borderRadius: 14,
                    padding: 20,
                    background: dark ? '#102d36' : '#ffffff',
                    color: dark ? '#f3f7f8' : 'var(--ink)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="between">
                    <strong>{plan.name}</strong>
                    {plan.isFeatured && <Badge tone="green">Most popular</Badge>}
                  </div>
                  <p style={{ margin: 0, fontSize: 13, opacity: 0.85 }}>{plan.description}</p>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: 12,
                        fontWeight: 600,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: dark ? 'rgba(255,255,255,0.14)' : '#eef6f3',
                        color: dark ? '#e6f4f1' : '#294a40',
                      }}
                    >
                      {plan.unitLimit === null ? 'Unlimited rooms' : `Up to ${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`}
                    </span>
                  </div>
                  {dark ? (
                    <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>Custom pricing</div>
                  ) : plan.priceMonthly !== null ? (
                    <div>
                      <div style={{ fontSize: 22, fontWeight: 700 }}>
                        {plan.currency} {plan.priceMonthly.toLocaleString('en')}
                        <span style={{ fontSize: 13, fontWeight: 400 }}>/mo</span>
                      </div>
                      {plan.priceYearly !== null && (
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                          {plan.currency} {plan.priceYearly.toLocaleString('en')}/yr
                          {monthsFree ? ` · ${monthsFree}` : ''}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: 14, opacity: 0.8 }}>Pricing pending</div>
                  )}
                  <button type="button" className={'button ' + (dark ? 'secondary' : 'primary')} disabled>
                    {dark ? 'Contact sales' : 'Start 14-day trial'}
                  </button>
                  <hr
                    style={{
                      border: 0,
                      borderTop: `1px solid ${dark ? 'rgba(255,255,255,0.15)' : '#e4ece7'}`,
                      margin: '6px 0',
                    }}
                  />
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6, fontSize: 12.5 }}>
                    {INCLUDED_FEATURES.map((feat) => (
                      <li key={feat} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Check size={14} /> <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="muted" style={{ marginTop: 14, fontSize: 12.5 }}>
            All rooms count toward your limit, whether vacant or occupied. When you reach your limit, we&apos;ll prompt
            you to upgrade.
          </p>
        </Card>
      )}

      {subTab === 'settings' && settings && (
        <Card title="Threshold, trial & grace period">
          <p className="muted">
            Stored in <code>billing_settings</code> separately from expiry access mode. Trial length applies to new
            signups only.
          </p>
          <form
            className="form-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              setNotice('');
              try {
                const updated = await foundationClient.request<BillingSettings>('/platform/billing/settings', {
                  method: 'PATCH',
                  body: JSON.stringify(settings),
                });
                setSettings(updated);
                setNotice('Billing settings saved.');
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Upgrade warning threshold (%)" hint="Show usage warning at or above this percentage (e.g. 90 = 27/30).">
              <Input
                type="number"
                min={1}
                max={100}
                required
                value={settings.upgradeWarningThresholdPercent}
                onChange={(e) => setSettings({ ...settings, upgradeWarningThresholdPercent: Number(e.target.value) })}
              />
            </Field>
            <Field label="Default trial length (days)" hint="Applies to new signups only; never extends existing trials.">
              <Input
                type="number"
                min={1}
                max={365}
                required
                value={settings.trialDays}
                onChange={(e) => setSettings({ ...settings, trialDays: Number(e.target.value) })}
              />
            </Field>
            <Field label="Past-due grace period (days)" hint="Days after period end before workspace becomes read-only.">
              <Input
                type="number"
                min={0}
                max={365}
                required
                value={settings.pastDueGraceDays}
                onChange={(e) => setSettings({ ...settings, pastDueGraceDays: Number(e.target.value) })}
              />
            </Field>
            <div className="form-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save settings'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {subTab === 'audit' && (
        <Card
          title="Billing audit log"
          action={
            <div className="inline-actions">
              <Select value={auditActor} onChange={(e) => setAuditActor(e.target.value)} aria-label="Filter by actor">
                <option value="">All actors</option>
                <option value="manual">Manual (admin)</option>
                <option value="migration">Migration / backfill</option>
                <option value="system">System</option>
                <option value="landlord">Landlord (signup / capacity block)</option>
              </Select>
              <Button variant="secondary" disabled={busy} onClick={() => void loadAudit(auditActor)}>
                Refresh
              </Button>
            </div>
          }
        >
          <DataTable
            rows={auditRows.map((r) => ({ ...r, id: String(r.id) }))}
            columns={[
              { label: 'When', render: (r) => formatDateTime(r.createdAt) },
              {
                label: 'Actor',
                render: (r) => (
                  <span>
                    <Badge>{r.actor}</Badge>
                    {r.actorEmail && <small> {r.actorEmail}</small>}
                  </span>
                ),
              },
              {
                label: 'Entity',
                render: (r) => (
                  <span>
                    <strong>{r.entity}</strong>
                    <small> {r.entityId}</small>
                  </span>
                ),
              },
              {
                label: 'Field',
                render: (r) => (
                  <span>
                    {r.field}
                    {r.denialCount != null && <Badge tone="red"> {r.denialCount}x this hour</Badge>}
                  </span>
                ),
              },
              {
                label: 'Before → After',
                render: (r) => (
                  <small>
                    {r.oldValue !== null ? JSON.stringify(r.oldValue) : '—'} →{' '}
                    {r.newValue !== null ? JSON.stringify(r.newValue) : '—'}
                  </small>
                ),
              },
            ]}
          />
        </Card>
      )}

      {/* Create Plan Modal/Drawer */}
      {creating && (
        <Drawer
          title="Create subscription plan"
          description="Add a new room-based plan tier. Active plan limits must increase with sort order."
          onClose={() => setCreating(false)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Plan ID (slug)" hint="2-16 lowercase letters, digits, hyphens, or underscores.">
              <Input value={newPlan.id} onChange={(e) => setNewPlan({ ...newPlan, id: e.target.value })} placeholder="e.g. business" />
            </Field>
            <Field label="Plan name">
              <Input value={newPlan.name} onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })} placeholder="e.g. Business" />
            </Field>
            <Field label="One-line description">
              <Input value={newPlan.description} onChange={(e) => setNewPlan({ ...newPlan, description: e.target.value })} placeholder="For mid-size portfolios." />
            </Field>
            <label className="confirm">
              <input
                type="checkbox"
                checked={newPlan.unlimited}
                onChange={(e) => setNewPlan({ ...newPlan, unlimited: e.target.checked })}
              />{' '}
              Unlimited active rooms
            </label>
            {!newPlan.unlimited && (
              <Field label="Active room limit">
                <Input type="number" min={1} value={newPlan.unitLimit} onChange={(e) => setNewPlan({ ...newPlan, unitLimit: e.target.value })} />
              </Field>
            )}
            <label className="confirm">
              <input
                type="checkbox"
                checked={newPlan.isContactOnly}
                onChange={(e) => setNewPlan({ ...newPlan, isContactOnly: e.target.checked })}
              />{' '}
              Contact-only (Enterprise — no listed price)
            </label>
            {!newPlan.isContactOnly && (
              <>
                <Field label="Monthly price (UGX)">
                  <Input type="number" min={0} value={newPlan.priceMonthly} onChange={(e) => setNewPlan({ ...newPlan, priceMonthly: e.target.value })} />
                </Field>
                <Field label="Yearly price (UGX)" hint="Recommended: 10x monthly (2 months free).">
                  <Input type="number" min={0} value={newPlan.priceYearly} onChange={(e) => setNewPlan({ ...newPlan, priceYearly: e.target.value })} />
                </Field>
              </>
            )}
            <label className="confirm">
              <input
                type="checkbox"
                checked={newPlan.isFeatured}
                onChange={(e) => setNewPlan({ ...newPlan, isFeatured: e.target.checked })}
              />{' '}
              Featured (&ldquo;Most popular&rdquo;)
            </label>
            <label className="confirm">
              <input
                type="checkbox"
                checked={newPlan.isActive}
                onChange={(e) => setNewPlan({ ...newPlan, isActive: e.target.checked })}
              />{' '}
              Active immediately
            </label>
            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void createNewPlan()}>
                {busy ? 'Creating…' : 'Create plan'}
              </Button>
              <Button variant="secondary" onClick={() => setCreating(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Edit Plan Modal/Drawer */}
      {editing && (
        <Drawer
          title={`Edit plan: ${editing.name}`}
          description={`Plan ID: ${editing.id} · ${editing.subscriberCount} subscriber(s)`}
          onClose={() => {
            setEditing(null);
            setLowerConfirm(null);
          }}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            {yearlyWarning(editing) && <Alert>{yearlyWarning(editing)}</Alert>}
            {lowerConfirm && (
              <Alert tone="error">
                <strong>Confirm limit reduction:</strong> {lowerConfirm.affectedCount} subscribed account(s) currently
                exceed the new room limit (
                {lowerConfirm.affectedAccounts.map((a) => `${a.accountName}: ${a.activeUnits} ${a.activeUnits === 1 ? 'room' : 'rooms'}`).join(', ')}).
                <div className="inline-actions" style={{ marginTop: 8 }}>
                  <Button disabled={busy} onClick={() => void savePlanEdit(editing, true)}>
                    Confirm &amp; lower limit
                  </Button>
                  <Button variant="secondary" onClick={() => setLowerConfirm(null)}>
                    Cancel
                  </Button>
                </div>
              </Alert>
            )}
            <Field label="Plan name">
              <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Field>
            <Field label="Description">
              <Input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            </Field>
            <label className="confirm">
              <input
                type="checkbox"
                checked={editing.unitLimit === null}
                onChange={(e) => setEditing({ ...editing, unitLimit: e.target.checked ? null : 30 })}
              />{' '}
              Unlimited active rooms
            </label>
            {editing.unitLimit !== null && (
              <Field label="Active room limit">
                <Input
                  type="number"
                  min={1}
                  value={editing.unitLimit}
                  onChange={(e) => setEditing({ ...editing, unitLimit: Number(e.target.value) })}
                />
              </Field>
            )}
            <label className="confirm">
              <input
                type="checkbox"
                checked={editing.isContactOnly}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    isContactOnly: e.target.checked,
                    priceMonthly: e.target.checked ? null : (editing.priceMonthly ?? 0),
                    priceYearly: e.target.checked ? null : (editing.priceYearly ?? 0),
                  })
                }
              />{' '}
              Contact-only (no listed price)
            </label>
            {!editing.isContactOnly && (
              <>
                <Field label={`Monthly price (${editing.currency})`}>
                  <Input
                    type="number"
                    min={0}
                    value={editing.priceMonthly ?? ''}
                    onChange={(e) =>
                      setEditing({ ...editing, priceMonthly: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </Field>
                <Field label={`Yearly price (${editing.currency})`}>
                  <Input
                    type="number"
                    min={0}
                    value={editing.priceYearly ?? ''}
                    onChange={(e) =>
                      setEditing({ ...editing, priceYearly: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </Field>
              </>
            )}
            <label className="confirm">
              <input
                type="checkbox"
                checked={editing.isFeatured}
                onChange={(e) => setEditing({ ...editing, isFeatured: e.target.checked })}
              />{' '}
              Featured (&ldquo;Most popular&rdquo;)
            </label>
            <label className="confirm">
              <input
                type="checkbox"
                checked={editing.isActive}
                onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
              />{' '}
              Active
            </label>
            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void savePlanEdit(editing)}>
                {busy ? 'Saving…' : 'Save changes'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setEditing(null);
                  setLowerConfirm(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {selectedSubAccount && (
        <AccountPlanEditor
          account={selectedSubAccount}
          onClose={() => setSelectedSubAccount(null)}
          onUpdated={() => void loadSubscriptions()}
        />
      )}
    </section>
  );
}
