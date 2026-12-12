'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountAdministration } from './account-administration';
import { NdaruUsersWorkspace } from './ndaru-users-workspace';
import {
  LandlordLayout,
  landlordNavigation,
  moneySections,
  tenantsLeasesSections,
  type LandlordSection,
} from './landlord-layout';
import { LandlordDashboard } from './landlord-dashboard';
import type { DashboardAction } from './dashboard-tasks';
import { ConnectedAudit } from './connected-audit';
import { PropertyWorkspace } from './property-workspace';
import { RoomsWorkspace } from './rooms-workspace';
import { ParkingWorkspace, TenantParkingSection } from './parking-workspace';
import { TenantWorkspace } from './tenant-workspace';
import { TenantPortal } from './tenant-portal';
import { LeaseWorkspace } from './lease-workspace';
import { InvoiceWorkspace } from './invoice-workspace';
import { FinanceWorkspace } from './finance-workspace';
import type { Lease } from '@/lib/leases-client';
import { formatDate } from '@/lib/display';
import { NotificationsWorkspace } from './notifications-workspace';
import { AccountingReportsWorkspace } from './reports-workspace';
import {
  Building2,
  FileText,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  ApiFailure,
  foundationClient,
  type AuthorizedContext,
  type ConnectedFile,
  type ConnectedUser,
} from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Field, FileUploadBox, KV, LogoutConfirmDialog, PageHeading, Select } from './ui';
import { formatDateTime, formatEnumLabel } from '@/lib/display';
type Foundation = Awaited<ReturnType<typeof foundationClient.foundation>>;
export function ConnectedWorkspace() {
  const router = useRouter(),
    sequence = useRef(0),
    activeContextRef = useRef<string | null>(null);
  const [propertyRefreshVersion, setPropertyRefreshVersion] = useState(0);
  const [restoringSession, setRestoringSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [section, setSection] = useState<LandlordSection>('overview');
  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [requestedProperty, setRequestedProperty] = useState('');
  const [requestedOwnership, setRequestedOwnership] = useState(false);
  const [dashboardRequest, setDashboardRequest] = useState<{ context: string; action: DashboardAction } | null>(null);
  const closeDashboardRequest = useCallback(() => setDashboardRequest(null), []);
  useEffect(() => {
    const aliases: Record<string, LandlordSection> = {
      'move-outs': 'leases',
      'tenants-leases': 'tenants',
      money: 'invoices',
      buildings: 'properties',
      units: 'rooms',
      'cash-records': 'payments',
    };
    const changed = () => {
      const value = window.location.hash.slice(1);
      const search = new URLSearchParams(window.location.search);
      setRequestedProperty(search.get('building') ?? '');
      setRequestedOwnership(search.get('tab') === 'ownership');
      if (Object.hasOwn(aliases, value)) {
        const mapped = aliases[value];
        setSection(mapped);
        const url = new URL(window.location.href);
        url.hash = mapped;
        window.history.replaceState(window.history.state, '', url);
        return;
      }
      const fallback = !value && new URLSearchParams(window.location.search).has('lease') ? 'leases' : 'overview';
      setSection(landlordNavigation.some((item) => item.id === value) ? value as LandlordSection : fallback);
    };
    changed();
    window.addEventListener('hashchange', changed);
    window.addEventListener('popstate', changed);
    return () => {
      window.removeEventListener('hashchange', changed);
      window.removeEventListener('popstate', changed);
    };
  }, []);
  function navigate(next: LandlordSection, buildingId = '', ownership = false) {
    closeDashboardRequest();
    setSection(next);
    setRequestedProperty(buildingId);
    setRequestedOwnership(ownership);
    const url = new URL(window.location.href);
    url.hash = next;
    if (buildingId) url.searchParams.set('building', buildingId);
    else url.searchParams.delete('building');
    if (ownership) url.searchParams.set('tab', 'ownership');
    else if (url.searchParams.get('tab') === 'ownership') url.searchParams.delete('tab');
    if (url.href !== window.location.href) window.history.pushState(window.history.state, '', url);
  }
  const [user, setUser] = useState<ConnectedUser | null>(null),
    [contexts, setContexts] = useState<AuthorizedContext[]>([]),
    [active, setActive] = useState<AuthorizedContext | null>(null),
    [details, setDetails] = useState<Foundation | null>(null),
    [resources, setResources] = useState<
      {
        id: string;
        name: string;
        kind: string;
        propertyRecord?: boolean;
        leaseRecord?: boolean;
        leaseState?: string;
        tenantRecord?: boolean;
      }[]
    >([]),
    [files, setFiles] = useState<ConnectedFile[]>([]),
    [sessions, setSessions] = useState<Awaited<ReturnType<typeof foundationClient.sessions>>>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [parent, setParent] = useState(''),
    [chosen, setChosen] = useState<File | null>(null),
    [message, setMessage] = useState('');
  useEffect(() => {
    if (!active || propertyRefreshVersion === 0) return;
    let live = true;
    void foundationClient
      .foundation(active.accountId)
      .then((next) => {
        if (live) setDetails(next);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [active?.accountId, propertyRefreshVersion]);
  useEffect(() => {
    let current = true;
    (async () => {
      try {
        let data;
        try {
          data = await foundationClient.me();
        } catch (e) {
          if (e instanceof ApiFailure && e.status === 401) {
            await foundationClient.restore();
            data = await foundationClient.me();
          } else throw e;
        }
        if (!current) return;
        setUser(data.user);
        setContexts(data.contexts);
        setSessions(await foundationClient.sessions());
        if (data.activeContext) {
          const selected = data.contexts.find((c) => c.contextId === data.activeContext!.contextId);
          if (selected) await select(selected);
        } else if (data.contexts.length === 1) {
          await select(data.contexts[0]);
        } else {
          const membership = data.contexts.find((c) => c.contextType === 'membership');
          if (membership) await select(membership);
        }
      } catch (e) {
        if (current) setError(e instanceof Error ? e.message : 'Sign in to continue.');
      } finally {
        if (current) {
          setBusy(false);
          setRestoringSession(false);
        }
      }
    })();
    return () => {
      current = false;
      sequence.current++;
    };
  }, []);
  async function select(context: AuthorizedContext) {
    const current = ++sequence.current;
    setBusy(true);
    setError('');
    setActive(null);
    activeContextRef.current = null;
    setDetails(null);
    setResources([]);
    setFiles([]);
    setChosen(null);
    setParent('');
    try {
      await foundationClient.select(context);
      const [detail, parents, rows] = await Promise.all([
        foundationClient.foundation(context.accountId),
        foundationClient.resources(context.accountId).catch(() => []),
        foundationClient.files(context.accountId).catch(() => []),
      ]);
      if (current !== sequence.current) return;
      setActive(context);
      activeContextRef.current =
        context.accountId + ':' + context.contextType + ':' + context.contextId;
      setDetails(detail);
      const scope = detail.buildingScope;
      if (scope && !scope.isSuperAdmin) {
        const defaultBuilding =
          scope.primaryPropertyId ??
          scope.defaultPropertyId ??
          scope.assignments[0]?.propertyId ??
          '';
        setSelectedBuildingId(defaultBuilding);
      } else {
        setSelectedBuildingId('');
      }
      setResources(parents);
      setParent(parents.find((r) => !r.tenantRecord && !r.leaseRecord)?.id ?? '');
      setFiles(rows);
    } catch (e) {
      if (current === sequence.current) setError((e as Error).message);
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }
  async function upload() {
    if (!chosen || !active || !parent) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await foundationClient.upload(active.accountId, parent, chosen);
      setMessage('File uploaded and scan completed.');
      setChosen(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      try {
        setFiles(await foundationClient.files(active.accountId));
      } catch {}
      setBusy(false);
    }
  }
  async function signOut() {
    setSigningOut(true);
    setBusy(true);
    activeContextRef.current = null;
    try {
      await foundationClient.signOut();
    } catch {
      // Ignore network/session errors during logout and proceed straight to sign-in
    } finally {
      router.replace('/login');
    }
  }
  if (signingOut) return null;
  if (restoringSession) return (
    <main className="loading-screen" aria-busy="true">
      <div className="brand">
        <BrandLogo />
      </div>
      <LoaderCircle className="spin" aria-hidden="true" />
      <p role="status">Opening your rental workspace…</p>
    </main>
  );
  if (!user) return (
    <main className="standalone">
      <PageHeading title="Your session" description="Sign in to open Ndaru Rentals." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="inline-actions">
        <Link className="button primary" href="/login">Sign in</Link>
        <Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>
      </div>
    </main>
  );
  const isLandlord = Boolean(
    user &&
      (active
        ? active.contextType === 'membership'
        : contexts.some((context) => context.contextType === 'membership')),
  );
  const buildingScope = details?.buildingScope ?? null;
  const isSuperAdmin = Boolean(
    buildingScope?.isSuperAdmin ?? active?.isSuperAdmin ?? active?.role === 'landlord',
  );
  const activeAssignment = !isSuperAdmin && buildingScope
    ? buildingScope.assignments.find((a) => a.propertyId === selectedBuildingId) ??
      buildingScope.assignments.find((a) => a.isPrimary) ??
      buildingScope.assignments[0] ??
      null
    : null;
  const LEGACY_ROLE_PERMISSIONS: Record<string, readonly string[]> = {
    accountant: [
      'foundation.read', 'properties.read', 'tenants.read', 'leases.read',
      'invoices.read', 'invoices.generate', 'invoices.manage', 'invoices.correct',
      'payments.read', 'payments.record', 'deposits.read', 'deposits.record', 'deposits.refund',
      'expenses.read', 'expenses.manage', 'reports.read', 'reports.issue', 'reports.export', 'files.read',
    ],
    assistant: [
      'foundation.read', 'properties.read', 'tenants.read', 'tenants.manage',
      'leases.read', 'leases.manage', 'leases.documents', 'moveouts.manage',
      'invoices.read', 'payments.read', 'payments.record', 'files.read', 'files.upload',
    ],
    coowner: ['foundation.read', 'properties.read', 'reports.read', 'reports.export', 'files.read'],
  };
  const activePermissions = new Set<string>(
    activeAssignment
      ? activeAssignment.permissions
      : !isSuperAdmin && !buildingScope && active?.role
        ? (LEGACY_ROLE_PERMISSIONS[active.role] ?? [])
        : [],
  );
  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : activeAssignment
      ? activeAssignment.buildingRole[0].toUpperCase() + activeAssignment.buildingRole.slice(1)
      : active?.role === 'tenant'
        ? 'Tenant'
        : 'Team member';
  const showParkingNav = Boolean(details?.navigation?.hasParkingSlots);
  const showApprovalsNav = Boolean(details?.navigation?.hasStaff || details?.navigation?.hasPendingApprovals);
  const allowed = (sec: LandlordSection): boolean => {
    if (!active || active.contextType !== 'membership') return sec === 'settings';
    if (isSuperAdmin) {
      if (sec === 'parking') return showParkingNav;
      if (sec === 'approvals') return showApprovalsNav;
      return true;
    }
    if (sec === 'overview' || sec === 'settings') return true;
    if (sec === 'users' || sec === 'team' || sec === 'audit') return false;
    if (sec === 'properties' || sec === 'rooms') {
      return activePermissions.has('properties.read') || activePermissions.has('properties.manage');
    }
    if (sec === 'tenants') {
      return activePermissions.has('tenants.read') || activePermissions.has('tenants.manage');
    }
    if (sec === 'leases') {
      return activePermissions.has('leases.read') || activePermissions.has('leases.manage');
    }
    if (sec === 'parking') {
      return showParkingNav && (activePermissions.has('properties.manage') || activePermissions.has('properties.read'));
    }
    if (sec === 'invoices') {
      return activePermissions.has('invoices.read') || activePermissions.has('invoices.manage');
    }
    if (sec === 'payments') {
      return activePermissions.has('payments.read') || activePermissions.has('payments.record');
    }
    if (sec === 'deposits') {
      return activePermissions.has('deposits.read') || activePermissions.has('deposits.record') || activePermissions.has('deposits.refund');
    }
    if (sec === 'expenses') {
      return activePermissions.has('expenses.read') || activePermissions.has('expenses.manage');
    }
    if (sec === 'approvals') {
      return showApprovalsNav && activePermissions.has('expenses.approve');
    }
    if (sec === 'reports') {
      return activePermissions.has('reports.read');
    }
    if (sec === 'notifications') {
      return activePermissions.has('tenants.read') || activePermissions.has('invoices.read');
    }
    return false;
  };
  const visible = (sections: LandlordSection[]) => sections.some(allowed) && (!isLandlord || sections.includes(section));
  const canWritePayments = isSuperAdmin || activePermissions.has('payments.record');
  const canManageDeposit = isSuperAdmin || activePermissions.has('deposits.record') || activePermissions.has('deposits.refund');
  const canCloseMoveOut = isSuperAdmin || activePermissions.has('moveouts.close');
  const dashboardAction = dashboardRequest?.context === active?.contextId ? dashboardRequest?.action : undefined;
  function dashboardWorkflow(action: DashboardAction) {
    if (!active) return;
    if (action.kind !== 'renew' || !allowed('leases')) return;
    navigate('leases');
    setDashboardRequest({ context: active.contextId, action });
  }
  const effectivePropertyFilter = requestedProperty || selectedBuildingId || '';
  const buildingOptions = isSuperAdmin
    ? resources
        .filter((r) => r.propertyRecord)
        .map((r) => ({
          propertyId: r.id,
          propertyName: r.name,
          buildingRole: 'manager' as const,
          isPrimary: false,
          permissions: [],
        }))
    : (buildingScope?.assignments ?? []);
  // The Move-outs composition shares already-loaded lease labels for display only.
  // Keep the resource options, ordering, IDs, requests and command callbacks intact.
  const financeWorkspace = (displayLeases: readonly Lease[] = []) => active && (
    <FinanceWorkspace
      key={'finance:' + active.contextId + ':' + selectedBuildingId + (isLandlord ? section : '')}
      view={isLandlord ? section as 'payments' | 'deposits' : 'all'}
      accountId={active.accountId}
      role={isSuperAdmin ? 'landlord' : active.role}
      timezone={details?.account.timezone}
      canWritePayments={canWritePayments}
      leases={resources.filter((r) => r.leaseRecord).map((r) => {
        const label = displayLeases.find((lease) => lease.id === r.id);
        return {
          id: r.id,
          name: label
            ? `${label.tenantName} · ${label.propertyName} ${label.unitName} · from ${formatDate(label.startOn)}`
            : r.name,
          leaseState: label?.state ?? r.leaseState,
        };
      })}
      refreshVersion={propertyRefreshVersion}
      onChanged={() => setPropertyRefreshVersion((v) => v + 1)}
    />
  );
  const content = (<>
        {!isLandlord && <>
        <PageHeading
          eyebrow="NDARU RENTALS"
          title={user ? 'Welcome, ' + user.displayName + '.' : 'Your account'}
          description="Tenant portal for Ndaru Rentals."
        />
        </>}
        {error && <Alert tone="error">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}
        {busy && !user && (
          <p className="inline-actions">
            <LoaderCircle size={18} className="spin" />
            Loading your session…
          </p>
        )}
        {!busy && !user && (
          <Link className="button primary" href="/login">
            Sign in
          </Link>
        )}
        {user && (
          <>

            {isLandlord && busy && <p role="status">Opening your account…</p>}
            {isLandlord && !active && !busy && <Alert>Choose an authorized landlord account from the sidebar.</Alert>}
            {isLandlord && active && section !== 'overview' && <PageHeading
              title={landlordNavigation.find((item) => item.id === section)?.label ?? 'Workspace'}
              description={active.accountName} />}
            {isLandlord && active && tenantsLeasesSections.includes(section) && (
              <div className="workspace-section-tabs" role="tablist" aria-label="Tenants and Leases">
                {tenantsLeasesSections.filter(allowed).map((tab) => {
                  const item = landlordNavigation.find((n) => n.id === tab)!;
                  const activeTab = section === tab;
                  return (
                    <a
                      key={tab}
                      role="tab"
                      aria-selected={activeTab}
                      href={'/connected#' + tab}
                      className={'workspace-section-tab ' + (activeTab ? 'active' : '')}
                      onClick={(event) => {
                        event.preventDefault();
                        navigate(tab);
                      }}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </div>
            )}
            {isLandlord && active && moneySections.includes(section) && (
              <div className="workspace-section-tabs" role="tablist" aria-label="Finances">
                {moneySections.filter(allowed).map((tab) => {
                  const item = landlordNavigation.find((n) => n.id === tab)!;
                  const activeTab = section === tab;
                  return (
                    <a
                      key={tab}
                      role="tab"
                      aria-selected={activeTab}
                      href={'/connected#' + tab}
                      className={'workspace-section-tab ' + (activeTab ? 'active' : '')}
                      onClick={(event) => {
                        event.preventDefault();
                        navigate(tab);
                      }}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </div>
            )}
            {isLandlord && active && details && section === 'overview' && <LandlordDashboard
              key={active.contextId + ':' + selectedBuildingId} accountId={active.accountId} name={user.displayName}
              defaultCurrency={details.account.currency} timezone={details.account.timezone}
              canWrite={isSuperAdmin || activePermissions.has('properties.manage') || activePermissions.has('leases.manage')}
              canOpen={allowed} onWorkflow={dashboardWorkflow}
              refreshVersion={propertyRefreshVersion} onNavigate={navigate}
              onProperty={(id) => navigate('properties', id)} />}
            {isLandlord && active && section === 'audit' && <ConnectedAudit key={active.contextId} accountId={active.accountId} />}
            {isLandlord && active && isSuperAdmin && section === 'users' && (
              <NdaruUsersWorkspace
                key={'users:' + active.contextId}
                accountId={active.accountId}
                currentUserId={user.id}
                onChanged={() => setPropertyRefreshVersion((v) => v + 1)}
              />
            )}
            {isLandlord && active && section === 'approvals' && <Alert>
              Review pending expense requests here. Invoice correction requests are available in{' '}
              <a className="text-link" href="/connected#invoices" onClick={(event) => { event.preventDefault(); navigate('invoices'); }}>Invoices</a>.
            </Alert>}
            {!isLandlord && <Card className="connected-context">
              <Field label="Authorized landlord account">
                <Select
                  disabled={busy}
                  value={active?.contextId ?? ''}
                  onChange={(e) => {
                    const c = contexts.find((x) => x.contextId === e.target.value);
                    if (c) void select(c);
                  }}
                >
                  <option value="">Choose an account</option>
                  {contexts.map((c) => (
                    <option key={c.contextId} value={c.contextId}>
                      {c.accountName} · {c.role}
                    </option>
                  ))}
                </Select>
              </Field>
              {!contexts.length && (
                <p className="muted">
                  This sign-in has no landlord or tenant access yet. Platform administration does
                  not automatically give access to a landlord’s records.
                </p>
              )}
            </Card>}
            {active && details && !active.tenantId && visible(['settings']) && (
              <>
                {!isLandlord && <div className="two-columns">
                  <Card title={details.account.name} subtitle="Verified account context">
                    <KV
                      items={[
                        ['Account ID', details.account.id],
                        ['Role', details.role],
                        ['Default currency', details.account.currency],
                        ['Timezone', details.account.timezone],
                      ]}
                    />
                  </Card>
                  <Card title="Connection status">
                    <KV
                      items={[
                        ['Database', <Badge key="db">Connected</Badge>],
                        [
                          'Queue',
                          <Badge key="queue" tone={details.services.queue ? 'green' : 'amber'}>
                            {details.services.queue ? 'Connected' : 'Configuration pending'}
                          </Badge>,
                        ],
                        [
                          'Private storage',
                          details.services.storageDriver === 'local'
                            ? 'Local development storage'
                            : 'S3-compatible storage',
                        ],
                        [
                          'Recovery delivery',
                          details.services.recoveryTransport === 'dev-spool'
                            ? 'Local development mailbox'
                            : 'Configured SMTP',
                        ],
                      ]}
                    />
                  </Card>
                </div>}
                <Card
                  title="Private files"
                  subtitle="Files remain unavailable for download until verification and scanning succeed."
                >
                  <div className="connected-upload">
                    <Field label="Authorized parent record">
                      <Select
                        value={parent}
                        disabled={busy}
                        onChange={(e) => setParent(e.target.value)}
                      >
                        {resources
                          .filter((r) => !r.tenantRecord && !r.leaseRecord)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                      </Select>
                    </Field>
                    {active.contextType === 'membership' && (
                      <>
                        <FileUploadBox
                          label="Choose a test document"
                          hint="PDF, JPG or PNG, up to 10 MB. Use sample documents only in this development environment."
                          chosenFile={chosen}
                          busy={busy}
                          uploadLabel="Upload and verify"
                          uploadDisabled={!parent}
                          disabledReason={!parent ? 'Choose a parent record first.' : undefined}
                          onFileChange={setChosen}
                          onUpload={() => void upload()}
                        />
                      </>
                    )}
                  </div>
                  <DataTable
                    searchOnlyWhenPaginated
                    searchLabel="Search files"
                    empty="No private files uploaded yet"
                    emptyDescription="Upload a PDF, JPG or PNG above. Files can be downloaded once the safety scan is clean."
                    rows={files}
                    columns={[
                      {
                        label: 'File',
                        render: (f) => (
                          <span>
                            <strong>{f.filename}</strong>
                            <small>
                              {f.byteSize >= 1048576
                                ? (f.byteSize / 1048576).toFixed(1) + ' MB'
                                : Math.max(1, Math.round(f.byteSize / 1024)) + ' KB'}
                            </small>
                          </span>
                        ),
                      },
                      {
                        label: 'Scan result',
                        render: (f) => (
                          <Badge tone={f.scanState === 'clean' ? 'green' : 'amber'}>
                            {formatEnumLabel(f.scanState)}
                          </Badge>
                        ),
                      },
                      {
                        label: 'Download',
                        render: (f) =>
                          f.scanState === 'clean' ? (
                            <Button
                              variant="ghost"
                              onClick={async () => {
                                try {
                                  await foundationClient.download(active.accountId, f);
                                } catch (e) {
                                  setError((e as Error).message);
                                }
                              }}
                            >
                              <FileText size={16} />
                              Download
                            </Button>
                          ) : (
                            <span className="muted">Awaiting clean scan</span>
                          ),
                      },
                    ]}
                  />
                </Card>
              </>
            )}
            {active?.contextType === 'membership' && details && visible(['properties']) && (
              <PropertyWorkspace
                key={active.contextId + ':properties:' + requestedProperty + ':' + requestedOwnership}
                view="buildings"
                initialPropertyId={requestedProperty}
                initialOwnership={requestedOwnership}
                readOnly={!isSuperAdmin && !activePermissions.has('properties.manage')}
                onOpenRooms={(id) => navigate('rooms', id)}
                onOpenOwnership={(id) => navigate('properties', id, true)}
                accountId={active.accountId}
                refreshVersion={propertyRefreshVersion}
                currency={details.account.currency}
                timezone={details.account.timezone}
                onChanged={() => {
                  const context = active;
                  setPropertyRefreshVersion((v) => v + 1);
                  void Promise.all([
                    foundationClient.resources(context.accountId),
                    foundationClient.files(context.accountId),
                  ])
                    .then(([parents, rows]) => {
                      if (
                        activeContextRef.current ===
                        context.accountId + ':' + context.contextType + ':' + context.contextId
                      ) {
                        setResources(parents);
                        setFiles(rows);
                        setParent((old) =>
                          parents.some((p) => p.id === old)
                            ? old
                            : (parents.find((r) => !r.tenantRecord && !r.leaseRecord)?.id ?? ''),
                        );
                      }
                    })
                    .catch(() => {});
                }}
              />
            )}
            {active?.contextType === 'membership' && details && visible(['rooms']) && (
              <RoomsWorkspace
                key={active.contextId + ':rooms:' + effectivePropertyFilter}
                accountId={active.accountId}
                initialPropertyId={effectivePropertyFilter}
                readOnly={!isSuperAdmin && !activePermissions.has('properties.manage') && !activePermissions.has('leases.manage')}
                refreshVersion={propertyRefreshVersion}
                timezone={details.account.timezone}
                canCloseMoveOut={canCloseMoveOut}
                canRecordPayment={canWritePayments}
                canManageDeposit={canManageDeposit}
                onOpenBuildings={() => navigate('properties')}
                onOpenBuildingSetup={(propertyId) => navigate('properties', propertyId, true)}
                onOpenLease={(leaseId) => {
                  if (leaseId) {
                    const url = new URL(window.location.href);
                    url.searchParams.delete('building');
                    url.searchParams.set('lease', leaseId);
                    url.hash = 'leases';
                    window.history.replaceState(null, '', url);
                  }
                  navigate('leases');
                }}
                onChanged={() => {
                  const context = active;
                  setPropertyRefreshVersion((v) => v + 1);
                  void Promise.all([
                    foundationClient.resources(context.accountId),
                    foundationClient.files(context.accountId),
                  ])
                    .then(([parents, rows]) => {
                      if (
                        activeContextRef.current ===
                        context.accountId + ':' + context.contextType + ':' + context.contextId
                      ) {
                        setResources(parents);
                        setFiles(rows);
                      }
                    })
                    .catch(() => {});
                }}
              />
            )}
            {active?.contextType === 'membership' && visible(['tenants']) && (
              <TenantWorkspace
                key={'tenants:' + active.contextId}
                accountId={active.accountId}
                accountName={active.accountName}
                onNavigate={isLandlord ? navigate : undefined}
                onOpenLease={(leaseId) => {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('building');
                  url.searchParams.set('lease', leaseId);
                  url.hash = 'leases';
                  window.history.replaceState(null, '', url);
                  navigate('leases');
                }}
                timezone={details?.account.timezone}
                canRecordPayment={canWritePayments}
                readOnly={!isSuperAdmin && !activePermissions.has('tenants.manage')}
                onChanged={() => {
                  const context = active,
                    contextKey =
                      context.accountId + ':' + context.contextType + ':' + context.contextId;
                  void foundationClient
                    .resources(context.accountId)
                    .then((parents) => {
                      if (activeContextRef.current === contextKey) setResources(parents);
                    })
                    .catch(() => {});
                }}
              />
            )}
            {active?.contextType === 'membership' && details && visible(['parking']) && (
              <ParkingWorkspace
                key={'parking:' + active.contextId}
                accountId={active.accountId}
                readOnly={active.role === 'coowner'}
              />
            )}
            {active?.contextType === 'tenant' && active.tenantId && (
              <>
                <TenantPortal key={'portal:' + active.contextId} accountId={active.accountId} />
                <TenantParkingSection key={'tparking:' + active.contextId} accountId={active.accountId} />
              </>
            )}
            {active && (active.contextType === 'membership' || active.tenantId) && visible(['leases']) && (
              <LeaseWorkspace
                key={'leases:' + active.contextId + ':' + selectedBuildingId}
                canCloseMoveOut={canCloseMoveOut}
                canRecordPayment={canWritePayments}
                canManageDeposit={canManageDeposit}
                timezone={details?.account.timezone}
                readOnly={!isSuperAdmin && !activePermissions.has('leases.manage')}
                accountId={active.accountId}
                tenantView={active.contextType === 'tenant'}
                setupAction={dashboardAction?.kind === 'renew' ? { kind: 'renew', id: dashboardAction.id } : undefined}
                onSetupOpened={closeDashboardRequest}
                onChanged={() => {
                  const context = active,
                    contextKey =
                      context.accountId + ':' + context.contextType + ':' + context.contextId;
                  setPropertyRefreshVersion((v) => v + 1);
                  if (context.contextType === 'membership')
                    void foundationClient
                      .resources(context.accountId)
                      .then((parents) => {
                        if (activeContextRef.current === contextKey) setResources(parents);
                      })
                      .catch(() => {});
                }}
              />
            )}
            {active && (active.contextType === 'membership' || active.tenantId) && visible(['invoices']) && (
              <InvoiceWorkspace
                key={'invoices:' + active.contextId + ':' + selectedBuildingId}
                accountId={active.accountId}
                tenantView={active.contextType === 'tenant'}
                refreshVersion={propertyRefreshVersion}
                accountTimezone={details?.account.timezone}
                canWritePayments={canWritePayments}
              />
            )}
            {active?.contextType === 'membership' && visible(['payments', 'deposits']) &&
              financeWorkspace()}
            {active && (active.contextType === 'membership' || active.tenantId) && visible(['notifications']) && (
              <NotificationsWorkspace
                key={'notifications:' + active.contextId}
                accountId={active.accountId}
                role={active.role}
                tenantView={active.contextType === 'tenant'}
              />
            )}
            {active?.contextType === 'membership' && visible(['expenses', 'reports', 'approvals']) && (
              <AccountingReportsWorkspace
                key={'reports:' + active.contextId + ':' + selectedBuildingId + (isLandlord ? section : '')}
                view={isLandlord ? section as 'expenses' | 'reports' | 'approvals' : 'all'}
                accountId={active.accountId}
                role={isSuperAdmin ? 'landlord' : active.role}
                properties={resources
                  .filter((r) => r.propertyRecord)
                  .map((r) => ({ id: r.id, name: r.name }))}
                refreshVersion={propertyRefreshVersion}
              />
            )}
            {!active?.tenantId && visible(['team', 'settings']) && (
              <AccountAdministration
                key={(active?.contextId ?? 'platform') + (isLandlord ? section : '')}
                view={isLandlord ? section === 'settings' ? 'profile' : 'team' : 'all'}
                accountId={active?.accountId}
                role={isSuperAdmin ? 'landlord' : active?.role}
                platformPermissions={[]}
                resources={resources}
                onProfileChanged={() => {
                  const account = active?.accountId;
                  const contextKey = active
                    ? active.accountId + ':' + active.contextType + ':' + active.contextId
                    : null;
                  if (!account || activeContextRef.current !== contextKey) return;
                  void foundationClient
                    .foundation(account)
                    .then((result) => {
                      if (activeContextRef.current === contextKey) {
                        setDetails(result);
                        setContexts((items) => items.map((item) => item.accountId === account ? { ...item, accountName: result.account.name } : item));
                        setActive((item) => item?.accountId === account ? { ...item, accountName: result.account.name } : item);
                      }
                    })
                    .catch(() => {});
                }}
              />
            )}
            {visible(['settings']) && <Card title="Your sessions">
              <DataTable
                search={false}
                rows={sessions}
                columns={[
                  {
                    label: 'Session',
                    render: (s) => (
                      <span>
                        <strong>{s.current ? 'Current session' : 'Other session'}</strong>
                        <small>{formatDateTime(s.createdAt)}</small>
                      </span>
                    ),
                  },
                  {
                    label: 'Status',
                    render: (s) => <Badge>{formatEnumLabel(s.revokedAt ? 'revoked' : 'active')}</Badge>,
                  },
                  {
                    label: 'Action',
                    render: (s) =>
                      !s.revokedAt ? (
                        <Button
                          variant="danger"
                          onClick={async () => {
                            try {
                              await foundationClient.revoke(s.id);
                              if (s.current) {
                                await signOut();
                                return;
                              }
                              setSessions(await foundationClient.sessions());
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          }}
                        >
                          Revoke
                        </Button>
                      ) : (
                        'Recorded'
                      ),
                  },
                ]}
              />
            </Card>}
          </>
        )}
  </>);
  const sidebarAllowedSections = landlordNavigation
    .filter((item) => allowed(item.id))
    .map((item) => item.id);
  if (isLandlord && user) return <LandlordLayout user={user} active={active}
    allowedSections={sidebarAllowedSections}
    roleLabel={roleLabel}
    isSuperAdmin={isSuperAdmin}
    buildingOptions={buildingOptions}
    selectedBuildingId={selectedBuildingId}
    onSelectBuilding={(propertyId) => {
      setSelectedBuildingId(propertyId);
      setRequestedProperty(propertyId);
    }}
    section={section} busy={busy} onNavigate={navigate} onSignOut={signOut}
    onUpdateProfile={async (displayName) => {
      const updated = await foundationClient.updateMyProfile(displayName);
      setUser((prev) => (prev ? { ...prev, displayName: updated.displayName, email: updated.email } : prev));
    }}
    onChangePassword={async (currentPassword, newPassword) => {
      await foundationClient.changeMyPassword(currentPassword, newPassword);
      setSessions(await foundationClient.sessions());
    }}
    sessions={sessions}
    onRevokeSession={async (id, current) => {
      await foundationClient.revoke(id);
      if (current) {
        await signOut();
        return;
      }
      setSessions(await foundationClient.sessions());
    }}
  >
    {!allowed(section) ? (
      <Card>
        <p>You do not have permission to view this section for the selected building.</p>
        <Button onClick={() => navigate('overview')}>Return to Dashboard</Button>
      </Card>
    ) : content}
  </LandlordLayout>;
  return (
    <div className="connected-shell">
      <header className="connected-header">
        <Link href="/connected" className="brand">
          <BrandLogo />
        </Link>
        <div className="inline-actions">
          <Badge tone="green">Ndaru Rentals</Badge>
          {user && (
            <Button variant="secondary" onClick={() => setConfirmSignOut(true)}>
              <LogOut size={16} />
              Sign out
            </Button>
          )}
        </div>
      </header>
      <main className="connected-main">
        {content}
        <div className="connected-footer">
          <span>Ndaru Rentals · Private property management</span>
        </div>
      </main>
      <LogoutConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} onConfirm={signOut} />
    </div>
  );
}
