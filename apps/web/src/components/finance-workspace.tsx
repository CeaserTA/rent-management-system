'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  financeClient,
  formatDepositSummaryRows,
  paymentLeaseLabels,
  type ConnectedPayment,
  type DepositSummaryResponse,
} from '@/lib/finance-client';
import {
  formatDate,
  formatEnumLabel,
  formatMoney,
  isCompleteIsoDate,
} from '@/lib/display';
import { paymentMethodLabel } from '@/lib/payment-methods';
import { RecordPaymentDrawer, RecordPaymentForm, usePaymentOptions } from './record-payment';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  CopyReference,
  DataTable,
  DateInput,
  DateRangeField,
  DisabledActionHint,
  Drawer,
  Empty,
  Field,
  FilterBar,
  Form,
  Input,
  KV,
  RefreshButton,
  Select,
} from './ui';

interface LeaseOption {
  id: string;
  name: string;
  leaseState?: string;
}

function formatLeaseResourceName(
  option: LeaseOption,
  knownTenancy?: { tenantName?: string; unitName?: string; propertyName?: string },
): string {
  const isoMatch = /^Lease\s+(\d{4}-\d{2}-\d{2})$/i.exec(option.name.trim());
  const readableBase =
    !isoMatch ? option.name : knownTenancy?.tenantName && knownTenancy?.unitName
      ? `${knownTenancy.tenantName} · ${[knownTenancy.propertyName, knownTenancy.unitName].filter(Boolean).join(' ')}${isoMatch ? ` · from ${formatDate(isoMatch[1])}` : ''}`
      : isoMatch
        ? `Lease starting ${formatDate(isoMatch[1])}`
        : option.name;
  return option.leaseState
    ? `${readableBase} (${formatEnumLabel(option.leaseState)})`
    : readableBase;
}

