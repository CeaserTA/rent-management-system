'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Download, Eye, Mail, Plus, ShieldCheck, UserPlus } from 'lucide-react';
import {
  tenantsClient,
  type Access,
  type Contacts,
  type IdentityFile,
  type IdentityHistory,
  type PortalStatus,
  type Tenant,
  type TenantDetail,
  type TenantIdentifiers,
  type TenantInput,
} from '@/lib/tenants-client';
import { foundationClient } from '@/lib/foundation-client';
import { leasesClient, type Lease } from '@/lib/leases-client';
import { invoicesClient, type Invoice } from '@/lib/invoices-client';
import { financeClient, type ConnectedPayment } from '@/lib/finance-client';
import {
  formatDate,
  formatEnumLabel,
  formatLanguage,
  formatMoney,
  formatTenantStatus,
} from '@/lib/display';
import { RecordPaymentDrawer } from './record-payment';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DisabledActionHint,
  Drawer,
  Empty,
  Field,
  FilterBar,
  Form,
  Input,
  RefreshButton,
  Select,
  type ActionMenuItem,
} from './ui';

type TenantMode = null | 'profile' | 'state' | 'archive' | 'revoke-portal';
type TenantTab = 'overview' | 'leases' | 'payments' | 'portal' | 'history';

const PAGE_SIZE = 10;
const MAX_ID_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_ID_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const TENANT_TABS: { id: TenantTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'leases', label: 'Lease and room' },
  { id: 'payments', label: 'Payments' },
  { id: 'portal', label: 'Portal' },
  { id: 'history', label: 'History' },
];

function formatPortalStatusLabel(status: PortalStatus | undefined): string {
  if (status === 'active') return 'Active';
  if (status === 'invited') return 'Invited';
  if (status === 'revoked') return 'Revoked';
  if (status === 'not_invited') return 'Not invited';
  return '—';
}

function formatTenantBalances(tenant: Tenant): string {
  const list = tenant.balances ?? [];
  if (!list.length) return 'No balance due';
  return list.map((b) => formatMoney(b.amountDue, b.currency)).join(' · ');
}

