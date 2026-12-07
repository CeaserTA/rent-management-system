'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  exclusiveEndToLastDay,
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
  lastDayToExclusiveEnd,
  stripNumericTrailingZeros,
} from '@/lib/display';
import { foundationClient } from '@/lib/foundation-client';
import { financeClient } from '@/lib/finance-client';
import { tenantsClient, type TenantInput } from '@/lib/tenants-client';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CopyReference,
  DataTable,
  DateInput,
  Drawer,
  Empty,
  Field,
  FileUploadBox,
  Form,
  Input,
  RefreshButton,
  Select,
} from './ui';
import { LeaseActionsMenu } from './leases/lease-actions-menu';
import { LeaseDetailSheet, type LeaseDetailTab, type LeaseTab } from './leases/lease-detail-sheet';
import { LeaseSummaryGrid } from './leases/lease-summary-grid';
import { UnassignTenantFlow } from './unassign-tenant-flow';

const initialActivationReason = 'Initial lease created and activated';
const draftActivationReason = 'Lease activated after reviewing the draft';

function leaseFromLocation() {
  return new URLSearchParams(window.location.search).get('lease') || null;
}

function syncLeaseLocation(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('lease', id);
  else url.searchParams.delete('lease');
  if (url.href !== window.location.href) window.history.replaceState(null, '', url);
}

