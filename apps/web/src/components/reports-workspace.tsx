'use client';
import { useEffect, useState } from 'react';
import {
  reportsClient,
  type ConnectedExpense,
  type DashboardReport,
  type IssuedReportItem,
  type OwnershipShareReport,
  type TaxSummaryReport,
} from '@/lib/reports-client';
import { Alert, Badge, Button, Card, DataTable, Field, Input, KV, Select, SideAlert } from './ui';

interface PropertyOption {
  id: string;
  name: string;
}

const CATEGORIES = [
  'utilities',
  'repairs_general',
  'cleaning',
  'security',
  'property_tax',
  'insurance',
  'supplies',
  'professional_fees',
  'other',
] as const;

export function AccountingReportsWorkspace({
  accountId,
  properties,
  role,
  refreshVersion = 0,
  view = 'all',
}: {
  accountId: string;
  properties: PropertyOption[];
  role: string;
  refreshVersion?: number;
  view?: 'all' | 'expenses' | 'reports' | 'approvals';
}) {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, now.getUTCMonth() + 1, 0)).getUTCDate();

  const [periodStart, setPeriodStart] = useState(`${y}-${m}-01`);
  const [periodEnd, setPeriodEnd] = useState(`${y}-${m}-${String(lastDay).padStart(2, '0')}`);
  const [filterPropertyId, setFilterPropertyId] = useState('');

  // Expenses state
  const [expenses, setExpenses] = useState<ConnectedExpense[]>([]);
  const [expPropId, setExpPropId] = useState(properties[0]?.id ?? '');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expCategory, setExpCategory] = useState<string>('repairs_general');
  const [expVendor, setExpVendor] = useState('');
  const [expDesc, setExpDesc] = useState('');

  // Reports state
  const [dashboard, setDashboard] = useState<DashboardReport | null>(null);
  const [shares, setShares] = useState<OwnershipShareReport | null>(null);
  const [tax, setTax] = useState<TaxSummaryReport | null>(null);
  const [issued, setIssued] = useState<IssuedReportItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!expPropId && properties.length > 0) setExpPropId(properties[0].id);
  }, [properties, expPropId]);

  async function loadAll() {
    setError('');
    try {
      const propArg = filterPropertyId || undefined;
      if (view === 'all' || view === 'reports') {
        const [d, sh, tx, iss] = await Promise.all([
          reportsClient.dashboard(accountId, periodStart, periodEnd, propArg),
          reportsClient.ownershipShares(accountId, periodStart, periodEnd, propArg),
          reportsClient.taxSummary(accountId, periodStart, periodEnd, propArg),
          reportsClient.listIssued(accountId),
        ]);
        setDashboard(d);
        setShares(sh);
        setTax(tx);
        setIssued(iss);
      }
      if (view !== 'reports' && role !== 'coowner') {
        const expList = await reportsClient.listExpenses(accountId, { propertyId: propArg, ...(view === 'approvals' ? { status: 'pending_approval' } : {}) });
        setExpenses(expList);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [accountId, periodStart, periodEnd, filterPropertyId, refreshVersion]);

  async function handleCreateExpense() {
    if (!expPropId || !expAmount || !expDesc) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const created = await reportsClient.createExpense(accountId, {
        propertyId: expPropId,
        amount: Number(expAmount),
        expenseDate: expDate,
        category: expCategory,
        taxDeductible: true,
        vendorName: expVendor,
        description: expDesc,
        confirmed: role === 'landlord',
      });
      setMessage(
        created.status === 'authorized'
          ? 'Expense authorized and posted (R-04).'
          : 'Expense submitted for landlord approval (R-04).',
      );
      setExpAmount('');
      setExpVendor('');
      setExpDesc('');
      await loadAll();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDecideExpense(e: ConnectedExpense, decision: 'authorize' | 'reject') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await reportsClient.decideExpense(accountId, e.id, {
        decision,
        reason: `Landlord ${decision} via workspace`,
        expectedVersion: e.version,
      });
      setMessage(`Expense ${decision === 'authorize' ? 'authorized' : 'rejected'}.`);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleIssueSnapshot(
    reportType: 'monthly_landlord_summary' | 'ownership_share_summary' | 'tax_summary' | 'property_performance',
  ) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const snap = await reportsClient.issueReport(accountId, {
        reportType,
        periodStart,
        periodEnd,
        propertyId: filterPropertyId || null,
      });
      setMessage(`Immutable report snapshot issued (rev ${snap.revisionNumber}, SHA-256 ${snap.snapshotSha256.slice(0, 12)}…).`);
      await loadAll();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(reportType: string, format: 'csv' | 'pdf') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const out = await reportsClient.exportFile(
        accountId,
        reportType,
        format,
        periodStart,
        periodEnd,
        filterPropertyId || undefined,
      );
      setMessage(`Downloaded ${out.filename}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      {view !== 'reports' && role !== 'coowner' && (
        <Card
          title={view === 'all' ? 'Property Operating Expenses (Live)' : view === 'approvals' ? 'Expense approvals' : 'Property operating expenses'}
          subtitle="Record property expenses and review requests awaiting landlord approval."
        >
          {view !== 'approvals' && <div className="connected-upload">
            <Field label="Property">
              <Select value={expPropId} onChange={(e) => setExpPropId(e.target.value)} disabled={busy}>
                <option value="">Select property…</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Amount">
              <Input
                type="number"
                min="0"
                step="any"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="e.g. 500000"
                disabled={busy}
              />
            </Field>
            <Field label="Effective Date">
              <Input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                disabled={busy}
              />
            </Field>
            <Field label="Category">
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} disabled={busy}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replaceAll('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Vendor">
              <Input
                value={expVendor}
                onChange={(e) => setExpVendor(e.target.value)}
                placeholder="Vendor name"
                disabled={busy}
              />
            </Field>
            <Field label="Description">
              <Input
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="Expense details"
                disabled={busy}
              />
            </Field>
            <Button onClick={handleCreateExpense} disabled={busy || !expPropId || !expAmount || !expDesc}>
              {role === 'landlord' ? 'Confirm & authorize expense' : 'Submit for approval'}
            </Button>
          </div>}

          <DataTable
            rows={view === 'approvals' ? expenses.filter((expense) => expense.status === 'pending_approval') : expenses}
            columns={[
              {
                label: 'Expense',
                render: (e) => (
                  <span>
                    <strong>{e.description}</strong>
                    <small>
                      {e.propertyName} · {e.expenseDate} · {e.category.replaceAll('_', ' ')}
                    </small>
                  </span>
                ),
              },
              {
                label: 'Amount',
                render: (e) => `${e.currency} ${e.amount.toLocaleString()}`,
              },
              {
                label: 'Status',
                render: (e) => (
                  <Badge
                    tone={
                      e.status === 'authorized'
                        ? 'green'
                        : e.status === 'pending_approval'
                          ? 'amber'
                          : 'red'
                    }
                  >
                    {e.status.replaceAll('_', ' ')}
                  </Badge>
                ),
              },
              {
                label: 'Action',
                render: (e) =>
                  role === 'landlord' && e.status === 'pending_approval' ? (
                    <span style={{ display: 'flex', gap: 6 }}>
                      <Button variant="ghost" onClick={() => handleDecideExpense(e, 'authorize')} disabled={busy}>
                        Authorize
                      </Button>
                      <Button variant="ghost" onClick={() => handleDecideExpense(e, 'reject')} disabled={busy}>
                        Reject
                      </Button>
                    </span>
                  ) : (
                    <span className="muted">Recorded</span>
                  ),
              },
            ]}
          />
        </Card>
      )}

      {(view === 'all' || view === 'reports') && <Card
        title={view === 'all' ? 'Accounting, Tax, Ownership Shares & Exports (Live)' : 'Accounting, tax & ownership reports'}
        subtitle="Review account summaries, issue report snapshots and download CSV or PDF reports."
      >
        <div className="connected-upload">
          <Field label="Period start">
            <Input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              disabled={busy}
            />
          </Field>
          <Field label="Period end">
            <Input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              disabled={busy}
            />
          </Field>
          <Field label="Property filter">
            <Select
              value={filterPropertyId}
              onChange={(e) => setFilterPropertyId(e.target.value)}
              disabled={busy}
            >
              <option value="">All authorized properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button variant="ghost" onClick={() => handleExport('monthly_landlord_summary', 'csv')} disabled={busy}>
            Export Summary CSV
          </Button>
          <Button variant="ghost" onClick={() => handleExport('tax_summary', 'pdf')} disabled={busy}>
            Export Tax PDF
          </Button>
          <Button variant="ghost" onClick={() => handleExport('ownership_share_summary', 'csv')} disabled={busy}>
            Export Shares CSV
          </Button>
          {role !== 'coowner' && (
            <Button onClick={() => handleIssueSnapshot('ownership_share_summary')} disabled={busy}>
              Issue immutable snapshot
            </Button>
          )}
        </div>

        {dashboard && (
          <div style={{ marginTop: 14 }}>
            <h4>Portfolio & Financial Overview</h4>
            <KV
              items={[
                ['Properties / Units', `${dashboard.portfolio.propertiesCount} properties · ${dashboard.portfolio.totalUnits} units (${dashboard.portfolio.occupiedUnits} occupied, ${dashboard.portfolio.vacantUnits} vacant)`],
                ['Occupancy rate', `${dashboard.portfolio.occupancyRatePercent}%`],
                ['Overdue invoices', `${dashboard.overdueSummary.overdueInvoicesCount}`],
                ...dashboard.financialByCurrency.map(
                  (f): [string, string] => [
                    `Totals (${f.currency})`,
                    `Allocated ${f.totalAllocated.toLocaleString()} · Auth Expenses ${f.authorizedExpenses.toLocaleString()} · Net ${f.collectedLessAuthorizedExpenses.toLocaleString()} · Deposits Held ${f.securityDepositsHeld.toLocaleString()} · Credit ${f.unappliedOrdinaryCredit.toLocaleString()}`,
                  ],
                ),
              ]}
            />
          </div>
        )}

        {shares && shares.breakdowns.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h4>Ownership-Share Attribution (R-06 / R-08)</h4>
            <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
              {shares.disclaimer}
            </p>
            <DataTable
              search={false}
              rows={shares.breakdowns.flatMap((b) =>
                b.partyShares.map((s) => ({
                  id: `${b.propertyId}:${b.effectiveFrom}:${s.partyId}`,
                  propertyName: b.propertyName,
                  mode: b.ownershipMode,
                  currency: b.currency,
                  partyName: s.partyName,
                  percentage: s.percentage,
                  income: s.attributedIncome,
                  expenses: s.attributedAuthorizedExpenses,
                  net: s.attributedNetMeasure,
                })),
              )}
              columns={[
                { label: 'Property', render: (r) => `${r.propertyName} (${r.mode})` },
                { label: 'Owner Party', render: (r) => `${r.partyName} (${r.percentage}%)` },
                { label: 'Attributed Income', render: (r) => `${r.currency} ${r.income.toLocaleString()}` },
                { label: 'Attributed Auth Expenses', render: (r) => `${r.currency} ${r.expenses.toLocaleString()}` },
                { label: 'Attributed Net Measure', render: (r) => <strong>{`${r.currency} ${r.net.toLocaleString()}`}</strong> },
              ]}
            />
          </div>
        )}

        {tax && tax.byProperty.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h4>Accounting & Tax Summary</h4>
            <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
              {tax.disclaimer}
            </p>
            <DataTable
              search={false}
              rows={tax.byProperty.map((p) => ({ id: `${p.propertyId}:${p.currency}`, ...p }))}
              columns={[
                { label: 'Property', render: (p) => p.propertyName },
                { label: 'Recognized Income', render: (p) => `${p.currency} ${p.grossRecognizedRentalIncome.toLocaleString()}` },
                { label: 'Deductible Expenses', render: (p) => `${p.currency} ${p.deductibleAuthorizedExpenses.toLocaleString()}` },
                { label: 'Net Before Tax', render: (p) => <strong>{`${p.currency} ${p.netRentalIncomeBeforeTax.toLocaleString()}`}</strong> },
                { label: 'Excluded Deposits', render: (p) => `${p.currency} ${p.excludedSecurityDepositsHeld.toLocaleString()}` },
              ]}
            />
          </div>
        )}

        {issued.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h4>Issued Immutable Reports History</h4>
            <DataTable
              search={false}
              rows={issued}
              columns={[
                {
                  label: 'Report',
                  render: (r) => (
                    <span>
                      <strong>{r.reportType.replaceAll('_', ' ')}</strong>
                      <small>
                        {r.periodStart} to {r.periodEnd} · rev {r.revisionNumber}
                      </small>
                    </span>
                  ),
                },
                { label: 'SHA-256', render: (r) => <code>{r.snapshotSha256.slice(0, 16)}…</code> },
                { label: 'Issued At', render: (r) => new Date(r.issuedAt).toLocaleString() },
              ]}
            />
          </div>
        )}
      </Card>}
    </>
  );
}
