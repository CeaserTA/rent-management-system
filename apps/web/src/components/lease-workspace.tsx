'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import {
  leasesClient,
  type Lease,
  type LeaseDetail,
  type LeaseTerms,
  type LeaseOptions,
  type LeaseFile,
  type MoveOut,
  type Schedule,
  type LeaseInput,
} from '@/lib/leases-client';
import {
  formatBillingCycle,
  formatDate,
  formatDateRange,
  formatDateTime,
  formatEnumLabel,
  formatLeaseEventName,
  formatLeaseSourceKind,
  formatMoney,
  formatMoveOutCheck,
  formatProrationSummary,
  isCompleteIsoDate,
  stripNumericTrailingZeros,
} from '@/lib/display';
import { foundationClient } from '@/lib/foundation-client';
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyReference,
  DataTable,
  DateInput,
  DisabledActionHint,
  Drawer,
  Empty,
  Field,
  FileUploadBox,
  FilterBar,
  Form,
  Input,
  RefreshButton,
  Select,
} from './ui';

type LeaseDetailTab = 'summary' | 'schedule' | 'documents' | 'history' | 'moveout';

export function LeaseWorkspace({
  accountId,
  tenantView = false,
  moveOutView = false,
  children,
  onChanged,
}: {
  accountId: string;
  tenantView?: boolean;
  moveOutView?: boolean;
  children?: (displayLeases: readonly Lease[]) => ReactNode;
  onChanged?: () => void;
}) {
  const [cap, setCap] = useState<{ readLeases: boolean; createLease: boolean } | null>(null),
    [rows, setRows] = useState<Lease[]>([]),
    [selected, setSelected] = useState<LeaseDetail | null>(null),
    [options, setOptions] = useState<LeaseOptions>({ units: [], tenants: [] }),
    [files, setFiles] = useState<LeaseFile[]>([]),
    [moveout, setMoveout] = useState<MoveOut | null>(null),
    [schedule, setSchedule] = useState<Schedule | null>(null),
    [detailTab, setDetailTab] = useState<LeaseDetailTab>('summary'),
    [mode, setMode] = useState<string | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [state, setState] = useState(''),
    [expiry, setExpiry] = useState(''),
    [upload, setUpload] = useState<File | null>(null);

  const seq = useRef(0),
    filter = useRef<Record<string, string>>({}),
    selectedId = useRef<string | null>(null),
    expiryTimer = useRef<number | null>(null),
    tabRefs = useRef<Record<LeaseDetailTab, HTMLButtonElement | null>>({
      summary: null,
      schedule: null,
      documents: null,
      history: null,
      moveout: null,
    });

  async function open(id: string) {
    const n = ++seq.current;
    const switchingLease = selectedId.current !== id;
    selectedId.current = id;
    if (switchingLease) setDetailTab('summary');
    setSelected(null);
    setSchedule(null);
    setFiles([]);
    setMoveout(null);
    setUpload(null);
    setBusy(true);
    setError('');
    try {
      const d = await leasesClient.detail(accountId, id),
        p = await leasesClient.preview(accountId, id);
      if (n !== seq.current) return;
      setSelected(d);
      setSchedule(p);
      const [f, m] = await Promise.all([
        tenantView || d.permissions.documents
          ? leasesClient.files(accountId, id)
          : Promise.resolve([]),
        tenantView ? Promise.resolve(null) : leasesClient.moveout(accountId, id),
      ]);
      if (n === seq.current) {
        setFiles(f);
        setMoveout(m);
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }

  async function load(id?: string) {
    const n = ++seq.current;
    setBusy(true);
    setError('');
    try {
      const c = await leasesClient.capabilities(accountId);
      if (n !== seq.current) return;
      setCap(c);
      if (!c.readLeases) {
        setRows([]);
        setSelected(null);
        return;
      }
      const list = await leasesClient.list(accountId, filter.current);
      if (n !== seq.current) return;
      setRows(list);
      const chosen = id ?? selectedId.current;
      if (chosen && list.some((l) => l.id === chosen)) await open(chosen);
      else {
        setSelected(null);
        selectedId.current = null;
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
      selectedId.current = null;
      if (expiryTimer.current) window.clearTimeout(expiryTimer.current);
    };
  }, [accountId]);

  function applyFilters(nextState: string, nextExpiry: string, debounceMs = 0) {
    if (expiryTimer.current) window.clearTimeout(expiryTimer.current);
    if (nextExpiry && !isCompleteIsoDate(nextExpiry)) return;
    const run = () => {
      filter.current = { state: nextState, expiryOnOrBefore: nextExpiry };
      void load();
    };
    if (debounceMs > 0) {
      expiryTimer.current = window.setTimeout(run, debounceMs);
    } else {
      run();
    }
  }

  function clearFilters() {
    if (expiryTimer.current) window.clearTimeout(expiryTimer.current);
    setState('');
    setExpiry('');
    filter.current = {};
    void load();
  }

  async function done(text: string, id = selectedId.current ?? undefined) {
    setMode(null);
    setMessage(text);
    await load(id);
    onChanged?.();
  }

  async function prepare(next: string) {
    setError('');
    try {
      if (next === 'create') setOptions(await leasesClient.options(accountId));
      setMode(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (cap && !cap.readLeases) return null;

  const hasActiveFilters = Boolean(state || expiry);
  const showDocumentsTab = Boolean(selected && (tenantView || selected.permissions.documents));
  const showMoveOutTab = Boolean(
    selected && !tenantView && (moveout || (selected.permissions.moveout && selected.storedState === 'active')),
  );

  const visibleTabs: { id: LeaseDetailTab; label: string; count?: number }[] = [
    { id: 'summary', label: 'Summary' },
    { id: 'schedule', label: 'Rent schedule' },
    ...(showDocumentsTab
      ? [{ id: 'documents' as const, label: 'Documents', count: files.length }]
      : []),
    { id: 'history', label: 'History', count: selected?.termsVersions.length },
    ...(showMoveOutTab ? [{ id: 'moveout' as const, label: 'Move-out' }] : []),
  ];

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const next = visibleTabs[(idx + dir + visibleTabs.length) % visibleTabs.length].id;
    setDetailTab(next);
    tabRefs.current[next]?.focus();
  }

  const predecessorLease = selected?.previousLeaseId
    ? rows.find((r) => r.id === selected.previousLeaseId)
    : undefined;

  return (
    <section className="lease-workspace" aria-label={tenantView ? 'My leases' : 'Leases workspace'}>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      <Card
        title={tenantView ? 'My leases' : 'Leases'}
        subtitle={
          tenantView
            ? 'Your rental terms, schedule previews and shared lease documents.'
            : 'Lease agreements, rent terms, renewal history and move-out readiness.'
        }
        action={
          <div className="inline-actions">
            <RefreshButton label="Refresh leases" busy={busy} onClick={() => void load()} />
            {cap?.createLease && (
              <Button variant={moveOutView ? 'secondary' : 'primary'} disabled={busy} onClick={() => void prepare('create')}>
                <Plus size={16} aria-hidden="true" />
                Create lease
              </Button>
            )}
          </div>
        }
      >
        <FilterBar
          hasActiveFilters={hasActiveFilters}
          clearDisabled={busy}
          onClearFilters={clearFilters}
        >
          <Field label="Status">
            <Select
              value={state}
              onChange={(e) => {
                const next = e.target.value;
                setState(next);
                applyFilters(next, expiry);
              }}
            >
              <option value="">All statuses</option>
              {['draft', 'scheduled', 'active', 'expired', 'cancelled'].map((x) => (
                <option key={x} value={x}>
                  {formatEnumLabel(x)}
                </option>
              ))}
            </Select>
          </Field>
          <DateInput
            label="Ends on or before"
            value={expiry}
            placeholder="Any end date"
            onChange={(next) => {
              setExpiry(next);
              applyFilters(state, next, 220);
            }}
          />
        </FilterBar>
      </Card>

      {busy && <p className="invoice-loading-banner" role="status">Updating lease records…</p>}

      <div className="app-master-detail">
        <Card
          className="lease-list-card"
          title={tenantView ? 'Your lease agreements' : 'Lease list'}
          subtitle={rows.length === 1 ? '1 lease shown' : `${rows.length.toLocaleString()} leases shown`}
        >
          <DataTable
            rows={rows}
            search={true}
            searchOnlyWhenPaginated={true}
            searchLabel="Search leases"
            placeholder="Search tenant, building or unit…"
            selectedId={selected?.id ?? null}
            onRowClick={(l) => void open(l.id)}
            hasActiveFilters={hasActiveFilters}
            empty={
              hasActiveFilters
                ? 'No matching leases'
                : tenantView
                  ? 'No active leases yet'
                  : 'No leases created yet'
            }
            emptyDescription={
              tenantView
                ? 'Your active lease agreement will appear here once shared by your landlord.'
                : 'Create a lease draft to agree rent, deposit terms and occupancy dates for a tenant and unit.'
            }
            emptyAction={
              hasActiveFilters ? (
                <Button type="button" variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : cap?.createLease ? (
                <Button type="button" variant={moveOutView ? 'secondary' : 'primary'} onClick={() => void prepare('create')}>
                  Create lease
                </Button>
              ) : undefined
            }
            columns={[
              {
                label: 'Tenancy',
                render: (l) => (
                  <span className="invoice-cell-primary" data-lease-id={l.id}>
                    <strong title={l.tenantName} className="lease-tenant-name">{l.tenantName}</strong>
                    <small>
                      {l.propertyName} · {l.unitName}
                    </small>
                  </span>
                ),
              },
              {
                label: 'Dates',
                render: (l) => (
                  <span
                    className="lease-date-range"
                    title={
                      l.endExclusive
                        ? `End date ${formatDate(l.endExclusive)} is not included`
                        : undefined
                    }
                  >
                    {formatDate(l.startOn)} – {l.endExclusive ? formatDate(l.endExclusive) : 'open-ended'}
                  </span>
                ),
              },
              {
                label: 'Status',
                render: (l) => <Badge>{formatEnumLabel(l.state)}</Badge>,
              },
              {
                label: 'Action',
                className: 'numeric',
                render: (l) => {
                  const isCurrent = selected?.id === l.id;
                  return (
                    <Button
                      type="button"
                      variant={isCurrent ? 'secondary' : 'ghost'}
                      disabled={busy}
                      aria-current={isCurrent ? 'true' : undefined}
                      onClick={() => void open(l.id)}
                    >
                      {isCurrent ? 'Viewing' : 'Open lease'}
                    </Button>
                  );
                },
              },
            ]}
          />
        </Card>

        <div className="lease-detail-column">
          {selected ? (
            <Card className="invoice-detail-card">
              <div className="invoice-detail-header">
                <div className="invoice-detail-identity">
                  <div className="invoice-detail-eyebrow">Selected tenancy</div>
                  <div className="invoice-detail-title-row">
                    <h2>Lease details</h2>
                    <Badge>{formatEnumLabel(selected.state)}</Badge>
                    <span className="badge neutral invoice-doc-badge">{selected.currency}</span>
                  </div>
                  <p className="invoice-detail-subtitle">
                    {selected.tenantName} · {selected.propertyName} · {selected.unitName}
                  </p>
                </div>

                {!tenantView && (
                  <div className="invoice-detail-actions">
                    {selected.permissions.activate && selected.storedState === 'draft' && (
                      <Button disabled={busy} onClick={() => setMode('activate')}>
                        Activate lease
                      </Button>
                    )}
                    {selected.permissions.manage && selected.storedState === 'draft' && (
                      <Button variant="secondary" disabled={busy} onClick={() => setMode('edit')}>
                        Edit draft terms
                      </Button>
                    )}
                    {selected.permissions.manage && selected.storedState === 'draft' && (
                      <Button variant="danger" disabled={busy} onClick={() => setMode('cancel')}>
                        Cancel draft
                      </Button>
                    )}
                    {selected.permissions.manage && selected.storedState === 'active' && (
                      <>
                        <DisabledActionHint
                          disabled={busy || !selected.endExclusive}
                          reason={
                            !selected.endExclusive
                              ? 'Open-ended leases do not need a renewal; add an end date to create a linked renewal.'
                              : undefined
                          }
                        >
                          <Button
                            disabled={busy || !selected.endExclusive}
                            disabledReason={
                              !selected.endExclusive
                                ? 'Open-ended leases do not need a renewal; add an end date to create a linked renewal.'
                                : undefined
                            }
                            onClick={() => setMode('renew')}
                          >
                            Create linked renewal
                          </Button>
                        </DisabledActionHint>
                        <Button variant="secondary" disabled={busy} onClick={() => setMode('amend')}>
                          Amend future terms
                        </Button>
                      </>
                    )}
                    {selected.permissions.moveout && selected.storedState === 'active' && (
                      <Button variant="secondary" disabled={busy} onClick={() => {
                        if (moveout) setDetailTab('moveout');
                        setMode('moveout');
                      }}>
                        Record move-out review
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <div className="app-detail-tabs" role="tablist" aria-label="Lease sections">
                {visibleTabs.map((t, idx) => (
                  <button
                    key={t.id}
                    ref={(el) => {
                      tabRefs.current[t.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`lease-tab-${t.id}`}
                    aria-selected={detailTab === t.id}
                    aria-controls={`lease-tabpanel-${t.id}`}
                    tabIndex={detailTab === t.id ? 0 : -1}
                    className={'app-detail-tab ' + (detailTab === t.id ? 'active' : '')}
                    onClick={() => setDetailTab(t.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  >
                    {t.label}
                    {typeof t.count === 'number' && (
                      <span className="invoice-tab-pill">{t.count}</span>
                    )}
                  </button>
                ))}
              </div>

              {detailTab === 'summary' && (
                <div
                  id="lease-tabpanel-summary"
                  role="tabpanel"
                  aria-labelledby="lease-tab-summary"
                  className="app-tab-body"
                >

                  <dl className="invoice-calc-dl">
                    <div>
                      <dt>{formatBillingCycle(selected.terms.billingCycle)} rent</dt>
                      <dd>
                        <strong>{formatMoney(selected.terms.rent, selected.currency)}</strong>
                      </dd>
                    </div>
                    <div>
                      <dt>Expected security deposit</dt>
                      <dd>
                        <strong>
                          {formatMoney(
                            selected.deposit.expectedAmount ?? selected.terms.deposit,
                            selected.currency,
                          )}
                        </strong>
                      </dd>
                    </div>
                    <div>
                      <dt>Lease dates</dt>
                      <dd>
                        {formatDateRange(selected.startOn, selected.endExclusive)}
                        {selected.endExclusive && (
                          <small>
                            End date {formatDate(selected.endExclusive)} is not included
                          </small>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Due date rule</dt>
                      <dd>
                        {selected.terms.billingCycle === 'weekly'
                          ? 'First day of each weekly period'
                          : `Day ${selected.terms.dueDay} of each billing period`}
                      </dd>
                    </div>
                    <div>
                      <dt>Grace period</dt>
                      <dd>
                        {selected.terms.graceDays}{' '}
                        {selected.terms.graceDays === 1 ? 'day' : 'days'}
                      </dd>
                    </div>
                    <div>
                      <dt>Late fee rule</dt>
                      <dd>
                        {selected.terms.feeEnabled
                          ? selected.terms.feeType === 'percentage'
                            ? `${stripNumericTrailingZeros(selected.terms.feeValue)}% of unpaid rent, charged once after grace`
                            : `${formatMoney(selected.terms.feeValue, selected.currency)}, charged once after grace`
                          : 'None'}
                      </dd>
                    </div>
                    <div>
                      <dt>Proration</dt>
                      <dd>{formatProrationSummary(selected.terms.prorationRule)}</dd>
                    </div>
                    <div>
                      <dt>Agreed advance periods</dt>
                      <dd>
                        {selected.terms.advancePeriods}{' '}
                        {selected.terms.advancePeriods === 1 ? 'period' : 'periods'}
                      </dd>
                    </div>
                    {selected.previousLeaseId && (
                      <div>
                        <dt>Linked predecessor</dt>
                        <dd>
                          {predecessorLease ? (
                            <span>
                              <strong>
                                {predecessorLease.tenantName} · {predecessorLease.unitName}
                              </strong>
                              <small>
                                {formatDateRange(
                                  predecessorLease.startOn,
                                  predecessorLease.endExclusive,
                                )}
                              </small>
                            </span>
                          ) : null}
                          <CopyReference
                            value={selected.previousLeaseId}
                            buttonLabel="Copy predecessor ID"
                            revealLabel={
                              predecessorLease
                                ? undefined
                                : `Lease ${selected.previousLeaseId.slice(0, 8)}…`
                            }
                          />
                        </dd>
                      </div>
                    )}
                  </dl>

                  {!tenantView ? (
                    <Alert>
                      Manage security deposit receipts, deductions and refunds in{' '}
                      <Link
                        className="text-link"
                        href="/connected#deposits"
                        onClick={() => {
                          window.location.hash = 'deposits';
                        }}
                      >
                        Deposits
                      </Link>
                      , and record rent collections in{' '}
                      <Link
                        className="text-link"
                        href="/connected#payments"
                        onClick={() => {
                          window.location.hash = 'payments';
                        }}
                      >
                        Cash records
                      </Link>
                      . Reaching a lease end date or recording a move-out notice keeps the unit
                      occupied until final move-out completion.
                    </Alert>
                  ) : (
                    <Alert>
                      Security deposits are held separately from rent. Review your issued rent bills
                      on the Invoices section below.
                    </Alert>
                  )}

                  <details className="invoice-tech-details">
                    <summary>Technical details</summary>
                    <dl className="invoice-calc-dl technical">
                      <div>
                        <dt>Calendar / timezone</dt>
                        <dd>{selected.timezone}</dd>
                      </div>
                      <div>
                        <dt>Month-end rule</dt>
                        <dd>
                          {selected.terms.billingCycle === 'weekly'
                            ? 'Due at period start (offset 0)'
                            : `Day ${selected.terms.dueDay}, clamped to the last day of shorter months`}
                        </dd>
                      </div>
                      <div>
                        <dt>Lease reference</dt>
                        <dd>
                          <CopyReference value={selected.id} buttonLabel="Copy lease ID" />
                        </dd>
                      </div>
                    </dl>
                  </details>
                </div>
              )}

              {detailTab === 'schedule' && (
                <div
                  id="lease-tabpanel-schedule"
                  role="tabpanel"
                  aria-labelledby="lease-tab-schedule"
                  className="app-tab-body"
                >
                  <div className="invoice-subtable-block">
                    <h3>Rent schedule preview</h3>
                    <p className="invoice-section-note">
                      Projected billing periods based on saved lease terms. Actual bills post on the{' '}
                      {!tenantView ? (
                        <Link
                          className="text-link"
                          href="/connected#invoices"
                          onClick={() => {
                            window.location.hash = 'invoices';
                          }}
                        >
                          Invoices
                        </Link>
                      ) : (
                        'Invoices'
                      )}{' '}
                      page.
                    </p>
                    <DataTable
                      search={false}
                      pageSize={12}
                      rows={(schedule?.items ?? []).map((r) => ({ ...r, id: String(r.index) }))}
                      hasMore={schedule?.nextIndex !== null && schedule?.nextIndex !== undefined}
                      onLoadMore={async () => {
                        if (!schedule || schedule.nextIndex === null) return false;
                        const id = selected.id;
                        const n = seq.current;
                        try {
                          const next = await leasesClient.preview(
                            accountId,
                            id,
                            schedule.nextIndex,
                          );
                          if (n === seq.current && id === selectedId.current) {
                            setSchedule((prev) =>
                              prev
                                ? {
                                    ...next,
                                    items: [...prev.items, ...next.items],
                                  }
                                : next,
                            );
                            return true;
                          }
                        } catch (e) {
                          if (n === seq.current) setError((e as Error).message);
                        }
                        return false;
                      }}
                      empty="No rent periods scheduled"
                      emptyDescription="Rent periods appear here from the lease start date and billing cycle."
                      columns={[
                        {
                          label: 'Billing period',
                          render: (r) => (
                            <span>
                              <strong>{formatDateRange(r.startOn, r.endExclusive)}</strong>
                              <small>
                                {r.partial ? 'Prorated partial period · ' : ''}End date{' '}
                                {formatDate(r.endExclusive)} not included
                              </small>
                            </span>
                          ),
                        },
                        {
                          label: 'Issue / due / grace',
                          render: (r) => (
                            <span>
                              Issued {formatDate(r.issueOn)}
                              <small>
                                Due {formatDate(r.dueOn)} · Grace ends {formatDate(r.graceEndOn)}
                              </small>
                            </span>
                          ),
                        },
                        {
                          label: 'Preview rent',
                          className: 'numeric',
                          render: (r) => <strong>{formatMoney(r.amount, r.currency)}</strong>,
                        },
                      ]}
                    />
                  </div>
                </div>
              )}

              {detailTab === 'documents' && showDocumentsTab && (
                <div
                  id="lease-tabpanel-documents"
                  role="tabpanel"
                  aria-labelledby="lease-tab-documents"
                  className="app-tab-body"
                >
                  <div className="invoice-subtable-block">
                    <h3>Lease documents</h3>
                    <p className="invoice-section-note">
                      Only clean, verified documents can be attached to the lease and shared with
                      the tenant.
                    </p>
                    {!tenantView && selected.storedState !== 'cancelled' && (
                      <FileUploadBox
                        label="Private lease document"
                        hint="PDF, JPG or PNG file, up to 10 MB."
                        chosenFile={upload}
                        busy={busy}
                        uploadLabel="Upload lease document"
                        disabledReason={
                          !upload ? 'Choose a PDF, JPG or PNG file to upload.' : undefined
                        }
                        onFileChange={setUpload}
                        onUpload={() => {
                          if (!upload) return;
                          const d = selected;
                          setBusy(true);
                          setError('');
                          void foundationClient
                            .upload(accountId, d.id, upload)
                            .then(() =>
                              done(
                                'Upload recorded. A clean scan is required before attachment.',
                                d.id,
                              ),
                            )
                            .catch(async (e) => {
                              setError((e as Error).message);
                              try {
                                const current = await leasesClient.files(accountId, d.id);
                                if (selectedId.current === d.id) setFiles(current);
                              } catch {
                                // Ignore secondary refresh error
                              }
                            })
                            .finally(() => setBusy(false));
                        }}
                      />
                    )}
                    <DataTable
                      search={false}
                      rows={files}
                      empty="No lease documents uploaded yet."
                      emptyDescription={
                        tenantView
                          ? 'Signed agreements and addenda attached by your landlord will appear here.'
                          : 'Upload a signed lease agreement or addendum above to scan and attach it.'
                      }
                      columns={[
                        { label: 'Document', render: (f) => <strong>{f.filename}</strong> },
                        {
                          label: 'Scan / status',
                          render: (f) => (
                            <span>
                              <Badge>{formatEnumLabel(f.scanState)}</Badge>
                              <small>
                                {f.attachmentId ? 'Attached to lease' : 'Not yet attached'}
                              </small>
                            </span>
                          ),
                        },
                        {
                          label: 'Action',
                          className: 'numeric',
                          render: (f) => (
                            <div className="invoice-row-actions">
                              {f.scanState === 'clean' && (
                                <Button
                                  variant="ghost"
                                  onClick={async () => {
                                    try {
                                      await foundationClient.download(accountId, f);
                                    } catch (e) {
                                      setError((e as Error).message);
                                    }
                                  }}
                                >
                                  Download lease document
                                </Button>
                              )}
                              {!tenantView && f.scanState === 'quarantine' && (
                                <Button
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setError('');
                                    try {
                                      await foundationClient.request(
                                        '/accounts/' + accountId + '/files/' + f.id + '/complete',
                                        {
                                          method: 'POST',
                                          headers: {
                                            'Idempotency-Key': crypto.randomUUID(),
                                            'If-Match': String(f.version),
                                          },
                                          body: '{}',
                                        },
                                      );
                                      await done('Document scan completed.');
                                    } catch (e) {
                                      setError((e as Error).message);
                                      try {
                                        setFiles(await leasesClient.files(accountId, selected.id));
                                      } catch {
                                        // Ignore refresh failure
                                      }
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  Retry document scan
                                </Button>
                              )}
                              {!tenantView && !f.attachmentId && f.scanState === 'clean' && (
                                <Button
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={async () => {
                                    try {
                                      await leasesClient.attach(accountId, selected, f.id);
                                      await done('Clean document attached to the lease.');
                                    } catch (e) {
                                      setError((e as Error).message);
                                    }
                                  }}
                                >
                                  Attach clean document
                                </Button>
                              )}
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>
                </div>
              )}

              {detailTab === 'history' && (
                <div
                  id="lease-tabpanel-history"
                  role="tabpanel"
                  aria-labelledby="lease-tab-history"
                  className="app-tab-body"
                >
                  <div className="invoice-subtable-block">
                    <h3>Lease terms history</h3>
                    <p className="invoice-section-note">
                      Every saved terms revision is retained; linked renewals create a separate
                      lease agreement.
                    </p>
                    <DataTable
                      search={false}
                      rows={selected.termsVersions}
                      empty="No terms revisions recorded"
                      emptyDescription="Saved initial terms and future amendments appear here."
                      columns={[
                        {
                          label: 'Revision / effective from',
                          render: (t) => (
                            <span>
                              <strong>
                                Revision {t.versionNumber} ·{' '}
                                {formatLeaseSourceKind(
                                  t.sourceKind,
                                  Boolean(selected.baseTermsId && t.id === selected.baseTermsId),
                                )}
                              </strong>
                              <small>Effective {formatDate(t.effectiveFrom)}</small>
                            </span>
                          ),
                        },
                        {
                          label: 'Cycle / proration',
                          render: (t) => (
                            <span>
                              {formatBillingCycle(t.billingCycle)}
                              <small>{formatProrationSummary(t.prorationRule)}</small>
                            </span>
                          ),
                        },
                        {
                          label: 'Rent',
                          className: 'numeric',
                          render: (t) => <strong>{formatMoney(t.rent, selected.currency)}</strong>,
                        },
                        {
                          label: 'Security deposit',
                          className: 'numeric',
                          render: (t) => formatMoney(t.deposit, selected.currency),
                        },
                      ]}
                    />
                  </div>

                  <div className="invoice-subtable-block">
                    <h3>Activity history</h3>
                    <DataTable
                      search={false}
                      rows={selected.events}
                      empty="No lease activity yet"
                      emptyDescription="Creation, activation, amendments and document attachments appear here."
                      columns={[
                        {
                          label: 'Event',
                          render: (e) => <strong>{formatLeaseEventName(e.type)}</strong>,
                        },
                        {
                          label: 'Recorded',
                          render: (e) => formatDateTime(e.occurredAt),
                        },
                        ...(!tenantView
                          ? [
                              {
                                label: 'Reason',
                                render: (e: LeaseDetail['events'][number]) =>
                                  e.reason ?? 'Recorded',
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </div>
              )}

              {detailTab === 'moveout' && showMoveOutTab && (
                <div
                  id="lease-tabpanel-moveout"
                  role="tabpanel"
                  aria-labelledby="lease-tab-moveout"
                  className="app-tab-body"
                >
                  <div className="invoice-subtable-block">
                    <h3>Move-out review</h3>
                    {moveout ? (
                      <>
                        <dl className="invoice-calc-dl">
                          <div>
                            <dt>Notice date</dt>
                            <dd>{formatDate(moveout.noticeOn)}</dd>
                          </div>
                          <div>
                            <dt>Intended vacating</dt>
                            <dd>{formatDate(moveout.intendedVacatingOn)}</dd>
                          </div>
                          <div>
                            <dt>Actual vacating</dt>
                            <dd>
                              {moveout.actualVacatingOn
                                ? formatDate(moveout.actualVacatingOn)
                                : 'Not recorded yet'}
                            </dd>
                          </div>
                          <div>
                            <dt>Inspection status</dt>
                            <dd>
                              <Badge>{formatEnumLabel(moveout.inspectionState)}</Badge>
                            </dd>
                          </div>
                          <div>
                            <dt>Keys returned</dt>
                            <dd>{moveout.keysReturned ? 'Yes' : 'No'}</dd>
                          </div>
                        </dl>
                        <DataTable
                          search={false}
                          rows={moveout.checks.map((c) => ({ ...c, id: c.code }))}
                          columns={[
                            { label: 'Review item', render: (c) => formatMoveOutCheck(c.code) },
                            {
                              label: 'Status',
                              render: (c) => <Badge>{formatEnumLabel(c.state)}</Badge>,
                            },
                            { label: 'Details', render: (c) => c.notes },
                          ]}
                        />
                        <Alert>
                          Financial completion is unavailable here until final charges, credit,
                          advance, deposit, authorization and remaining debt are settled on the{' '}
                          <Link
                            className="text-link"
                            href="/connected#move-outs"
                            onClick={() => {
                              window.location.hash = 'move-outs';
                            }}
                          >
                            Move-outs
                          </Link>{' '}
                          page. The unit remains protected from false vacancy until closed.
                        </Alert>
                      </>
                    ) : (
                      <Empty
                        title="No move-out review recorded yet"
                        description="Record notice dates, building inspection status and key return before completing financial move-out."
                        action={
                          selected.permissions.moveout && selected.storedState === 'active' ? (
                            <Button type="button" onClick={() => setMode('moveout')}>
                              Record move-out review
                            </Button>
                          ) : undefined
                        }
                      />
                    )}
                  </div>
                </div>
              )}
            </Card>
          ) : (
            <Card className="invoice-empty-detail-card">
              <Empty
                title="Select a lease to inspect"
                description={
                  rows.length > 0
                    ? 'Choose “Open lease” on any row in the list to view its rent terms, schedule preview, documents and history.'
                    : tenantView
                      ? 'Once an active lease is shared with your account, open it here to review your terms.'
                      : 'Create or filter a lease on the left to inspect its terms, schedule and documents.'
                }
              />
            </Card>
          )}
        </div>
      </div>

      {children?.(rows)}

      {['create', 'edit', 'amend', 'renew'].includes(mode ?? '') && (
        <LeaseForm
          mode={mode!}
          options={options}
          lease={selected}
          onCancel={() => setMode(null)}
          onSave={async (input, effective) => {
            if (mode === 'create') {
              const r = await leasesClient.create(accountId, input as LeaseInput);
              await done('Lease draft created.', r.id);
            } else if (mode === 'edit' && selected) {
              await leasesClient.edit(accountId, selected, input);
              await done('Draft terms saved with history.');
            } else if (mode === 'amend' && selected) {
              await leasesClient.amend(accountId, selected, input.terms, effective!, input.reason);
              await done('Prospective terms amendment recorded.');
            } else if (mode === 'renew' && selected) {
              const r = await leasesClient.renew(accountId, selected, input);
              await done('Linked renewal draft created.', r.id);
            }
          }}
        />
      )}

      {selected && ['activate', 'cancel'].includes(mode ?? '') && (
        <Drawer
          title={mode === 'activate' ? 'Review lease activation' : 'Cancel lease draft'}
          description="Review the selected lease and confirm with a reason."
          onClose={() => setMode(null)}
        >
          <Form
            submit={mode === 'activate' ? 'Confirm lease activation' : 'Confirm draft cancellation'}
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              if (mode === 'activate') {
                const reservation = selected.conversionReservations?.find(
                  (r) => r.id === String(f.get('reservation')),
                );
                await leasesClient.activate(
                  accountId,
                  selected,
                  String(f.get('reason')),
                  reservation,
                );
              } else await leasesClient.cancel(accountId, selected, String(f.get('reason')));
              await done(
                mode === 'activate'
                  ? 'Lease activated. Occupancy commitment recorded.'
                  : 'Lease draft cancelled.',
              );
            }}
          >
            <p>
              <strong>{selected.tenantName}</strong> · {selected.propertyName} · {selected.unitName}
            </p>
            <p className="muted">
              {formatDateRange(selected.startOn, selected.endExclusive)}
            </p>
            {mode === 'activate' && (
              <>
                <Alert>
                  Building ownership coverage and unit availability are
                  checked when this activation runs.
                </Alert>
                <Field label="Reservation to convert">
                  <Select name="reservation" defaultValue="">
                    <option value="">Do not convert a reservation</option>
                    {selected.conversionReservations?.map((r) => (
                      <option key={r.id} value={r.id}>
                        {formatDateRange(r.startOn, r.endExclusive)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <Reason />
            <Confirmation />
          </Form>
        </Drawer>
      )}

      {mode === 'moveout' && selected && (
        <Drawer
          title="Record move-out review"
          description="Record operational evidence. Saving does not close the lease or make the unit vacant."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Save move-out review"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await leasesClient.saveMoveout(accountId, selected, {
                noticeOn: String(f.get('notice')),
                intendedVacatingOn: String(f.get('intended')),
                actualVacatingOn: String(f.get('actual')) || null,
                inspectionState: String(f.get('inspection')),
                keysReturned: f.get('keys') === 'on',
                notes: String(f.get('notes')),
                confirmed: true,
              });
              setDetailTab('moveout');
              await done('Move-out review saved. Financial completion remains pending.');
            }}
          >
            <DateInput
              label="Notice date"
              name="notice"
              required
              defaultValue={moveout?.noticeOn ?? selected.today}
              min={selected.startOn}
              max={selected.today}
            />
            <DateInput
              label="Intended vacating date"
              name="intended"
              required
              defaultValue={moveout?.intendedVacatingOn}
            />
            <DateInput
              label="Actual vacating date"
              name="actual"
              defaultValue={moveout?.actualVacatingOn ?? ''}
              min={selected.startOn}
              max={selected.today}
              placeholder="Optional until vacated"
            />
            <Field label="Inspection / repairs readiness">
              <Select name="inspection" defaultValue={moveout?.inspectionState ?? 'required'}>
                <option value="required">Inspection or repairs required</option>
                <option value="ready">Reviewed and ready</option>
              </Select>
            </Field>
            <label className="confirm">
              <input type="checkbox" name="keys" defaultChecked={moveout?.keysReturned} />
              Keys returned
            </label>
            <Field label="Operational notes">
              <Input name="notes" maxLength={1000} defaultValue={moveout?.notes} />
            </Field>
            <Confirmation />
          </Form>
        </Drawer>
      )}
    </section>
  );
}

function LeaseForm({
  mode,
  options,
  lease,
  onCancel,
  onSave,
}: {
  mode: string;
  options: LeaseOptions;
  lease: LeaseDetail | null;
  onCancel: () => void;
  onSave: (
    input: Omit<LeaseInput, 'tenantId' | 'unitId'> & { tenantId?: string; unitId?: string },
    effective?: string,
  ) => Promise<void>;
}) {
  const initial = mode === 'create' ? undefined : lease?.termsVersions.at(-1),
    [unit, setUnit] = useState(''),
    selectedUnit = options.units.find((u) => u.id === unit);
  return (
    <Drawer
      wide
      title={
        mode === 'create'
          ? 'Create lease draft'
          : mode === 'edit'
            ? 'Edit lease draft'
            : mode === 'amend'
              ? 'Amend future lease terms'
              : 'Create linked lease renewal'
      }
      description="Agree rent, security deposit and dates for one tenant and one unit. Saved revisions remain in history."
      onClose={onCancel}
    >
      <Form
        submit={
          mode === 'amend'
            ? 'Save future amendment'
            : mode === 'renew'
              ? 'Save renewal draft'
              : 'Save lease draft'
        }
        onCancel={onCancel}
        onSubmit={async (f) => {
          const term = readTerms(f),
            start = String(f.get('start')),
            end = String(f.get('end')) || null;
          const input = {
            startOn: mode === 'amend' ? lease!.startOn : start,
            endExclusive: mode === 'amend' ? lease!.endExclusive : end,
            terms: term,
            reason: String(f.get('reason')),
            ...(mode === 'create' ? { unitId: unit, tenantId: String(f.get('tenant')) } : {}),
          };
          await onSave(input, mode === 'amend' ? String(f.get('effective')) : undefined);
        }}
      >
        {mode === 'create' && (
          <>
            <Field label="Lease tenant">
              <Select name="tenant" required defaultValue="">
                <option value="">Choose an authorized tenant</option>
                {options.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lease unit">
              <Select name="unit" required value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">Choose an authorized unit</option>
                {options.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.propertyName} · {u.name} · {u.currency}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedUnit && (
              <p className="muted">
                Unit defaults: rent {formatMoney(selectedUnit.baseRent, selectedUnit.currency)} ·
                security deposit {formatMoney(selectedUnit.defaultDeposit, selectedUnit.currency)}
              </p>
            )}
          </>
        )}
        {mode === 'amend' ? (
          <>
            <DateInput
              label="Amendment effective date"
              name="effective"
              required
              min={lease?.today}
              hint="Choose a future billing boundary. The billing cycle stays unchanged."
            />
            <Alert>
              Issued periods keep their original terms. This amendment applies to future periods
              from the effective date.
            </Alert>
          </>
        ) : (
          <div className="form-grid">
            <DateInput
              label="Lease start date"
              name="start"
              required
              defaultValue={mode === 'renew' ? (lease?.endExclusive ?? '') : lease?.startOn}
              readOnly={mode === 'renew'}
            />
            <DateInput
              label="Lease end date (exclusive)"
              name="end"
              defaultValue={mode === 'renew' ? '' : (lease?.endExclusive ?? '')}
              placeholder="Open-ended if left blank"
              hint="Leave blank for an open-ended lease. End date is the day the next period can start."
            />
          </div>
        )}
        <TermsFields
          key={mode}
          initial={initial}
          currency={selectedUnit?.currency ?? lease?.currency}
          stableCycle={mode === 'amend'}
        />
        <Reason />
        <Confirmation />
      </Form>
    </Drawer>
  );
}

function TermsFields({
  initial,
  currency,
  stableCycle,
}: {
  initial?: LeaseTerms;
  currency?: string;
  stableCycle: boolean;
}) {
  const [cycle, setCycle] = useState(initial?.billingCycle ?? ''),
    [fee, setFee] = useState(
      initial ? (initial.feeEnabled ? (initial.feeType ?? '') : 'none') : '',
    );
  const currencySuffix = currency ? ` (${currency})` : '';
  return (
    <>
      <Field label="Billing cycle">
        <Select
          name="cycle"
          required
          value={cycle}
          onChange={(e) => setCycle(e.target.value)}
          disabled={stableCycle}
        >
          <option value="">Choose a billing cycle</option>
          {['weekly', 'monthly', 'quarterly', 'semi_annual', 'annual'].map((c) => (
            <option value={c} key={c}>
              {formatBillingCycle(c)}
            </option>
          ))}
        </Select>
      </Field>
      {stableCycle && <input type="hidden" name="cycle" value={cycle} />}
      <div className="form-grid">
        <Field label="Rent per billing period" hint={currency ? `Amount in ${currency}` : undefined}>
          <Input name="rent" inputMode="decimal" required defaultValue={initial?.rent} />
        </Field>
        <Field label="Agreed security deposit" hint={currency ? `Amount in ${currency}` : undefined}>
          <Input name="deposit" inputMode="decimal" required defaultValue={initial?.deposit} />
        </Field>
      </div>
      {cycle === 'weekly' ? (
        <p className="muted">Weekly rent is due on the first day of each weekly period.</p>
      ) : (
        <div className="form-grid">
          <Field label="Due day in period-start month">
            <Input
              name="due"
              type="number"
              required
              min={1}
              max={31}
              defaultValue={initial?.dueDay ?? undefined}
            />
          </Field>
          <Field label="Grace days">
            <Input
              name="grace"
              type="number"
              required
              min={0}
              max={365}
              defaultValue={initial?.graceDays}
            />
          </Field>
        </div>
      )}
      {cycle === 'weekly' && (
        <Field label="Grace days">
          <Input
            name="grace"
            type="number"
            required
            min={0}
            max={365}
            defaultValue={initial?.graceDays}
          />
        </Field>
      )}
      <Field label="One-time late fee rule">
        <Select name="fee" required value={fee} onChange={(e) => setFee(e.target.value)}>
          <option value="">Choose a rule</option>
          <option value="none">No late fee</option>
          <option value="fixed">Fixed amount once after grace{currencySuffix}</option>
          <option value="percentage">Percentage of unpaid rent once after grace</option>
        </Select>
      </Field>
      {fee && fee !== 'none' && (
        <Field label={fee === 'percentage' ? 'Late fee percentage' : 'Late fee fixed amount'}>
          <Input name="feeValue" inputMode="decimal" required defaultValue={initial?.feeValue} />
        </Field>
      )}
      <div className="form-grid">
        <Field label="Proration rule" hint="Choose whether partial periods are prorated by days.">
          <Select name="proration" required defaultValue={initial?.prorationRule ?? ''}>
            <option value="">Choose a proration rule</option>
            <option value="none">No proration</option>
            <option value="actual_days">Actual days</option>
          </Select>
        </Field>
        <Field
          label="Agreed advance periods"
          hint="Contract term only; record cash separately in Cash records."
        >
          <Input
            name="advance"
            type="number"
            required
            min={0}
            max={120}
            defaultValue={initial?.advancePeriods ?? 0}
          />
        </Field>
      </div>
    </>
  );
}

function readTerms(f: FormData): LeaseTerms {
  const cycle = String(f.get('cycle')),
    fee = String(f.get('fee'));
  return {
    billingCycle: cycle,
    rent: String(f.get('rent')),
    deposit: String(f.get('deposit')),
    dueDay: cycle === 'weekly' ? null : Number(f.get('due')),
    dueOffset: cycle === 'weekly' ? 0 : null,
    graceDays: Number(f.get('grace')),
    feeEnabled: fee !== 'none',
    feeType: fee === 'none' ? null : fee,
    feeValue: fee === 'none' ? '0' : String(f.get('feeValue')),
    prorationRule: String(f.get('proration')),
    advancePeriods: Number(f.get('advance')),
  };
}

function Reason() {
  return (
    <Field label="Reason for lease change">
      <Input name="reason" required minLength={3} maxLength={500} />
    </Field>
  );
}

function Confirmation() {
  return (
    <label className="confirm">
      <input type="checkbox" required />I confirm these lease details.
    </label>
  );
}