export function FinanceWorkspace({
  accountId,
  leases,
  role,
  refreshVersion = 0,
  onChanged,
  view = 'all',
  planFeatures,
  timezone = 'UTC',
  canWritePayments = true,
}: {
  accountId: string;
  leases: LeaseOption[];
  role: string;
  refreshVersion?: number;
  onChanged?: () => void;
  view?: 'all' | 'payments' | 'deposits' | 'move-outs';
  planFeatures?:string[];
  timezone?: string;
  canWritePayments?: boolean;
}) {
  const included=(feature:string)=>!planFeatures||planFeatures.includes(feature);
  const paymentOptions = usePaymentOptions(accountId, role !== 'coowner' && included('cash_records') && (view === 'all' || view === 'payments'));
  const [payments, setPayments] = useState<ConnectedPayment[]>([]);
  const [leaseId, setLeaseId] = useState(leases[0]?.id ?? '');
  const [filterLeaseId, setFilterLeaseId] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [deposit, setDeposit] = useState<DepositSummaryResponse | null>(null);
  const [depType, setDepType] = useState<'receipt' | 'deduction' | 'refund'>('receipt');
  const [depAmount, setDepAmount] = useState('');
  const [depReason, setDepReason] = useState('');
  const [depConfirmed, setDepConfirmed] = useState(false);
  const [vacateDate, setVacateDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [debtDisposition, setDebtDisposition] = useState<'none' | 'carry_as_debt' | 'write_off'>(
    'none',
  );
  const [moveOutReason, setMoveOutReason] = useState('');
  const [moveOutConfirmed, setMoveOutConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reversing, setReversing] = useState<ConnectedPayment | null>(null);
  const [reversedPrompt, setReversedPrompt] = useState<{
    receiptNumber: string;
    leaseId: string;
    tenantName?: string;
  } | null>(null);
  const [correctedLeaseId, setCorrectedLeaseId] = useState<string | null>(null);

  const dateFilterTimer = useRef<number | null>(null);
  const leaseMetaRef = useRef<
    Map<string, { tenantName?: string; unitName?: string; propertyName?: string }>
  >(new Map());

  useEffect(() => {
    if (!leaseId && leases.length > 0) setLeaseId(leases[0].id);
  }, [leases, leaseId]);

  useEffect(() => {
    return () => {
      if (dateFilterTimer.current) window.clearTimeout(dateFilterTimer.current);
    };
  }, []);

  async function loadPayments(overrideFilters?: {
    leaseId?: string;
    state?: string;
    from?: string;
    to?: string;
  }) {
    setError('');
    try {
      const f = overrideFilters ?? {
        leaseId: filterLeaseId || undefined,
        state: filterState || undefined,
        from: filterFrom || undefined,
        to: filterTo || undefined,
      };
      const list = await financeClient.listPayments(accountId, f);
      for (const p of list) {
        if (p.tenantName || p.unitName) {
          leaseMetaRef.current.set(p.leaseId, {
            tenantName: p.tenantName,
            unitName: p.unitName,
            propertyName: p.propertyName,
          });
        }
      }
      setPayments(list);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function applyPaymentFilters(
    next: { leaseId: string; state: string; from: string; to: string },
    debounceMs = 0,
  ) {
    if (dateFilterTimer.current) window.clearTimeout(dateFilterTimer.current);
    if ((next.from && !isCompleteIsoDate(next.from)) || (next.to && !isCompleteIsoDate(next.to))) {
      return;
    }
    if (next.from && next.to && next.to < next.from) return;
    const run = () => {
      void loadPayments({
        leaseId: next.leaseId || undefined,
        state: next.state || undefined,
        from: next.from || undefined,
        to: next.to || undefined,
      });
    };
    if (debounceMs > 0) {
      dateFilterTimer.current = window.setTimeout(run, debounceMs);
    } else {
      run();
    }
  }

  function clearPaymentFilters() {
    if (dateFilterTimer.current) window.clearTimeout(dateFilterTimer.current);
    setFilterLeaseId('');
    setFilterState('');
    setFilterFrom('');
    setFilterTo('');
    void loadPayments({});
  }

  async function handleDownloadReceipt(payment: Pick<ConnectedPayment, 'id' | 'receiptNumber'>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const out = await financeClient.downloadReceiptPdf(
        accountId,
        payment.id,
        payment.receiptNumber,
      );
      setMessage(`Downloaded ${out.filename}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportPayments(format: 'csv' | 'pdf') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const out = await financeClient.exportRegister(accountId, format, {
        leaseId: filterLeaseId || undefined,
        state: filterState || undefined,
        from: filterFrom || undefined,
        to: filterTo || undefined,
      });
      setMessage(`Downloaded ${out.filename}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadDeposit(targetLeaseId: string) {
    if (!targetLeaseId) {
      setDeposit(null);
      return;
    }
    try {
      const d = await financeClient.depositSummary(accountId, targetLeaseId);
      setDeposit(d);
    } catch {
      setDeposit(null);
    }
  }

  useEffect(() => {
    if (included('cash_records')&&(view === 'all' || view === 'payments')) void loadPayments();
  }, [accountId, refreshVersion,planFeatures]);

  useEffect(() => {
    if (included('deposits')&&leaseId && (view === 'all' || view === 'deposits')) void loadDeposit(leaseId);
  }, [accountId, leaseId, refreshVersion,planFeatures]);

  const depNeedsConfirmation = depType === 'deduction' || depType === 'refund';

  async function handleDepositEntry() {
    if (!leaseId || !depAmount) return;
    const trimmedReason = depReason.trim();
    if (depNeedsConfirmation && (trimmedReason.length < 3 || !depConfirmed)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.recordDepositEntry(accountId, {
        leaseId,
        type: depType,
        amount: depAmount,
        receiptMethod: depType === 'receipt' ? 'cash' : undefined,
        reason: trimmedReason || 'Security deposit received',
        confirmed: true,
      });
      setMessage(
        depType === 'receipt'
          ? 'Security deposit receipt recorded.'
          : depType === 'deduction'
            ? 'Deposit deduction recorded.'
            : 'Deposit refund recorded.',
      );
      setDepAmount('');
      setDepReason('');
      setDepConfirmed(false);
      await loadDeposit(leaseId);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteMoveOut() {
    if (!leaseId || moveOutReason.trim().length < 3 || !moveOutConfirmed) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.completeMoveOut(accountId, leaseId, {
        outcome: moveOutReason.trim(),
        residualDebtDisposition:
          debtDisposition === 'carry_as_debt'
            ? 'carried_over'
            : debtDisposition === 'write_off'
              ? 'written_off'
              : 'none',
        confirmed: true,
      });
      setMessage('Move-out financial closure completed and room released.');
      setMoveOutReason('');
      setMoveOutConfirmed(false);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (role === 'coowner') return null;

  const hasActivePaymentFilters = Boolean(filterLeaseId || filterState || filterFrom || filterTo);
  const dateRangeInvalid = Boolean(
    filterFrom &&
      filterTo &&
      isCompleteIsoDate(filterFrom) &&
      isCompleteIsoDate(filterTo) &&
      filterTo < filterFrom,
  );

  return (
    <section className="finance-workspace">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {reversedPrompt && (
        <Alert tone="success">
          <div className="between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>
              Receipt <strong>{reversedPrompt.receiptNumber}</strong> has been reversed and remains
              in history. Affected invoice balances have been refreshed.
            </span>
            {canWritePayments && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCorrectedLeaseId(reversedPrompt.leaseId)}
              >
                Record corrected payment
              </Button>
            )}
          </div>
        </Alert>
      )}

      {included('cash_records')&&(view === 'all' || view === 'payments') && (
        <>
          <Card title="Record payment">
            <RecordPaymentForm accountId={accountId} timezone={timezone} canWrite={canWritePayments} optionsState={paymentOptions}
              onRecorded={(text) => {
                setMessage(text);
                if (onChanged) onChanged();
                else void loadPayments();
              }}
              onCreditApplied={() => {
                if (onChanged) onChanged();
                else void loadPayments();
              }} />
          </Card>

          <Card
            title="Cash records"
            subtitle="Recorded cash receipts, allocation summaries and downloadable PDF receipts."
            action={
              <div className="inline-actions">
                <RefreshButton
                  label="Refresh payments"
                  busy={busy}
                  onClick={() => void loadPayments()}
                />
                <ActionMenu
                  label="Export"
                  ariaLabel="Export payment register"
                  icon={<Download size={16} aria-hidden="true" />}
                  disabled={busy}
                  items={[
                    {
                      label: 'Export payments CSV',
                      description: 'Spreadsheet matching current filters',
                      icon: <FileSpreadsheet size={16} aria-hidden="true" />,
                      disabled: busy,
                      onSelect: () => void handleExportPayments('csv'),
                    },
                    {
                      label: 'Export payments PDF',
                      description: 'Printable register matching current filters',
                      icon: <FileText size={16} aria-hidden="true" />,
                      disabled: busy,
                      onSelect: () => void handleExportPayments('pdf'),
                    },
                  ]}
                />
              </div>
            }
          >
            <FilterBar
              hasActiveFilters={hasActivePaymentFilters}
              clearDisabled={busy}
              onClearFilters={clearPaymentFilters}
              warning={
                dateRangeInvalid
                  ? '“Received to” must be on or after “Received from” to filter by date range.'
                  : undefined
              }
            >
              <Field label="Filter by lease">
                <Select
                  value={filterLeaseId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFilterLeaseId(next);
                    applyPaymentFilters({
                      leaseId: next,
                      state: filterState,
                      from: filterFrom,
                      to: filterTo,
                    });
                  }}
                  disabled={busy}
                >
                  <option value="">All leases</option>
                  {paymentLeaseLabels(paymentOptions.options?.filterLeases ?? []).map((lease) => (
                    <option key={lease.id} value={lease.id}>{lease.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment status">
                <Select
                  value={filterState}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFilterState(next);
                    applyPaymentFilters({
                      leaseId: filterLeaseId,
                      state: next,
                      from: filterFrom,
                      to: filterTo,
                    });
                  }}
                  disabled={busy}
                >
                  <option value="">All statuses</option>
                  <option value="posted">Posted</option>
                  <option value="reversed">Reversed</option>
                </Select>
              </Field>
              <DateRangeField
                groupLabel="Received date range"
                fromLabel="Received from"
                toLabel="Received to"
                fromValue={filterFrom}
                toValue={filterTo}
                disabled={busy}
                onFromChange={(next) => {
                  setFilterFrom(next);
                  applyPaymentFilters(
                    {
                      leaseId: filterLeaseId,
                      state: filterState,
                      from: next,
                      to: filterTo,
                    },
                    220,
                  );
                }}
                onToChange={(next) => {
                  setFilterTo(next);
                  applyPaymentFilters(
                    {
                      leaseId: filterLeaseId,
                      state: filterState,
                      from: filterFrom,
                      to: next,
                    },
                    220,
                  );
                }}
              />
            </FilterBar>

            <DataTable
              rows={payments}
              search={true}
              searchOnlyWhenPaginated={true}
              searchLabel="Search receipts"
              placeholder="Search receipt #, tenant, building or reference…"
              hasActiveFilters={hasActivePaymentFilters}
              empty={hasActivePaymentFilters ? 'No matching cash receipts' : 'No cash receipts recorded yet'}
              emptyDescription={
                hasActivePaymentFilters
                  ? 'Clear or adjust the filters above to see all recorded receipts.'
                  : 'Use Record payment above to save a receipt. Issued bills live on the Invoices page.'
              }
              emptyAction={
                hasActivePaymentFilters ? (
                  <Button type="button" variant="secondary" onClick={clearPaymentFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
              columns={[
                {
                  label: 'Receipt',
                  render: (p) => (
                    <span>
                      <strong>{p.receiptNumber}</strong>
                      <small>
                        {formatDate(p.receivedAt)}
                        {p.reference ? ` · Ref: ${p.reference}` : ''}
                      </small>
                    </span>
                  ),
                },
                {
                  label: 'Lease / allocations',
                  render: (p) => (
                    <span>
                      {p.tenantName ? (
                        <strong>
                          {p.tenantName}
                          {p.propertyName ? ` · ${p.propertyName}` : ''}
                          {p.unitName ? ` · ${p.unitName}` : ''}
                        </strong>
                      ) : (
                        <CopyReference
                          value={p.tenantId}
                          buttonLabel="Copy tenant ID"
                          revealLabel={`Tenant ${p.tenantId.slice(0, 8)}…`}
                        />
                      )}
                      <small>
                        {p.allocationsSummary ||
                          (p.purpose === 'advance'
                            ? 'Designated advance rent'
                            : 'Unallocated credit')}
                      </small>
                    </span>
                  ),
                },
                {
                  label: 'Method',
                  render: (p) => <Badge tone="neutral">{paymentMethodLabel(p.method)}</Badge>,
                },
                {
                  label: 'Status',
                  render: (p) => <Badge>{formatEnumLabel(p.state)}</Badge>,
                },
                {
                  label: 'Amount',
                  className: 'numeric',
                  render: (p) => (
                    <span>
                      <strong>{formatMoney(p.amountReceived, p.currency)}</strong>
                      {p.netAllocated !== undefined && (
                        <small>Allocated {formatMoney(p.netAllocated, p.currency)}</small>
                      )}
                    </span>
                  ),
                },
                {
                  label: 'Action',
                  className: 'numeric',
                  render: (p) => (
                    <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void handleDownloadReceipt(p)}
                      >
                        Download receipt PDF
                      </Button>
                      {p.state === 'posted' && canWritePayments && (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => {
                            setError('');
                            setMessage('');
                            setReversing(p);
                          }}
                        >
                          Reverse receipt
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      {included('deposits')&&(view === 'all' || view === 'deposits') && (
        <Card
          title="Security deposits"
          subtitle="Track held security deposits, deposit deductions and refunds separately from rent income."
        >
          <div className="app-inline-form-grid">
            <Field label="Lease">
              <Select
                value={leaseId}
                onChange={(e) => setLeaseId(e.target.value)}
                disabled={busy}
              >
                <option value="">Select lease…</option>
                {leases.map((l) => (
                  <option key={l.id} value={l.id}>
                    {formatLeaseResourceName(l, leaseMetaRef.current.get(l.id))}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Deposit entry">
              <Select
                value={depType}
                onChange={(e) => {
                  setDepType(e.target.value as 'receipt' | 'deduction' | 'refund');
                  setDepConfirmed(false);
                }}
                disabled={busy}
              >
                <option value="receipt">Receipt (cash)</option>
                <option value="deduction">Deduct from deposit</option>
                <option value="refund">Refund</option>
              </Select>
            </Field>
            <Field label="Amount" hint={deposit ? `In ${deposit.summary.currency}` : undefined}>
              <Input
                type="number"
                min="0"
                step="any"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="0"
                disabled={busy}
              />
            </Field>
            <Field label={depNeedsConfirmation ? 'Reason' : 'Notes (optional)'}>
              <Input
                value={depReason}
                onChange={(e) => setDepReason(e.target.value)}
                placeholder={depNeedsConfirmation ? 'Explain this deduction or refund' : 'Optional deposit note'}
                required={depNeedsConfirmation}
                disabled={busy}
              />
            </Field>
            {depNeedsConfirmation && (
              <label className="confirm" style={{ gridColumn: '1 / -1' }}>
                <input
                  type="checkbox"
                  checked={depConfirmed}
                  onChange={(e) => setDepConfirmed(e.target.checked)}
                  disabled={busy}
                />
                {depType === 'deduction'
                  ? 'I confirm this deposit deduction and its reason.'
                  : 'I confirm this deposit refund and its reason.'}
              </label>
            )}
            <div className="app-inline-form-actions">
              <DisabledActionHint
                disabled={
                  busy ||
                  !leaseId ||
                  !depAmount ||
                  (depNeedsConfirmation && (depReason.trim().length < 3 || !depConfirmed))
                }
                reason={
                  !leaseId
                    ? 'Select a lease first.'
                    : !depAmount
                      ? 'Enter an amount to record a deposit entry.'
                      : depNeedsConfirmation && depReason.trim().length < 3
                        ? 'Enter a reason (at least 3 characters).'
                        : depNeedsConfirmation && !depConfirmed
                          ? 'Confirm this deposit change first.'
                          : undefined
                }
              >
                <Button
                  onClick={() => void handleDepositEntry()}
                  disabled={
                    busy ||
                    !leaseId ||
                    !depAmount ||
                    (depNeedsConfirmation && (depReason.trim().length < 3 || !depConfirmed))
                  }
                  disabledReason={
                    !leaseId
                      ? 'Select a lease first.'
                      : !depAmount
                        ? 'Enter an amount to record a deposit entry.'
                        : depNeedsConfirmation && depReason.trim().length < 3
                          ? 'Enter a reason (at least 3 characters).'
                          : depNeedsConfirmation && !depConfirmed
                            ? 'Confirm this deposit change first.'
                            : undefined
                  }
                >
                  Record deposit entry
                </Button>
              </DisabledActionHint>
            </div>
          </div>

          {deposit ? (
            <div className="app-tab-body">
              <KV items={formatDepositSummaryRows(deposit.summary)} />
              <div className="invoice-subtable-block">
                <h3>Deposit ledger entries</h3>
                <DataTable
                  search={false}
                  rows={deposit.entries}
                  empty="No deposit entries recorded for this lease yet."
                  emptyDescription="Record a deposit receipt, deduction or refund above to update the held balance."
                  columns={[
                    {
                      label: 'Entry',
                      render: (e) => (
                        <span>
                          <strong>{formatEnumLabel(e.type)}</strong>
                          {e.reference && <small>Ref: {e.reference}</small>}
                        </span>
                      ),
                    },
                    {
                      label: 'Recorded',
                      render: (e) => formatDate(e.effectiveAt, true),
                    },
                    {
                      label: 'Reason',
                      render: (e) => e.reason ?? 'Recorded',
                    },
                    {
                      label: 'Amount',
                      className: 'numeric',
                      render: (e) => (
                        <strong>
                          {formatMoney(
                            e.direction < 0 ? `-${e.amount}` : e.amount,
                            deposit.summary.currency,
                          )}
                        </strong>
                      ),
                    },
                  ]}
                />
              </div>
            </div>
          ) : (
            <Empty
              title={leaseId ? 'No deposit ledger available for this lease' : 'Select a lease to view deposits'}
              description={
                leaseId
                  ? 'Active leases create a deposit ledger automatically when activated on the Leases page.'
                  : 'Choose an active lease above to review its expected and held security deposit.'
              }
            />
          )}
        </Card>
      )}

      {['leases','deposits','cash_records'].every(included)&&(view === 'all' || view === 'move-outs') && (
        <Card
          title="Move-out financial closure"
          className="move-out-closure-card"
          subtitle="Settle final balances, deposits and vacating dates to close an active lease and release its room."
        >
          <div className="app-inline-form-grid move-out-closure-grid">
            <Field
              label="Lease"
              hint={leases.find((l) => l.id === leaseId)
                ? formatLeaseResourceName(leases.find((l) => l.id === leaseId)!, leaseMetaRef.current.get(leaseId))
                : undefined}
            >
              <Select
                value={leaseId}
                onChange={(e) => setLeaseId(e.target.value)}
                disabled={busy}
              >
                <option value="">Select lease…</option>
                {leases.map((l) => (
                  <option key={l.id} value={l.id}>
                    {formatLeaseResourceName(l, leaseMetaRef.current.get(l.id))}
                  </option>
                ))}
              </Select>
            </Field>
            <DateInput
              label="Actual vacating date"
              value={vacateDate}
              onChange={setVacateDate}
              disabled={busy}
            />
            <Field label="Unpaid balance at move-out">
              <Select
                value={debtDisposition}
                onChange={(e) =>
                  setDebtDisposition(e.target.value as 'none' | 'carry_as_debt' | 'write_off')
                }
                disabled={busy}
              >
                <option value="none">None, fully paid</option>
                <option value="carry_as_debt">Keep as debt owed</option>
                <option value="write_off">Write off</option>
              </Select>
            </Field>
            <div className="move-out-closure-reason">
              <Field label="Closure reason">
                <textarea
                  rows={3}
                  value={moveOutReason}
                  onChange={(e) => setMoveOutReason(e.target.value)}
                  placeholder="Final settlement and key handover verified"
                  disabled={busy}
                />
              </Field>
            </div>
            <label className="confirm" style={{ gridColumn: '1 / -1' }}>
              <input
                type="checkbox"
                checked={moveOutConfirmed}
                onChange={(e) => setMoveOutConfirmed(e.target.checked)}
                disabled={busy}
              />
              I confirm final move-out closure, room release and the balance disposition selected above.
            </label>
            <div className="app-inline-form-actions move-out-closure-actions">
              <DisabledActionHint
                disabled={busy || !leaseId || moveOutReason.trim().length < 3 || !moveOutConfirmed}
                reason={
                  !leaseId
                    ? 'Select a lease to close.'
                    : moveOutReason.trim().length < 3
                      ? 'Enter a closure reason (at least 3 characters).'
                      : !moveOutConfirmed
                        ? 'Confirm final move-out closure first.'
                        : undefined
                }
              >
                <Button
                  onClick={() => void handleCompleteMoveOut()}
                  disabled={busy || !leaseId || moveOutReason.trim().length < 3 || !moveOutConfirmed}
                  disabledReason={
                    !leaseId
                      ? 'Select a lease to close.'
                      : moveOutReason.trim().length < 3
                        ? 'Enter a closure reason (at least 3 characters).'
                        : !moveOutConfirmed
                          ? 'Confirm final move-out closure first.'
                          : undefined
                  }
                >
                  Complete financial move-out
                </Button>
              </DisabledActionHint>
            </div>
          </div>

          <Alert>
            Before completing financial closure, record inspection readiness and key handover on the{' '}
            <Link
              className="text-link"
              href="/connected#leases"
              onClick={() => {
                window.location.hash = 'leases';
              }}
            >
              Leases
            </Link>{' '}
            page and settle any held balance on the{' '}
            <Link
              className="text-link"
              href="/connected#deposits"
              onClick={() => {
                window.location.hash = 'deposits';
              }}
            >
              Deposits
            </Link>{' '}
            page.
          </Alert>
        </Card>
      )}
      {reversing && (
        <Drawer
          title={`Reverse receipt ${reversing.receiptNumber}`}
          description="This receipt will remain in your payment history as Reversed. Any invoice allocations will be undone so affected invoice balances update."
          onClose={() => setReversing(null)}
        >
          <KV
            items={[
              ['Receipt', reversing.receiptNumber],
              ['Tenant', reversing.tenantName ?? reversing.tenantId],
              [
                'Building / Room',
                [reversing.propertyName, reversing.unitName].filter(Boolean).join(' · ') || '—',
              ],
              ['Amount', formatMoney(reversing.amountReceived, reversing.currency)],
              ['Date received', formatDate(reversing.receivedAt)],
              ['Method', paymentMethodLabel(reversing.method)],
            ]}
          />
          <Form
            submit="Confirm reversal"
            confirm="I confirm I want to reverse this receipt. The original receipt will remain in history."
            onCancel={() => setReversing(null)}
            onSubmit={async (f) => {
              const reason = String(f.get('reason') ?? '').trim();
              const result = await financeClient.reversePayment(accountId, {
                paymentId: reversing.id,
                reason,
                confirmed: true,
              });
              const reversed = reversing;
              setReversing(null);
              if (result.status === 'pending_approval') {
                setReversedPrompt(null);
                setMessage(
                  `Reversal request for receipt ${reversed.receiptNumber} submitted for landlord approval.`,
                );
              } else {
                setMessage('');
                setReversedPrompt({
                  receiptNumber: reversed.receiptNumber,
                  leaseId: reversed.leaseId,
                  tenantName: reversed.tenantName,
                });
              }
              await loadPayments();
              onChanged?.();
            }}
          >
            <Field label="Reason for reversal">
              <textarea
                name="reason"
                className="input"
                rows={3}
                required
                minLength={3}
                maxLength={1000}
                placeholder="Explain why this receipt is being reversed (e.g. wrong amount or wrong lease)"
              />
            </Field>
          </Form>
        </Drawer>
      )}
      {correctedLeaseId && (
        <RecordPaymentDrawer
          accountId={accountId}
          timezone={timezone}
          target={{ leaseId: correctedLeaseId }}
          optionsState={paymentOptions}
          canWrite={canWritePayments}
          onCancel={() => setCorrectedLeaseId(null)}
          onRecorded={(text) => {
            setCorrectedLeaseId(null);
            setReversedPrompt(null);
            setMessage(text);
            if (onChanged) onChanged();
            else void loadPayments();
          }}
          onCreditApplied={() => {
            setCorrectedLeaseId(null);
            if (onChanged) onChanged();
            else void loadPayments();
          }}
        />
      )}
    </section>
  );
}
