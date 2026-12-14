'use client';
import { useEffect, useState } from 'react';
import {
  reportsClient,
  type ConnectedExpense,
  type DashboardReport,
  type OwnershipShareReport,
  type TaxSummaryReport,
} from '@/lib/reports-client';
import { Download } from 'lucide-react';
import {
  formatDate,
  formatEnumLabel,
  formatMoney,
  formatPercent,
} from '@/lib/display';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DateInput,
  DateRangeField,
  DisabledActionHint,
  Field,
  Input,
  Select,
} from './ui';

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
  planFeatures,
}: {
  accountId: string;
  properties: PropertyOption[];
  role: string;
  refreshVersion?: number;
  view?: 'all' | 'expenses' | 'reports' | 'approvals';
  planFeatures?: string[];
}) {
  const includes=(feature:string)=>!planFeatures||planFeatures.includes(feature);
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
      if (includes('reports')&&(view === 'all' || view === 'reports')) {
        const [d, sh, tx] = await Promise.all([
          reportsClient.dashboard(accountId, periodStart, periodEnd, propArg),
          includes('ownership_reports')?reportsClient.ownershipShares(accountId, periodStart, periodEnd, propArg):Promise.resolve(null),
          includes('accounting_tax')?reportsClient.taxSummary(accountId, periodStart, periodEnd, propArg):Promise.resolve(null),
        ]);
        setDashboard(d);
        setShares(sh);
        setTax(tx);
      }
      if (includes('expenses')&&view !== 'reports' && role !== 'coowner') {
        const expList = await reportsClient.listExpenses(accountId, { propertyId: propArg, ...(view === 'approvals' ? { status: 'pending_approval' } : {}) });
        setExpenses(expList);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [accountId, periodStart, periodEnd, filterPropertyId, refreshVersion,planFeatures]);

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
          ? 'Expense authorized and posted.'
          : 'Expense submitted for landlord approval.',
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
      {message && <Alert tone="success">{message}</Alert>}
      {includes('expenses')&&view !== 'reports' && role !== 'coowner' && (
        <Card
          title={view === 'all' ? 'Building Operating Expenses (Live)' : view === 'approvals' ? 'Expense approvals' : 'Building operating expenses'}
          subtitle="Record building expenses and review requests awaiting landlord approval."
        >
          {view !== 'approvals' && <div className="app-inline-form-grid">
            <Field label="Building">
              <Select value={expPropId} onChange={(e) => setExpPropId(e.target.value)} disabled={busy}>
                <option value="">Select building…</option>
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
            <DateInput
              label="Effective date"
              value={expDate}
              onChange={setExpDate}
              disabled={busy}
            />
            <Field label="Category">
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} disabled={busy}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatEnumLabel(c)}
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
            <DisabledActionHint
              disabled={busy || !expPropId || !expAmount || !expDesc}
              reason={
                !expPropId
                  ? 'Choose a building.'
                  : !expAmount
                    ? 'Enter an amount.'
                    : !expDesc
                      ? 'Describe the expense.'
                      : undefined
              }
            >
              <Button onClick={handleCreateExpense} disabled={busy || !expPropId || !expAmount || !expDesc}>
                {role === 'landlord' ? 'Confirm & authorize expense' : 'Submit for approval'}
              </Button>
            </DisabledActionHint>
          </div>}

          <DataTable
            searchOnlyWhenPaginated
            searchLabel="Search expenses"
            placeholder="Search description, vendor or building…"
            empty={view === 'approvals' ? 'No expense requests awaiting approval' : 'No expenses recorded yet'}
            emptyDescription={
              view === 'approvals'
                ? 'Expense requests submitted by staff for landlord approval will appear here.'
                : 'Record a building expense above to track authorized spending.'
            }
            rows={view === 'approvals' ? expenses.filter((expense) => expense.status === 'pending_approval') : expenses}
            columns={[
              {
                label: 'Expense',
                render: (e) => (
                  <span>
                    <strong>{e.description}</strong>
                    <small>
                      {e.propertyName} · {formatDate(e.expenseDate)} · {formatEnumLabel(e.category)}
                    </small>
                  </span>
                ),
              },
              {
                label: 'Amount',
                className: 'numeric',
                render: (e) => <strong>{formatMoney(e.amount, e.currency)}</strong>,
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
                    {formatEnumLabel(e.status)}
                  </Badge>
                ),
              },
              {
                label: 'Action',
                render: (e) =>
                  role === 'landlord' && e.status === 'pending_approval' ? (
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Button variant="secondary" onClick={() => handleDecideExpense(e, 'authorize')} disabled={busy}>
                        Authorize
                      </Button>
                      <Button variant="danger" onClick={() => handleDecideExpense(e, 'reject')} disabled={busy}>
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

      {includes('reports')&&(view === 'all' || view === 'reports') && <Card
        title="Accounting overview"
        subtitle="See rent applied to invoices, approved expenses, and how income and expenses are attributed to owners."
      >
        <div className="app-inline-form-grid">
          <DateRangeField
            groupLabel="Report period"
            fromLabel="Period start"
            toLabel="Period end"
            fromValue={periodStart}
            toValue={periodEnd}
            disabled={busy}
            onFromChange={setPeriodStart}
            onToChange={setPeriodEnd}
          />
          <Field label="Building">
            <Select
              value={filterPropertyId}
              onChange={(e) => setFilterPropertyId(e.target.value)}
              disabled={busy}
            >
              <option value="">All authorized buildings</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="app-inline-form-actions">
            <ActionMenu
              label="Download summaries"
              icon={<Download size={16} aria-hidden="true" />}
              disabled={busy||!includes('exports')}
              items={[
                {
                  label: 'Financial summary (CSV)',
                  onSelect: () => void handleExport('monthly_landlord_summary', 'csv'),
                },
                {
                  label: 'Tax summary (PDF)',
                  disabled:!includes('accounting_tax'),
                  onSelect: () => void handleExport('tax_summary', 'pdf'),
                },
                {
                  label: 'Ownership summary (CSV)',
                  disabled:!includes('ownership_reports'),
                  onSelect: () => void handleExport('ownership_share_summary', 'csv'),
                },
              ]}
            />
          </div>
        </div>

        <div className="accounting-summary-body">
        {dashboard && (
          <section className="accounting-summary-section" aria-label="Portfolio and cash summary">
            <h4>Portfolio and cash summary</h4>
            <p>Rent and expenses use the selected period. Room counts, overdue invoices, deposits, and credit show current balances or status.</p>
            <dl className="accounting-metrics">
              <div><dt>Rooms</dt><dd>{dashboard.portfolio.totalUnits}</dd>
                <small>{dashboard.portfolio.occupiedUnits} with active leases, {dashboard.portfolio.vacantUnits} vacant</small></div>
              <div><dt>Active lease rate</dt><dd>{formatPercent(dashboard.portfolio.occupancyRatePercent)}</dd></div>
              <div><dt>Overdue invoices now</dt><dd>{dashboard.overdueSummary.overdueInvoicesCount}</dd></div>
            </dl>
            <DataTable
              search={false}
              rows={dashboard.financialByCurrency.map((row) => ({ ...row, id: row.currency }))}
              columns={[
                { label: 'Currency', render: (row) => row.currency },
                { label: 'Applied to invoices', className: 'numeric', render: (row) => formatMoney(row.totalAllocated, row.currency) },
                { label: 'Approved expenses', className: 'numeric', render: (row) => formatMoney(row.authorizedExpenses, row.currency) },
                { label: 'Net after expenses', className: 'numeric', render: (row) => <strong>{formatMoney(row.collectedLessAuthorizedExpenses, row.currency)}</strong> },
                { label: 'Deposits held now', className: 'numeric', render: (row) => formatMoney(row.securityDepositsHeld, row.currency) },
                { label: 'Unused credit now', className: 'numeric', render: (row) => formatMoney(row.unappliedOrdinaryCredit, row.currency) },
              ]}
              empty="No financial activity for this selection"
            />
          </section>
        )}

        {shares && (
          <section className="accounting-summary-section" aria-label="Ownership summary">
            <h4>Ownership summary</h4>
            <p>Shows each owner's share of recognized income and approved expenses. The net is the amount attributed to the owner for this period.</p>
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
                { label: 'Building', render: (r) => `${r.propertyName} (${formatEnumLabel(r.mode)})` },
                { label: 'Owner', render: (r) => `${r.partyName} (${formatPercent(r.percentage)})` },
                { label: 'Share of income', className: 'numeric', render: (r) => formatMoney(r.income, r.currency) },
                { label: 'Share of expenses', className: 'numeric', render: (r) => formatMoney(r.expenses, r.currency) },
                { label: 'Owner net share', className: 'numeric', render: (r) => <strong>{formatMoney(r.net, r.currency)}</strong> },
              ]}
              empty="No income or expenses allocated to owners for this selection"
            />
          </section>
        )}

        {tax && (
          <section className="accounting-summary-section" aria-label="Tax preparation summary">
            <h4>Tax preparation summary</h4>
            <p>Shows recognized rental income, approved expenses marked deductible, and net rental income before tax.</p>
            <DataTable
              search={false}
              rows={tax.byProperty.map((p) => ({ id: `${p.propertyId}:${p.currency}`, ...p }))}
              columns={[
                { label: 'Building', render: (p) => p.propertyName },
                { label: 'Recognized income', className: 'numeric', render: (p) => formatMoney(p.grossRecognizedRentalIncome, p.currency) },
                { label: 'Deductible expenses', className: 'numeric', render: (p) => formatMoney(p.deductibleAuthorizedExpenses, p.currency) },
                { label: 'Net before tax', className: 'numeric', render: (p) => <strong>{formatMoney(p.netRentalIncomeBeforeTax, p.currency)}</strong> },
                { label: 'Excluded deposits', className: 'numeric', render: (p) => formatMoney(p.excludedSecurityDepositsHeld, p.currency) },
              ]}
              empty="No tax summary records for this selection"
            />
          </section>
        )}
        </div>
      </Card>}
    </>
  );
}
