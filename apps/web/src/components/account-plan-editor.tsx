'use client';
import { useEffect, useRef, useState } from 'react';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Badge, Drawer, Field, Form, Input, Select } from './ui';
import { formatDateTime } from '@/lib/display';
import type { AccountPlan } from '@/lib/foundation-client';

type BillingPlanOption = {
  id: string;
  name: string;
  unitLimit: number | null;
  priceMonthly: number | null;
  priceYearly: number | null;
  currency: string;
  isActive: boolean;
  isContactOnly: boolean;
};

export function AccountPlanEditor({
  account,
  onClose,
  onUpdated,
}: {
  account: { id: string; name: string };
  onClose: () => void;
  onUpdated?: () => void;
}) {
  const [current, setCurrent] = useState<AccountPlan | null>(null);
  const [plans, setPlans] = useState<BillingPlanOption[]>([]);
  const [mode, setMode] = useState<'assign' | 'renew'>('renew');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const assignReq = useRef({ input: '', key: '' });
  const renewReq = useRef({ input: '', key: '' });

  useEffect(() => {
    let live = true;
    Promise.all([
      foundationClient.request<AccountPlan>('/platform/accounts/' + account.id + '/subscription'),
      foundationClient.request<{ plans: BillingPlanOption[] }>('/platform/billing/plans'),
    ])
      .then(([sub, catalog]) => {
        if (live) {
          setCurrent(sub);
          setPlans(catalog.plans.filter((p) => p.isActive || p.id === sub.planId));
        }
      })
      .catch((e) => {
        if (live) setError((e as Error).message);
      });
    return () => {
      live = false;
    };
  }, [account.id]);

  return (
    <Drawer
      title={'Subscription: ' + account.name}
      description="Manage plan assignment, active-room overrides, or record a manual payment reference to activate/renew."
      onClose={onClose}
    >
      <div className="account-plan-editor">
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert>{notice}</Alert>}
        {current && (
          <>
            <p>
              <strong>{current.planName}</strong> · <Badge>{current.status ?? current.state}</Badge>
              {current.usage !== undefined && (
                <>
                  {' '}
                  · {current.usage} / {current.effectiveLimit === null ? 'Unlimited' : current.effectiveLimit} active rooms
                </>
              )}
              {current.unitLimitOverride != null && <> (override: {current.unitLimitOverride})</>}
              {current.endsAt && <> · ends {formatDateTime(current.endsAt)}</>}
            </p>
            {current.priceAtSignup != null && (
              <p className="muted">
                Saved price: {current.currency ?? 'UGX'} {Number(current.priceAtSignup).toLocaleString('en')} (
                {current.billingInterval ?? 'monthly'})
              </p>
            )}

            <div className="inline-actions" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={'button ' + (mode === 'renew' ? 'primary' : 'secondary')}
                onClick={() => {
                  setMode('renew');
                  setError('');
                  setNotice('');
                }}
              >
                Record payment &amp; renew
              </button>
              <button
                type="button"
                className={'button ' + (mode === 'assign' ? 'primary' : 'secondary')}
                onClick={() => {
                  setMode('assign');
                  setError('');
                  setNotice('');
                }}
              >
                Assign plan / override
              </button>
            </div>

            {mode === 'renew' ? (
              <Form
                onCancel={onClose}
                submit="Record payment & activate/renew"
                onSubmit={async (data) => {
                  setError('');
                  setNotice('');
                  const rawOverride = String(data.get('unitLimitOverride') ?? '').trim();
                  const rawAmount = String(data.get('amount') ?? '').trim();
                  const payload: Record<string, unknown> = {
                    version: current.version,
                    planId: String(data.get('planId')),
                    billingInterval: String(data.get('billingInterval')),
                    paymentReference: String(data.get('paymentReference')).trim(),
                    reason: String(data.get('reason') ?? '').trim() || undefined,
                  };
                  if (rawOverride !== '') payload.unitLimitOverride = Number(rawOverride);
                  if (rawAmount !== '') payload.amount = Number(rawAmount);
                  const body = JSON.stringify(payload);
                  if (renewReq.current.input !== body) renewReq.current = { input: body, key: crypto.randomUUID() };
                  const next = await foundationClient.request<AccountPlan>(
                    '/platform/accounts/' + account.id + '/subscription/renew',
                    { method: 'POST', headers: { 'Idempotency-Key': renewReq.current.key }, body },
                  );
                  renewReq.current = { input: '', key: '' };
                  setCurrent(next);
                  setNotice('Payment reference recorded and subscription activated/renewed.');
                  onUpdated?.();
                }}
              >
                <Field label="Plan">
                  <Select name="planId" defaultValue={current.planId ?? plans[0]?.id ?? ''}>
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} ({plan.unitLimit === null ? 'Unlimited' : `Up to ${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Billing interval">
                  <Select name="billingInterval" defaultValue={current.billingInterval ?? 'monthly'}>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </Select>
                </Field>
                <Field label="Payment reference" hint="Bank slip, mobile money ref, or receipt ID (must be unique per account).">
                  <Input name="paymentReference" required minLength={2} maxLength={160} placeholder="e.g. MOMO-2026-00412" />
                </Field>
                <Field label="Amount (optional — uses plan price if blank)" hint="Required for contact-only plans.">
                  <Input name="amount" type="number" min={0} step="1" />
                </Field>
                <Field label="Room limit override (optional)" hint="Leave blank to keep/use plan limit.">
                  <Input
                    name="unitLimitOverride"
                    type="number"
                    min={1}
                    defaultValue={current.unitLimitOverride ?? ''}
                  />
                </Field>
                <Field label="Reason / note">
                  <Input name="reason" minLength={3} maxLength={500} placeholder="Verified manual payment" />
                </Field>
              </Form>
            ) : (
              <Form
                onCancel={onClose}
                submit="Save plan assignment"
                onSubmit={async (data) => {
                  setError('');
                  setNotice('');
                  const rawOverride = String(data.get('unitLimitOverride') ?? '').trim();
                  const clearOverride = data.get('clearOverride') === 'on';
                  const payload: Record<string, unknown> = {
                    version: current.version,
                    planId: String(data.get('planId')),
                    months: Number(data.get('months')),
                    reason: String(data.get('reason')),
                  };
                  if (clearOverride) payload.unitLimitOverride = null;
                  else if (rawOverride !== '') payload.unitLimitOverride = Number(rawOverride);
                  const body = JSON.stringify(payload);
                  if (assignReq.current.input !== body) assignReq.current = { input: body, key: crypto.randomUUID() };
                  const next = await foundationClient.request<AccountPlan>(
                    '/platform/accounts/' + account.id + '/subscription',
                    { method: 'POST', headers: { 'Idempotency-Key': assignReq.current.key }, body },
                  );
                  assignReq.current = { input: '', key: '' };
                  setCurrent(next);
                  setNotice('Plan assignment updated. Period end date was preserved.');
                  onUpdated?.();
                }}
              >
                <Field label="Plan">
                  <Select name="planId" defaultValue={current.planId ?? plans[0]?.id ?? ''}>
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} ({plan.unitLimit === null ? 'Unlimited' : `Up to ${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Billing interval">
                  <Select name="months" defaultValue={current.billingInterval === 'yearly' ? '12' : '1'}>
                    <option value="1">Monthly</option>
                    <option value="12">Yearly</option>
                  </Select>
                </Field>
                <Field label="Room limit override (optional)" hint="Overrides plan room limit for this account.">
                  <Input
                    name="unitLimitOverride"
                    type="number"
                    min={1}
                    defaultValue={current.unitLimitOverride ?? ''}
                  />
                </Field>
                {current.unitLimitOverride != null && (
                  <label className="confirm">
                    <input type="checkbox" name="clearOverride" /> Remove room limit override (revert to plan limit)
                  </label>
                )}
                <Field label="Reason">
                  <Input name="reason" required minLength={3} maxLength={500} />
                </Field>
              </Form>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
