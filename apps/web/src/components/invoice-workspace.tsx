'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Play,
  Plus,
} from 'lucide-react';
import {
  invoicesClient,
  type Invoice,
  type InvoiceDetail,
  type Correction,
  type BillingRun,
  type Calculation,
} from '@/lib/invoices-client';
import {
  amountsDiffer,
  deriveInvoiceStatus,
  formatBillingCycle,
  formatBillingPeriodRange,
  formatBillingRunState,
  formatCorrectionKind,
  formatInvoiceDate,
  formatInvoiceDateTime,
  formatInvoiceEventName,
  formatInvoiceMoney,
  formatLineComponent,
  formatProrationSummary,
  formatRoundingRule,
  isCompleteIsoDate,
  stripNumericTrailingZeros,
} from '@/lib/display';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  CopyReference,
  DataTable,
  DateRangeField,
  Drawer,
  Empty,
  Field,
  FilterBar,
  Form,
  Input,
  RefreshButton,
  Select,
} from './ui';
import { RecordPaymentDrawer, usePaymentOptions, type PaymentTarget } from './record-payment';

type PageSectionTab = 'invoices' | 'runs';
type DetailTab = 'summary' | 'lines' | 'calculation' | 'history';

const DETAIL_TABS: { id: DetailTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'lines', label: 'Line items' },
  { id: 'calculation', label: 'Calculation' },
  { id: 'history', label: 'History' },
];

interface LeaseLabelInfo {
  tenantName: string;
  unitName: string;
  propertyName: string;
}

