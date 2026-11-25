'use client';
import { useEffect, useState } from 'react';
import {
  financeClient,
  formatDepositSummaryRows,
  type ConnectedPayment,
  type DepositSummaryResponse,
} from '@/lib/finance-client';
import { Alert, Badge, Button, Card, DataTable, Field, Input, KV, Select, SideAlert } from './ui';

interface LeaseOption {
  id: string;
  name: string;
  leaseState?: string;
}

export function FinanceWorkspace({
  accountId,
  leases,
  role,
  refreshVersion = 0,
  onChanged,
  view = 'all',
}: {
  accountId: string;
  leases: LeaseOption[];
  role: string;
  refreshVersion?: number;
  onChanged?: () => void;
  view?: 'all' | 'payments' | 'deposits' | 'move-outs';
}) {
  const [payments, setPayments] = useState<ConnectedPayment[]>([]);
  const [leaseId, setLeaseId] = useState(leases[0]?.id ?? '');
  const [cashAmount, setCashAmount] = useState('');
  const [cashDate, setCashDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cashNotes, setCashNotes] = useState('');
  const [deposit, setDeposit] = useState<DepositSummaryResponse | null>(null);
  const [depType, setDepType] = useState<'receipt' | 'deduction' | 'refund'>('receipt');
  const [depAmount, setDepAmount] = useState('');
  const [depReason, setDepReason] = useState('');
  const [vacateDate, setVacateDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [debtDisposition, setDebtDisposition] = useState<'none' | 'carry_as_debt' | 'write_off'>('none');
  const [moveOutReason, setMoveOutReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!leaseId && leases.length > 0) setLeaseId(leases[0].id);
  }, [leases, leaseId]);

  async function loadPayments() {
    setError('');
    try {
      const list = await financeClient.listPayments(accountId);
      setPayments(list);
    } catch (e) {
      setError((e as Error).message);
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
    if (view === 'all' || view === 'payments') void loadPayments();
  }, [accountId, refreshVersion]);

  useEffect(() => {
    if (leaseId && (view === 'all' || view === 'deposits')) void loadDeposit(leaseId);
  }, [accountId, leaseId, refreshVersion]);

  async function handleRecordCash() {
    if (!leaseId || !cashAmount) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await financeClient.recordCash(accountId, {
        leaseId,
        amount: cashAmount,
        receivedAt: cashDate,
        notes: cashNotes || undefined,
        confirmed: true,
      });
      setMessage(`Cash receipt ${res.receiptNumber} posted and allocated.`);
      setCashAmount('');
      setCashNotes('');
      await loadPayments();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyCredit() {
    if (!leaseId) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.applyCredit(accountId, leaseId);
      setMessage('Ordinary credit carryforward applied to open invoices.');
      await loadPayments();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDepositEntry() {
    if (!leaseId || !depAmount) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.recordDepositEntry(accountId, {
        leaseId,
        type: depType,
        amount: depAmount,
        receiptMethod: depType === 'receipt' ? 'cash' : undefined,
        reason: depReason || `${depType} recorded`,
        confirmed: true,
      });
      setMessage(`Deposit ${depType} recorded.`);
      setDepAmount('');
      setDepReason('');
      await loadDeposit(leaseId);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteMoveOut() {
    if (!leaseId || !moveOutReason) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await financeClient.completeMoveOut(accountId, leaseId, {
        actualVacatingOn: vacateDate,
        residualDebtDisposition: debtDisposition,
        reason: moveOutReason,
        confirmed: true,
      });
      setMessage('Move-out financial closure completed and unit released.');
      setMoveOutReason('');
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (role === 'coowner') return null;

  return (
    <Card
      title={view === 'all' ? 'Payments, Deposits & Move-Outs (Live)' : view === 'payments' ? 'Cash records' : view === 'deposits' ? 'Security deposits' : 'Move-out financial closure'}
      subtitle="Cash receipts, oldest-first allocations, security deposit ledger, and financial move-out closure."
    >
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}

      <div className="connected-upload">
        <Field label="Lease">
          <Select value={leaseId} onChange={(e) => setLeaseId(e.target.value)} disabled={busy}>
            <option value="">Select lease…</option>
            {leases.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} {l.leaseState ? `(${l.leaseState})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        {(view === 'all' || view === 'payments') && <><Field label="Cash amount">
          <Input
            type="number"
            min="0"
            step="any"
            value={cashAmount}
            onChange={(e) => setCashAmount(e.target.value)}
            placeholder="e.g. 800000"
            disabled={busy}
          />
        </Field>
        <Field label="Received date">
          <Input
            type="date"
            value={cashDate}
            onChange={(e) => setCashDate(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="Notes">
          <Input
            value={cashNotes}
            onChange={(e) => setCashNotes(e.target.value)}
            placeholder="Cash receipt reference"
            disabled={busy}
          />
        </Field>
        <Button onClick={handleRecordCash} disabled={busy || !leaseId || !cashAmount}>
          Record cash payment
        </Button>
        <Button variant="ghost" onClick={handleApplyCredit} disabled={busy || !leaseId}>
          Apply ordinary credit
        </Button>
        </>}
      </div>

      {(view === 'all' || view === 'payments') && <DataTable
        rows={payments}
        columns={[
          {
            label: 'Receipt',
            render: (p) => (
              <span>
                <strong>{p.receiptNumber}</strong>
                <small>{String(p.receivedAt).slice(0, 10)}</small>
              </span>
            ),
          },
          {
            label: 'Amount',
            render: (p) => `${p.currency} ${Number(p.amountReceived).toLocaleString()}`,
          },
          {
            label: 'Method',
            render: (p) => p.method,
          },
          {
            label: 'State',
            render: (p) => (
              <Badge tone={p.state === 'posted' ? 'green' : 'amber'}>{p.state}</Badge>
            ),
          },
        ]}
      />}

      {(view === 'all' || view === 'deposits') && deposit && (
        <div style={{ marginTop: 18 }}>
          <h4>Security Deposit Ledger (Selected Lease)</h4>
          <KV items={formatDepositSummaryRows(deposit.summary)} />
          <div className="connected-upload" style={{ marginTop: 12 }}>
            <Field label="Deposit entry">
              <Select
                value={depType}
                onChange={(e) => setDepType(e.target.value as 'receipt' | 'deduction' | 'refund')}
                disabled={busy}
              >
                <option value="receipt">Receipt (cash)</option>
                <option value="deduction">Authorized deduction</option>
                <option value="refund">Refund</option>
              </Select>
            </Field>
            <Field label="Amount">
              <Input
                type="number"
                min="0"
                step="any"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                disabled={busy}
              />
            </Field>
            <Field label="Reason">
              <Input
                value={depReason}
                onChange={(e) => setDepReason(e.target.value)}
                placeholder="Reason for entry"
                disabled={busy}
              />
            </Field>
            <Button onClick={handleDepositEntry} disabled={busy || !depAmount}>
              Record deposit entry
            </Button>
          </div>
        </div>
      )}

      {(view === 'all' || view === 'move-outs') && leaseId && (
        <div style={{ marginTop: 18 }}>
          <h4>Move-Out Financial Closure (Selected Lease)</h4>
          <div className="connected-upload">
            <Field label="Actual vacating date">
              <Input
                type="date"
                value={vacateDate}
                onChange={(e) => setVacateDate(e.target.value)}
                disabled={busy}
              />
            </Field>
            <Field label="Residual debt disposition">
              <Select
                value={debtDisposition}
                onChange={(e) =>
                  setDebtDisposition(e.target.value as 'none' | 'carry_as_debt' | 'write_off')
                }
                disabled={busy}
              >
                <option value="none">None (settled)</option>
                <option value="carry_as_debt">Carry as residual debt</option>
                <option value="write_off">Write off (landlord approved)</option>
              </Select>
            </Field>
            <Field label="Closure reason">
              <Input
                value={moveOutReason}
                onChange={(e) => setMoveOutReason(e.target.value)}
                placeholder="Final settlement and key handover verified"
                disabled={busy}
              />
            </Field>
            <Button onClick={handleCompleteMoveOut} disabled={busy || !moveOutReason}>
              Complete financial move-out
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
