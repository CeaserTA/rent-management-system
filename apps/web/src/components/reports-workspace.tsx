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
import { Download } from 'lucide-react';
import {
  formatDate,
  formatDateTime,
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
  CopyReference,
  DataTable,
  DateInput,
  DateRangeField,
  DisabledActionHint,
  Field,
  Input,
  KV,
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
      if (includes('reports')&&(view === 'all' || view === 'reports')) {
        const [d, sh, tx, iss] = await Promise.all([
          reportsClient.dashboard(accountId, periodStart, periodEnd, propArg),
          includes('ownership_reports')?reportsClient.ownershipShares(accountId, periodStart, periodEnd, propArg):Promise.resolve(null),
          includes('accounting_tax')?reportsClient.taxSummary(accountId, periodStart, periodEnd, propArg):Promise.resolve(null),
          includes('report_snapshots')?reportsClient.listIssued(accountId):Promise.resolve([]),
        ]);
        setDashboard(d);
        setShares(sh);
        setTax(tx);
        setIssued(iss);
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
      setMessage(`Locked report copy saved (revision ${snap.revisionNumber}).`);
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
        title={view === 'all' ? 'Accounting, Tax, Ownership Shares & Exports (Live)' : 'Accounting, tax & ownership reports'}
        subtitle="Review account summaries, issue report snapshots and download CSV or PDF reports."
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
              label={includes('exports')?'Export':'Exports not included in plan'}
              icon={<Download size={16} aria-hidden="true" />}
              disabled={busy||!includes('exports')}
              items={[
                {
                  label: 'Export Summary CSV',
                  description: 'Monthly landlord summary',
                  onSelect: () => void handleExport('monthly_landlord_summary', 'csv'),
                },
                {
                  label: 'Export Tax PDF',
                  disabled:!includes('accounting_tax'),
                  description: includes('accounting_tax')?'Accounting and tax summary':'Not included in this plan',
                  onSelect: () => void handleExport('tax_summary', 'pdf'),
                },
                {
                  label: 'Export Shares CSV',
                  disabled:!includes('ownership_reports'),
                  description: includes('ownership_reports')?'Ownership share summary':'Not included in this plan',
                  onSelect: () => void handleExport('ownership_share_summary', 'csv'),
                },
              ]}
            />
          </div>
        </div>

        {dashboard && (
          <div style={{ marginTop: 14 }}>
            <h4>Portfolio & Financial Overview</h4>
            <KV
              items={[
                ['Buildings / Rooms', `${dashboard.portfolio.propertiesCount} ${dashboard.portfolio.propertiesCount === 1 ? 'building' : 'buildings'} · ${dashboard.portfolio.totalUnits} rooms (${dashboard.portfolio.occupiedUnits} occupied, ${dashboard.portfolio.vacantUnits} vacant)`],
                ['Occupancy rate', formatPercent(dashboard.portfolio.occupancyRatePercent)],
                ['Overdue invoices', `${dashboard.overdueSummary.overdueInvoicesCount}`],
                ...dashboard.financialByCurrency.map(
                  (f): [string, string] => [
                    `Totals (${f.currency})`,
                    `Allocated ${formatMoney(f.totalAllocated, f.currency)} · Authorized expenses ${formatMoney(f.authorizedExpenses, f.currency)} · Net ${formatMoney(f.collectedLessAuthorizedExpenses, f.currency)} · Deposits held ${formatMoney(f.securityDepositsHeld, f.currency)} · Credit ${formatMoney(f.unappliedOrdinaryCredit, f.currency)}`,
                  ],
                ),
              ]}
            />
          </div>
        )}

        {shares && shares.breakdowns.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h4>Ownership-share attribution</h4>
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
                { label: 'Building', render: (r) => `${r.propertyName} (${formatEnumLabel(r.mode)})` },
                { label: 'Owner party', render: (r) => `${r.partyName} (${formatPercent(r.percentage)})` },
                { label: 'Attributed income', className: 'numeric', render: (r) => formatMoney(r.income, r.currency) },
                { label: 'Attributed authorized expenses', className: 'numeric', render: (r) => formatMoney(r.expenses, r.currency) },
                { label: 'Attributed net measure', className: 'numeric', render: (r) => <strong>{formatMoney(r.net, r.currency)}</strong> },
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
                { label: 'Building', render: (p) => p.propertyName },
                { label: 'Recognized income', className: 'numeric', render: (p) => formatMoney(p.grossRecognizedRentalIncome, p.currency) },
                { label: 'Deductible expenses', className: 'numeric', render: (p) => formatMoney(p.deductibleAuthorizedExpenses, p.currency) },
                { label: 'Net before tax', className: 'numeric', render: (p) => <strong>{formatMoney(p.netRentalIncomeBeforeTax, p.currency)}</strong> },
                { label: 'Excluded deposits', className: 'numeric', render: (p) => formatMoney(p.excludedSecurityDepositsHeld, p.currency) },
              ]}
            />
          </div>
        )}

        {((role !== 'coowner' && includes('report_snapshots') && includes('ownership_reports')) || issued.length > 0) && (
          <details className="report-advanced-panel" style={{ marginTop: 18 }}>
            <summary>Advanced</summary>
            <div style={{ paddingTop: 12 }}>
              {role !== 'coowner' && includes('report_snapshots') && includes('ownership_reports') && (
                <div className="between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
                  <div>
                    <strong>Save a locked copy of this report</strong>
                    <p className="muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
                      Creates a permanent, read-only copy of the current ownership-share report with a SHA-256 checksum for verification.
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => handleIssueSnapshot('ownership_share_summary')} disabled={busy}>
                    Save a locked copy of this report
                  </Button>
                </div>
              )}
              {issued.length > 0 && (
                <div>
                  <h4>Saved locked report copies</h4>
                  <DataTable
                    search={false}
                    rows={issued}
                    columns={[
                      {
                        label: 'Report',
                        render: (r) => (
                          <span>
                            <strong>{formatEnumLabel(r.reportType)}</strong>
                            <small>
                              {formatDate(r.periodStart)} to {formatDate(r.periodEnd)} · revision {r.revisionNumber}
                            </small>
                          </span>
                        ),
                      },
                      {
                        label: 'SHA-256 checksum',
                        render: (r) => (
                          <CopyReference value={r.snapshotSha256} buttonLabel="Copy checksum" revealLabel={r.snapshotSha256.slice(0, 12) + '…'} />
                        ),
                      },
                      { label: 'Saved on', render: (r) => formatDateTime(r.issuedAt) },
                    ]}
                  />
                </div>
              )}
            </div>
          </details>
        )}
      </Card>}
    </>
  );
}
