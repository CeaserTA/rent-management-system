'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  financeClient,
  paymentLeaseLabels,
  type PaymentContext,
  type PaymentInvoiceOutcome,
  type PaymentOptions,
} from '@/lib/finance-client';
import { dateInTimezone, formatDate, formatEnumLabel, formatMoney, isCompleteIsoDate, stripNumericTrailingZeros } from '@/lib/display';
import { paymentMethods, type PaymentMethod } from '@/lib/payment-methods';
import { Alert, Button, DateInput, Drawer, Field, Input, Select } from './ui';

export type PaymentTarget = { leaseId: string; invoiceId?: string };

export function usePaymentOptions(accountId: string, enabled: boolean) {
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setError('');
    void financeClient.recordOptions(accountId).then((value) => {
      if (current) setOptions(value);
    }).catch((failure: Error) => {
      if (current) setError(failure.message);
    });
    return () => { current = false; };
  }, [accountId, enabled, retry]);
  return { options: enabled ? options : null, error, retry: () => setRetry((value) => value + 1) };
}

function invoiceMessage(invoice: PaymentInvoiceOutcome, currency: string) {
  const state = formatEnumLabel(invoice.paymentState);
  const remaining = Number(invoice.balanceDue) > 0 ? `, ${formatMoney(invoice.balanceDue, currency)} remaining` : '';
  return `Invoice ${invoice.invoiceNumber} is now ${state}${remaining}.`;
}

type RecordPaymentProps = {
  accountId: string;
  timezone: string;
  target?: PaymentTarget;
  optionsState?: ReturnType<typeof usePaymentOptions>;
  canWrite?: boolean;
  onRecorded: (message: string) => void;
  onCreditApplied?: () => void;
  onCancel?: () => void;
};

export function RecordPaymentDrawer(props: RecordPaymentProps & { onCancel: () => void }) {
  return <Drawer title="Record payment" description="Confirm the payment to save a receipt for this lease." wide onClose={props.onCancel}>
    <RecordPaymentForm {...props} />
  </Drawer>;
}