export function TenantWorkspace({
  accountId,
  accountName: _accountName,
  openSetupForm = false,
  onSetupOpened,
  onNavigate,
  onOpenLease,
  timezone = 'Africa/Kampala',
  canRecordPayment = false,
  readOnly = false,
  onChanged,
}: {
  accountId: string;
  accountName: string;
  openSetupForm?: boolean;
  onSetupOpened?: () => void;
  onNavigate?: (section: 'leases' | 'invoices' | 'rooms') => void;
  onOpenLease?: (leaseId: string) => void;
  timezone?: string;
  canRecordPayment?: boolean;
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [cap, setCap] = useState<{
    readTenants: boolean;
    createTenant: boolean;
    captureIdentifiers: boolean;
  } | null>(null);
  const [rows, setRows] = useState<Tenant[]>([]);
  const [page, setPage] = useState(1);

  const [detail, setDetail] = useState<TenantDetail | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TenantTab>('overview');
  const [history, setHistory] = useState<IdentityHistory>({
    documents: [],
    verifications: [],
    exceptions: [],
  });
  const [files, setFiles] = useState<IdentityFile[]>([]);
  const [access, setAccess] = useState<Access>({ links: [], invitations: [] });
  const [identifiers, setIdentifiers] = useState<TenantIdentifiers | null>(null);
  const [tenantLeases, setTenantLeases] = useState<Lease[]>([]);
  const [tenantInvoices, setTenantInvoices] = useState<Invoice[]>([]);
  const [tenantPayments, setTenantPayments] = useState<ConnectedPayment[]>([]);

  const [mode, setMode] = useState<TenantMode>(null);
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [paymentLeaseId, setPaymentLeaseId] = useState<string | null>(null);

  const [filters, setFilters] = useState({ search: '', state: '', includeArchived: 'false' });
  const [applied, setApplied] = useState({ search: '', state: '', includeArchived: 'false' });
  const [busy, setBusy] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const seq = useRef(0);
  const searchTimer = useRef<number | null>(null);
  const tabRefs = useRef<Record<TenantTab, HTMLButtonElement | null>>({
    overview: null,
    leases: null,
    payments: null,
    portal: null,
    history: null,
  });

  async function openDetail(id: string, tab: TenantTab = 'overview') {
    const n = ++seq.current;
    setDetailOpen(true);
    setActiveTab(tab);
    setDetailLoading(true);
    setError('');
    setIdentifiers(null);
    try {
      const d = await tenantsClient.detail(accountId, id);
      const [h, f, a, lList, invList, payList] = await Promise.all([
        d.permissions.identity
          ? tenantsClient.history(accountId, id).catch(() => ({
              documents: [],
              verifications: [],
              exceptions: [],
            }))
          : Promise.resolve({ documents: [], verifications: [], exceptions: [] }),
        d.permissions.identity
          ? tenantsClient.files(accountId, id).catch(() => [])
          : Promise.resolve([]),
        d.permissions.invite
          ? tenantsClient.access(accountId, id).catch(() => ({ links: [], invitations: [] }))
          : Promise.resolve({ links: [], invitations: [] }),
        leasesClient.list(accountId).catch(() => [] as Lease[]),
        invoicesClient.list(accountId).catch(() => [] as Invoice[]),
        financeClient.listPayments(accountId).catch(() => [] as ConnectedPayment[]),
      ]);
      if (n !== seq.current) return;
      setDetail(d);
      setHistory(h);
      setFiles(f);
      setAccess(a);
      setTenantLeases(lList.filter((l: Lease) => l.tenantId === id));
      setTenantInvoices(invList.filter((inv: Invoice) => inv.tenantId === id));
      setTenantPayments(payList.filter((p: ConnectedPayment) => p.tenantId === id));
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setDetailLoading(false);
    }
  }

  async function load(f: Record<string, string> = applied, refreshDetailId?: string) {
    const n = ++seq.current;
    setBusy(true);
    setError('');
    try {
      const c = await tenantsClient.capabilities(accountId);
      if (n !== seq.current) return;
      setCap(c);
      if (!c.readTenants) {
        setRows([]);
        setDetail(null);
        return;
      }
      const list = await tenantsClient.list(accountId, f);
      if (n !== seq.current) return;
      setRows(list);
      setPage(1);
      if (refreshDetailId && detailOpen) {
        await openDetail(refreshDetailId, activeTab);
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
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [accountId]);

  useEffect(() => {
    if (!openSetupForm || !cap?.createTenant || busy || readOnly) return;
    onSetupOpened?.();
    setEditing(null);
    setMode('profile');
  }, [busy, cap, onSetupOpened, openSetupForm, readOnly]);

  function applyFiltersNow(next: { search: string; state: string; includeArchived: string }) {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    setFilters(next);
    setApplied(next);
    void load(next);
  }

  function handleSearchChange(value: string) {
    const next = { ...filters, search: value };
    setFilters(next);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      setApplied(next);
      void load(next);
    }, 250);
  }

  function clearFilters() {
    applyFiltersNow({ search: '', state: '', includeArchived: 'false' });
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? TENANT_TABS.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + TENANT_TABS.length) %
            TENANT_TABS.length;
    const nextTab = TENANT_TABS[nextIndex].id;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  async function done(text: string, id = detail?.id) {
    setMode(null);
    setMessage(text);
    await load(applied, detailOpen ? id : undefined);
    onChanged?.();
  }

  const hasActiveFilters = Boolean(
    filters.search.trim() || filters.state || filters.includeArchived === 'true',
  );

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage],
  );

  const canInviteNew = Boolean(
    detail && !detail.archivedAt && !readOnly && !access.links.some((l) => l.state === 'active'),
  );
  const hasActivePortalLink = access.links.some((l) => l.state === 'active');
  const activeLeaseForDetail = tenantLeases.find((l) => l.storedState === 'active') ?? null;

  function buildRowMenuItems(t: Tenant): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      {
        label: 'View / Edit',
        description: 'Open tenant details, leases, payments, and portal access',
        onSelect: () => void openDetail(t.id, 'overview'),
      },
    ];
    const isArchived = Boolean(t.archivedAt);
    if (!isArchived && !readOnly && t.canManage) {
      items.push({
        label: 'Change status',
        description: 'Update prospect, active, notice given, past, or blacklisted status',
        onSelect: () => {
          void openDetail(t.id, 'overview').then(() => setMode('state'));
        },
      });
    }
    if (!isArchived && !readOnly && t.currentLeaseId && t.canRecordPayment && canRecordPayment) {
      items.push({
        label: 'Record payment',
        description: `Record rent payment for ${t.currentPropertyName ?? 'active lease'}`,
        onSelect: () => setPaymentLeaseId(t.currentLeaseId!),
      });
    }
    if (!isArchived && !readOnly && t.canInvite) {
      if (t.portalStatus === 'active') {
        items.push({
          label: 'Revoke portal access',
          description: 'Disable tenant portal sign-in with a reason',
          tone: 'danger',
          onSelect: () => {
            void openDetail(t.id, 'portal').then(() => setMode('revoke-portal'));
          },
        });
      } else {
        items.push({
          label: 'Invite to tenant portal',
          description: t.email
            ? `Send portal invitation to ${t.email}`
            : 'Add an email address before inviting',
          disabled: !t.email,
          onSelect: () => {
            void tenantsClient
              .invite(accountId, t)
              .then(() => done('Tenant portal invitation created.', t.id))
              .catch((e) => setError((e as Error).message));
          },
        });
      }
    }
    if (!isArchived && !readOnly && t.canManage) {
      items.push({
        label: 'Archive',
        description: 'Archive this tenant while keeping history',
        tone: 'danger',
        onSelect: () => {
          void openDetail(t.id, 'overview').then(() => setMode('archive'));
        },
      });
    }
    return items;
  }

  if (cap && !cap.readTenants) return null;

  return (
    <section aria-label="Tenant management" className="tenant-workspace">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      <Card
        title="Tenants"
        subtitle={
          rows.length === 1 ? '1 tenant shown' : `${rows.length.toLocaleString()} tenants shown`
        }
        action={
          <div className="inline-actions">
            <RefreshButton label="Refresh tenants" busy={busy} onClick={() => void load()} />
            {!readOnly && cap?.createTenant && (
              <Button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setMode('profile');
                }}
              >
                <Plus size={15} aria-hidden="true" />
                Add tenant
              </Button>
            )}
          </div>
        }
      >
        <FilterBar hasActiveFilters={hasActiveFilters} onClearFilters={clearFilters}>
          <Field label="Search tenants">
            <Input
              value={filters.search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search name, phone, or email…"
            />
          </Field>
          <Field label="Status">
            <Select
              value={filters.state}
              onChange={(e) => applyFiltersNow({ ...filters, state: e.target.value })}
            >
              <option value="">All statuses</option>
              <option value="prospect">Prospect</option>
              <option value="active">Active</option>
              <option value="notice_given">Notice given</option>
              <option value="past">Past</option>
              <option value="blacklisted">Blacklisted</option>
            </Select>
          </Field>
          <label className="confirm" style={{ alignSelf: 'flex-end', minHeight: 40 }}>
            <input
              type="checkbox"
              checked={filters.includeArchived === 'true'}
              onChange={(e) =>
                applyFiltersNow({ ...filters, includeArchived: String(e.target.checked) })
              }
            />
            Show archived
          </label>
        </FilterBar>

        {pageRows.length === 0 ? (
          <Empty
            title={hasActiveFilters ? 'No tenants match your filters' : 'No tenants added yet'}
            description={
              hasActiveFilters
                ? 'Clear or adjust your filters to see other tenants.'
                : 'Add your first tenant with a phone number or email address.'
            }
            action={
              hasActiveFilters ? (
                <Button type="button" variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : !readOnly && cap?.createTenant ? (
                <Button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setMode('profile');
                  }}
                >
                  Add tenant
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="table-scroll tenants-table-wrap">
              <table className="data-table tenants-table">
                <thead>
                  <tr>
                    <th>Tenant name</th>
                    <th>Contact person</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Building and Room</th>
                    <th className="numeric">Balance due</th>
                    <th>Portal access</th>
                    <th className="numeric">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((t) => {
                    const statusLabel = formatTenantStatus(t.state, t.archivedAt);
                    const location =
                      t.currentPropertyName && t.currentUnitName
                        ? `${t.currentPropertyName} · ${t.currentUnitName}`
                        : null;
                    const rowItems = buildRowMenuItems(t);
                    return (
                      <tr key={t.id}>
                        <td data-label="Tenant name">
                          <button
                            type="button"
                            className="tenant-name-link"
                            onClick={() => void openDetail(t.id, 'overview')}
                          >
                            <strong>{t.fullName}</strong>
                          </button>
                        </td>
                        <td data-label="Contact person">
                          {t.contactPersonName ? (
                            t.contactPersonName
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td data-label="Phone">
                          {t.phone || <span className="muted">—</span>}
                        </td>
                        <td data-label="Email">
                          {t.email || <span className="muted">—</span>}
                        </td>
                        <td data-label="Status">
                          <Badge>{statusLabel}</Badge>
                        </td>
                        <td data-label="Building and Room">
                          {location ?? <span className="muted">—</span>}
                        </td>
                        <td data-label="Balance due" className="numeric">
                          {t.balances && t.balances.length > 0 ? (
                            <strong>{formatTenantBalances(t)}</strong>
                          ) : (
                            <span className="muted">No balance due</span>
                          )}
                        </td>
                        <td data-label="Portal access">
                          {t.portalStatus ? (
                            <Badge>{formatPortalStatusLabel(t.portalStatus)}</Badge>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td data-label="Actions" className="numeric">
                          <div className="rooms-row-actions">
                            <Button
                              type="button"
                              className="btn-compact"
                              variant="secondary"
                              onClick={() => void openDetail(t.id, 'overview')}
                            >
                              View / Edit
                            </Button>
                            <ActionMenu
                              iconOnly
                              portal
                              ariaLabel={`Actions for ${t.fullName}`}
                              items={rowItems}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="between rooms-pagination" style={{ marginTop: 12 }}>
                <span className="muted">
                  Page {safePage} of {totalPages} ({rows.length} tenants)
                </span>
                <div className="inline-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Tenant Detail Drawer with 5 Tabs */}
      {detailOpen && (
        <Drawer
          wide
          title={detail ? detail.fullName : 'Tenant details'}
          description={
            detail
              ? `${formatTenantStatus(detail.state, detail.archivedAt)}${
                  detail.phone ? ` · ${detail.phone}` : ''
                }${detail.email ? ` · ${detail.email}` : ''}`
              : 'Loading tenant profile…'
          }
          onClose={() => setDetailOpen(false)}
        >
          {detailLoading && !detail && <p className="muted">Loading tenant profile…</p>}
          {detail && (
            <div className="tenant-detail-sheet">
              {detail.permissions.manage && !detail.archivedAt && !readOnly && (
                <div className="inline-actions" style={{ marginBottom: 12 }}>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setEditing(detail);
                      setMode('profile');
                    }}
                  >
                    Edit tenant
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setMode('state')}>
                    Change status
                  </Button>
                  <Button type="button" variant="danger" onClick={() => setMode('archive')}>
                    Archive tenant
                  </Button>
                </div>
              )}

              <div className="app-tabs" role="tablist" aria-label="Tenant details tabs">
                {TENANT_TABS.map((tab, index) => (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tenant-tab-${tab.id}`}
                    aria-selected={activeTab === tab.id}
                    aria-controls={`tenant-tabpanel-${tab.id}`}
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    className={`app-tab${activeTab === tab.id ? ' active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeTab === 'overview' && (
                <div
                  id="tenant-tabpanel-overview"
                  role="tabpanel"
                  aria-labelledby="tenant-tab-overview"
                  className="app-tab-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: 12 }}
                >
                  <Card title="Contact details" subtitle="Primary contact information.">
                    <dl className="invoice-calc-dl">
                      <div>
                        <dt>Phone</dt>
                        <dd>{detail.phone || 'Not provided'}</dd>
                      </div>
                      <div>
                        <dt>Email</dt>
                        <dd>{detail.email || 'Not provided'}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>
                          <Badge>{formatTenantStatus(detail.state, detail.archivedAt)}</Badge>
                        </dd>
                      </div>
                    </dl>
                  </Card>

                  <Card
                    title="Contact person"
                    subtitle="Optional emergency or alternate contact for this tenant."
                  >
                    {detail.contactPersonName || detail.contactPersonPhone || detail.contactPersonEmail ? (
                      <dl className="invoice-calc-dl">
                        <div>
                          <dt>Name</dt>
                          <dd>{detail.contactPersonName || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Phone</dt>
                          <dd>{detail.contactPersonPhone || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt>Email</dt>
                          <dd>{detail.contactPersonEmail || 'Not provided'}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="muted">No contact person recorded yet.</p>
                    )}
                  </Card>

                  {detail.permissions.identity && (
                    <Card title="TIN and NIN" subtitle="Private tenant identifiers.">
                      {identifiers ? (
                        <dl className="invoice-calc-dl">
                          <div>
                            <dt>NIN</dt>
                            <dd>{identifiers.nin || 'Not recorded'}</dd>
                          </div>
                          <div>
                            <dt>TIN</dt>
                            <dd>{identifiers.tin || 'Not recorded'}</dd>
                          </div>
                        </dl>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            void tenantsClient
                              .identifiers(accountId, detail.id)
                              .then(setIdentifiers)
                              .catch((e) => setError((e as Error).message))
                          }
                        >
                          <Eye size={15} aria-hidden="true" />
                          Reveal TIN and NIN
                        </Button>
                      )}
                    </Card>
                  )}

                  {detail.permissions.identity && (
                    <Card title="National ID copy" subtitle="Uploaded identity files and scan status.">
                      {files.length === 0 ? (
                        <p className="muted">
                          No national ID copy uploaded. Use Edit tenant to upload an optional PDF, JPG, or PNG copy.
                        </p>
                      ) : (
                        <DataTable
                          search={false}
                          rows={files}
                          columns={[
                            { label: 'File', render: (f) => f.filename },
                            {
                              label: 'Scan status',
                              render: (f) => <Badge>{formatEnumLabel(f.scanState)}</Badge>,
                            },
                            {
                              label: 'Download',
                              render: (f) => (
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  variant="secondary"
                                  disabled={f.scanState !== 'clean'}
                                  disabledReason={
                                    f.scanState !== 'clean'
                                      ? `File is ${formatEnumLabel(f.scanState).toLowerCase()} and cannot be downloaded.`
                                      : undefined
                                  }
                                  onClick={() =>
                                    void foundationClient
                                      .download(accountId, { id: f.id, filename: f.filename })
                                      .catch((e) => setError((e as Error).message))
                                  }
                                >
                                  <Download size={14} aria-hidden="true" />
                                  Download
                                </Button>
                              ),
                            },
                          ]}
                        />
                      )}
                    </Card>
                  )}
                </div>
              )}

              {activeTab === 'leases' && (
                <div
                  id="tenant-tabpanel-leases"
                  role="tabpanel"
                  aria-labelledby="tenant-tab-leases"
                  className="app-tab-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: 12 }}
                >
                  <Card
                    title="Current and past leases"
                    subtitle="Leases associated with this tenant."
                    action={
                      !activeLeaseForDetail && !detail.archivedAt && !readOnly && onNavigate ? (
                        <Button type="button" onClick={() => onNavigate('rooms')}>
                          Assign room
                        </Button>
                      ) : undefined
                    }
                  >
                    {tenantLeases.length === 0 ? (
                      <Empty
                        title="No leases recorded"
                        description="Assign a room to create a lease for this tenant."
                        action={
                          !detail.archivedAt && !readOnly && onNavigate ? (
                            <Button type="button" onClick={() => onNavigate('rooms')}>
                              Assign room
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <DataTable
                        search={false}
                        rows={tenantLeases}
                        columns={[
                          {
                            label: 'Building and Room',
                            render: (l) => `${l.propertyName} · ${l.unitName}`,
                          },
                          {
                            label: 'Start date',
                            render: (l) => formatDate(l.startOn),
                          },
                          {
                            label: 'Status',
                            render: (l) => <Badge>{formatEnumLabel(l.storedState)}</Badge>,
                          },
                          {
                            label: 'Actions',
                            render: (l) => (
                              <div className="inline-actions">
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  variant="secondary"
                                  onClick={() => {
                                    setDetailOpen(false);
                                    if (onOpenLease) onOpenLease(l.id);
                                    else onNavigate?.('leases');
                                  }}
                                >
                                  Open lease
                                </Button>
                                {l.storedState === 'active' && (
                                  <Button
                                    type="button"
                                    className="btn-compact"
                                    variant="secondary"
                                    onClick={() => {
                                      setDetailOpen(false);
                                      if (onOpenLease) onOpenLease(l.id);
                                      else onNavigate?.('leases');
                                    }}
                                  >
                                    Amend / Renew
                                  </Button>
                                )}
                              </div>
                            ),
                          },
                        ]}
                      />
                    )}
                  </Card>
                </div>
              )}

              {activeTab === 'payments' && (
                <div
                  id="tenant-tabpanel-payments"
                  role="tabpanel"
                  aria-labelledby="tenant-tab-payments"
                  className="app-tab-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: 12 }}
                >
                  <Card
                    title="Invoices"
                    subtitle="Issued invoices and amounts due for this tenant."
                    action={
                      activeLeaseForDetail && !detail.archivedAt && !readOnly && canRecordPayment ? (
                        <Button
                          type="button"
                          onClick={() => setPaymentLeaseId(activeLeaseForDetail.id)}
                        >
                          Record payment
                        </Button>
                      ) : undefined
                    }
                  >
                    {tenantInvoices.length === 0 ? (
                      <p className="muted">No invoices recorded for this tenant.</p>
                    ) : (
                      <DataTable
                        search={false}
                        rows={tenantInvoices}
                        columns={[
                          { label: 'Invoice', render: (inv) => inv.invoiceNumber },
                          { label: 'Due date', render: (inv) => formatDate(inv.dueOn) },
                          {
                            label: 'Status',
                            render: (inv) => <Badge tone={inv.paymentState === 'unpaid' ? 'red' : undefined}>{formatEnumLabel(inv.paymentState)}</Badge>,
                          },
                          {
                            label: 'Amount due',
                            render: (inv) => formatMoney(inv.balanceDue, inv.currency),
                          },
                        ]}
                      />
                    )}
                  </Card>

                  <Card title="Payment receipts" subtitle="Recorded rent receipts for this tenant.">
                    {tenantPayments.length === 0 ? (
                      <p className="muted">No payment receipts recorded yet.</p>
                    ) : (
                      <DataTable
                        search={false}
                        rows={tenantPayments}
                        columns={[
                          { label: 'Receipt', render: (p) => p.receiptNumber },
                          { label: 'Date', render: (p) => formatDate(p.receivedAt) },
                          {
                            label: 'Amount',
                            render: (p) => formatMoney(p.amountReceived, p.currency),
                          },
                          { label: 'Status', render: (p) => <Badge>{formatEnumLabel(p.state)}</Badge> },
                          {
                            label: 'Receipt PDF',
                            render: (p) => (
                              <Button
                                type="button"
                                className="btn-compact"
                                variant="secondary"
                                onClick={() =>
                                  void financeClient
                                    .downloadReceiptPdf(accountId, p.id, p.receiptNumber)
                                    .catch((e) => setError((e as Error).message))
                                }
                              >
                                <Download size={14} aria-hidden="true" />
                                PDF
                              </Button>
                            ),
                          },
                        ]}
                      />
                    )}
                  </Card>
                </div>
              )}

              {activeTab === 'portal' && (
                <div
                  id="tenant-tabpanel-portal"
                  role="tabpanel"
                  aria-labelledby="tenant-tab-portal"
                  className="app-tab-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: 12 }}
                >
                  {!detail.permissions.invite ? (
                    <Alert tone="info">
                      You do not have permission to manage tenant portal access for this tenant.
                    </Alert>
                  ) : (
                    <Card
                      title="Tenant portal access"
                      subtitle="Invite the tenant to view their lease, invoices, and receipts, or revoke active access."
                      action={
                        <div className="inline-actions">
                          {canInviteNew && (
                            <DisabledActionHint
                              disabled={!detail.email}
                              reason="Add an email address to the tenant’s profile before sending an invitation."
                            >
                              <Button
                                type="button"
                                disabled={!detail.email}
                                disabledReason="Add an email address to the tenant’s profile before sending an invitation."
                                onClick={() =>
                                  void tenantsClient
                                    .invite(accountId, detail)
                                    .then(() => done('Tenant portal invitation created.'))
                                    .catch((e) => setError((e as Error).message))
                                }
                              >
                                <UserPlus size={15} aria-hidden="true" />
                                Invite to tenant portal
                              </Button>
                            </DisabledActionHint>
                          )}
                          {hasActivePortalLink && !detail.archivedAt && !readOnly && (
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => setMode('revoke-portal')}
                            >
                              Revoke portal access
                            </Button>
                          )}
                        </div>
                      }
                    >
                      <div className="tenant-portal-callout" style={{ marginBottom: 12 }}>
                        <Mail size={16} aria-hidden="true" />
                        <div>
                          <strong>
                            Invitation email: {detail.email || 'Add an email before inviting.'}
                          </strong>
                          <p className="muted">
                            Changing a contact email does not change an existing login identity.
                          </p>
                        </div>
                      </div>

                      {access.links.length > 0 ? (
                        <div style={{ marginBottom: 16 }}>
                          <h4 style={{ margin: '0 0 8px' }}>Active and past portal links</h4>
                          <DataTable
                            search={false}
                            rows={access.links}
                            columns={[
                              { label: 'Login email', render: (l) => l.email },
                              {
                                label: 'Access',
                                render: (l) => <Badge>{formatEnumLabel(l.state)}</Badge>,
                              },
                            ]}
                          />
                        </div>
                      ) : (
                        <p className="muted" style={{ marginBottom: 16 }}>
                          No active portal login yet.
                        </p>
                      )}

                      <h4 style={{ margin: '0 0 8px' }}>Invitation history</h4>
                      {access.invitations.length === 0 ? (
                        <p className="muted">No portal invitations sent yet.</p>
                      ) : (
                        <DataTable
                          search={false}
                          rows={access.invitations}
                          columns={[
                            {
                              label: 'Invitation state',
                              render: (i) => (
                                <Badge>
                                  {formatEnumLabel(
                                    i.state === 'pending' &&
                                      new Date(i.expiresAt).getTime() <= Date.now()
                                      ? 'expired'
                                      : i.state,
                                  )}
                                </Badge>
                              ),
                            },
                            {
                              label: 'Expires',
                              render: (i) => formatDate(i.expiresAt, true),
                            },
                          ]}
                        />
                      )}
                    </Card>
                  )}
                </div>
              )}

              {activeTab === 'history' && (
                <div
                  id="tenant-tabpanel-history"
                  role="tabpanel"
                  aria-labelledby="tenant-tab-history"
                  className="app-tab-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: 12 }}
                >
                  <Card title="Identity and verification history" subtitle="Saved identity documents and verification records.">
                    {history.documents.length === 0 && history.verifications.length === 0 ? (
                      <p className="muted">No identity or verification history recorded for this tenant.</p>
                    ) : (
                      <>
                        {history.documents.length > 0 && (
                          <DataTable
                            search={false}
                            rows={history.documents}
                            columns={[
                              { label: 'Document type', render: (d) => formatEnumLabel(d.documentType) },
                              { label: 'Country', render: (d) => d.issuingCountry },
                              { label: 'Recorded', render: (d) => formatDate(d.recordedAt, true) },
                            ]}
                          />
                        )}
                        {history.verifications.length > 0 && (
                          <DataTable
                            search={false}
                            rows={history.verifications}
                            columns={[
                              { label: 'Result', render: (v) => <Badge>{formatEnumLabel(v.result)}</Badge> },
                              { label: 'Verified', render: (v) => formatDate(v.verifiedAt, true) },
                              { label: 'Notes', render: (v) => v.notes || '—' },
                            ]}
                          />
                        )}
                      </>
                    )}
                  </Card>
                </div>
              )}
            </div>
          )}
        </Drawer>
      )}

      {mode === 'profile' && (
        <TenantProfileForm
          tenant={editing}
          canEditIdentifiers={
            editing ? Boolean(detail?.permissions.identity) : Boolean(cap?.captureIdentifiers)
          }
          onCancel={() => setMode(null)}
          onSave={async (input, nationalIdCopy) => {
            const result = editing
              ? await tenantsClient.edit(accountId, editing, input)
              : await tenantsClient.create(accountId, input);
            let notice = 'Tenant profile saved.';
            if (nationalIdCopy) {
              try {
                const uploaded = await foundationClient.upload(
                  accountId,
                  result.id,
                  nationalIdCopy,
                  'identity',
                );
                notice +=
                  uploaded.scanState === 'clean'
                    ? ' National ID copy uploaded.'
                    : ' National ID copy is awaiting a successful scan.';
              } catch {
                notice +=
                  ' The national ID copy did not finish processing. Check its scan status or use Edit tenant to retry the upload.';
              }
            }
            await done(notice, result.id);
          }}
        />
      )}

      {detail && mode === 'state' && (
        <TenantStatusDrawer
          detail={detail}
          onCancel={() => setMode(null)}
          onSave={async (nextState, reason) => {
            await tenantsClient.state(accountId, detail, nextState, reason);
            await done(`Tenant status updated to ${formatEnumLabel(nextState)}.`);
          }}
        />
      )}

      {detail && ['archive', 'revoke-portal'].includes(mode ?? '') && (
        <Drawer
          title={mode === 'archive' ? 'Archive tenant' : 'Revoke portal access'}
          description="Confirm this change with a reason. Existing history is preserved."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm change"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const reason = String(f.get('reason'));
              if (mode === 'archive') await tenantsClient.archive(accountId, detail, reason);
              else await tenantsClient.revokeAccess(accountId, detail, reason);
              await done('Tenant access or lifecycle change recorded.');
            }}
          >
            <ReasonField />
            <Confirm />
          </Form>
        </Drawer>
      )}

      {paymentLeaseId && (
        <RecordPaymentDrawer
          accountId={accountId}
          timezone={timezone}
          target={{ leaseId: paymentLeaseId }}
          canWrite={canRecordPayment && !readOnly}
          onCancel={() => setPaymentLeaseId(null)}
          onRecorded={(msg) => {
            setPaymentLeaseId(null);
            void done(msg);
          }}
          onCreditApplied={() => {
            void load(applied, detailOpen ? detail?.id : undefined);
            onChanged?.();
          }}
        />
      )}
    </section>
  );
}

export function validateTenantContacts(
  f: FormData,
  mode: 'add' | 'edit' = 'edit',
): Record<string, string> | null {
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

  if (mode === 'add') {
    if (!phone && !email) {
      errors.phone = 'Enter a phone number or an email';
      errors.email = 'Enter a phone number or an email';
    }
  } else {
    const channel = String(f.get('channel') ?? 'sms');
    if (channel === 'sms' && !phone) {
      errors.phone = 'Enter a phone number to use SMS as the preferred contact channel.';
    }
    if (channel === 'email' && !email) {
      errors.email = 'Enter an email address to use Email as the preferred contact channel.';
    }
  }

  const contactPhone = String(f.get('contactPersonPhone') ?? '').trim();
  const contactEmail = String(f.get('contactPersonEmail') ?? '').trim();
  if (contactPhone && !/^\+[1-9]\d{6,14}$/.test(contactPhone.replace(/[ ()-]/g, ''))) {
    errors.contactPersonPhone =
      'Enter a valid international phone number starting with + (for example, +256700000001).';
  }
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    errors.contactPersonEmail = 'Enter a valid email address.';
  }

  const file = f.get('nationalIdCopy');
  if (file instanceof File && file.size > 0) {
    if (file.type && !ALLOWED_ID_TYPES.has(file.type)) {
      errors.nationalIdCopy = 'Upload a PDF, JPG, or PNG file.';
    } else if (file.size > MAX_ID_FILE_BYTES) {
      errors.nationalIdCopy = 'National ID copy must be 10 MB or smaller.';
    }
  }

  return Object.keys(errors).length ? errors : null;
}

export function ContactFields({
  value,
  mode = 'edit',
}: {
  value: Partial<Contacts>;
  mode?: 'add' | 'edit';
}) {
  const [channel, setChannel] = useState<'sms' | 'email'>(value.preferredChannel ?? 'sms');
  return (
    <>
      <input type="hidden" name="language" value={value.language ?? 'en'} />
      {mode === 'add' ? (
        <p className="muted" style={{ fontSize: 13, margin: '0 0 4px' }}>
          Enter a phone number or an email. SMS is selected automatically when a phone number is
          provided; otherwise Email is used.
        </p>
      ) : null}
      <Field
        label="Tenant phone"
        hint="Use an international number beginning with + (for example, +256700000001)."
      >
        <Input name="phone" type="tel" maxLength={30} defaultValue={value.phone ?? ''} />
      </Field>
      <Field label="Tenant email">
        <Input name="email" type="email" maxLength={254} defaultValue={value.email ?? ''} />
      </Field>
      {mode === 'edit' && (
        <fieldset className="tenant-notif-prefs">
          <legend>Notification preferences</legend>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>
            A phone number is required when Preferred contact channel is SMS. An email address is
            required when Email is selected.
          </p>
          <Field label="Preferred contact channel">
            <Select
              name="channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as 'sms' | 'email')}
            >
              <option value="sms">SMS</option>
              <option value="email">Email</option>
            </Select>
          </Field>
        </fieldset>
      )}
    </>
  );
}

export function readContacts(f: FormData, mode: 'add' | 'edit' = 'edit'): Contacts {
  const phone = String(f.get('phone') ?? '').trim();
  const email = String(f.get('email') ?? '').trim();
  const preferredChannel: 'sms' | 'email' =
    mode === 'add'
      ? phone
        ? 'sms'
        : 'email'
      : (String(f.get('channel') ?? 'sms') as 'sms' | 'email');
  return {
    phone,
    email,
    preferredChannel,
    language: String(f.get('language') ?? '').trim() || 'en',
  };
}

function TenantProfileForm({
  tenant,
  onCancel,
  onSave,
  canEditIdentifiers,
}: {
  tenant: Tenant | null;
  canEditIdentifiers: boolean;
  onCancel: () => void;
  onSave: (input: TenantInput, nationalIdCopy: File | null) => Promise<void>;
}) {
  const formMode: 'add' | 'edit' = tenant ? 'edit' : 'add';
  return (
    <Drawer
      title={tenant ? 'Edit tenant profile' : 'Add tenant'}
      description={
        tenant
          ? 'Update contact details, notification preferences, TIN/NIN, or upload a national ID copy.'
          : 'Enter the tenant’s full name and at least one contact (phone number or email).'
      }
      onClose={onCancel}
    >
      <Form
        submit="Save tenant profile"
        validate={(f) => validateTenantContacts(f, formMode)}
        onCancel={onCancel}
        onSubmit={async (f) => {
          const identifiers = canEditIdentifiers
            ? {
                ...(!tenant || String(f.get('nin') ?? '').trim()
                  ? { nin: String(f.get('nin') ?? '').trim() }
                  : {}),
                ...(!tenant || String(f.get('tin') ?? '').trim()
                  ? { tin: String(f.get('tin') ?? '').trim() }
                  : {}),
              }
            : {};
          const file = f.get('nationalIdCopy');
          const contactPersonName = String(f.get('contactPersonName') ?? '').trim() || null;
          const contactPersonPhone = String(f.get('contactPersonPhone') ?? '').trim() || null;
          const contactPersonEmail = String(f.get('contactPersonEmail') ?? '').trim() || null;
          await onSave(
            {
              fullName: String(f.get('name')),
              ...readContacts(f, formMode),
              contactPersonName,
              contactPersonPhone,
              contactPersonEmail,
              ...identifiers,
            },
            file instanceof File && file.size ? file : null,
          );
        }}
      >
        <Field label="Tenant full name">
          <Input name="name" required maxLength={200} defaultValue={tenant?.fullName} />
        </Field>
        <ContactFields value={tenant ?? {}} mode={formMode} />
        <fieldset className="tenant-notif-prefs">
          <legend>Contact person (optional)</legend>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>
            Optional emergency or alternate contact. Notifications continue to go to the tenant’s own contact.
          </p>
          <Field label="Contact person name">
            <Input
              name="contactPersonName"
              maxLength={200}
              defaultValue={tenant?.contactPersonName ?? ''}
            />
          </Field>
          <Field
            label="Contact person phone"
            hint="Use an international number beginning with + (for example, +256700000001)."
          >
            <Input
              name="contactPersonPhone"
              type="tel"
              maxLength={30}
              defaultValue={tenant?.contactPersonPhone ?? ''}
            />
          </Field>
          <Field label="Contact person email">
            <Input
              name="contactPersonEmail"
              type="email"
              maxLength={254}
              defaultValue={tenant?.contactPersonEmail ?? ''}
            />
          </Field>
        </fieldset>
        {canEditIdentifiers && (
          <>
            <Field
              label="NIN (optional)"
              hint={tenant ? 'Leave blank to keep the saved NIN.' : 'National Identification Number.'}
            >
              <Input name="nin" maxLength={100} autoComplete="off" />
            </Field>
            <Field
              label="TIN (optional)"
              hint={tenant ? 'Leave blank to keep the saved TIN.' : 'Taxpayer Identification Number.'}
            >
              <Input name="tin" maxLength={100} autoComplete="off" />
            </Field>
            <Field
              label="National ID copy (optional)"
              hint="PDF, JPG or PNG, up to 10 MB. You can also upload a copy after saving."
            >
              <Input
                name="nationalIdCopy"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
              />
            </Field>
          </>
        )}
      </Form>
    </Drawer>
  );
}

function TenantStatusDrawer({
  detail,
  onCancel,
  onSave,
}: {
  detail: TenantDetail;
  onCancel: () => void;
  onSave: (nextState: string, reason: string) => Promise<void>;
}) {
  const [nextState, setNextState] = useState(
    detail.state === 'prospect' ? 'active' : detail.state,
  );
  const sensitive = nextState === 'blacklisted';
  return (
    <Drawer
      title="Change tenant status"
      description={
        sensitive
          ? 'Blacklisting a tenant requires a reason and confirmation.'
          : 'Choose the updated tenant status.'
      }
      onClose={onCancel}
    >
      <Form
        submit={sensitive ? 'Confirm blacklist' : 'Save status'}
        onCancel={onCancel}
        onSubmit={async (f) => {
          const stateValue = String(f.get('state'));
          const reason =
            stateValue === 'blacklisted'
              ? String(f.get('reason'))
              : `Tenant status changed to ${formatEnumLabel(stateValue)}`;
          await onSave(stateValue, reason);
        }}
      >
        <Field label="New tenant status">
          <Select
            name="state"
            value={nextState}
            onChange={(e) => setNextState(e.target.value)}
          >
            {['prospect', 'active', 'notice_given', 'past', 'blacklisted'].map((v) => (
              <option key={v} value={v}>
                {formatEnumLabel(v)}
              </option>
            ))}
          </Select>
        </Field>
        {sensitive && (
          <>
            <ReasonField />
            <Confirm />
          </>
        )}
      </Form>
    </Drawer>
  );
}

function ReasonField() {
  return (
    <Field label="Reason for change">
      <Input name="reason" required minLength={3} maxLength={500} />
    </Field>
  );
}

function Confirm() {
  return (
    <label className="confirm">
      <input type="checkbox" required />I confirm this change.
    </label>
  );
}
