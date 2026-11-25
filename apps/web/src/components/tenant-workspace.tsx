'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  tenantsClient,
  type Contacts,
  type Tenant,
  type TenantInput,
  type TenantDetail,
  type IdentityHistory,
  type IdentityFile,
  type Access,
} from '@/lib/tenants-client';
import {
  formatChannel,
  formatDate,
  formatLanguage,
  formatTenantStatus,
  resolveVerifierName,
} from '@/lib/tenant-display';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Form, Input, Select, SideAlert } from './ui';
function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'T'
  );
}
type Mode =
  | 'profile'
  | 'identity'
  | 'verify'
  | 'exception'
  | 'state'
  | 'archive'
  | 'revoke-exception'
  | 'revoke-portal'
  | null;
type TenantTab = 'overview' | 'identity' | 'portal';
const STATUS_CHIPS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'prospect', label: 'Prospect' },
  { value: 'active', label: 'Active' },
  { value: 'notice_given', label: 'Notice given' },
  { value: 'past', label: 'Past' },
  { value: 'blacklisted', label: 'Blacklisted' },
];
const TAB_ITEMS: { id: TenantTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'identity', label: 'Identity' },
  { id: 'portal', label: 'Portal access' },
];
const emptyHistory: IdentityHistory = { documents: [], verifications: [], exceptions: [] };
export function TenantWorkspace({
  accountId,
  accountName,
  onNavigate,
  onChanged,
}: {
  accountId: string;
  accountName?: string;
  onNavigate?: (section: 'leases' | 'invoices') => void;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<Tenant[]>([]),
    [detail, setDetail] = useState<TenantDetail | null>(null),
    [cap, setCap] = useState<{ readTenants: boolean; createTenant: boolean } | null>(null),
    [history, setHistory] = useState<IdentityHistory>(emptyHistory),
    [files, setFiles] = useState<IdentityFile[]>([]),
    [access, setAccess] = useState<Access>({ links: [], invitations: [] });
  const [mode, setMode] = useState<Mode>(null),
    [activeTab, setActiveTab] = useState<TenantTab>('overview'),
    [editing, setEditing] = useState<Tenant | null>(null),
    [exception, setException] = useState<IdentityHistory['exceptions'][number] | null>(null),
    [revealed, setRevealed] = useState(''),
    [chosen, setChosen] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [filters, setFilters] = useState({ search: '', state: '', includeArchived: 'false' }),
    [applied, setApplied] = useState<Record<string, string>>({});
  const listSeq = useRef(0),
    detailSeq = useRef(0),
    searchTimer = useRef<number | null>(null),
    fileInputRef = useRef<HTMLInputElement | null>(null),
    tabRefs = useRef<Record<TenantTab, HTMLButtonElement | null>>({
      overview: null,
      identity: null,
      portal: null,
    });
  const searchInputId = useId(),
    copyInputId = useId();
  async function open(id: string) {
    const seq = ++detailSeq.current;
    setDetail(null);
    setRevealed('');
    setChosen(null);
    setHistory(emptyHistory);
    setFiles([]);
    setAccess({ links: [], invitations: [] });
    setError('');
    try {
      const d = await tenantsClient.detail(accountId, id);
      if (seq !== detailSeq.current) return;
      setDetail(d);
      const [h, f, a] = await Promise.all([
        d.permissions.identity || d.permissions.verify
          ? tenantsClient.history(accountId, id)
          : Promise.resolve(emptyHistory),
        d.permissions.identity ? tenantsClient.files(accountId, id) : Promise.resolve([]),
        d.permissions.invite
          ? tenantsClient.access(accountId, id)
          : Promise.resolve({ links: [], invitations: [] }),
      ]);
      if (seq !== detailSeq.current) return;
      setHistory(h);
      setFiles(f);
      setAccess(a);
    } catch (e) {
      if (seq === detailSeq.current) setError((e as Error).message);
    }
  }
  async function load(f: Record<string, string> = applied, preferred = detail?.id) {
    const seq = ++listSeq.current;
    setBusy(true);
    setError('');
    try {
      const c = await tenantsClient.capabilities(accountId);
      if (seq !== listSeq.current) return;
      setCap(c);
      const list = c.readTenants ? await tenantsClient.list(accountId, f) : [];
      if (seq !== listSeq.current) return;
      setRows(list);
      const selected = list.find((t) => t.id === preferred) ?? list[0];
      if (selected) await open(selected.id);
      else {
        detailSeq.current++;
        setDetail(null);
        setRevealed('');
      }
    } catch (e) {
      if (seq === listSeq.current) setError((e as Error).message);
    } finally {
      if (seq === listSeq.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      listSeq.current++;
      detailSeq.current++;
      if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    };
  }, [accountId]);
  function applyFiltersNow(next: { search: string; state: string; includeArchived: string }) {
    if (searchTimer.current !== null) {
      window.clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    setFilters(next);
    setApplied(next);
    void load(next);
  }
  function handleSearchChange(value: string) {
    const next = { ...filters, search: value };
    setFilters(next);
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      searchTimer.current = null;
      setApplied(next);
      void load(next);
    }, 200);
  }
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TAB_ITEMS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TAB_ITEMS.length - 1;
    else return;
    event.preventDefault();
    const nextTab = TAB_ITEMS[nextIndex].id;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }
  function goToSection(section: 'leases' | 'invoices') {
    if (onNavigate) onNavigate(section);
    else window.location.hash = section;
  }
  async function done(text: string, id = detail?.id) {
    setMode(null);
    setMessage(text);
    setRevealed('');
    await load(applied, id);
    onChanged();
  }
  async function upload() {
    if (!detail || !chosen) return;
    setBusy(true);
    setError('');
    try {
      const result = await foundationClient.upload(accountId, detail.id, chosen, 'identity');
      await done(
        result.scanState === 'clean'
          ? 'Identity copy scanned. Attach it to the current identity revision.'
          : 'Identity copy is quarantined and unavailable until scanning succeeds.',
      );
    } catch (e) {
      setError((e as Error).message);
      setFiles(await tenantsClient.files(accountId, detail.id));
    } finally {
      setBusy(false);
    }
  }
  const hasActiveFilter = Boolean(
    filters.search.trim() || filters.state || filters.includeArchived === 'true',
  );
  const canInviteNew =
    Boolean(detail && !detail.archivedAt && !access.links.some((l) => l.state === 'active'));
  const hasPortalLinks = access.links.length > 0;

  return (
    <section className="tenant-workspace" aria-label="Tenant records">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      <div className="tenant-master-detail">
        <aside className="tenant-list-column" aria-label="Tenant list">
          <div className="card tenant-list-card">
            <div className="tenant-list-header">
              <div>
                <h2>Tenants</h2>
                <p className="tenant-list-count">
                  {rows.length} {rows.length === 1 ? 'tenant' : 'tenants'}
                </p>
              </div>
              <div className="tenant-list-actions">
                <Button
                  variant="secondary"
                  className="tenant-icon-btn"
                  aria-label="Refresh tenants"
                  title="Refresh tenants"
                  disabled={busy}
                  onClick={() => void load()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                </Button>
                {cap?.createTenant && (
                  <Button
                    onClick={() => {
                      setEditing(null);
                      setMode('profile');
                    }}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Add tenant
                  </Button>
                )}
              </div>
            </div>
            {cap && !cap.readTenants ? (
              <div className="tenant-empty-state">
                <p>Tenant access has not been granted to this membership.</p>
              </div>
            ) : (
              <>
                <form
                  className="tenant-sidebar-filters"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyFiltersNow(filters);
                  }}
                >
                  <div className="field">
                    <label htmlFor={searchInputId}>Tenant search</label>
                    <div className="tenant-search-wrap">
                      <Search size={16} aria-hidden="true" />
                      <Input
                        id={searchInputId}
                        value={filters.search}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        placeholder="Name, phone or email"
                      />
                    </div>
                  </div>
                  <div className="tenant-status-chips" role="group" aria-label="Filter by status">
                    {STATUS_CHIPS.map((chip) => {
                      const selected = filters.state === chip.value;
                      return (
                        <button
                          key={chip.value || 'all'}
                          type="button"
                          className={'tenant-chip' + (selected ? ' active' : '')}
                          aria-pressed={selected}
                          onClick={() => applyFiltersNow({ ...filters, state: chip.value })}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="tenant-archived-check">
                    <input
                      type="checkbox"
                      checked={filters.includeArchived === 'true'}
                      onChange={(e) =>
                        applyFiltersNow({
                          ...filters,
                          includeArchived: String(e.target.checked),
                        })
                      }
                    />
                    Show archived
                  </label>
                </form>
                {busy && <p className="tenant-loading-note">Loading tenants…</p>}
                <div className="tenant-list-scroll" role="list">
                  {rows.length === 0 ? (
                    <div className="tenant-empty-state">
                      <strong>
                        {hasActiveFilter ? 'No tenants match these filters.' : 'No tenants yet.'}
                      </strong>
                      <p>
                        {hasActiveFilter
                          ? 'Try clearing your search or choosing another status.'
                          : 'Add a tenant to start recording contact details and identity verification.'}
                      </p>
                    </div>
                  ) : (
                    rows.map((t) => {
                      const isSelected = detail?.id === t.id;
                      const statusLabel = formatTenantStatus(t.state, t.archivedAt);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          role="listitem"
                          className={'tenant-list-item' + (isSelected ? ' selected' : '')}
                          aria-current={isSelected ? 'true' : undefined}
                          onClick={() => void open(t.id)}
                        >
                          <span
                            className={'tenant-avatar' + (isSelected ? ' selected' : '')}
                            aria-hidden="true"
                          >
                            {initials(t.fullName)}
                          </span>
                          <span className="tenant-list-item-body">
                            <span className="tenant-list-item-top">
                              <strong>{t.fullName}</strong>
                              <Badge>{statusLabel}</Badge>
                            </span>
                            <small>{t.phone || t.email || 'No contact details'}</small>
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </aside>

        <div className="tenant-detail-column">
          {!detail ? (
            <div className="card tenant-empty-detail">
              <div className="tenant-empty-state">
                <strong>{busy ? 'Loading tenant details…' : 'Select a tenant'}</strong>
                <p>
                  {busy
                    ? 'Fetching profile, verification history, and portal access.'
                    : 'Choose a tenant from the list on the left to view their profile, identity status, and portal access.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="tenant-detail-stack">
              <div className="card tenant-header-card">
                <div className="tenant-header-main">
                  <span className="tenant-avatar large" aria-hidden="true">
                    {initials(detail.fullName)}
                  </span>
                  <div className="tenant-header-identity">
                    <div className="tenant-header-title-row">
                      <h2>{detail.fullName}</h2>
                      <Badge>{formatTenantStatus(detail.state, detail.archivedAt)}</Badge>
                    </div>
                    <p className="tenant-header-workspace">
                      <Building2 size={14} aria-hidden="true" />
                      <span>{accountName ?? 'Landlord workspace'}</span>
                    </p>
                  </div>
                </div>
                {detail.permissions.manage && !detail.archivedAt && (
                  <div className="tenant-header-actions">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditing(detail);
                        setMode('profile');
                      }}
                    >
                      Edit tenant
                    </Button>
                    <Button variant="secondary" onClick={() => setMode('state')}>
                      Change tenant status
                    </Button>
                    <Button
                      variant="ghost"
                      className="tenant-archive-btn"
                      onClick={() => setMode('archive')}
                    >
                      Archive tenant
                    </Button>
                  </div>
                )}
              </div>

              <div className="tenant-tabs" role="tablist" aria-label="Tenant sections">
                {TAB_ITEMS.map((tab, index) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(node) => {
                        tabRefs.current[tab.id] = node;
                      }}
                      type="button"
                      role="tab"
                      id={`tenant-tab-${tab.id}`}
                      aria-selected={selected}
                      aria-controls={`tenant-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      className={'tenant-tab' + (selected ? ' active' : '')}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(event) => handleTabKeyDown(event, index)}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === 'overview' && (
                <div
                  role="tabpanel"
                  id="tenant-panel-overview"
                  aria-labelledby="tenant-tab-overview"
                  className="tenant-tab-panel"
                >
                  <Alert tone={detail.activationReady ? 'success' : 'info'}>
                    {detail.activationReady
                      ? 'ID verified. This tenant can be put on a lease.'
                      : "ID not verified yet. Verify this tenant's identity or record an exception before putting them on a lease."}
                  </Alert>

                  <Card title="Contact details" subtitle="Primary contact information and preferences.">
                    <dl className="tenant-kv-list">
                      <div className="tenant-kv-row">
                        <dt>Phone</dt>
                        <dd>{detail.phone || 'Not provided'}</dd>
                      </div>
                      <div className="tenant-kv-row">
                        <dt>Email</dt>
                        <dd>{detail.email || 'Not provided'}</dd>
                      </div>
                      <div className="tenant-kv-row">
                        <dt>Preferred contact</dt>
                        <dd>{formatChannel(detail.preferredChannel)}</dd>
                      </div>
                      <div className="tenant-kv-row">
                        <dt>Language</dt>
                        <dd>{formatLanguage(detail.language)}</dd>
                      </div>
                      <div className="tenant-kv-row">
                        <dt>Status</dt>
                        <dd>
                          <Badge>{formatTenantStatus(detail.state, detail.archivedAt)}</Badge>
                        </dd>
                      </div>
                    </dl>
                  </Card>

                  <Card title="Next step" subtitle="Continue managing this tenancy from the workspace.">
                    <div className="tenant-next-step">
                      <div className="tenant-next-step-copy">
                        <strong>Ready for a lease? Go to Leases to create one.</strong>
                        <p>
                          Leases and invoices are managed from the{' '}
                          <a
                            className="text-link"
                            href="/connected#leases"
                            onClick={(e) => {
                              e.preventDefault();
                              goToSection('leases');
                            }}
                          >
                            Leases
                          </a>{' '}
                          and{' '}
                          <a
                            className="text-link"
                            href="/connected#invoices"
                            onClick={(e) => {
                              e.preventDefault();
                              goToSection('invoices');
                            }}
                          >
                            Invoices
                          </a>{' '}
                          pages in the sidebar.
                        </p>
                      </div>
                      <Button onClick={() => goToSection('leases')}>
                        Go to Leases
                        <ArrowRight size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  </Card>
                </div>
              )}

              {activeTab === 'identity' && (
                <div
                  role="tabpanel"
                  id="tenant-panel-identity"
                  aria-labelledby="tenant-tab-identity"
                  className="tenant-tab-panel"
                >
                  <Card
                    title="Identity verification"
                    subtitle="Identity details are stored separately from contact records."
                    action={
                      !detail.archivedAt ? (
                        <div className="inline-actions">
                          {detail.permissions.identity && (
                            <Button onClick={() => setMode('identity')}>Record identity</Button>
                          )}
                          {detail.permissions.verify && detail.currentIdentityId && (
                            <Button variant="secondary" onClick={() => setMode('verify')}>
                              Record verification
                            </Button>
                          )}
                          {detail.permissions.exception && (
                            <Button variant="secondary" onClick={() => setMode('exception')}>
                              Authorize identity exception
                            </Button>
                          )}
                        </div>
                      ) : undefined
                    }
                  >
                    <div className="tenant-section-body">
                      <div className="tenant-identity-summary">
                        <div className="tenant-info-tile">
                          <span className="tenant-info-label">
                            <ShieldCheck size={14} aria-hidden="true" />
                            Verification status
                          </span>
                          <div className="tenant-inline-meta">
                            <Badge>{detail.verification.result}</Badge>
                            {detail.verification.verifiedAt && (
                              <small>{formatDate(detail.verification.verifiedAt, true)}</small>
                            )}
                            {detail.verification.verifiedByName && (
                              <small>· {detail.verification.verifiedByName}</small>
                            )}
                          </div>
                        </div>
                        <div className="tenant-info-tile">
                          <span className="tenant-info-label">
                            <FileCheck2 size={14} aria-hidden="true" />
                            Recorded document
                          </span>
                          {detail.identity ? (
                            <strong>
                              {detail.identity.documentType === 'passport'
                                ? 'Passport'
                                : 'National ID'}{' '}
                              · {detail.identity.issuingCountry}
                            </strong>
                          ) : (
                            <span className="tenant-muted-text">No ID document recorded yet.</span>
                          )}
                        </div>
                      </div>

                      {detail.permissions.identity && detail.currentIdentityId && (
                        <div className="tenant-reveal-bar">
                          <div className="tenant-reveal-meta">
                            <KeyRound size={16} aria-hidden="true" />
                            <span>Document number</span>
                          </div>
                          <div className="inline-actions">
                            {revealed ? (
                              <>
                                <output
                                  aria-label="Revealed identifier"
                                  className="tenant-revealed-output"
                                >
                                  {revealed}
                                </output>
                                <Button variant="ghost" onClick={() => setRevealed('')}>
                                  <EyeOff size={15} aria-hidden="true" />
                                  Hide identifier
                                </Button>
                              </>
                            ) : (
                              <>
                                <span className="tenant-masked-id" aria-hidden="true">
                                  ••••••••
                                </span>
                                <Button
                                  variant="secondary"
                                  onClick={async () => {
                                    const seq = detailSeq.current;
                                    try {
                                      const r = await tenantsClient.reveal(
                                        accountId,
                                        detail.id,
                                        detail.currentIdentityId!,
                                      );
                                      if (seq === detailSeq.current) setRevealed(r.identifier);
                                    } catch (e) {
                                      if (seq === detailSeq.current) setError((e as Error).message);
                                    }
                                  }}
                                >
                                  <Eye size={15} aria-hidden="true" />
                                  Reveal identifier
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>

                  {(detail.permissions.identity || detail.permissions.verify) && (
                    <>
                      <Card
                        title="Verification history"
                        subtitle="Recorded identity checks for this tenant."
                      >
                        {history.verifications.length === 0 ? (
                          <div className="tenant-empty-state">
                            <strong>No verification history yet.</strong>
                            <p>
                              {detail.permissions.verify &&
                              detail.currentIdentityId &&
                              !detail.archivedAt
                                ? 'Use Record verification above once you have checked this tenant’s ID.'
                                : 'Verification results will appear here once an identity document is reviewed.'}
                            </p>
                          </div>
                        ) : (
                          <DataTable
                            search={false}
                            rows={history.verifications}
                            columns={[
                              { label: 'Result', render: (v) => <Badge>{v.result}</Badge> },
                              {
                                label: 'Verified at',
                                render: (v) => formatDate(v.verifiedAt, true),
                              },
                              {
                                label: 'Verifier',
                                render: (v) =>
                                  resolveVerifierName(v.verifiedBy, detail.verification),
                              },
                              { label: 'Notes', render: (v) => v.notes ?? 'Restricted' },
                            ]}
                          />
                        )}
                      </Card>

                      <Card
                        title="Identity exceptions"
                        subtitle="Landlord-approved exceptions allowing activation without completed verification."
                      >
                        {history.exceptions.length === 0 ? (
                          <div className="tenant-empty-state">
                            <strong>No exceptions recorded.</strong>
                            <p>
                              {!detail.activationReady &&
                              detail.permissions.exception &&
                              !detail.archivedAt
                                ? 'If this tenant cannot be verified yet, use Authorize identity exception above.'
                                : 'Exceptions appear here only when a landlord authorizes one.'}
                            </p>
                          </div>
                        ) : (
                          <DataTable
                            search={false}
                            rows={history.exceptions}
                            columns={[
                              {
                                label: 'Exception',
                                render: (e) => (
                                  <span className="tenant-exception-cell">
                                    <Badge>{e.state}</Badge>
                                    <small>{e.reason ?? 'Reason restricted'}</small>
                                  </span>
                                ),
                              },
                              {
                                label: 'Authorized at',
                                render: (e) => formatDate(e.authorizedAt, true),
                              },
                              {
                                label: 'Expires',
                                render: (e) =>
                                  e.expiresAt ? formatDate(e.expiresAt, true) : 'No expiry',
                              },
                              {
                                label: 'Action',
                                render: (e) =>
                                  detail.permissions.exception && e.state === 'active' ? (
                                    <Button
                                      variant="danger"
                                      onClick={() => {
                                        setException(e);
                                        setMode('revoke-exception');
                                      }}
                                    >
                                      Revoke identity exception
                                    </Button>
                                  ) : null,
                              },
                            ]}
                          />
                        )}
                      </Card>
                    </>
                  )}

                  {detail.permissions.identity && (
                    <Card
                      title="Identity copies (optional)"
                      subtitle="Upload a scanned copy of the tenant's ID. Clean files can be attached or downloaded."
                    >
                      {!detail.archivedAt && (
                        <div className="tenant-dropzone">
                          <label htmlFor={copyInputId} className="tenant-dropzone-label">
                            Identity document copy
                          </label>
                          <p className="tenant-dropzone-hint">
                            PDF, JPG, or PNG file.{' '}
                            {chosen ? `Selected: ${chosen.name}` : 'No file selected yet.'}
                          </p>
                          <input
                            ref={fileInputRef}
                            id={copyInputId}
                            type="file"
                            className="tenant-file-input"
                            accept=".pdf,.jpg,.jpeg,.png"
                            disabled={busy}
                            onChange={(e) => setChosen(e.target.files?.[0] ?? null)}
                          />
                          <div className="inline-actions">
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => fileInputRef.current?.click()}
                            >
                              Choose file
                            </Button>
                            <Button
                              disabled={busy || !chosen || !detail.currentIdentityId}
                              onClick={() => void upload()}
                            >
                              <Upload size={15} aria-hidden="true" />
                              Upload identity copy
                            </Button>
                          </div>
                        </div>
                      )}
                      {files.length === 0 ? (
                        <div className="tenant-empty-state">
                          <strong>No scanned copy attached yet.</strong>
                          <p>
                            Choose a PDF, JPG, or PNG above to store an optional copy against this
                            tenant’s current identity record.
                          </p>
                        </div>
                      ) : (
                        <DataTable
                          search={false}
                          rows={files}
                          columns={[
                            { label: 'Copy', render: (f) => f.filename },
                            { label: 'Scan state', render: (f) => <Badge>{f.scanState}</Badge> },
                            {
                              label: 'Association',
                              render: (f) =>
                                f.documentId ? 'Attached to identity revision' : 'Not attached',
                            },
                            {
                              label: 'Action',
                              render: (f) => (
                                <div className="inline-actions">
                                  {f.scanState === 'clean' && (
                                    <Button
                                      variant="ghost"
                                      onClick={() =>
                                        void foundationClient
                                          .download(accountId, f)
                                          .catch((e) => setError(e.message))
                                      }
                                    >
                                      Download identity copy
                                    </Button>
                                  )}
                                  {f.scanState === 'clean' &&
                                    !f.documentId &&
                                    !detail.archivedAt &&
                                    detail.currentIdentityId && (
                                      <Button
                                        variant="secondary"
                                        onClick={() =>
                                          void tenantsClient
                                            .attach(accountId, detail, f.id)
                                            .then(() => done('Identity copy attached.'))
                                            .catch((e) => setError(e.message))
                                        }
                                      >
                                        Attach identity copy
                                      </Button>
                                    )}
                                </div>
                              ),
                            },
                          ]}
                        />
                      )}
                    </Card>
                  )}
                </div>
              )}

              {activeTab === 'portal' && (
                <div
                  role="tabpanel"
                  id="tenant-panel-portal"
                  aria-labelledby="tenant-tab-portal"
                  className="tenant-tab-panel"
                >
                  {!detail.permissions.invite ? (
                    <Card title="Tenant portal access">
                      <div className="tenant-empty-state">
                        <strong>Portal access management is restricted.</strong>
                        <p>
                          Your current membership does not have permission to manage tenant portal
                          invitations.
                        </p>
                      </div>
                    </Card>
                  ) : (
                    <>
                      <Card
                        title="Tenant portal access"
                        subtitle="The recipient must accept the invitation using their invited email address."
                        action={
                          !detail.archivedAt && hasPortalLinks ? (
                            <div className="inline-actions">
                              {canInviteNew && (
                                <Button
                                  disabled={!detail.email}
                                  onClick={() =>
                                    void tenantsClient
                                      .invite(accountId, detail)
                                      .then(() => done('Tenant portal invitation created.'))
                                      .catch((e) => setError(e.message))
                                  }
                                >
                                  {access.links.some((l) => l.state === 'invited')
                                    ? 'Reissue tenant invitation'
                                    : 'Invite to tenant portal'}
                                </Button>
                              )}
                              {access.links.some((l) => ['active', 'invited'].includes(l.state)) && (
                                <Button variant="danger" onClick={() => setMode('revoke-portal')}>
                                  Revoke tenant portal access
                                </Button>
                              )}
                            </div>
                          ) : undefined
                        }
                      >
                        <div className="tenant-portal-callout">
                          <Mail size={16} aria-hidden="true" />
                          <div>
                            <strong>
                              Contact recipient: {detail.email ?? 'Add an email before inviting.'}
                            </strong>
                            <p>
                              Changing a contact email does not change an existing login identity.
                            </p>
                          </div>
                        </div>
                        {access.links.length === 0 ? (
                          <div className="tenant-empty-state">
                            <strong>This tenant doesn&apos;t have portal access yet.</strong>
                            <p>
                              Send an invitation so they can view their lease, invoices, and
                              receipts.
                            </p>
                            {canInviteNew && (
                              <div className="tenant-empty-action">
                                <Button
                                  disabled={!detail.email}
                                  onClick={() =>
                                    void tenantsClient
                                      .invite(accountId, detail)
                                      .then(() => done('Tenant portal invitation created.'))
                                      .catch((e) => setError(e.message))
                                  }
                                >
                                  Invite to tenant portal
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <DataTable
                            search={false}
                            rows={access.links}
                            columns={[
                              { label: 'Identity email', render: (l) => l.email },
                              { label: 'Access', render: (l) => <Badge>{l.state}</Badge> },
                            ]}
                          />
                        )}
                      </Card>

                      <Card
                        title="Invitations"
                        subtitle="History of portal invitations sent to this tenant."
                      >
                        {access.invitations.length === 0 ? (
                          <div className="tenant-empty-state">
                            <strong>No invitations sent.</strong>
                            <p>
                              Invitations appear here once you invite this tenant to the portal.
                            </p>
                          </div>
                        ) : (
                          <DataTable
                            search={false}
                            rows={access.invitations}
                            columns={[
                              {
                                label: 'Invitation state',
                                render: (i) => (
                                  <Badge>
                                    {i.state === 'pending' &&
                                    new Date(i.expiresAt).getTime() <= Date.now()
                                      ? 'expired'
                                      : i.state}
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
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {mode === 'profile' && (
        <TenantProfileForm
          tenant={editing}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            const result = editing
              ? await tenantsClient.edit(accountId, editing, input)
              : await tenantsClient.create(accountId, input);
            await done('Tenant profile saved.', result.id);
          }}
        />
      )}
      {detail && mode === 'identity' && (
        <Drawer
          title="Record tenant identity"
          description="Create a protected identity revision. Prior verification history is preserved."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Save protected identity"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await tenantsClient.identity(accountId, detail, {
                documentType: String(f.get('type')),
                issuingCountry: String(f.get('country')).toUpperCase(),
                identifier: String(f.get('identifier')),
                reason: String(f.get('reason')),
              });
              await done(
                'Protected identity revision saved. Verify this current revision separately.',
              );
            }}
          >
            <Field label="Identity document type">
              <Select name="type">
                <option value="national_id">National ID</option>
                <option value="passport">Passport</option>
              </Select>
            </Field>
            <Field label="Issuing country code">
              <Input name="country" required pattern="[A-Za-z]{2}" maxLength={2} />
            </Field>
            <Field label="Identity identifier">
              <Input
                name="identifier"
                type="password"
                autoComplete="off"
                required
                minLength={3}
                maxLength={100}
              />
            </Field>
            <Field label="Identity change reason">
              <Input name="reason" required minLength={3} maxLength={500} />
            </Field>
          </Form>
        </Drawer>
      )}
      {detail && mode === 'verify' && (
        <Drawer
          title="Record manual verification"
          description="Record the outcome of the review you performed on the current identity revision."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Save verification result"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await tenantsClient.verify(
                accountId,
                detail,
                String(f.get('result')),
                String(f.get('notes')),
              );
              await done('Identity verification recorded.');
            }}
          >
            <Field label="Verification result">
              <Select name="result">
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
                <option value="pending">Pending</option>
              </Select>
            </Field>
            <Field label="Protected verification notes">
              <Input name="notes" maxLength={1000} />
            </Field>
            <label className="confirm">
              <input type="checkbox" required />I confirm this is the review outcome for the current
              identity.
            </label>
          </Form>
        </Drawer>
      )}
      {detail && mode === 'exception' && (
        <ExceptionForm
          onCancel={() => setMode(null)}
          onSave={async (reason, expiry) => {
            await tenantsClient.exception(accountId, detail, reason, expiry);
            await done('Landlord identity exception recorded.');
          }}
        />
      )}
      {detail && mode === 'state' && (
        <Drawer
          title="Change tenant status"
          description="Activation requires verified identity or a current authorized exception."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm tenant status"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await tenantsClient.state(
                accountId,
                detail,
                String(f.get('state')),
                String(f.get('reason')),
              );
              await done('Tenant status updated.');
            }}
          >
            <Field label="New tenant status">
              <Select
                name="state"
                defaultValue={detail.state === 'prospect' ? 'active' : detail.state}
              >
                {['prospect', 'active', 'notice_given', 'past', 'blacklisted'].map((v) => (
                  <option key={v} value={v}>
                    {v.replace('_', ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <ReasonField />
            <Confirm />
          </Form>
        </Drawer>
      )}
      {detail && ['archive', 'revoke-exception', 'revoke-portal'].includes(mode ?? '') && (
        <Drawer
          title={
            mode === 'archive'
              ? 'Archive tenant'
              : mode === 'revoke-exception'
                ? 'Revoke identity exception'
                : 'Revoke tenant portal access'
          }
          description="Confirm this change with a reason. Existing history is preserved."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm change"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const reason = String(f.get('reason'));
              if (mode === 'archive') await tenantsClient.archive(accountId, detail, reason);
              else if (mode === 'revoke-exception' && exception)
                await tenantsClient.revokeException(
                  accountId,
                  detail,
                  exception.id,
                  exception.version,
                  reason,
                );
              else await tenantsClient.revokeAccess(accountId, detail, reason);
              await done('Tenant access or lifecycle change recorded.');
            }}
          >
            <ReasonField />
            <Confirm />
          </Form>
        </Drawer>
      )}
    </section>
  );
}
export function ContactFields({ value }: { value: Partial<Contacts> }) {
  return (
    <>
      <Field label="Tenant phone" hint="Use an international number beginning with +.">
        <Input name="phone" type="tel" maxLength={30} defaultValue={value.phone ?? ''} />
      </Field>
      <Field label="Tenant email">
        <Input name="email" type="email" maxLength={254} defaultValue={value.email ?? ''} />
      </Field>
      <Field label="Preferred contact channel">
        <Select name="channel" defaultValue={value.preferredChannel ?? 'sms'}>
          <option value="sms">SMS</option>
          <option value="email">Email</option>
        </Select>
      </Field>
      <Field label="Preferred language">
        <Input name="language" required maxLength={35} defaultValue={value.language ?? 'en'} />
      </Field>
    </>
  );
}
export function readContacts(f: FormData): Contacts {
  return {
    phone: String(f.get('phone')),
    email: String(f.get('email')),
    preferredChannel: String(f.get('channel')) as 'sms' | 'email',
    language: String(f.get('language')),
  };
}
function TenantProfileForm({
  tenant,
  onCancel,
  onSave,
}: {
  tenant: Tenant | null;
  onCancel: () => void;
  onSave: (input: TenantInput) => Promise<void>;
}) {
  return (
    <Drawer
      title={tenant ? 'Edit tenant profile' : 'Add tenant'}
      description="Record a name and at least one usable contact. Identity is recorded separately."
      onClose={onCancel}
    >
      <Form
        submit="Save tenant profile"
        onCancel={onCancel}
        onSubmit={async (f) => onSave({ fullName: String(f.get('name')), ...readContacts(f) })}
      >
        <Field label="Tenant full name">
          <Input name="name" required maxLength={200} defaultValue={tenant?.fullName} />
        </Field>
        <ContactFields value={tenant ?? {}} />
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
function ExceptionForm({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (reason: string, expiry: string | null) => Promise<void>;
}) {
  const [noExpiry, setNoExpiry] = useState(false);
  return (
    <Drawer
      title="Authorize identity exception"
      description="Landlord authorization only. Record a reason and an explicit expiry choice."
      onClose={onCancel}
    >
      <Form
        submit="Confirm identity exception"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave(
            String(f.get('reason')),
            noExpiry ? null : new Date(String(f.get('expiry'))).toISOString(),
          )
        }
      >
        <ReasonField />
        <label className="confirm">
          <input
            type="checkbox"
            checked={noExpiry}
            onChange={(e) => setNoExpiry(e.target.checked)}
          />
          No expiry for this exception
        </label>
        {!noExpiry && (
          <Field label="Exception expiry (your device time)">
            <Input name="expiry" type="datetime-local" required />
          </Field>
        )}
        <Confirm />
      </Form>
    </Drawer>
  );
}
