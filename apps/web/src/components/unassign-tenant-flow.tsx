'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  leasesClient,
  type LeaseDetail,
  type MoveOut,
} from '@/lib/leases-client';
import {
  financeClient,
  type DepositSummaryResponse,
  type PaymentContext,
} from '@/lib/finance-client';
import {
  formatDate,
  formatEnumLabel,
  formatMoney,
  formatMoveOutCheck,
  stripNumericTrailingZeros,
} from '@/lib/display';
import { RecordPaymentDrawer } from './record-payment';
import {
  Alert,
  Badge,
  Button,
  Card,
  DateInput,
  Drawer,
  Field,
  Input,
  Select,
} from './ui';

type MoveOutCheckCode =
  | 'final_rent'
  | 'credit'
  | 'advance'
  | 'deposit'
  | 'authorization'
  | 'remaining_debt'
  | 'availability';

const ALL_CHECK_CODES: MoveOutCheckCode[] = [
  'final_rent',
  'credit',
  'advance',
  'deposit',
  'authorization',
  'remaining_debt',
  'availability',
];

export type UnassignTenantFlowProps = {
  accountId: string;
  lease: LeaseDetail;
  timezone?: string;
  initialMoveOut?: MoveOut | null;
  canCloseMoveOut?: boolean;
  canRecordPayment?: boolean;
  canManageDeposit?: boolean;
  readOnly?: boolean;
  onUpdated?: () => Promise<void> | void;
  onCompleted: () => Promise<void> | void;
};

