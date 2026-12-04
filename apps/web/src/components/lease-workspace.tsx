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
} from '@/lib/display';
import { foundationClient } from '@/lib/foundation-client';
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
    [sheetId, setSheetId] = useState<string | null>(null),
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
      const d = await leasesClient.detail(accountId, id),
        p = await leasesClient.preview(accountId, id);
      if (n !== seq.current || selectedId.current !== id) return;
      setSelected(d);
      setSchedule(p);
      const [f, m] = await Promise.all([
        tenantView || d.permissions.documents
          ? leasesClient.files(accountId, id)
          : Promise.resolve([]),
        tenantView ? Promise.resolve(null) : leasesClient.moveout(accountId, id),
      ]);
      if (n === seq.current && selectedId.current === id) {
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
      if (chosen && list.some((l) => l.id === chosen)) await open(chosen);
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
            <p>{tenantView ? 'Rental terms, schedules and shared documents.' : 'Lease agreements, renewals and move-out readiness.'}</p>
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
                <Plus size={16} aria-hidden="true" /> Create lease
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
          placeholder="Search tenant, building or unit…"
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
                  <span>{formatDate(l.startOn)}</span>
                  <span className="lease-date-end">– {l.endExclusive ? formatDate(l.endExclusive) : 'Open-ended'}</span>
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
                            closeLease();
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
          </>}
        </LeaseDetailSheet>
      )}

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

      {selected && mode === 'activate' && (
        <Drawer
          title="Review lease activation"
          description="Review the selected lease and confirm with a reason."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm lease activation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const reservation = selected.conversionReservations?.find((r) => r.id === String(f.get('reservation')));
              await leasesClient.activate(accountId, selected, String(f.get('reason')), reservation);
              await done('Lease activated. Occupancy commitment recorded.');
            }}
          >
            <p>
              <strong>{selected.tenantName}</strong> · {selected.propertyName} · {selected.unitName}
            </p>
            <p className="muted">
              {formatDateRange(selected.startOn, selected.endExclusive)}
            </p>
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
            <Reason />
            <Confirmation />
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
        <Drawer title="Technical details" description="Lease reference and billing calendar." onClose={() => setMode(null)}>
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
    buildings = Array.from(
      new Map(options.units.map((u) => [u.propertyId, { id: u.propertyId, name: u.propertyName }])).values(),
    ).sort((a, b) => a.name.localeCompare(b.name)),
    [buildingId, setBuildingId] = useState(buildings.length === 1 ? buildings[0].id : ''),
    [unit, setUnit] = useState(''),
    buildingUnits = buildingId ? options.units.filter((u) => u.propertyId === buildingId) : [],
    selectedUnit = buildingUnits.find((u) => u.id === unit);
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
            <div className="form-grid">
              <Field label="Building">
                <Select
                  name="building"
                  required
                  value={buildingId}
                  onChange={(e) => {
                    setBuildingId(e.target.value);
                    setUnit('');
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
              <Field label="Lease unit">
                <Select
                  name="unit"
                  required
                  disabled={!buildingId}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                >
                  <option value="">
                    {buildingId ? 'Choose a unit in this building' : 'Choose a building first'}
                  </option>
                  {buildingUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.currency}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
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