export function LeaseWorkspace({
  accountId,
  tenantView = false,
  moveOutView = false,
  canCloseMoveOut = false,
  canRecordPayment = false,
  canManageDeposit = false,
  timezone = 'Africa/Kampala',
  readOnly = false,
  children,
  onChanged,
  setupAction,
  onSetupOpened,
}: {
  accountId: string;
  tenantView?: boolean;
  moveOutView?: boolean;
  canCloseMoveOut?: boolean;
  canRecordPayment?: boolean;
  canManageDeposit?: boolean;
  timezone?: string;
  readOnly?: boolean;
  children?: (displayLeases: readonly Lease[]) => ReactNode;
  onChanged?: () => void;
  setupAction?: { kind: 'create' } | { kind: 'renew'; id: string };
  onSetupOpened?: () => void;
}) {
  const [cap, setCap] = useState<{ readLeases: boolean; createLease: boolean } | null>(null),
    [rows, setRows] = useState<Lease[]>([]),
    [sheetId, setSheetId] = useState<string | null>(null),
    [selected, setSelected] = useState<LeaseDetail | null>(null),
    [options, setOptions] = useState<LeaseOptions>({ units: [], tenants: [] }),
    [canAddTenant, setCanAddTenant] = useState(false),
    [activateNewLeaseId, setActivateNewLeaseId] = useState<string | null>(null),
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
    workspaceHeading = useRef<HTMLHeadingElement>(null);

  function closeLease() {
    selectedId.current = null;
    setSheetId(null);
    setSelected(null);
    setMode(null);
    syncLeaseLocation(null);
  }

  async function open(id: string) {
    const n = ++seq.current;
    const switchingLease = selectedId.current !== id;
    selectedId.current = id;
    setSheetId(id);
    syncLeaseLocation(id);
    if (switchingLease) setDetailTab('summary');
    setSelected(null);
    setSchedule(null);
    setFiles([]);
    setMoveout(null);
    setUpload(null);
    setBusy(true);
    setError('');
    try {
      const d = await leasesClient.detail(accountId, id);
      if (n !== seq.current || selectedId.current !== id) return;
      setSelected(d);
      const [p, f, m] = await Promise.all([
        leasesClient.preview(accountId, id),
        tenantView || d.permissions.documents
          ? leasesClient.files(accountId, id)
          : Promise.resolve([]),
        tenantView ? Promise.resolve(null) : leasesClient.moveout(accountId, id),
      ]);
      if (n === seq.current && selectedId.current === id) {
        setSchedule(p);
        setFiles(f);
        setMoveout(m);
      }
    } catch (e) {
      if (n === seq.current && selectedId.current === id) setError((e as Error).message);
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
      const chosen = id ?? leaseFromLocation();
      if (chosen && (id || list.some((l) => l.id === chosen))) await open(chosen);
      else {
        if (selectedId.current) closeLease();
        setSelected(null);
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }

  useEffect(() => {
    setSheetId(leaseFromLocation());
    void load();
    function followHistory() {
      const id = leaseFromLocation();
      if (!id) {
        closeLease();
        return;
      }
      if (id === selectedId.current) return;
      setSheetId(id);
      setSelected(null);
      setMode(null);
      void load();
    }
    window.addEventListener('popstate', followHistory);
    return () => {
      window.removeEventListener('popstate', followHistory);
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
      if (next === 'create') {
        const [available, tenants] = await Promise.all([
          leasesClient.options(accountId),
          tenantsClient.capabilities(accountId).catch(() => null),
        ]);
        setOptions(available);
        setCanAddTenant(Boolean(tenants?.createTenant));
      }
      setMode(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (!setupAction || !cap?.readLeases || busy || tenantView) return;
    onSetupOpened?.();
    if (setupAction.kind === 'create' && cap.createLease) {
      void prepare('create');
    } else if (setupAction.kind === 'renew') {
      void (async () => {
        await open(setupAction.id);
        if (selectedId.current === setupAction.id) setRequestedRenewal(setupAction.id);
      })();
    }
  }, [busy, cap, onSetupOpened, setupAction, tenantView]);

  const [requestedRenewal, setRequestedRenewal] = useState('');
  useEffect(() => {
    if (!requestedRenewal) return;
    setRequestedRenewal('');
    if (selected?.id === requestedRenewal && selected.storedState === 'active' && selected.permissions.manage && selected.endExclusive) {
      setMode('renew');
    }
  }, [requestedRenewal, selected]);

  function activationNotice(lease: LeaseDetail, fromCreate: boolean) {
    return fromCreate ? `Lease created and activated for ${lease.tenantName} in ${lease.propertyName} · ${lease.unitName}.`
      : 'Lease activated. Occupancy commitment recorded.';
  }

  async function activateLease(lease: LeaseDetail, fromCreate: boolean, reservation?: { id: string; version: number }) {
    try {
      await leasesClient.activate(accountId, lease, fromCreate ? initialActivationReason : draftActivationReason, reservation);
    } catch (error) {
      // A lost response can follow a committed activation. Re-read the record before saying it is a draft.
      const current = await leasesClient.detail(accountId, lease.id).catch(() => null);
      if (current?.storedState !== 'active') throw error;
    }
    setActivateNewLeaseId(null);
    await done(activationNotice(lease, fromCreate), lease.id);
  }

  async function activateSavedDraft(lease: LeaseDetail) {
    setError('');
    setBusy(true);
    try {
      const current = await leasesClient.detail(accountId, lease.id);
      if (current.conversionReservations?.length) {
        setSelected(current);
        setMode('activate');
      } else {
        await activateLease(current, activateNewLeaseId === current.id);
      }
    } catch (error) {
      if (selectedId.current === lease.id) setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createLease(input: LeaseInput, activate: boolean) {
    const draft = await leasesClient.create(accountId, input);
    if (!activate) {
      await done('Lease draft created.', draft.id);
      return;
    }
    try {
      const lease = await leasesClient.detail(accountId, draft.id);
      if (!lease.permissions.activate) {
        await done('Lease draft saved. Someone with permission to activate leases can finish it.', draft.id);
        return;
      }
      setActivateNewLeaseId(draft.id);
      if (lease.conversionReservations?.length) {
        await done('Lease draft saved. Choose whether to use an existing reservation.', draft.id);
        setMode('activate');
        return;
      }
      await activateLease(lease, true);
    } catch (error) {
      await done('Lease draft saved.', draft.id);
      setError((error as Error).message);
    }
  }

  if (cap && !cap.readLeases) return null;

  const hasActiveFilters = Boolean(state || expiry);
  const showDocumentsTab = Boolean(selected && (tenantView || selected.permissions.documents));
  const showMoveOutTab = Boolean(
    selected && !tenantView && (moveout || (selected.permissions.moveout && selected.storedState === 'active')),
  );

  const visibleTabs: LeaseTab[] = [
    { id: 'summary', label: 'Summary' },
    { id: 'schedule', label: 'Rent schedule' },
    ...(showDocumentsTab
      ? [{ id: 'documents' as const, label: 'Documents', count: files.length }]
      : []),
    { id: 'history', label: 'History' },
    ...(showMoveOutTab ? [{ id: 'moveout' as const, label: 'Move-out' }] : []),
  ];

  const activeTab = visibleTabs.some((tab) => tab.id === detailTab) ? detailTab : 'summary';

  const predecessorLease = selected?.previousLeaseId
    ? rows.find((r) => r.id === selected.previousLeaseId)
    : undefined;

  return (
    <section className="lease-workspace" aria-label={tenantView ? 'My leases' : 'Leases workspace'}>
      {!sheetId && error && <Alert tone="error">{error}</Alert>}
      {!sheetId && message && <Alert tone="success">{message}</Alert>}

      <Card className="lease-toolbar-card">
        <div className="lease-toolbar">
          <div className="lease-toolbar-heading">
            <h2 ref={workspaceHeading} tabIndex={-1}>{tenantView ? 'My leases' : 'Leases'}</h2>
            <p>{tenantView ? 'Rental terms, schedules and shared documents.' : 'Leases, renewals and move-out readiness.'}</p>
          </div>
          <div className="lease-toolbar-filters">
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
                {['draft', 'scheduled', 'active', 'expired', 'cancelled'].map((status) => (
                  <option key={status} value={status}>{formatEnumLabel(status)}</option>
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
            {hasActiveFilters && <Button variant="ghost" disabled={busy} onClick={clearFilters}>Clear filters</Button>}
            <RefreshButton label="Refresh leases" busy={busy} onClick={() => void load()} />
            {cap?.createLease && (
              <Button variant={moveOutView ? 'secondary' : 'primary'} disabled={busy} onClick={() => void prepare('create')}>
                <Plus size={16} aria-hidden="true" /> New lease
              </Button>
            )}
          </div>
        </div>
      </Card>

      {busy && !sheetId && <p className="invoice-loading-banner" role="status">Updating lease records…</p>}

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
          placeholder="Search tenant, building or room…"
          selectedId={sheetId}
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
              : 'Create a lease draft to agree rent, deposit terms and occupancy dates for a tenant and room.'
          }
          emptyAction={
            hasActiveFilters ? (
              <Button type="button" variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : cap?.createLease ? (
              <Button type="button" variant={moveOutView ? 'secondary' : 'primary'} onClick={() => void prepare('create')}>
                New lease
              </Button>
            ) : undefined
          }
          columns={[
            {
              label: 'Lease',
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
              render: (l) => {
                const lastDay = exclusiveEndToLastDay(l.endExclusive);
                return (
                  <span
                    className="lease-date-range"
                    title={lastDay ? `Lease ends on ${formatDate(lastDay)}` : undefined}
                  >
                    <span>{formatDate(l.startOn)}</span>
                    <span className="lease-date-end">– {lastDay ? formatDate(lastDay) : 'Open-ended'}</span>
                  </span>
                );
              },
            },
            {
              label: 'Status',
              render: (l) => <Badge>{formatEnumLabel(l.state)}</Badge>,
            },
            {
              label: 'Action',
              className: 'numeric',
              render: (l) => {
                const isCurrent = sheetId === l.id;
                return (
                  <Button
                    type="button"
                    id={'lease-open-' + l.id}
                    variant={isCurrent ? 'secondary' : 'ghost'}
                    aria-haspopup="dialog"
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

      {sheetId && (
        <LeaseDetailSheet
          lease={selected}
          loading={busy}
          error={error}
          message={message}
          tabs={visibleTabs}
          activeTab={activeTab}
          onTabChange={setDetailTab}
          onClose={closeLease}
          onRestoreFocus={() => {
            const opener = document.getElementById('lease-open-' + sheetId) as HTMLButtonElement | null;
            (opener && !opener.disabled ? opener : workspaceHeading.current)?.focus();
          }}
          actions={selected && (
            <LeaseActionsMenu lease={selected} tenantView={tenantView} busy={busy} onAction={(action) => {
              if (action === 'activate') {
                void activateSavedDraft(selected);
                return;
              }
              if (action === 'moveout' && moveout) setDetailTab('moveout');
              setMode(action);
            }} />
          )}
        >
          {selected && <>
            {activeTab === 'summary' && (
              <div id="lease-tabpanel-summary" role="tabpanel" aria-labelledby="lease-tab-summary" tabIndex={0}>
                <LeaseSummaryGrid key={selected.id} lease={selected} predecessor={predecessorLease} tenantView={tenantView} />
              </div>
            )}

            {activeTab === 'schedule' && (
              <div
                id="lease-tabpanel-schedule"
                role="tabpanel"
                aria-labelledby="lease-tab-schedule"
                className="app-tab-body"
                tabIndex={0}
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
                          closeLease();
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

            {activeTab === 'documents' && showDocumentsTab && (
              <div
                id="lease-tabpanel-documents"
                role="tabpanel"
                aria-labelledby="lease-tab-documents"
                className="app-tab-body"
                tabIndex={0}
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

            {activeTab === 'history' && (
              <div
                id="lease-tabpanel-history"
                role="tabpanel"
                aria-labelledby="lease-tab-history"
                className="app-tab-body"
                tabIndex={0}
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

            {activeTab === 'moveout' && showMoveOutTab && (
              <div
                id="lease-tabpanel-moveout"
                role="tabpanel"
                aria-labelledby="lease-tab-moveout"
                className="app-tab-body"
                tabIndex={0}
              >
                <UnassignTenantFlow
                  key={selected.id + ':' + (moveout?.version ?? 0)}
                  accountId={accountId}
                  lease={selected}
                  timezone={timezone}
                  initialMoveOut={moveout}
                  canCloseMoveOut={canCloseMoveOut}
                  canRecordPayment={canRecordPayment}
                  canManageDeposit={canManageDeposit}
                  readOnly={readOnly}
                  onUpdated={async () => {
                    await open(selected.id);
                    onChanged?.();
                  }}
                  onCompleted={async () => {
                    await done('Move-out financial closure completed and room released.');
                  }}
                />
              </div>
            )}
          </>}
        </LeaseDetailSheet>
      )}

      {children?.(rows)}

      {['create', 'edit', 'amend', 'renew'].includes(mode ?? '') && (
        <LeaseForm
          key={mode}
          mode={mode!}
          options={options}
          lease={selected}
          onAddTenant={canAddTenant ? async (input) => {
            const tenant = await tenantsClient.create(accountId, input);
            onChanged?.();
            return tenant;
          } : undefined}
          onCancel={() => setMode(null)}
          onSave={async (input, effective, activate) => {
            if (mode === 'create') {
              await createLease(input as LeaseInput, activate === true);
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

      {selected && mode === 'activate' && Boolean(selected.conversionReservations?.length) && (
        <Drawer
          title="Review lease activation"
          description="Choose whether to use an existing reservation for this lease."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm lease activation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const reservation = selected.conversionReservations?.find((r) => r.id === String(f.get('reservation')));
              await activateLease(selected, activateNewLeaseId === selected.id, reservation);
            }}
          >
            <p>
              <strong>{selected.tenantName}</strong> · {selected.propertyName} · {selected.unitName}
            </p>
            <p className="muted">
              {formatDateRange(selected.startOn, selected.endExclusive)}
            </p>
                <Alert>
                  Building ownership coverage and room availability are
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
          </Form>
        </Drawer>
      )}

      {selected && mode === 'cancel' && (
        <AlertDialog open onOpenChange={(open) => !open && setMode(null)}>
          <AlertDialogContent className="lease-cancel-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLButtonElement>('.lease-sheet-actions button[aria-haspopup="menu"]')?.focus();
          }}>
            <AlertDialogTitle>Cancel lease draft?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirm cancellation for {selected.tenantName} · {selected.propertyName} · {selected.unitName}.
            </AlertDialogDescription>
            <Form
              submit="Confirm draft cancellation"
              submitVariant="danger"
              cancelLabel="Keep draft"
              onCancel={() => setMode(null)}
              onSubmit={async (f) => {
                await leasesClient.cancel(accountId, selected, String(f.get('reason')));
                await done('Lease draft cancelled.');
              }}
            >
              <Reason />
              <Confirmation />
            </Form>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {selected && mode === 'technical' && (
        <Drawer title="Other details" description="Lease reference and billing calendar." onClose={() => setMode(null)}>
          <dl className="invoice-calc-dl technical">
            <div><dt>Calendar / timezone</dt><dd>{selected.timezone}</dd></div>
            <div>
              <dt>Month-end rule</dt>
              <dd>{selected.terms.billingCycle === 'weekly'
                ? 'Due at period start (offset 0)'
                : 'Day ' + selected.terms.dueDay + ', clamped to the last day of shorter months'}</dd>
            </div>
            <div><dt>Lease reference</dt><dd><CopyReference value={selected.id} buttonLabel="Copy lease ID" /></dd></div>
          </dl>
        </Drawer>
      )}

      {mode === 'moveout' && selected && (
        <Drawer
          title="Record move-out review"
          description="Record operational evidence. Saving does not close the lease or make the room vacant."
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
          </Form>
        </Drawer>
      )}
    </section>
  );
}

export type LockedRoomTarget = {
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  currency: string;
  baseRent: string;
  defaultDeposit: string;
};

export function LeaseForm({
  mode,
  options,
  lease,
  lockedRoom,
  onAddTenant,
  onCancel,
  onSave,
}: {
  mode: string;
  options: LeaseOptions;
  lease: LeaseDetail | null;
  lockedRoom?: LockedRoomTarget;
  onAddTenant?: (input: TenantInput) => Promise<{ id: string; fullName: string }>;
  onCancel: () => void;
  onSave: (
    input: Omit<LeaseInput, 'tenantId' | 'unitId'> & { tenantId?: string; unitId?: string },
    effective?: string,
    activate?: boolean,
  ) => Promise<void>;
}) {
  const creating = mode === 'create';
  const initial = creating ? undefined : lease?.termsVersions.at(-1),
    buildings = Array.from(
      new Map(options.units.map((u) => [u.propertyId, { id: u.propertyId, name: u.propertyName }])).values(),
    ).sort((a, b) => a.name.localeCompare(b.name)),
    [buildingId, setBuildingId] = useState(lockedRoom?.propertyId ?? ''),
    [tenantId, setTenantId] = useState(''),
    [createdTenants, setCreatedTenants] = useState<LeaseOptions['tenants']>([]),
    [addingTenant, setAddingTenant] = useState(false),
    [startDate, setStartDate] = useState(''),
    [unit, setUnit] = useState(lockedRoom?.unitId ?? ''),
    [rent, setRent] = useState(lockedRoom ? stripNumericTrailingZeros(lockedRoom.baseRent) : ''),
    [deposit, setDeposit] = useState(lockedRoom ? stripNumericTrailingZeros(lockedRoom.defaultDeposit) : ''),
    buildingUnits = buildingId ? options.units.filter((u) => u.propertyId === buildingId) : [],
    selectedUnit = buildingUnits.find((u) => u.id === unit);
  const rentEdited = useRef(false), depositEdited = useRef(false);
  const moreTerms = useRef<HTMLDetailsElement>(null);
  const currency = lockedRoom?.currency ?? selectedUnit?.currency ?? (creating ? undefined : lease?.currency);

  function chooseUnit(next: string) {
    setUnit(next);
    const defaults = buildingUnits.find((option) => option.id === next);
    if (!rentEdited.current) setRent(defaults ? stripNumericTrailingZeros(defaults.baseRent) : '');
    if (!depositEdited.current) setDeposit(defaults ? stripNumericTrailingZeros(defaults.defaultDeposit) : '');
  }

  return (
    <Drawer
      wide
      title={
        creating
          ? lockedRoom
            ? 'Assign tenant'
            : 'New lease'
          : mode === 'edit'
            ? 'Edit lease draft'
            : mode === 'amend'
              ? 'Amend future lease terms'
              : 'Create linked lease renewal'
      }
      description={
        creating
          ? lockedRoom
            ? `Assign a tenant to ${lockedRoom.propertyName} · ${lockedRoom.unitName}, then confirm dates and amounts.`
            : 'Choose a tenant and room, then check the dates and amounts.'
          : 'Agree rent, security deposit and dates for one tenant and one room. Saved revisions remain in history.'
      }
      onClose={onCancel}
    >
      <Form
        submit={
          creating ? 'Save & activate' : mode === 'amend'
            ? 'Save future amendment'
            : mode === 'renew'
              ? 'Save renewal draft'
              : 'Save lease draft'
        }
        secondarySubmit={creating ? 'Save as draft' : undefined}
        onCancel={onCancel}
        onSubmit={async (f, intent) => {
          const term = readTerms(f),
            start = String(f.get('start')),
            end = String(f.get('end')) || null;
          // Convert inclusive "Lease ends on" date entered by landlord to API exclusive end date (+1 day).
          const input = {
            startOn: mode === 'amend' ? lease!.startOn : start,
            endExclusive: mode === 'amend' ? lease!.endExclusive : lastDayToExclusiveEnd(end),
            terms: term,
            reason: creating
              ? 'Initial lease details recorded'
              : mode === 'edit'
                ? 'Draft lease terms updated'
                : mode === 'renew'
                  ? 'Linked renewal lease draft created'
                  : String(f.get('reason')),
            ...(creating ? { unitId: unit, tenantId } : {}),
          };
          try {
            await onSave(input, mode === 'amend' ? String(f.get('effective')) : undefined, creating && intent === 'primary');
          } catch (error) {
            const text = (error as Error).message;
            const feeHasPrecisionError = f.get('fee') !== 'none' && /currency precision/i.test(text);
            if (moreTerms.current && (feeHasPrecisionError ||
              /\bterms\b|late fee|due day|grace|prorat|advance|billing cycle/i.test(text))) {
              moreTerms.current.open = true;
            }
            throw error;
          }
        }}
      >
        {creating && (
          <>
            <Field label="Tenant">
              <Select name="tenant" required value={tenantId} onChange={(event) => {
                if (event.target.value === 'new-tenant') setAddingTenant(true);
                else setTenantId(event.target.value);
              }}>
                <option value="">Choose an authorized tenant</option>
                {onAddTenant && <option value="new-tenant">Add new tenant</option>}
                {[...options.tenants, ...createdTenants].map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            {lockedRoom ? (
              <div className="form-grid">
                <Field label="Building">
                  <Input name="building" value={lockedRoom.propertyName} readOnly disabled />
                </Field>
                <Field label="Room">
                  <Input name="unit" value={`${lockedRoom.unitName} · ${lockedRoom.currency}`} readOnly disabled />
                </Field>
              </div>
            ) : (
              <div className="form-grid">
                <Field label="Building">
                  <Select
                    name="building"
                    required
                    value={buildingId}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      chooseUnit('');
                    }}
                  >
                    <option value="">Choose a building</option>
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Room">
                  <Select
                    name="unit"
                    required
                    disabled={!buildingId}
                    value={unit}
                    onChange={(e) => chooseUnit(e.target.value)}
                  >
                    <option value="">
                      {buildingId ? 'Choose a room in this building' : 'Choose a building first'}
                    </option>
                    {buildingUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {u.currency}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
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
              defaultValue={creating ? undefined : mode === 'renew' ? (lease?.endExclusive ?? '') : lease?.startOn}
              onChange={creating ? setStartDate : undefined}
              readOnly={mode === 'renew'}
            />
            <DateInput
              label="Lease ends on"
              name="end"
              defaultValue={creating || mode === 'renew' ? '' : exclusiveEndToLastDay(lease?.endExclusive)}
              placeholder="Open-ended if left blank"
              hint="The last day of the lease. Leave blank for an open-ended lease."
            />
          </div>
        )}
        {creating ? (
          <>
            <div className="form-grid">
              <Field label="Rent per billing period" hint={currency ? `Amount in ${currency}` : undefined}>
                <Input name="rent" inputMode="decimal" required value={rent} onChange={(event) => {
                  rentEdited.current = true;
                  setRent(event.target.value);
                }} />
              </Field>
              <Field label="Security deposit" hint={currency ? `Amount in ${currency}` : undefined}>
                <Input name="deposit" inputMode="decimal" required value={deposit} onChange={(event) => {
                  depositEdited.current = true;
                  setDeposit(event.target.value);
                }} />
              </Field>
            </div>
            <details className="invoice-tech-details lease-more-terms" ref={moreTerms} onInvalidCapture={(event) => {
              event.currentTarget.open = true;
            }}>
              <summary>More terms</summary>
              <div className="form-fields">
                <TermsFields currency={currency} startDate={startDate} />
              </div>
            </details>
          </>
        ) : (
          <>
            <TermsFields initial={initial} currency={currency} stableCycle={mode === 'amend'} />
            {mode === 'amend' && (
              <>
                <Reason />
                <Confirmation />
              </>
            )}
          </>
        )}
      </Form>
      {addingTenant && onAddTenant && (
        <NewLeaseTenant onCancel={() => setAddingTenant(false)} onSave={async (input) => {
          const tenant = await onAddTenant(input);
          setCreatedTenants((items) => [...items, tenant]);
          setTenantId(tenant.id);
          setAddingTenant(false);
        }} />
      )}
    </Drawer>
  );
}

function NewLeaseTenant({ onCancel, onSave }: { onCancel: () => void; onSave: (input: TenantInput) => Promise<void> }) {
  return (
    <Drawer title="Add new tenant" description="Enter the tenant’s full name and at least one contact (phone number or email)." onClose={onCancel}>
      <Form
        submit="Save tenant"
        validate={(f) => {
          const phone = String(f.get('phone') ?? '').trim();
          const email = String(f.get('email') ?? '').trim();
          const errors: Record<string, string> = {};
          if (phone && !/^\+[1-9]\d{6,14}$/.test(phone.replace(/[ ()-]/g, ''))) {
            errors.phone =
              'Enter a valid international phone number starting with + (for example, +256700000001).';
          }
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.email = 'Enter a valid email address.';
          }
          if (!phone && !email) {
            errors.phone = 'Enter a phone number or an email';
            errors.email = 'Enter a phone number or an email';
          }
          return Object.keys(errors).length ? errors : null;
        }}
        onCancel={onCancel}
        onSubmit={async (f) => {
          const phone = String(f.get('phone') ?? '').trim();
          const email = String(f.get('email') ?? '').trim();
          await onSave({
            fullName: String(f.get('name')),
            phone,
            email,
            preferredChannel: phone ? 'sms' : 'email',
            language: 'en',
          });
        }}
      >
        <p className="muted" style={{ fontSize: 13, margin: '0 0 4px' }}>
          Enter a phone number or an email. SMS is used automatically when a phone number is provided.
        </p>
        <Field label="Tenant full name"><Input name="name" required maxLength={200} /></Field>
        <Field label="Tenant phone" hint="Include the country code (for example, +256700000001).">
          <Input name="phone" type="tel" maxLength={30} />
        </Field>
        <Field label="Tenant email">
          <Input name="email" type="email" maxLength={254} />
        </Field>
      </Form>
    </Drawer>
  );
}

function TermsFields({
  initial,
  currency,
  stableCycle,
  startDate,
}: {
  initial?: LeaseTerms;
  currency?: string;
  stableCycle?: boolean;
  startDate?: string;
}) {
  const creating = startDate !== undefined;
  const [cycle, setCycle] = useState(initial?.billingCycle ?? (creating ? 'monthly' : '')),
    [fee, setFee] = useState(
      initial ? (initial.feeEnabled ? (initial.feeType ?? '') : 'none') : creating ? 'none' : '',
    ),
    [customDueDay, setCustomDueDay] = useState<string | null>(null);
  const startDay = Number(startDate?.slice(8, 10));
  const defaultDueDay = String(Math.max(1, Math.min(31, startDay || 1)));
  const grace = initial?.graceDays ?? (creating ? 0 : undefined);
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
      {!creating && <div className="form-grid">
        <Field label="Rent per billing period" hint={currency ? `Amount in ${currency}` : undefined}>
          <Input name="rent" inputMode="decimal" required defaultValue={initial?.rent} />
        </Field>
        <Field label="Agreed security deposit" hint={currency ? `Amount in ${currency}` : undefined}>
          <Input name="deposit" inputMode="decimal" required defaultValue={initial?.deposit} />
        </Field>
      </div>}
      {cycle === 'weekly' ? (
        <p className="muted">Weekly rent is due on the first day of each weekly period.</p>
      ) : (
        <div className="form-grid">
          <Field label="Rent due on day">
            <Input
              name="due"
              type="number"
              required
              min={1}
              max={31}
              {...(creating ? {
                value: customDueDay ?? defaultDueDay,
                onChange: (event: React.ChangeEvent<HTMLInputElement>) => setCustomDueDay(event.target.value),
              } : { defaultValue: initial?.dueDay ?? undefined })}
            />
          </Field>
          <Field label="Days before rent is late">
            <Input
              name="grace"
              type="number"
              required
              min={0}
              max={365}
              defaultValue={grace}
            />
          </Field>
        </div>
      )}
      {cycle === 'weekly' && (
        <Field label="Days before rent is late">
          <Input
            name="grace"
            type="number"
            required
            min={0}
            max={365}
            defaultValue={grace}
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
        <Field label="Partial first month" hint="Choose whether a partial first month charges only for days used or full rent.">
          <Select name="proration" required defaultValue={initial?.prorationRule ?? (creating ? 'none' : '')}>
            <option value="">Choose an option</option>
            <option value="none">Charge full rent</option>
            <option value="actual_days">Charge for days used</option>
          </Select>
        </Field>
        <Field
          label="Months paid in advance"
          hint="Contract term only; record payments separately in Money → Payments."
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