export function UnassignTenantFlow({
  accountId,
  lease,
  timezone = 'Africa/Kampala',
  initialMoveOut,
  canCloseMoveOut = false,
  canRecordPayment = false,
  canManageDeposit = false,
  readOnly = false,
  onUpdated,
  onCompleted,
}: UnassignTenantFlowProps) {
  const [moveout, setMoveout] = useState<MoveOut | null>(initialMoveOut ?? null);
  const [paymentCtx, setPaymentCtx] = useState<PaymentContext | null>(null);
  const [paymentUnavailable, setPaymentUnavailable] = useState('');
  const [deposit, setDeposit] = useState<DepositSummaryResponse | null>(null);
  const [depositUnavailable, setDepositUnavailable] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Step 1: Move-out details state
  const [noticeOn, setNoticeOn] = useState(initialMoveOut?.noticeOn ?? lease.today);
  const [intendedOn, setIntendedOn] = useState(initialMoveOut?.intendedVacatingOn ?? lease.today);
  const [actualOn, setActualOn] = useState(initialMoveOut?.actualVacatingOn ?? '');
  const [inspectionState, setInspectionState] = useState(initialMoveOut?.inspectionState ?? 'required');
  const [keysReturned, setKeysReturned] = useState(Boolean(initialMoveOut?.keysReturned));
  const [notes, setNotes] = useState(initialMoveOut?.notes ?? '');

  // Step 2: Payment drawer state
  const [recordingPayment, setRecordingPayment] = useState(false);

  // Step 3: Deposit deduction/refund sub-form state
  const [depositAction, setDepositAction] = useState<'deduction' | 'refund' | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositReason, setDepositReason] = useState('');
  const [depositConfirmed, setDepositConfirmed] = useState(false);

  // Step 4: Closure state
  const [debtDisposition, setDebtDisposition] = useState<'none' | 'carried_over' | 'written_off'>('none');
  const [closureReason, setClosureReason] = useState('');
  const [closureConfirmed, setClosureConfirmed] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [mRes, pRes, dRes] = await Promise.all([
        leasesClient.moveout(accountId, lease.id).catch(() => null),
        financeClient.recordContext(accountId, lease.id).then(
          (data) => ({ data, error: '' }),
          (e: Error) => ({ data: null, error: e.message }),
        ),
        financeClient.depositSummary(accountId, lease.id).then(
          (data) => ({ data, error: '' }),
          (e: Error) => ({ data: null, error: e.message }),
        ),
      ]);
      setMoveout(mRes);
      if (mRes) {
        setNoticeOn(mRes.noticeOn);
        setIntendedOn(mRes.intendedVacatingOn);
        setActualOn(mRes.actualVacatingOn ?? '');
        setInspectionState(mRes.inspectionState);
        setKeysReturned(Boolean(mRes.keysReturned));
        setNotes(mRes.notes ?? '');
      }
      setPaymentCtx(pRes.data);
      setPaymentUnavailable(pRes.data ? '' : pRes.error);
      setDeposit(dRes.data);
      setDepositUnavailable(dRes.data ? '' : dRes.error);
    } finally {
      setLoading(false);
    }
  }, [accountId, lease.id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const canEditDetails = Boolean(lease.permissions.moveout && lease.storedState === 'active' && !readOnly);
  const canReviewChecks = Boolean((lease.permissions.moveout || canCloseMoveOut) && lease.storedState === 'active' && !readOnly);
  const isCompleted = moveout?.state === 'completed' || lease.storedState !== 'active';

  const totalUnpaid = Number(paymentCtx?.totalDue ?? 0);
  const availableCredit = Number(paymentCtx?.creditAvailable ?? 0);
  const oldestInvoice = paymentCtx?.oldestInvoice ?? null;
  const heldBalance = Number(deposit?.summary?.heldBalance ?? 0);

  // Compute backend closure gates
  const checkMap = new Map((moveout?.checks ?? []).map((c) => [c.code, c]));
  const allChecksReviewed =
    Boolean(moveout) &&
    ALL_CHECK_CODES.every((code) => {
      const found = checkMap.get(code);
      return found && found.state === 'reviewed';
    });
  const pendingCheckCodes = ALL_CHECK_CODES.filter((code) => checkMap.get(code)?.state !== 'reviewed');

  const gates = [
    {
      id: 'details',
      label: 'Move-out details saved',
      ready: Boolean(moveout),
      hint: 'Save notice date and intended vacating date in Step 1.',
    },
    {
      id: 'actual-date',
      label: 'Actual vacating date recorded',
      ready: Boolean(moveout?.actualVacatingOn),
      hint: 'Record the actual vacating date in Step 1 once the tenant vacates.',
    },
    {
      id: 'inspection-keys',
      label: 'Inspection reviewed & ready and keys returned',
      ready: moveout?.inspectionState === 'ready' && Boolean(moveout?.keysReturned),
      hint: 'Mark inspection as Reviewed and ready and confirm Keys returned in Step 1.',
    },
    {
      id: 'deposit',
      label: 'Held security deposit settled to zero',
      ready: heldBalance <= 0,
      hint: `Settle the remaining ${formatMoney(heldBalance, lease.currency)} held deposit via deduction or refund in Step 3.`,
    },
    {
      id: 'checks',
      label: 'All 7 move-out review checks confirmed',
      ready: allChecksReviewed,
      hint: `${pendingCheckCodes.length} review check${pendingCheckCodes.length === 1 ? '' : 's'} still pending below.`,
    },
  ];

  const unmetGates = gates.filter((g) => !g.ready);

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditDetails) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await leasesClient.saveMoveout(accountId, lease, {
        noticeOn,
        intendedVacatingOn: intendedOn,
        actualVacatingOn: actualOn || null,
        inspectionState,
        keysReturned,
        notes,
        confirmed: true,
      });
      setMessage('Move-out details saved. You can leave and resume anytime before completing move-out.');
      await loadAll();
      await onUpdated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyCredit() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.applyCredit(accountId, lease.id);
      setMessage('Overpayment credit applied to unpaid invoices.');
      await loadAll();
      await onUpdated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositAction || depositReason.trim().length < 3 || !depositConfirmed) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.recordDepositEntry(accountId, {
        leaseId: lease.id,
        type: depositAction,
        amount: depositAmount.trim(),
        reason: depositReason.trim(),
        moveOutId: moveout?.id,
        confirmed: true,
      });
      setMessage(
        depositAction === 'deduction'
          ? 'Deposit deduction recorded.'
          : 'Deposit refund recorded.',
      );
      setDepositAction(null);
      setDepositAmount('');
      setDepositReason('');
      setDepositConfirmed(false);
      await loadAll();
      await onUpdated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewCheck(code: MoveOutCheckCode) {
    if (!moveout || !canReviewChecks) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.reviewMoveOutCheck(accountId, lease.id, {
        checkCode: code,
        state: 'reviewed',
        notes: 'Reviewed during move-out checklist',
        confirmed: true,
      });
      setMessage(`${formatMoveOutCheck(code)} marked reviewed.`);
      await loadAll();
      await onUpdated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewAllPending() {
    if (!moveout || !canReviewChecks || pendingCheckCodes.length === 0) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      for (const code of pendingCheckCodes) {
        await financeClient.reviewMoveOutCheck(accountId, lease.id, {
          checkCode: code,
          state: 'reviewed',
          notes: 'Reviewed during move-out checklist',
          confirmed: true,
        });
      }
      setMessage('All move-out review checks confirmed.');
      await loadAll();
      await onUpdated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteMoveOut() {
    if (!canCloseMoveOut || readOnly || unmetGates.length > 0 || closureReason.trim().length < 3 || !closureConfirmed) {
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.completeMoveOut(accountId, lease.id, {
        outcome: closureReason.trim(),
        residualDebtDisposition: debtDisposition,
        confirmed: true,
      });
      setClosureReason('');
      setClosureConfirmed(false);
      await onCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const closeDisabledReason =
    unmetGates.length > 0
      ? `Complete required checklist items first: ${unmetGates[0].label}.`
      : closureReason.trim().length < 3
        ? 'Enter a closure reason (at least 3 characters).'
        : !closureConfirmed
          ? 'Confirm final move-out closure first.'
          : undefined;

  return (
    <div className="unassign-flow" aria-label="Unassign tenant flow">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {loading && !moveout && <p className="muted">Loading move-out details…</p>}

      {isCompleted && (
        <Alert tone="success">
          Move-out is completed for {lease.tenantName}. This lease is closed and the room occupancy block has been released.
        </Alert>
      )}

      {/* Step 1: Move-out details */}
      <Card
        title="1. Move-out details"
        subtitle="Record notice, intended and actual vacating dates, room inspection, and key return. Progress is saved so you can resume anytime."
      >
        <form onSubmit={(e) => void saveDetails(e)} className="form-fields">
          <div className="form-grid">
            <DateInput
              label="Notice date"
              name="noticeOn"
              required
              value={noticeOn}
              onChange={setNoticeOn}
              min={lease.startOn}
              max={lease.today}
              disabled={!canEditDetails || busy || isCompleted}
            />
            <DateInput
              label="Intended vacating date"
              name="intendedVacatingOn"
              required
              value={intendedOn}
              onChange={setIntendedOn}
              disabled={!canEditDetails || busy || isCompleted}
            />
            <DateInput
              label="Actual vacating date"
              name="actualVacatingOn"
              value={actualOn}
              onChange={setActualOn}
              min={lease.startOn}
              max={lease.today}
              placeholder="Optional until vacated"
              disabled={!canEditDetails || busy || isCompleted}
            />
            <Field label="Inspection / repairs">
              <Select
                name="inspectionState"
                value={inspectionState}
                onChange={(e) => setInspectionState(e.target.value)}
                disabled={!canEditDetails || busy || isCompleted}
              >
                <option value="required">Inspection or repairs required</option>
                <option value="ready">Reviewed and ready</option>
              </Select>
            </Field>
          </div>
          <label className="confirm">
            <input
              type="checkbox"
              checked={keysReturned}
              onChange={(e) => setKeysReturned(e.target.checked)}
              disabled={!canEditDetails || busy || isCompleted}
            />
            Keys returned
          </label>
          <Field label="Notes">
            <Input
              name="notes"
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Inspection findings, repairs, or handover notes"
              disabled={!canEditDetails || busy || isCompleted}
            />
          </Field>
          {canEditDetails && !isCompleted && (
            <div className="app-inline-form-actions">
              <Button type="submit" disabled={busy}>
                {moveout ? 'Update move-out details' : 'Save move-out details'}
              </Button>
            </div>
          )}
        </form>
      </Card>

      {/* Step 2: Final balance */}
      <Card
        title="2. Final balance"
        subtitle="Review unpaid invoices and overpayment credit before closing the lease."
      >
        {paymentUnavailable ? (
          <p className="muted">Payment balance details are unavailable ({paymentUnavailable}).</p>
        ) : (
          <>
            <dl className="invoice-calc-dl">
              <div>
                <dt>Unpaid balance</dt>
                <dd>{formatMoney(totalUnpaid, lease.currency)}</dd>
              </div>
              <div>
                <dt>Overpayment credit</dt>
                <dd>{formatMoney(availableCredit, lease.currency)}</dd>
              </div>
            </dl>
            {oldestInvoice ? (
              <div className="unassign-subtable">
                <table>
                  <thead>
                    <tr>
                      <th>Oldest unpaid invoice</th>
                      <th>Due date</th>
                      <th>Amount due</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{oldestInvoice.invoiceNumber}</td>
                      <td>{formatDate(oldestInvoice.dueOn)}</td>
                      <td>{formatMoney(oldestInvoice.balanceDue, paymentCtx?.currency ?? lease.currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No unpaid invoices on this lease.</p>
            )}
            {!isCompleted && !readOnly && canRecordPayment && (
              <div className="app-inline-form-actions">
                <Button type="button" onClick={() => setRecordingPayment(true)} disabled={busy}>
                  Record payment
                </Button>
                {availableCredit > 0 && totalUnpaid > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleApplyCredit()}
                    disabled={busy}
                  >
                    Apply overpayment credit
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Step 3: Deposit summary */}
      <Card
        title="3. Deposit summary"
        subtitle="Settle any held security deposit through deduction or refund before completing move-out."
      >
        {depositUnavailable ? (
          <p className="muted">Deposit summary is unavailable ({depositUnavailable}).</p>
        ) : deposit ? (
          <>
            <dl className="invoice-calc-dl">
              <div>
                <dt>Expected deposit</dt>
                <dd>{formatMoney(deposit.summary.initialExpectedAmount, deposit.summary.currency)}</dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd>{formatMoney(deposit.summary.netReceived, deposit.summary.currency)}</dd>
              </div>
              <div>
                <dt>Deducted</dt>
                <dd>{formatMoney(deposit.summary.netDeducted, deposit.summary.currency)}</dd>
              </div>
              <div>
                <dt>Refunded</dt>
                <dd>{formatMoney(deposit.summary.netRefunded, deposit.summary.currency)}</dd>
              </div>
              <div>
                <dt>Held balance</dt>
                <dd>
                  <strong>{formatMoney(deposit.summary.heldBalance, deposit.summary.currency)}</strong>
                </dd>
              </div>
            </dl>

            {heldBalance > 0 && !isCompleted && (
              <Alert tone="info">
                Held deposit balance ({formatMoney(heldBalance, deposit.summary.currency)}) must be deducted or refunded before completing move-out.
              </Alert>
            )}

            {!isCompleted && !readOnly && canManageDeposit && heldBalance > 0 && !depositAction && (
              <div className="app-inline-form-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setDepositAction('deduction');
                    setDepositAmount(stripNumericTrailingZeros(deposit.summary.heldBalance));
                    setDepositReason('');
                    setDepositConfirmed(false);
                  }}
                >
                  Deduct from deposit
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDepositAction('refund');
                    setDepositAmount(stripNumericTrailingZeros(deposit.summary.heldBalance));
                    setDepositReason('');
                    setDepositConfirmed(false);
                  }}
                >
                  Refund deposit
                </Button>
              </div>
            )}

            {depositAction && (
              <form onSubmit={(e) => void handleDepositSubmit(e)} className="form-fields unassign-deposit-form">
                <h4>{depositAction === 'deduction' ? 'Deduct from deposit' : 'Refund deposit'}</h4>
                <div className="form-grid">
                  <Field
                    label="Amount"
                    hint={`Up to ${formatMoney(heldBalance, deposit.summary.currency)}`}
                  >
                    <Input
                      inputMode="decimal"
                      required
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      disabled={busy}
                    />
                  </Field>
                  <Field label="Reason">
                    <Input
                      required
                      minLength={3}
                      value={depositReason}
                      onChange={(e) => setDepositReason(e.target.value)}
                      placeholder={
                        depositAction === 'deduction'
                          ? 'Authorized repair or unpaid rent deduction'
                          : 'Security deposit refund at move-out'
                      }
                      disabled={busy}
                    />
                  </Field>
                </div>
                <label className="confirm">
                  <input
                    type="checkbox"
                    checked={depositConfirmed}
                    onChange={(e) => setDepositConfirmed(e.target.checked)}
                    disabled={busy}
                  />
                  {depositAction === 'deduction'
                    ? 'I confirm this deposit deduction.'
                    : 'I confirm this deposit refund.'}
                </label>
                <div className="app-inline-form-actions">
                  <Button
                    type="submit"
                    disabled={busy || depositReason.trim().length < 3 || !depositConfirmed || !depositAmount.trim()}
                  >
                    {depositAction === 'deduction' ? 'Confirm deduction' : 'Confirm refund'}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setDepositAction(null)} disabled={busy}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </>
        ) : null}
      </Card>

      {/* Step 4: Closure & backend gates checklist */}
      <Card
        title="4. Closure"
        className="move-out-closure-card"
        subtitle="Verify every required check below, then complete move-out to close the lease and release the room."
      >
        <div className="unassign-gates" aria-label="Move-out readiness checklist">
          <h4>Readiness checklist</h4>
          <ul className="unassign-gate-list">
            {gates.map((gate) => (
              <li key={gate.id} className={gate.ready ? 'is-ready' : 'is-pending'}>
                <Badge tone={gate.ready ? 'success' : 'warning'}>
                  {gate.ready ? 'Ready' : 'Required'}
                </Badge>
                <div>
                  <strong>{gate.label}</strong>
                  {!gate.ready && <p className="muted">{gate.hint}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {moveout && (
          <div className="unassign-checks">
            <div className="unassign-checks-head">
              <h4>Move-out review checks</h4>
              {canReviewChecks && !isCompleted && pendingCheckCodes.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleReviewAllPending()}
                >
                  Confirm all remaining checks
                </Button>
              )}
            </div>
            <ul className="unassign-check-list">
              {ALL_CHECK_CODES.map((code) => {
                const entry = checkMap.get(code);
                const reviewed = entry?.state === 'reviewed';
                return (
                  <li key={code}>
                    <span>{formatMoveOutCheck(code)}</span>
                    <div className="unassign-check-actions">
                      <Badge tone={reviewed ? 'success' : 'neutral'}>
                        {formatEnumLabel(entry?.state ?? 'pending')}
                      </Badge>
                      {!reviewed && canReviewChecks && !isCompleted && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleReviewCheck(code)}
                        >
                          Mark reviewed
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {!isCompleted && (
          canCloseMoveOut && !readOnly ? (
            <div className="app-inline-form-grid move-out-closure-grid">
              <Field label="Unpaid balance at move-out">
                <Select
                  value={debtDisposition}
                  onChange={(e) =>
                    setDebtDisposition(e.target.value as 'none' | 'carried_over' | 'written_off')
                  }
                  disabled={busy}
                >
                  <option value="none">None, fully paid</option>
                  <option value="carried_over">Keep as debt owed</option>
                  <option value="written_off">Write off</option>
                </Select>
              </Field>
              <div className="move-out-closure-reason">
                <Field label="Closure reason">
                  <textarea
                    rows={3}
                    value={closureReason}
                    onChange={(e) => setClosureReason(e.target.value)}
                    placeholder="Final settlement and key handover verified"
                    disabled={busy}
                  />
                </Field>
              </div>
              <label className="confirm" style={{ gridColumn: '1 / -1' }}>
                <input
                  type="checkbox"
                  checked={closureConfirmed}
                  onChange={(e) => setClosureConfirmed(e.target.checked)}
                  disabled={busy}
                />
                I confirm final move-out closure, room release and the balance disposition selected above.
              </label>
              <div className="app-inline-form-actions move-out-closure-actions">
                <Button
                  type="button"
                  onClick={() => void handleCompleteMoveOut()}
                  disabled={busy || Boolean(closeDisabledReason)}
                  disabledReason={closeDisabledReason}
                >
                  Complete move-out
                </Button>
              </div>
            </div>
          ) : (
            <Alert tone="info">
              Only a landlord or authorized manager with move-out closure permission can complete final move-out.
            </Alert>
          )
        )}
      </Card>

      {recordingPayment && (
        <RecordPaymentDrawer
          accountId={accountId}
          timezone={timezone}
          target={{ leaseId: lease.id }}
          canWrite={canRecordPayment && !readOnly}
          onCancel={() => setRecordingPayment(false)}
          onRecorded={(msg) => {
            setRecordingPayment(false);
            setMessage(msg);
            void loadAll();
            void onUpdated?.();
          }}
          onCreditApplied={() => {
            void loadAll();
            void onUpdated?.();
          }}
        />
      )}
    </div>
  );
}

export function UnassignTenantDrawer({
  accountId,
  leaseId,
  roomLabel,
  timezone,
  canCloseMoveOut,
  canRecordPayment,
  canManageDeposit,
  readOnly,
  onClose,
  onUpdated,
  onCompleted,
}: {
  accountId: string;
  leaseId: string;
  roomLabel: string;
  timezone?: string;
  canCloseMoveOut?: boolean;
  canRecordPayment?: boolean;
  canManageDeposit?: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
  onCompleted: () => Promise<void> | void;
}) {
  const [lease, setLease] = useState<LeaseDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void leasesClient
      .detail(accountId, leaseId)
      .then((d) => {
        if (active) setLease(d);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [accountId, leaseId]);

  return (
    <Drawer
      wide
      title="Unassign tenant"
      description={
        lease
          ? `Move-out workflow for ${lease.tenantName} in ${lease.propertyName} · ${lease.unitName}.`
          : `Loading move-out workflow for ${roomLabel}…`
      }
      onClose={onClose}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {!lease && !error && <p className="muted">Loading lease details…</p>}
      {lease && (
        <UnassignTenantFlow
          accountId={accountId}
          lease={lease}
          timezone={timezone}
          canCloseMoveOut={canCloseMoveOut}
          canRecordPayment={canRecordPayment}
          canManageDeposit={canManageDeposit}
          readOnly={readOnly}
          onUpdated={onUpdated}
          onCompleted={onCompleted}
        />
      )}
    </Drawer>
  );
}
