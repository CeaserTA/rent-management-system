'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Mail,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  tenantsClient,
  type Contacts,
  type Tenant,
  type TenantInput,
  type TenantDetail,
  type IdentityFile,
  type Access,
} from '@/lib/tenants-client';
import {
  formatChannel,
  formatDate,
  formatEnumLabel,
  formatLanguage,
  formatTenantStatus,
} from '@/lib/display';
import { foundationClient } from '@/lib/foundation-client';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DisabledActionHint,
  Drawer,
  Empty,
  Field,
  Form,
  Input,
  RefreshButton,
  Select,
} from './ui';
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
  | 'state'
  | 'archive'
  | 'revoke-portal'
  | null;
type TenantTab = 'overview' | 'portal';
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
  { id: 'portal', label: 'Portal access' },
];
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
    [cap, setCap] = useState<{ readTenants: boolean; createTenant: boolean; captureIdentifiers: boolean } | null>(null),
    [files, setFiles] = useState<IdentityFile[]>([]),
    [access, setAccess] = useState<Access>({ links: [], invitations: [] });
  const [mode, setMode] = useState<Mode>(null),
    [activeTab, setActiveTab] = useState<TenantTab>('overview'),
    [editing, setEditing] = useState<Tenant | null>(null),
    [revealed, setRevealed] = useState<{nin:string;tin:string} | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [filters, setFilters] = useState({ search: '', state: '', includeArchived: 'false' }),
    [applied, setApplied] = useState<Record<string, string>>({});
  const listSeq = useRef(0),
    detailSeq = useRef(0),
    searchTimer = useRef<number | null>(null),
    tabRefs = useRef<Record<TenantTab, HTMLButtonElement | null>>({
      overview: null,
      portal: null,
    });
  const searchInputId = useId();
  async function open(id: string) {
    const seq = ++detailSeq.current;
    setDetail(null);
    setRevealed(null);
    setFiles([]);
    setAccess({ links: [], invitations: [] });
    setError('');
    try {
      const d = await tenantsClient.detail(accountId, id);
      if (seq !== detailSeq.current) return;
      setDetail(d);
      const [f, a] = await Promise.all([
        d.permissions.identity ? tenantsClient.files(accountId, id) : Promise.resolve([]),
        d.permissions.invite
          ? tenantsClient.access(accountId, id)
          : Promise.resolve({ links: [], invitations: [] }),
      ]);
      if (seq !== detailSeq.current) return;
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
        setRevealed(null);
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
    setRevealed(null);
    await load(applied, id);
    onChanged();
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
      {message && <Alert tone="success">{message}</Alert>}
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
                <RefreshButton
                  label="Refresh tenants"
                  busy={busy}
                  onClick={() => void load()}
                />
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
              <Empty
                title="Tenant access restricted"
                description="Tenant profile access has not been granted to this membership."
              />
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
                  <div className="tenant-status-chips" role="group" aria-label="Status">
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
                  <div className="between">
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
                    {hasActiveFilter && (
                      <button
                        type="button"
                        className="text-link app-filter-clear-btn"
                        disabled={busy}
                        onClick={() =>
                          applyFiltersNow({ search: '', state: '', includeArchived: 'false' })
                        }
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        Clear filters
                      </button>
                    )}
                  </div>
                </form>
                {busy && <p className="tenant-loading-note">Loading tenants…</p>}
                <div className="tenant-list-scroll" role="list">
                  {rows.length === 0 ? (
                    <Empty
                      title={
                        filters.search.trim()
                          ? `No results for '${filters.search.trim()}'`
                          : hasActiveFilter
                            ? 'No matching tenants'
                            : 'No tenants added yet'
                      }
                      description={
                        hasActiveFilter
                          ? 'Clear your search or status filter to view all authorized tenants.'
                          : 'Add a tenant to record contact details, TIN and NIN.'
                      }
                      action={
                        hasActiveFilter ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() =>
                              applyFiltersNow({ search: '', state: '', includeArchived: 'false' })
                            }
                          >
                            {filters.search.trim() ? 'Clear search' : 'Clear filters'}
                          </Button>
                        ) : cap?.createTenant ? (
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
                    ? 'Fetching profile, documents, and portal access.'
                    : 'Choose a tenant from the list on the left to view their profile, documents, and portal access.'}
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
                    <Button variant="danger" onClick={() => setMode('archive')}>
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

                  {detail.permissions.identity && (
                    <Card title="TIN and NIN" subtitle="Private tenant details.">
                      <div className="tenant-section-body">
                      {revealed ? <>
                        <dl className="tenant-kv-list">
                          <div className="tenant-kv-row"><dt>NIN</dt><dd>{revealed.nin || 'Not provided'}</dd></div>
                          <div className="tenant-kv-row"><dt>TIN</dt><dd>{revealed.tin || 'Not provided'}</dd></div>
                        </dl>
                        <Button variant="ghost" onClick={() => setRevealed(null)}>Hide TIN and NIN</Button>
                      </> : <Button variant="secondary" onClick={async () => {
                        const seq = detailSeq.current;
                        try { const values = await tenantsClient.identifiers(accountId, detail.id); if(seq === detailSeq.current) setRevealed(values); }
                        catch(e) { if(seq === detailSeq.current) setError((e as Error).message); }
                      }}>Show TIN and NIN</Button>}
                      </div>
                    </Card>
                  )}
                  {detail.permissions.identity && files.length > 0 && (
                    <Card
                      title="National ID documents"
                      subtitle="Saved copies. Use Edit tenant to upload a national ID copy."
                    >
                        <DataTable
                          search={false}
                          rows={files}
                          columns={[
                            { label: 'Copy', render: (f) => f.filename },
                            {
                              label: 'Scan state',
                              render: (f) => <Badge>{formatEnumLabel(f.scanState)}</Badge>,
                            },
                            {
                              label: 'Action',
                              render: (f) => (
                                <div className="inline-actions">
                                  {f.scanState !== 'clean' && !detail.archivedAt && (
                                    <Button variant="secondary" onClick={async () => {
                                      try { await foundationClient.retryScan(accountId, f); await done('National ID scan retried.'); }
                                      catch(e) { setError((e as Error).message); }
                                    }}>Retry scan</Button>
                                  )}
                                  {f.scanState === 'clean' && (
                                    <Button
                                      variant="ghost"
                                      onClick={() =>
                                        void foundationClient
                                          .download(accountId, f)
                                          .catch((e) => setError(e.message))
                                      }
                                    >
                                      Download national ID copy
                                    </Button>
                                  )}

                                </div>
                              ),
                            },
                          ]}
                        />
                    </Card>
                  )}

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
                                <DisabledActionHint
                                  disabled={!detail.email}
                                  reason="Add an email address to the tenant’s profile before sending an invitation."
                                >
                                  <Button
                                    disabled={!detail.email}
                                    disabledReason="Add an email address to the tenant’s profile before sending an invitation."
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
                                </DisabledActionHint>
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
                            <strong>No portal access yet.</strong>
                            <p>
                              Invite the tenant to give them access to view their lease, shared
                              documents and invoices.
                            </p>
                            {canInviteNew && (
                              <div className="tenant-empty-action">
                                <DisabledActionHint
                                  disabled={!detail.email}
                                  reason="Add an email address to the tenant’s profile before sending an invitation."
                                >
                                  <Button
                                    disabled={!detail.email}
                                    disabledReason="Add an email address to the tenant’s profile before sending an invitation."
                                    onClick={() =>
                                      void tenantsClient
                                        .invite(accountId, detail)
                                        .then(() => done('Tenant portal invitation created.'))
                                        .catch((e) => setError(e.message))
                                    }
                                  >
                                    Invite to tenant portal
                                  </Button>
                                </DisabledActionHint>
                              </div>
                            )}
                          </div>
                        ) : (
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
                        )}
                      </Card>

                      <Card
                        title="Invitations"
                        subtitle="History of portal invitations sent to this tenant."
                      >
                        {access.invitations.length === 0 ? (
                          <div className="tenant-empty-state">
                            <strong>No portal invitations sent yet.</strong>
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
          canEditIdentifiers={editing ? Boolean(detail?.permissions.identity) : Boolean(cap?.captureIdentifiers)}
          onCancel={() => setMode(null)}
          onSave={async (input, nationalIdCopy) => {
            const result = editing
              ? await tenantsClient.edit(accountId, editing, input)
              : await tenantsClient.create(accountId, input);
            let notice = 'Tenant profile saved.';
            if(nationalIdCopy) {
              try { const uploaded = await foundationClient.upload(accountId, result.id, nationalIdCopy, 'identity');
                notice += uploaded.scanState === 'clean' ? ' National ID copy uploaded.' : ' National ID copy is awaiting a successful scan.';
              } catch { notice += ' The national ID copy did not finish processing. Check its scan status or use Edit tenant to retry the upload.'; }
            }
            await done(notice, result.id);
          }}
        />
      )}
      {detail && mode === 'state' && (
        <Drawer
          title="Change tenant status"
          description="Choose the tenant status and record a reason for the change."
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
                    {formatEnumLabel(v)}
                  </option>
                ))}
              </Select>
            </Field>
            <ReasonField />
            <Confirm />
          </Form>
        </Drawer>
      )}
      {detail && ['archive', 'revoke-portal'].includes(mode ?? '') && (
        <Drawer
          title={
            mode === 'archive'
              ? 'Archive tenant'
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
  canEditIdentifiers,
}: {
  tenant: Tenant | null;
  canEditIdentifiers: boolean;
  onCancel: () => void;
  onSave: (input: TenantInput, nationalIdCopy: File | null) => Promise<void>;
}) {
  return (
    <Drawer
      title={tenant ? 'Edit tenant profile' : 'Add tenant'}
      description="Record contact details, TIN and NIN. A national ID copy is optional."
      onClose={onCancel}
    >
      <Form
        submit="Save tenant profile"
        onCancel={onCancel}
        onSubmit={async (f) => {
          const identifiers = canEditIdentifiers ? {
            ...(!tenant || String(f.get('nin') ?? '').trim() ? {nin: String(f.get('nin') ?? '').trim()} : {}),
            ...(!tenant || String(f.get('tin') ?? '').trim() ? {tin: String(f.get('tin') ?? '').trim()} : {}),
          } : {};
          const file = f.get('nationalIdCopy');
          await onSave({ fullName: String(f.get('name')), ...readContacts(f), ...identifiers }, file instanceof File && file.size ? file : null);
        }}
      >
        <Field label="Tenant full name">
          <Input name="name" required maxLength={200} defaultValue={tenant?.fullName} />
        </Field>
        <ContactFields value={tenant ?? {}} />
        {canEditIdentifiers && <>
          <Field label="NIN (optional)" hint={tenant ? 'Leave blank to keep the saved NIN.' : 'National Identification Number.'}>
            <Input name="nin" maxLength={100} autoComplete="off" />
          </Field>
          <Field label="TIN (optional)" hint={tenant ? 'Leave blank to keep the saved TIN.' : 'Taxpayer Identification Number.'}>
            <Input name="tin" maxLength={100} autoComplete="off" />
          </Field>
          <Field label="National ID copy (optional)" hint="PDF, JPG or PNG, up to 10 MB. You can also upload a copy after saving.">
            <Input name="nationalIdCopy" type="file" accept="application/pdf,image/jpeg,image/png" />
          </Field>
        </>}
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