export function RecordPaymentForm({ accountId, timezone, target, optionsState, canWrite = true, onRecorded, onCreditApplied, onCancel }: RecordPaymentProps) {
  const initialLeaseId = target?.leaseId;
  const invoiceId = target?.invoiceId;
  const ownOptions = usePaymentOptions(accountId, canWrite && !optionsState);
  const optionsRequest = optionsState ?? ownOptions;
  const options = optionsRequest.options;
  const [leaseChoice, setLeaseChoice] = useState<string | undefined>(initialLeaseId);
  const leaseId = leaseChoice ?? options?.leases[0]?.id ?? '';
  const lease = options?.leases.find((item) => item.id === leaseId);
  const [context, setContext] = useState<PaymentContext | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(() => dateInTimezone(timezone));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [contextError, setContextError] = useState('');
  const [commandError, setCommandError] = useState('');
  const [creditMessage, setCreditMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const dateEdited = useRef(false);
  const amountEdited = useRef(false);
  const submitting = useRef(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const resetContext = () => setRevision((value) => value + 1);

  useEffect(() => {
    if (!leaseId || !options?.canRecord || !canWrite || !lease) return;
    let current = true;
    setContext(null);
    setContextError('');
    void financeClient.recordContext(accountId, leaseId, invoiceId).then((result) => {
      if (!current) return;
      setContext(result);
      if (!dateEdited.current) setDate(result.today);
      if (!amountEdited.current) {
        const balance = result.invoice?.balanceDue ?? result.totalDue;
        setAmount(Number(balance) > 0 ? stripNumericTrailingZeros(balance) : '');
      }
    }).catch((error: Error) => {
      if (current) setContextError(error.message);
    });
    return () => { current = false; };
  }, [accountId, canWrite, invoiceId, lease, leaseId, options?.canRecord, revision]);

  const invoiceSettled = Boolean(context?.invoice && Number(context.invoice.balanceDue) <= 0);
  const ready = Boolean(context && options?.canRecord && canWrite && !invoiceSettled);
  const validAmount = /^(0|[1-9]\d{0,15})(\.\d{1,4})?$/.test(amount) && Number(amount) > 0;
  const currency = context?.currency ?? lease?.currency ?? '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || !lease || !validAmount || !isCompleteIsoDate(date) || submitting.current) return;
    const input = { leaseId, invoiceId, amount, receivedAt: date, method, reference: reference || undefined, notes: notes || undefined, confirmed: true as const };
    const body = JSON.stringify(input);
    if (!attempt.current || attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    submitting.current = true;
    setBusy(true);
    setCommandError('');
    setCreditMessage('');
    try {
      const result = await financeClient.recordCash(accountId, input, attempt.current.key);
      attempt.current = null;
      let message: string;
      if ('payment' in result) {
        const paid = result.payment;
        const tenant = result.tenantName ?? lease.tenantName;
        const postedAmount = paid.amount ?? amount;
        const outcomes = [result.firstAllocatedInvoice, result.invoice].filter((invoice) => invoice != null);
        message = [`${formatMoney(postedAmount, currency)} received from ${tenant}.`,
          ...outcomes.map((invoice) => invoiceMessage(invoice, currency)),
          `Receipt ${paid.receiptNumber}.`].join(' ');
      } else {
        message = `${formatMoney(result.amountReceived, currency)} received from ${lease.tenantName}. Receipt ${result.receiptNumber}.`;
      }
      setReference('');
      setNotes('');
      setMethod('cash');
      amountEdited.current = false;
      resetContext();
      onRecorded(message);
    } catch (error) {
      setCommandError((error as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function applyCredit() {
    if (!ready || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setCommandError('');
    setCreditMessage('');
    try {
      const result = await financeClient.applyCredit(accountId, leaseId);
      setCreditMessage(result.appliedAllocations.length ? 'Overpayment credit applied.' : 'No overpayment credit was applied.');
      amountEdited.current = false;
      resetContext();
      onCreditApplied?.();
    } catch (error) {
      setCommandError((error as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (!canWrite) return <p className="muted">Payments can only be recorded when this account allows changes.</p>;
  if (optionsRequest.error) return <>
    <Alert tone="error">{optionsRequest.error}</Alert><Button variant="secondary" onClick={optionsRequest.retry}>Retry loading leases</Button>
  </>;
  if (!options) return <p role="status">Loading leases…</p>;
  if (!options.canRecord) return <p className="muted">You don’t have permission to record payments.</p>;

  return <form className="payment-entry" onSubmit={submit}>
    <div className="payment-entry-fields">
      <Field label="Lease">
        <Select value={leaseId} required disabled={busy || Boolean(initialLeaseId)} onChange={(event) => {
          amountEdited.current = false;
          setAmount('');
          setContext(null);
          setCommandError('');
          setCreditMessage('');
          setLeaseChoice(event.target.value);
        }}>
          <option value="">Select lease…</option>
          {paymentLeaseLabels(options.leases).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
      </Field>
      <div className="payment-entry-pair">
        <Field label="Cash amount">
          <Input type="number" min="0" step="any" required disabled={!ready || busy}
            value={amount} placeholder="0" onChange={(event) => { amountEdited.current = true; setAmount(event.target.value); }} />
        </Field>
        <Field label="Payment method">
          <Select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)} disabled={!ready || busy}>
            {Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
      </div>
      <DateInput label="Received date" value={date} disabled={!ready || busy}
        onChange={(value) => { dateEdited.current = true; setDate(value); }} />
      <Field label="Reference">
        <Input value={reference} maxLength={150} onChange={(event) => setReference(event.target.value)}
          placeholder="Optional receipt ref" disabled={!ready || busy} />
      </Field>
      <Field label="Notes">
        <Input value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)}
          placeholder="Optional payment note" disabled={!ready || busy} />
      </Field>
      {commandError && <Alert tone="error">{commandError}</Alert>}
      {creditMessage && <Alert tone="success">{creditMessage}</Alert>}
      <div className="form-actions">
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" disabled={!ready || busy || !validAmount || !isCompleteIsoDate(date)}
          disabledReason={ready && !validAmount ? 'Enter a positive payment amount.' : undefined}>
          {busy ? 'Saving…' : 'Confirm payment'}
        </Button>
      </div>
    </div>
    <aside className="payment-entry-context" aria-label="Lease payment context">
      {contextError && <>
        <Alert tone="error">{contextError}</Alert><Button type="button" variant="secondary" onClick={resetContext}>Retry loading payment details</Button>
      </>}
      {lease && !context && !contextError && <p role="status">Loading payment details…</p>}
      {!lease && <p className="muted">{initialLeaseId ? 'This lease is unavailable for recording a payment.'
        : options.leases.length ? 'Select a lease to see amounts due and available credit.' : 'Create and activate a lease to record its first payment.'}</p>}
      {context && <>
        <dl>
          <div><dt>Total amount due</dt><dd>{formatMoney(context.totalDue, currency)}</dd></div>
          <div><dt>Oldest unpaid invoice</dt><dd>{context.oldestInvoice
            ? `${context.oldestInvoice.invoiceNumber} · Due ${formatDate(context.oldestInvoice.dueOn)}`
            : 'No unpaid invoices'}</dd></div>
          {context.invoice && <div><dt>Selected invoice</dt><dd>{context.invoice.invoiceNumber} · {formatMoney(context.invoice.balanceDue, currency)}</dd></div>}
          <div><dt>Overpayment credit</dt><dd>{formatMoney(context.creditAvailable, currency)}</dd></div>
        </dl>
        {invoiceSettled && <p>This invoice no longer has an amount due.</p>}
        {!invoiceSettled && context.invoice && context.oldestInvoice?.id !== context.invoice.id &&
          <p className="muted">Payments cover the oldest unpaid invoices first.</p>}
        <div className="inline-actions">
          {Number(context.totalDue) > 0 && !invoiceSettled && <Button type="button" variant="secondary" disabled={busy}
            onClick={() => { amountEdited.current = true; setAmount(stripNumericTrailingZeros(context.totalDue)); }}>Pay full balance</Button>}
          {Number(context.creditAvailable) > 0 && !invoiceSettled && <Button type="button" variant="secondary" disabled={busy}
            onClick={() => void applyCredit()}>Use overpayment credit</Button>}
        </div>
      </>}
    </aside>
  </form>;
}