export function InvoiceWorkspace({
  accountId,
  tenantView = false,
  refreshVersion = 0,
  accountTimezone = 'UTC',
  canWritePayments = false,
}: {
  accountId: string;
  tenantView?: boolean;
  refreshVersion?: number;
  accountTimezone?: string;
  canWritePayments?: boolean;
}) {
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);
  const paymentOptionsState = usePaymentOptions(accountId, canWritePayments && !tenantView);
  const { options: paymentOptions } = paymentOptionsState;
  const payableLeases = new Set(paymentOptions?.leases.map((lease) => lease.id) ?? []);
  const canPay = (invoice: Invoice) => canWritePayments && !tenantView && paymentOptions?.canRecord
    && payableLeases.has(invoice.leaseId) && invoice.documentState === 'issued' && Number(invoice.balanceDue) > 0;
  const [cap, setCap] = useState<{
      readInvoices: boolean;
      runBilling: boolean;
      exportInvoices?: boolean;
    } | null>(null),
    [rows, setRows] = useState<Invoice[]>([]),
    [selected, setSelected] = useState<InvoiceDetail | null>(null),
    [calc, setCalc] = useState<Calculation | null>(null),
    [runs, setRuns] = useState<BillingRun[]>([]),
    [pageTab, setPageTab] = useState<PageSectionTab>('invoices'),
    [detailTab, setDetailTab] = useState<DetailTab>('summary'),
    [mode, setMode] = useState<string | null>(null),
    [retryLeaseId, setRetryLeaseId] = useState<string | null>(null),
    [request, setRequest] = useState<Correction | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [doc, setDoc] = useState(''),
    [paid, setPaid] = useState(''),
    [debt, setDebt] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [nextBatch, setNextBatch] = useState<string | null>(null);

  const sequence = useRef(0),
    selectedId = useRef<string | null>(null),
    filter = useRef<Record<string, string>>({}),
    dateTimer = useRef<number | null>(null),
    leaseLookup = useRef<Map<string, LeaseLabelInfo>>(new Map()),
    detailTabRefs = useRef<Record<DetailTab, HTMLButtonElement | null>>({
      summary: null,
      lines: null,
      calculation: null,
      history: null,
    }),
    pageTabRefs = useRef<Record<PageSectionTab, HTMLButtonElement | null>>({
      invoices: null,
      runs: null,
    });

  useEffect(() => {
    leaseLookup.current = new Map();
    setPageTab('invoices');
    setDetailTab('summary');
    setDoc('');
    setPaid('');
    setDebt('');
    setFrom('');
    setTo('');
    filter.current = {};
  }, [accountId]);

  async function open(id: string) {
    const n = ++sequence.current;
    selectedId.current = id;
    setSelected(null);
    setCalc(null);
    setBusy(true);
    setError('');
    try {
      const [i, c] = await Promise.all([
        invoicesClient.detail(accountId, id),
        invoicesClient.calculation(accountId, id),
      ]);
      if (n === sequence.current) {
        setSelected(i);
        setCalc(c);
      }
    } catch (e) {
      if (n === sequence.current) setError((e as Error).message);
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }

  async function load(id = selectedId.current) {
    const n = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const c = await invoicesClient.capabilities(accountId);
      if (n !== sequence.current) return;
      setCap(c);
      if (!c.readInvoices) {
        setSelected(null);
        setRows([]);
        return;
      }
      const [r, j] = await Promise.all([
        invoicesClient.list(accountId, filter.current),
        c.runBilling && !tenantView ? invoicesClient.runs(accountId) : Promise.resolve([]),
      ]);
      if (n !== sequence.current) return;
      for (const inv of r) {
        leaseLookup.current.set(inv.leaseId, {
          tenantName: inv.tenantName,
          unitName: inv.unitName,
          propertyName: inv.propertyName,
        });
      }
      setRows(r);
      setRuns(j);
      if (id && r.some((x) => x.id === id)) await open(id);
      else {
        setSelected(null);
        setCalc(null);
        selectedId.current = null;
      }
    } catch (e) {
      if (n === sequence.current) setError((e as Error).message);
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
      selectedId.current = null;
      if (dateTimer.current) window.clearTimeout(dateTimer.current);
    };
  }, [accountId, refreshVersion]);

  function applyFilterValues(
    next: {
      documentState: string;
      paymentState: string;
      delinquency: string;
      from: string;
      to: string;
    },
    debounceMs = 0,
  ) {
    if (dateTimer.current) window.clearTimeout(dateTimer.current);
    const fromReady = !next.from || isCompleteIsoDate(next.from);
    const toReady = !next.to || isCompleteIsoDate(next.to);
    if (!fromReady || !toReady) return;
    if (next.from && next.to && next.to < next.from) return;

    const runLoad = () => {
      filter.current = {
        documentState: next.documentState,
        paymentState: next.paymentState,
        delinquency: next.delinquency,
        from: next.from,
        to: next.to,
      };
      void load();
    };
    if (debounceMs > 0) {
      dateTimer.current = window.setTimeout(runLoad, debounceMs);
    } else {
      runLoad();
    }
  }

  function clearFilters() {
    if (dateTimer.current) window.clearTimeout(dateTimer.current);
    setDoc('');
    setPaid('');
    setDebt('');
    setFrom('');
    setTo('');
    filter.current = {};
    void load();
  }

  async function done(text: string) {
    setMode(null);
    setRetryLeaseId(null);
    setRequest(null);
    setMessage(text);
    await load();
  }

  async function downloadInvoice(inv: Pick<Invoice, 'id' | 'invoiceNumber'>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const out = await invoicesClient.downloadPdf(accountId, inv.id, inv.invoiceNumber);
      setMessage('Downloaded ' + out.filename + '.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportInvoices(format: 'csv' | 'pdf') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const activeFilters = {
        documentState: doc,
        paymentState: paid,
        delinquency: debt,
        from,
        to,
      };
      const out = await invoicesClient.exportRegister(accountId, format, activeFilters);
      setMessage('Downloaded ' + out.filename + '.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function handleDetailTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const dir = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + dir + DETAIL_TABS.length) % DETAIL_TABS.length;
    const nextTab = DETAIL_TABS[nextIndex].id;
    setDetailTab(nextTab);
    detailTabRefs.current[nextTab]?.focus();
  }

  function handlePageTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next: PageSectionTab = pageTab === 'invoices' ? 'runs' : 'invoices';
    setPageTab(next);
    pageTabRefs.current[next]?.focus();
  }

  if (cap && !cap.readInvoices) return null;

  const canExport = !tenantView && Boolean(cap?.exportInvoices ?? cap?.readInvoices);
  const showBillingRunsTab = !tenantView && Boolean(cap?.runBilling);
  const hasActiveFilters = Boolean(doc || paid || debt || from || to);
  const dateRangeInvalid = Boolean(
    from && to && isCompleteIsoDate(from) && isCompleteIsoDate(to) && to < from,
  );
  const failedRunsCount = runs.filter((r) => r.state === 'failed' || Boolean(r.lastErrorCode)).length;
  const pendingRequestsCount = selected
    ? selected.requests.filter((r) => r.state === 'pending').length
    : 0;
  const adjustedLinesCount = selected
    ? selected.lines.filter((l) => amountsDiffer(l.amount, l.netAmount)).length
    : 0;
  const selectedStatus = selected ? deriveInvoiceStatus(selected) : null;

  return (
    <section
      className="invoice-workspace"
      aria-label={tenantView ? 'My invoices' : 'Invoices workspace'}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      {/* Page Toolbar & Optional Top-Level Switcher */}
      <div className="invoice-topbar">
        <div className="invoice-topbar-left">
          {showBillingRunsTab ? (
            <div className="invoice-page-tabs" role="tablist" aria-label="Invoices and billing runs">
              <button
                ref={(el) => {
                  pageTabRefs.current.invoices = el;
                }}
                type="button"
                role="tab"
                id="invoice-page-tab-invoices"
                aria-selected={pageTab === 'invoices'}
                aria-controls="invoice-page-panel-invoices"
                tabIndex={pageTab === 'invoices' ? 0 : -1}
                className={'invoice-page-tab ' + (pageTab === 'invoices' ? 'active' : '')}
                onClick={() => setPageTab('invoices')}
                onKeyDown={handlePageTabKeyDown}
              >
                Rent invoices
                <span className="invoice-tab-pill">{rows.length}</span>
              </button>
              <button
                ref={(el) => {
                  pageTabRefs.current.runs = el;
                }}
                type="button"
                role="tab"
                id="invoice-page-tab-runs"
                aria-selected={pageTab === 'runs'}
                aria-controls="invoice-page-panel-runs"
                tabIndex={pageTab === 'runs' ? 0 : -1}
                className={'invoice-page-tab ' + (pageTab === 'runs' ? 'active' : '')}
                onClick={() => setPageTab('runs')}
                onKeyDown={handlePageTabKeyDown}
              >
                Billing runs
                <span className={'invoice-tab-pill ' + (failedRunsCount > 0 ? 'alert' : '')}>
                  {runs.length}
                </span>
              </button>
            </div>
          ) : (
            <div className="invoice-topbar-heading">
              <h2>{tenantView ? 'My rent invoices' : 'Rent invoices'}</h2>
              <p>Issued rent, itemized charges, one-time late fees and saved calculation snapshots.</p>
            </div>
          )}
        </div>

        <div className="invoice-toolbar-actions">
          <RefreshButton label="Refresh invoices" busy={busy} onClick={() => void load()} />

          {canExport && (
            <ActionMenu
              label="Export"
              ariaLabel="Export invoice register"
              icon={<Download size={16} aria-hidden="true" />}
              disabled={busy}
              items={[
                {
                  label: 'Export register CSV',
                  description: 'Spreadsheet matching current filters',
                  icon: <FileSpreadsheet size={16} aria-hidden="true" />,
                  disabled: busy,
                  onSelect: () => void exportInvoices('csv'),
                },
                {
                  label: 'Export register PDF',
                  description: 'Printable register matching current filters',
                  icon: <FileText size={16} aria-hidden="true" />,
                  disabled: busy,
                  onSelect: () => void exportInvoices('pdf'),
                },
              ]}
            />
          )}

          {cap?.runBilling && !tenantView && (
            <Button type="button" disabled={busy} onClick={() => setMode('run')}>
              <Play size={15} aria-hidden="true" />
              Run eligible billing
            </Button>
          )}
        </div>
      </div>

      {busy && (
        <p className="invoice-loading-banner" role="status">
          Updating invoice records…
        </p>
      )}

      {/* TAB 1: INVOICES (FILTERS + MASTER-DETAIL) */}
      {(!showBillingRunsTab || pageTab === 'invoices') && (
        <div
          id="invoice-page-panel-invoices"
          role={showBillingRunsTab ? 'tabpanel' : undefined}
          aria-labelledby={showBillingRunsTab ? 'invoice-page-tab-invoices' : undefined}
          className="invoice-section-stack"
        >
          {/* Compact Instant-Apply Filter Bar */}
          <Card className="invoice-filter-card">
            <FilterBar
              hasActiveFilters={hasActiveFilters}
              clearDisabled={busy}
              onClearFilters={clearFilters}
              warning={
                dateRangeInvalid
                  ? '“Due to” must be on or after “Due from” to filter by date range.'
                  : undefined
              }
            >
              <Field label="Document">
                <Select
                  value={doc}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDoc(next);
                    applyFilterValues({
                      documentState: next,
                      paymentState: paid,
                      delinquency: debt,
                      from,
                      to,
                    });
                  }}
                >
                  <option value="">All documents</option>
                  <option value="issued">Issued</option>
                  <option value="void">Void</option>
                  <option value="waived">Waived</option>
                </Select>
              </Field>

              <Field label="Payment status">
                <Select
                  value={paid}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPaid(next);
                    applyFilterValues({
                      documentState: doc,
                      paymentState: next,
                      delinquency: debt,
                      from,
                      to,
                    });
                  }}
                >
                  <option value="">All payment statuses</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="part_paid">Partly paid</option>
                  <option value="paid">Paid</option>
                  <option value="settled">Nothing to pay</option>
                </Select>
              </Field>

              <Field label="Due status">
                <Select
                  value={debt}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDebt(next);
                    applyFilterValues({
                      documentState: doc,
                      paymentState: paid,
                      delinquency: next,
                      from,
                      to,
                    });
                  }}
                >
                  <option value="">All due statuses</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="due_today">Due today</option>
                  <option value="within_grace">In grace period</option>
                  <option value="overdue">Overdue</option>
                  <option value="none">No balance due</option>
                </Select>
              </Field>

              <DateRangeField
                groupLabel="Due date range"
                fromLabel="Due from"
                toLabel="Due to"
                fromValue={from}
                toValue={to}
                onFromChange={(next) => {
                  setFrom(next);
                  applyFilterValues(
                    {
                      documentState: doc,
                      paymentState: paid,
                      delinquency: debt,
                      from: next,
                      to,
                    },
                    220,
                  );
                }}
                onToChange={(next) => {
                  setTo(next);
                  applyFilterValues(
                    {
                      documentState: doc,
                      paymentState: paid,
                      delinquency: debt,
                      from,
                      to: next,
                    },
                    220,
                  );
                }}
              />
            </FilterBar>
          </Card>

          {/* Master-Detail Split */}
          <div className={'invoice-master-detail ' + (selected ? 'has-selection' : '')}>
            <Card
              className="invoice-list-card"
              title={tenantView ? 'My rent invoices' : 'Invoices'}
              subtitle={
                rows.length === 1
                  ? '1 invoice shown'
                  : `${rows.length.toLocaleString()} invoices shown`
              }
            >
              <DataTable
                rows={rows}
                search={true}
                searchOnlyWhenPaginated={true}
                searchLabel="Search invoices"
                placeholder="Search invoice #, tenant, building or room…"
                selectedId={selected?.id ?? null}
                onRowClick={(i) => void open(i.id)}
                hasActiveFilters={hasActiveFilters}
                empty={
                  hasActiveFilters
                    ? 'No matching invoices'
                    : tenantView
                      ? 'No rent invoices yet'
                      : 'No invoices issued yet'
                }
                emptyDescription={
                  tenantView
                    ? 'Your rent invoices will appear here once issued under an active lease.'
                    : cap?.runBilling
                      ? 'Eligible invoices post automatically 7 days before each billing period starts, or you can run billing manually.'
                      : 'Issued rent invoices for your authorized buildings and leases will appear here.'
                }
                emptyAction={
                  hasActiveFilters ? (
                    <Button type="button" variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : cap?.runBilling && !tenantView ? (
                    <Button type="button" onClick={() => setMode('run')}>
                      Run eligible billing
                    </Button>
                  ) : undefined
                }
                columns={[
                  {
                    label: 'Invoice',
                    render: (i) => (
                      <span className="invoice-cell-primary">
                        <strong>{i.invoiceNumber}</strong>
                        <small>
                          {i.tenantName} · {i.propertyName} · {i.unitName}
                        </small>
                        <small
                          className="invoice-cell-period-meta"
                          title={`End date ${formatInvoiceDate(i.endExclusive)} is not included`}
                        >
                          {formatBillingPeriodRange(i.periodStart, i.endExclusive)} · Due{' '}
                          {formatInvoiceDate(i.dueOn)}
                        </small>
                      </span>
                    ),
                  },
                  {
                    label: 'Amount due',
                    className: 'numeric',
                    render: (i) => (
                      <strong className="invoice-cell-amount">
                        {formatInvoiceMoney(i.balanceDue, i.currency)}
                      </strong>
                    ),
                  },
                  {
                    label: 'Status',
                    render: (i) => {
                      const st = deriveInvoiceStatus(i);
                      return (
                        <span className="invoice-status-stack">
                          <Badge tone={st.primaryTone}>{st.primaryLabel}</Badge>
                          {i.documentState === 'issued' && (
                            <span className="invoice-doc-sub">Issued</span>
                          )}
                        </span>
                      );
                    },
                  },
                  {
                    label: 'Action',
                    className: 'numeric',
                    render: (i) => {
                      const isCurrent = selected?.id === i.id;
                      return (
                        <div className="invoice-row-actions">
                          <Button
                            type="button"
                            variant={isCurrent ? 'secondary' : 'ghost'}
                            disabled={busy}
                            aria-current={isCurrent ? 'true' : undefined}
                            onClick={() => void open(i.id)}
                          >
                            {isCurrent ? 'Viewing' : 'Open invoice'}
                          </Button>
                          {canPay(i) && <Button type="button" variant="secondary" disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              setPaymentTarget({ leaseId: i.leaseId, invoiceId: i.id });
                            }}>Record payment</Button>}
                          {canExport && i.documentState === 'issued' && (
                            <Button
                              type="button"
                              variant="ghost"
                              aria-label={`Download PDF for ${i.invoiceNumber}`}
                              title={`Download ${i.invoiceNumber} PDF`}
                              disabled={busy}
                              onClick={() => void downloadInvoice(i)}
                            >
                              <Download size={15} aria-hidden="true" />
                              PDF
                            </Button>
                          )}
                        </div>
                      );
                    },
                  },
                ]}
              />
            </Card>

            {/* Detail Column */}
            <div className="invoice-detail-column">
              {selected && selectedStatus ? (
                <Card className="invoice-detail-card">
                  {/* Detail Header */}
                  <div className="invoice-detail-header">
                    <div className="invoice-detail-identity">
                      <div className="invoice-detail-eyebrow">Invoice details</div>
                      <div className="invoice-detail-title-row">
                        <h2>{selected.invoiceNumber}</h2>
                        <Badge tone={selectedStatus.primaryTone}>
                          {selectedStatus.primaryLabel}
                        </Badge>
                        <span className="badge neutral invoice-doc-badge">
                          {selectedStatus.documentLabel}
                        </span>
                      </div>
                      <p className="invoice-detail-subtitle">
                        {selected.tenantName} · {selected.propertyName} · {selected.unitName}
                      </p>
                    </div>

                    {!tenantView && (
                      <div className="invoice-detail-actions">
                        {canPay(selected) && <Button type="button" disabled={busy}
                          onClick={() => setPaymentTarget({ leaseId: selected.leaseId, invoiceId: selected.id })}>
                          Record payment
                        </Button>}
                        {selected.permissions.manage && selected.documentState === 'issued' && (
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busy}
                            onClick={() => setMode('charge')}
                          >
                            <Plus size={15} aria-hidden="true" />
                            Add invoice charge
                          </Button>
                        )}
                        {selected.permissions.correct && selected.documentState === 'issued' && (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => setMode('correct')}
                          >
                            {selected.permissions.approve
                              ? 'Correct invoice'
                              : 'Request invoice correction'}
                          </Button>
                        )}
                        {selected.permissions.generate && (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              setRetryLeaseId(null);
                              setMode('lease-run');
                            }}
                          >
                            Run this lease billing
                          </Button>
                        )}
                        {canExport && selected.documentState === 'issued' && (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void downloadInvoice(selected)}
                          >
                            <Download size={15} aria-hidden="true" />
                            Download invoice PDF
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Detail Tabs */}
                  <div
                    className="invoice-detail-tabs"
                    role="tablist"
                    aria-label="Selected invoice sections"
                  >
                    {DETAIL_TABS.map((t, index) => {
                      const countBadge =
                        t.id === 'lines'
                          ? selected.lines.length
                          : t.id === 'history' && !tenantView && pendingRequestsCount > 0
                            ? pendingRequestsCount
                            : null;
                      return (
                        <button
                          key={t.id}
                          ref={(el) => {
                            detailTabRefs.current[t.id] = el;
                          }}
                          type="button"
                          role="tab"
                          id={`invoice-tab-${t.id}`}
                          aria-selected={detailTab === t.id}
                          aria-controls={`invoice-tabpanel-${t.id}`}
                          tabIndex={detailTab === t.id ? 0 : -1}
                          className={'invoice-detail-tab ' + (detailTab === t.id ? 'active' : '')}
                          onClick={() => setDetailTab(t.id)}
                          onKeyDown={(e) => handleDetailTabKeyDown(e, index)}
                        >
                          {t.label}
                          {countBadge !== null && (
                            <span
                              className={
                                'invoice-tab-pill ' +
                                (t.id === 'history' && pendingRequestsCount > 0 ? 'alert' : '')
                              }
                            >
                              {t.id === 'history' ? `${countBadge} pending` : countBadge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* SUMMARY TAB */}
                  {detailTab === 'summary' && (
                    <div
                      id="invoice-tabpanel-summary"
                      role="tabpanel"
                      aria-labelledby="invoice-tab-summary"
                      className="invoice-tab-body"
                    >
                      {!tenantView && pendingRequestsCount > 0 && (
                        <div className="invoice-pending-callout" role="status">
                          <span>
                            <strong>
                              {pendingRequestsCount === 1
                                ? '1 correction request is awaiting review.'
                                : `${pendingRequestsCount} correction requests are awaiting review.`}
                            </strong>
                          </span>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setDetailTab('history')}
                          >
                            Review in History
                          </Button>
                        </div>
                      )}

                      {/* Hero Collectible Balance + Breakdown Grid */}
                      <div className="invoice-summary-panel">
                        <div className="invoice-balance-hero">
                          <span>Amount due</span>
                          <strong>{formatInvoiceMoney(selected.balanceDue, selected.currency)}</strong>
                          <small>
                            Net billed {formatInvoiceMoney(selected.netCharges, selected.currency)} minus recorded allocations{' '}
                            {formatInvoiceMoney(selected.amountPaid, selected.currency)}
                          </small>
                        </div>

                        <dl className="invoice-summary-grid" aria-label="Invoice balance breakdown">
                          <div>
                            <dt>Unpaid rent</dt>
                            <dd>{formatInvoiceMoney(selected.rentDue, selected.currency)}</dd>
                          </div>
                          <div>
                            <dt>Unpaid other charges</dt>
                            <dd>{formatInvoiceMoney(selected.additionalCharges, selected.currency)}</dd>
                          </div>
                          <div>
                            <dt>Unpaid late fees</dt>
                            <dd>{formatInvoiceMoney(selected.lateFees, selected.currency)}</dd>
                          </div>
                          <div>
                            <dt>Recorded allocations</dt>
                            <dd>{formatInvoiceMoney(selected.amountPaid, selected.currency)}</dd>
                          </div>
                        </dl>
                      </div>

                      {/* Billing Dates Timeline */}
                      <div className="invoice-dates-section">
                        <div className="invoice-dates-header">
                          <h3>Billing schedule</h3>
                          <span className="invoice-dates-note">
                            Period end date is not included (next period starts on that date)
                          </span>
                        </div>
                        <dl className="invoice-dates-timeline">
                          <div>
                            <dt>Period start</dt>
                            <dd>{formatInvoiceDate(selected.periodStart)}</dd>
                          </div>
                          <div>
                            <dt>Period end</dt>
                            <dd title="End date is not included in this billing period">
                              {formatInvoiceDate(selected.endExclusive)}
                            </dd>
                          </div>
                          <div>
                            <dt>Scheduled issue</dt>
                            <dd>{formatInvoiceDate(selected.scheduledIssueOn)}</dd>
                          </div>
                          <div>
                            <dt>Posted</dt>
                            <dd>{formatInvoiceDate(selected.issueOn)}</dd>
                          </div>
                          <div>
                            <dt>Due</dt>
                            <dd>{formatInvoiceDate(selected.dueOn)}</dd>
                          </div>
                          <div>
                            <dt>Grace ends</dt>
                            <dd>{formatInvoiceDate(selected.graceEndOn)}</dd>
                          </div>
                        </dl>
                      </div>

                      <Alert>
                        {tenantView ? (
                          <>
                            Payments recorded on your lease reduce your collectible balance automatically.
                            Approved waivers or adjustments reduce what is owed without recording a cash
                            receipt.
                          </>
                        ) : (
                          <>
                            {!canPay(selected) && canWritePayments && <>Record other payments in{' '}
                            <Link
                              className="text-link"
                              href="/connected#payments"
                              onClick={() => {
                                window.location.hash = 'payments';
                              }}
                            >
                              Cash records
                            </Link>
                            .{' '}</>}
                            Invoice waivers and adjustments reduce the collectible balance and do not
                            record a cash receipt.
                          </>
                        )}
                      </Alert>
                    </div>
                  )}

                  {/* LINE ITEMS TAB */}
                  {detailTab === 'lines' && (
                    <div
                      id="invoice-tabpanel-lines"
                      role="tabpanel"
                      aria-labelledby="invoice-tab-lines"
                      className="invoice-tab-body"
                    >
                      <p className="invoice-section-note">
                        Original billed amounts stay in history. Approved adjustments update the current
                        amount due{adjustedLinesCount > 0 ? ' (marked Adjusted below)' : ''}.
                      </p>
                      <DataTable
                        search={false}
                        rows={selected.lines}
                        empty="No line items on this invoice"
                        emptyDescription="Issued rent, additional charges, and late fees appear here."
                        columns={[
                          {
                            label: 'Line item',
                            render: (l) => {
                              const changed = amountsDiffer(l.amount, l.netAmount);
                              return (
                                <span className="invoice-line-item-cell">
                                  <span className="invoice-line-title-row">
                                    <strong>{formatLineComponent(l.component)}</strong>
                                    {changed && <Badge tone="amber">Adjusted</Badge>}
                                  </span>
                                  <small>{l.description}</small>
                                </span>
                              );
                            },
                          },
                          {
                            label: 'Original amount',
                            className: 'numeric',
                            render: (l) => formatInvoiceMoney(l.amount, l.currency),
                          },
                          {
                            label: 'Current amount due',
                            className: 'numeric',
                            render: (l) => {
                              const changed = amountsDiffer(l.amount, l.netAmount);
                              return (
                                <strong className={changed ? 'invoice-amount-adjusted' : ''}>
                                  {formatInvoiceMoney(l.netAmount, l.currency)}
                                </strong>
                              );
                            },
                          },
                        ]}
                      />

                      {selected.adjustments.length > 0 && (
                        <div className="invoice-subtable-block">
                          <h3>Approved adjustments</h3>
                          <DataTable
                            search={false}
                            rows={selected.adjustments}
                            columns={[
                              {
                                label: 'Target line',
                                render: (a) => {
                                  const match = selected.lines.find((l) => l.id === a.lineId);
                                  if (match) {
                                    return (
                                      <span>
                                        <strong>{formatLineComponent(match.component)}</strong>
                                        <small>{match.description}</small>
                                      </span>
                                    );
                                  }
                                  return (
                                    <CopyReference
                                      value={a.lineId}
                                      buttonLabel="Copy line ID"
                                      revealLabel={`Line ${a.lineId.slice(0, 8)}…`}
                                    />
                                  );
                                },
                              },
                              {
                                label: 'Posted',
                                render: (a) => formatInvoiceDate(a.postingDate),
                              },
                              {
                                label: 'Adjustment',
                                className: 'numeric',
                                render: (a) => (
                                  <strong>
                                    {formatInvoiceMoney(a.signedAmount, selected.currency)}
                                  </strong>
                                ),
                              },
                            ]}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* CALCULATION TAB */}
                  {detailTab === 'calculation' && (
                    <div
                      id="invoice-tabpanel-calculation"
                      role="tabpanel"
                      aria-labelledby="invoice-tab-calculation"
                      className="invoice-tab-body"
                    >
                      {calc ? (
                        <>
                          <p className="invoice-section-note">
                            These inputs are an immutable snapshot captured when this invoice was issued.
                            Later lease amendments only affect future unissued periods.
                          </p>

                          <dl className="invoice-calc-dl">
                            <div>
                              <dt>{formatBillingCycle(calc.billingCycle)} rent</dt>
                              <dd>
                                {formatInvoiceMoney(
                                  calc.originalRent,
                                  calc.currency,
                                  calc.minorUnits,
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt>Calculated rent for period</dt>
                              <dd>
                                <strong>
                                  {formatInvoiceMoney(
                                    calc.rentAmount,
                                    calc.currency,
                                    calc.minorUnits,
                                  )}
                                </strong>
                              </dd>
                            </div>
                            <div>
                              <dt>Billing period</dt>
                              <dd>
                                {formatBillingPeriodRange(calc.periodStart, calc.endExclusive)}
                                <small>End date {formatInvoiceDate(calc.endExclusive)} is not included</small>
                              </dd>
                            </div>
                            <div>
                              <dt>Proration</dt>
                              <dd>
                                {formatProrationSummary(
                                  calc.prorationRule,
                                  calc.usedDays,
                                  calc.fullDays,
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt>Late fee rule</dt>
                              <dd>
                                {calc.feeEnabled
                                  ? calc.feeType === 'percentage'
                                    ? `${stripNumericTrailingZeros(calc.feeValue)}% of unpaid rent, charged once after the grace period`
                                    : `${formatInvoiceMoney(calc.feeValue, calc.currency, calc.minorUnits)}, charged once after the grace period`
                                  : 'Not enabled on this lease'}
                              </dd>
                            </div>
                          </dl>

                          {selected.feeAssessment && (
                            <div className="invoice-fee-callout">
                              <strong>One-time late fee assessed</strong>
                              <p>
                                Applied on {formatInvoiceDate(selected.feeAssessment.appliedOn)} against
                                unpaid rent of{' '}
                                {formatInvoiceMoney(
                                  selected.feeAssessment.unpaidRentBase,
                                  selected.currency,
                                )}
                                , adding an original fee of{' '}
                                {formatInvoiceMoney(
                                  selected.feeAssessment.feeAmount,
                                  selected.currency,
                                )}
                                . Waiving this fee keeps the assessment record so it is never charged a
                                second time.
                              </p>
                            </div>
                          )}

                          <details className="invoice-tech-details">
                            <summary>Other details</summary>
                            <dl className="invoice-calc-dl technical">
                              <div>
                                <dt>Calendar / timezone</dt>
                                <dd>{calc.timezone || selected.timezone}</dd>
                              </div>
                              <div>
                                <dt>Billing cycle</dt>
                                <dd>{formatBillingCycle(calc.billingCycle)}</dd>
                              </div>
                              <div>
                                <dt>Period index</dt>
                                <dd>{calc.periodIndex}</dd>
                              </div>
                              <div>
                                <dt>Original anchor</dt>
                                <dd>{formatInvoiceDate(calc.originalAnchor)}</dd>
                              </div>
                              <div>
                                <dt>Rounding rule</dt>
                                <dd>{formatRoundingRule(calc.rounding, calc.minorUnits)}</dd>
                              </div>
                              <div>
                                <dt>Committed terms reference</dt>
                                <dd>
                                  <CopyReference
                                    value={calc.termsVersionId}
                                    buttonLabel="Copy reference"
                                  />
                                </dd>
                              </div>
                            </dl>
                          </details>
                        </>
                      ) : (
                        <Empty
                          title="Calculation snapshot loading"
                          description="Saved calculation details for this invoice are being retrieved."
                        />
                      )}
                    </div>
                  )}

                  {/* HISTORY TAB */}
                  {detailTab === 'history' && (
                    <div
                      id="invoice-tabpanel-history"
                      role="tabpanel"
                      aria-labelledby="invoice-tab-history"
                      className="invoice-tab-body"
                    >
                      {!tenantView && selected.requests.length > 0 && (
                        <div className="invoice-subtable-block">
                          <h3>Invoice correction requests</h3>
                          <p className="invoice-section-note">
                            Staff requests require principal landlord approval; stale requests targeting
                            an older invoice version must be rejected and resubmitted.
                          </p>
                          <DataTable
                            search={false}
                            rows={selected.requests}
                            columns={[
                              {
                                label: 'Request',
                                render: (r) => (
                                  <span>
                                    <strong>{formatCorrectionKind(r.kind)}</strong>
                                    <small>{r.reason}</small>
                                  </span>
                                ),
                              },
                              {
                                label: 'Status / target',
                                render: (r) => {
                                  const isStale =
                                    r.state === 'pending' &&
                                    r.expectedInvoiceVersion !== selected.version;
                                  const tone =
                                    r.state === 'applied'
                                      ? 'green'
                                      : r.state === 'rejected'
                                        ? 'red'
                                        : 'amber';
                                  const label =
                                    r.state === 'applied'
                                      ? 'Approved'
                                      : r.state === 'rejected'
                                        ? 'Rejected'
                                        : 'Pending';
                                  return (
                                    <span>
                                      <Badge tone={tone}>{label}</Badge>
                                      <small>
                                        Version {r.expectedInvoiceVersion}
                                        {isStale
                                          ? ' · Stale — reject and request on current version'
                                          : ''}
                                      </small>
                                    </span>
                                  );
                                },
                              },
                              {
                                label: 'Action',
                                className: 'numeric',
                                render: (r) =>
                                  r.state === 'pending' && selected.permissions.approve ? (
                                    <div className="invoice-row-actions">
                                      <Button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setRequest(r);
                                          setMode('apply');
                                        }}
                                      >
                                        Approve invoice correction
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="danger"
                                        disabled={busy}
                                        onClick={() => {
                                          setRequest(r);
                                          setMode('reject');
                                        }}
                                      >
                                        Reject invoice correction
                                      </Button>
                                    </div>
                                  ) : (
                                    <span className="invoice-recorded-label">Recorded</span>
                                  ),
                              },
                            ]}
                          />
                        </div>
                      )}

                      <div className="invoice-subtable-block">
                        <h3>Invoice history</h3>
                        <DataTable
                          search={false}
                          rows={selected.events}
                          empty="No history events recorded"
                          emptyDescription="Issuance, added charges, late fees, and approved corrections appear here."
                          columns={[
                            {
                              label: 'Event',
                              render: (e) => <strong>{formatInvoiceEventName(e.type)}</strong>,
                            },
                            {
                              label: 'Recorded',
                              render: (e) => formatInvoiceDateTime(e.occurredAt),
                            },
                            ...(!tenantView
                              ? [
                                  {
                                    label: 'Reason / details',
                                    render: (e: InvoiceDetail['events'][number]) =>
                                      e.reason ?? 'Recorded',
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </div>
                    </div>
                  )}
                </Card>
              ) : (
                <Card className="invoice-empty-detail-card">
                  <Empty
                    title="Select an invoice to inspect"
                    description={
                      rows.length > 0
                        ? 'Choose “Open invoice” on any row in the list to view its balance summary, line items, saved calculation snapshot and audit history.'
                        : tenantView
                          ? 'Once an invoice is issued for your lease, open it here to review charges and dates.'
                          : 'Issue or filter invoices on the left to inspect individual balances, calculations and history.'
                    }
                  />
                </Card>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACCOUNT-WIDE BILLING RUNS */}
      {showBillingRunsTab && pageTab === 'runs' && (
        <div
          id="invoice-page-panel-runs"
          role="tabpanel"
          aria-labelledby="invoice-page-tab-runs"
        >
          <Card
            title="Billing runs"
            subtitle="Account-wide scheduled and manual billing status per active lease. Retrying a lease never duplicates an already-issued period."
          >
            <DataTable
              search={false}
              rows={runs}
              empty="No billing runs scheduled yet"
              emptyDescription="Active leases automatically register background billing schedules here. You can also trigger an account-wide billing check manually."
              emptyAction={
                <Button type="button" onClick={() => setMode('run')}>
                  Run eligible billing
                </Button>
              }
              columns={[
                {
                  label: 'Lease',
                  render: (r) => {
                    const info = leaseLookup.current.get(r.leaseId);
                    if (info) {
                      return (
                        <span>
                          <strong>
                            {info.tenantName} · {info.unitName}
                          </strong>
                          <small>{info.propertyName}</small>
                        </span>
                      );
                    }
                    return (
                      <CopyReference
                        value={r.leaseId}
                        buttonLabel="Copy lease ID"
                        revealLabel={`Lease ${r.leaseId.slice(0, 8)}…`}
                      />
                    );
                  },
                },
                {
                  label: 'Status',
                  render: (r) => {
                    const st = formatBillingRunState(r.state);
                    return <Badge tone={st.tone}>{st.label}</Badge>;
                  },
                },
                {
                  label: 'Last completed',
                  render: (r) =>
                    r.lastCompletedAt ? formatInvoiceDateTime(r.lastCompletedAt) : 'Not yet run',
                },
                {
                  label: 'Next check',
                  render: (r) => formatInvoiceDateTime(r.nextRunAt),
                },
                {
                  label: 'Outcome',
                  render: (r) => r.lastErrorCode ?? 'No errors',
                },
                {
                  label: 'Action',
                  className: 'numeric',
                  render: (r) =>
                    r.state === 'failed' || r.lastErrorCode ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          setRetryLeaseId(r.leaseId);
                          setMode('lease-run');
                        }}
                      >
                        Retry billing
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          setRetryLeaseId(r.leaseId);
                          setMode('lease-run');
                        }}
                      >
                        Run lease billing
                      </Button>
                    ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {/* EXISTING CONFIRMATION DRAWERS (UNCHANGED WORKFLOWS) */}
      {selected && mode === 'charge' && (
        <Drawer
          title="Add invoice charge"
          description="Append a positive itemized charge in the invoice currency. Existing lines stay unchanged."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Add charge"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const description = String(f.get('description'));
              await invoicesClient.charge(
                accountId,
                selected,
                description,
                String(f.get('amount')),
              );
              await done(`Added charge "${description}" to ${selected.invoiceNumber}.`);
            }}
          >
            <Field label="Charge description">
              <Input name="description" required maxLength={255} />
            </Field>
            <Field label={'Charge amount in ' + selected.currency}>
              <Input name="amount" required inputMode="decimal" />
            </Field>
          </Form>
        </Drawer>
      )}

      {selected && mode === 'correct' && (
        <CorrectionForm
          invoice={selected}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            const r = await invoicesClient.correct(accountId, selected, input);
            await done(
              r.state === 'applied'
                ? 'Invoice correction applied with retained history.'
                : 'Invoice correction request submitted for landlord approval.',
            );
          }}
        />
      )}

      {selected && request && ['apply', 'reject'].includes(mode ?? '') && (
        <Drawer
          title={mode === 'apply' ? 'Approve invoice correction' : 'Reject invoice correction'}
          description="The original request and current financial version are checked again when this decision executes."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm correction decision"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await invoicesClient.decide(
                accountId,
                selected,
                request,
                mode === 'apply' ? 'apply' : 'reject',
                String(f.get('reason')),
              );
              await done('Invoice correction decision recorded.');
            }}
          >
            <p>
              {formatCorrectionKind(request.kind)} · {request.reason}
            </p>
            <Reason label="Decision reason" />
            <Confirm />
          </Form>
        </Drawer>
      )}

      {['run', 'lease-run'].includes(mode ?? '') && (
        <Drawer
          title="Run contractual billing"
          description="Generate only eligible canonical periods and one-time fees after grace. Existing posted sources are preserved."
          onClose={() => {
            setMode(null);
            setRetryLeaseId(null);
          }}
        >
          <Form
            submit="Run billing"
            onCancel={() => {
              setMode(null);
              setRetryLeaseId(null);
            }}
            onSubmit={async (f) => {
              const targetLease = mode === 'lease-run' ? (retryLeaseId ?? selected?.leaseId) : undefined;
              const r = await invoicesClient.run(
                accountId,
                targetLease,
                f.get('next') === 'on' ? (nextBatch ?? undefined) : undefined,
              );
              if (mode === 'run') setNextBatch(r.nextAfter);
              const created = r.results.reduce((n, x) => n + x.created, 0),
                fees = r.results.reduce((n, x) => n + x.fees, 0);
              await done(
                created === 0 && fees === 0
                  ? 'Billing check complete: no new invoices or late fees were due.'
                  : `Billing run completed: ${created} ${created === 1 ? 'invoice' : 'invoices'} and ${fees} late ${fees === 1 ? 'fee' : 'fees'} posted.`,
              );
            }}
          >
            {mode === 'run' && (
              <>
                <p>
                  A run processes up to 20 authorized leases. Additional batches and long catch-up
                  work can be continued safely.
                </p>
                {nextBatch && (
                  <label className="confirm">
                    <input type="checkbox" name="next" defaultChecked />
                    Continue with the next lease batch
                  </label>
                )}
              </>
            )}
          </Form>
        </Drawer>
      )}
      {paymentTarget && paymentOptions && <RecordPaymentDrawer accountId={accountId} timezone={accountTimezone}
        target={paymentTarget} optionsState={paymentOptionsState} canWrite={canWritePayments}
        onCancel={() => setPaymentTarget(null)}
        onRecorded={(text) => {
          setPaymentTarget(null);
          setMessage(text);
          void load();
        }}
        onCreditApplied={() => void load()} />}
    </section>
  );
}

function CorrectionForm({
  invoice,
  onCancel,
  onSave,
}: {
  invoice: InvoiceDetail;
  onCancel: () => void;
  onSave: (input: {
    kind: string;
    lineId: string | null;
    signedAmount: string | null;
    reason: string;
  }) => Promise<void>;
}) {
  const [kind, setKind] = useState('adjustment');
  return (
    <Drawer
      title={invoice.permissions.approve ? 'Correct invoice' : 'Request invoice correction'}
      description={
        invoice.permissions.approve
          ? 'Confirm your own authorized correction with a reason. Original sources remain unchanged.'
          : 'Your request remains pending until the principal landlord approves the current target.'
      }
      onClose={onCancel}
    >
      <Form
        submit="Confirm invoice correction"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            kind,
            lineId: kind === 'adjustment' ? String(f.get('line')) : null,
            signedAmount: kind === 'adjustment' ? String(f.get('amount')) : null,
            reason: String(f.get('reason')),
          })
        }
      >
        <Field label="Correction type">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="adjustment">Adjust an amount due line</option>
            <option value="void">Void invoice</option>
            <option value="waive">Waive invoice balance</option>
            {invoice.feeAssessment && <option value="fee_waiver">Waive remaining late fee</option>}
          </Select>
        </Field>
        {kind === 'adjustment' && (
          <>
            <Field label="Invoice line to adjust">
              <Select name="line" required defaultValue="">
                <option value="">Choose a line</option>
                {invoice.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {formatLineComponent(l.component)} · {l.description} ·{' '}
                    {formatInvoiceMoney(l.netAmount, l.currency)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={'Signed adjustment in ' + invoice.currency}
              hint="Use a minus sign for a reduction. The amount due cannot become negative."
            >
              <Input name="amount" required inputMode="decimal" />
            </Field>
          </>
        )}
        <Reason label="Invoice correction reason" />
        <Confirm />
      </Form>
    </Drawer>
  );
}

function Reason({ label }: { label: string }) {
  return (
    <Field label={label}>
      <Input name="reason" required minLength={3} maxLength={1000} />
    </Field>
  );
}

function Confirm() {
  return (
    <label className="confirm">
      <input type="checkbox" required />I confirm this invoice action.
    </label>
  );
}
