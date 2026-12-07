'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountAdministration } from './account-administration';
import { PlatformWorkspace } from './platform-workspace';
import {
  LandlordLayout,
  landlordNavigation,
  moneySections,
  tenantsLeasesSections,
  type LandlordSection,
} from './landlord-layout';
import { LandlordDashboard } from './landlord-dashboard';
import type { DashboardAction } from './dashboard-tasks';
import { LandlordSupport } from './support';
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
  type AccountPlan,
} from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Field, FileUploadBox, KV, LogoutConfirmDialog, PageHeading, Select } from './ui';
import { formatDateTime, formatEnumLabel, formatTrialBanner } from '@/lib/display';
type Foundation = Awaited<ReturnType<typeof foundationClient.foundation>>;
export function ConnectedWorkspace() {
  const [plan,setPlan]=useState<AccountPlan|null>(null);
  const [dismissedTrial, setDismissedTrial] = useState<string | null>(null);
  const router = useRouter(),
    sequence = useRef(0),
    activeContextRef = useRef<string | null>(null);
  const [propertyRefreshVersion, setPropertyRefreshVersion] = useState(0);
  const [restoringSession, setRestoringSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [platformView, setPlatformView] = useState(true);
  const [section, setSection] = useState<LandlordSection>('overview');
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
  const [platformPermissions, setPlatformPermissions] = useState<string[]>([]);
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
  useEffect(()=>{
    if(!active)return;let live=true;
    async function refresh(){try{const value=await foundationClient.subscription(active!.accountId);if(live)setPlan(value);}catch{if(live)setPlan(null);}}
    const interval=setInterval(refresh,30000);window.addEventListener('focus',refresh);
    return()=>{live=false;clearInterval(interval);window.removeEventListener('focus',refresh);};
  },[active?.accountId]);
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
        setPlatformPermissions(data.platformPermissions ?? []);
        setContexts(data.contexts);
        setSessions(await foundationClient.sessions());
        if (data.activeContext) {
          const selected = data.contexts.find((c) => c.contextId === data.activeContext!.contextId);
          if (selected) await select(selected);
        } else if (data.contexts.length === 1 && data.contexts[0].role === 'landlord') {
          await select(data.contexts[0]);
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
    setPlan(null);
    setResources([]);
    setFiles([]);
    setChosen(null);
    setParent('');
    try {
      await foundationClient.select(context);
      const subscription=await foundationClient.subscription(context.accountId);
      const workspaceAvailable=!subscription.blocked&&(context.contextType==='tenant'?subscription.features.includes('tenant_portal'):context.role==='landlord'||(subscription.features.includes('team')&&(context.role!=='coowner'||subscription.features.includes('coowner_access'))));
      const [detail, parents, rows] = await Promise.all([
        foundationClient.foundation(context.accountId),
        workspaceAvailable?foundationClient.resources(context.accountId):Promise.resolve([]),
        workspaceAvailable?foundationClient.files(context.accountId):Promise.resolve([]),
      ]);
      if (current !== sequence.current) return;
      setActive(context);
      setPlan(subscription);
      activeContextRef.current =
        context.accountId + ':' + context.contextType + ':' + context.contextId;
      setDetails(detail);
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
      <PageHeading title="Your session" description="Sign in to open your rental workspace." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="inline-actions">
        <Link className="button primary" href="/login">Sign in</Link>
        <Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>
      </div>
    </main>
  );
  if (platformPermissions.includes('accounts.provision') && platformView) {
    return <PlatformWorkspace user={user} sessions={sessions} onSignOut={signOut}
      onPortfolio={contexts.length ? () => setPlatformView(false) : undefined}
      onRevoke={async (id, current) => {
        await foundationClient.revoke(id);
        if (current) await signOut();
        else setSessions(await foundationClient.sessions());
      }} />;
  }
  const isLandlord = Boolean(user && (active ? active.role === 'landlord' : contexts.some((context) => context.role === 'landlord')));
  const featureForSection:Partial<Record<LandlordSection,string>>={overview:'dashboard',properties:'buildings',rooms:'buildings',tenants:'tenants',leases:'leases',invoices:'invoices',payments:'cash_records',deposits:'deposits',expenses:'expenses',approvals:'approvals',reports:'reports',notifications:'reminders',support:'support',team:'team',audit:'audit'};
  const roleAvailable=Boolean(plan&&(active?.contextType==='tenant'?plan.features.includes('tenant_portal'):active?.role==='landlord'||(plan.features.includes('team')&&(active?.role!=='coowner'||plan.features.includes('coowner_access')))));
  const allowed=(section:LandlordSection)=>section==='settings'||(section==='support'&&plan?.state==='expired')||Boolean(plan&&!plan.blocked&&roleAvailable&&(!featureForSection[section]||plan.features.includes(featureForSection[section]!)));
  const showParkingNav = Boolean(details?.navigation?.hasParkingSlots);
  const showApprovalsNav = Boolean(details?.navigation?.hasStaff || details?.navigation?.hasPendingApprovals);
  const visible = (sections: LandlordSection[]) => sections.some(allowed)&&(!isLandlord || sections.includes(section));
  const canCloseMoveOut = Boolean(plan && !plan.readOnly && !plan.blocked && ['leases', 'deposits', 'cash_records'].every((feature) => plan.features.includes(feature)));
  const dashboardAction = dashboardRequest?.context === active?.contextId ? dashboardRequest?.action : undefined;
  function dashboardWorkflow(action: DashboardAction) {
    if (!active || plan?.readOnly || plan?.blocked) return;
    const target = action.kind === 'building' ? 'properties' : action.kind === 'unit' ? 'rooms'
      : action.kind === 'tenant' ? 'tenants' : 'leases';
    if (!allowed(target)) return;
    navigate(target, action.kind === 'unit' && 'id' in action ? action.id : '');
    setDashboardRequest({ context: active.contextId, action });
  }
  // The Move-outs composition shares already-loaded lease labels for display only.
  // Keep the resource options, ordering, IDs, requests and command callbacks intact.
  const financeWorkspace = (displayLeases: readonly Lease[] = []) => active && (
    <FinanceWorkspace
      planFeatures={plan?.features}
      key={'finance:' + active.contextId + (isLandlord ? section : '')}
      view={isLandlord ? section as 'payments' | 'deposits' : 'all'}
      accountId={active.accountId}
      role={active.role}
      timezone={details?.account.timezone}
      canWritePayments={allowed('payments') && !plan?.readOnly}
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
          eyebrow="YOUR SECURE ACCOUNT"
          title={user ? 'Welcome, ' + user.displayName + '.' : 'Your account'}
          description="Choose an authorized landlord account to continue."
        />
        <Alert>
          Choose the landlord account you want to work in. You only see records you have been
          authorized to access.
        </Alert>
        </>}
        {error && <Alert tone="error">{error}</Alert>}
        {active && plan && plan.readOnly && (
          <Alert tone="error">
            <strong>Subscription past due (read-only):</strong> Your subscription period has ended. Existing records remain visible; contact the platform administrator to renew and resume changes.
          </Alert>
        )}
        {active && plan && !plan.readOnly && !plan.blocked && plan.nearLimit && plan.effectiveLimit !== null && plan.effectiveLimit !== undefined && (
          <Alert>
            <strong>Active room limit ({plan.usage ?? 0} / {plan.effectiveLimit}):</strong> You are nearing your {plan.planName} room limit. Existing rooms, tenants, invoices, and payments remain unaffected; contact the platform administrator to upgrade before adding more rooms.
          </Alert>
        )}
        {!isLandlord&&active&&plan&&(!roleAvailable||plan.blocked)&&<Alert>This account plan does not currently include your workspace access. Contact the landlord or platform administrator. Your sign-in and account security remain available.</Alert>}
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
              key={active.contextId} accountId={active.accountId} userId={user.id} name={user.displayName}
              defaultCurrency={details.account.currency} timezone={details.account.timezone}
              canWrite={Boolean(plan && !plan.readOnly && !plan.blocked)} canOpen={allowed} onWorkflow={dashboardWorkflow}
              refreshVersion={propertyRefreshVersion} onNavigate={navigate}
              onProperty={(id) => navigate('properties', id)} />}
            {isLandlord && active && section === 'audit' && <ConnectedAudit key={active.contextId} accountId={active.accountId} />}
            {isLandlord && active && section === 'support' && <section aria-label="Support workspace">
              <LandlordSupport key={active.contextId} accountId={active.accountId} />
            </section>}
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
                readOnly={Boolean(plan?.readOnly)}
                onOpenRooms={(id) => navigate('rooms', id)}
                onOpenOwnership={(id) => navigate('properties', id, true)}
                setupAction={dashboardAction?.kind === 'building' ? 'building' : undefined}
                onSetupOpened={closeDashboardRequest}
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
                key={active.contextId + ':rooms:' + requestedProperty}
                accountId={active.accountId}
                initialPropertyId={requestedProperty}
                setupAction={dashboardAction?.kind === 'unit' ? 'unit' : undefined}
                onSetupOpened={closeDashboardRequest}
                readOnly={Boolean(plan?.readOnly)}
                refreshVersion={propertyRefreshVersion}
                timezone={details.account.timezone}
                canCloseMoveOut={canCloseMoveOut}
                canRecordPayment={allowed('payments') && !plan?.readOnly}
                canManageDeposit={allowed('deposits') && !plan?.readOnly}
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
                openSetupForm={dashboardAction?.kind === 'tenant'}
                onSetupOpened={closeDashboardRequest}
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
                canRecordPayment={allowed('payments') && !plan?.readOnly}
                readOnly={Boolean(plan?.readOnly)}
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
            {active?.contextType === 'tenant' && active.tenantId && roleAvailable && !plan?.blocked && (
              <>
                <TenantPortal key={'portal:' + active.contextId} accountId={active.accountId} />
                <TenantParkingSection key={'tparking:' + active.contextId} accountId={active.accountId} />
              </>
            )}
            {active && (active.contextType === 'membership' || active.tenantId) && visible(['leases']) && (
              <LeaseWorkspace
                key={'leases:' + active.contextId}
                canCloseMoveOut={canCloseMoveOut}
                canRecordPayment={allowed('payments') && !plan?.readOnly}
                canManageDeposit={allowed('deposits') && !plan?.readOnly}
                timezone={details?.account.timezone}
                readOnly={Boolean(plan?.readOnly)}
                accountId={active.accountId}
                tenantView={active.contextType === 'tenant'}
                setupAction={dashboardAction?.kind === 'lease' ? { kind: 'create' }
                  : dashboardAction?.kind === 'renew' && 'id' in dashboardAction ? { kind: 'renew', id: dashboardAction.id } : undefined}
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
                key={'invoices:' + active.contextId}
                accountId={active.accountId}
                tenantView={active.contextType === 'tenant'}
                refreshVersion={propertyRefreshVersion}
                accountTimezone={details?.account.timezone}
                canWritePayments={allowed('payments') && !plan?.readOnly}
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
                planFeatures={plan?.features}
                key={'reports:' + active.contextId + (isLandlord ? section : '')}
                view={isLandlord ? section as 'expenses' | 'reports' | 'approvals' : 'all'}
                accountId={active.accountId}
                role={active.role}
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
                role={active?.role}
                platformPermissions={platformPermissions}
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
  const trialNoticeId = plan?.state === 'trial' ? `${active?.accountId}:${plan.endsAt}` : null;
  const sidebarAllowedSections = plan
    ? landlordNavigation
        .filter((item) => {
          if (!allowed(item.id)) return false;
          if (item.id === 'parking' && !showParkingNav) return false;
          if (item.id === 'approvals' && !showApprovalsNav) return false;
          return true;
        })
        .map((item) => item.id)
    : (['settings'] as LandlordSection[]);
  if (isLandlord && user) return <LandlordLayout user={user} contexts={contexts} active={active}
    allowedSections={sidebarAllowedSections}
    section={section} busy={busy} onSelect={select} onNavigate={navigate} onSignOut={signOut}
    onPlatform={platformPermissions.includes('accounts.provision') ? () => setPlatformView(true) : undefined}>
    {plan?.state === 'trial' && dismissedTrial !== trialNoticeId && (
      <div className="lease-trial-banner">
        <p>
          {formatTrialBanner(plan)}
          {allowed('support') && !plan.trialBannerText && !plan.trialBannerContact && (
            <>
              {' '}
              <a
                className="text-link"
                href="/connected#support"
                onClick={(event) => {
                  event.preventDefault();
                  navigate('support');
                }}
              >
                Open Support
              </a>
            </>
          )}
        </p>
        <button type="button" className="icon-button" aria-label="Dismiss trial banner" onClick={() => setDismissedTrial(trialNoticeId)}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    )}
    {plan?.state==='expired'&&<Alert>Your {plan.planName} access ended {formatDateTime(plan.endsAt!)}. {plan.readOnly?'Your records are available to view; changes require plan activation.':plan.blocked?'Contact the platform administrator to activate a plan.':'Your administrator has enabled continued access while a plan is arranged.'}</Alert>}
    {plan&&section==='settings'&&<Card title="Your plan"><p>{plan.planName} · {formatEnumLabel(plan.state)}{plan.endsAt?` · ends ${formatDateTime(plan.endsAt)}`:''}</p><p>Contact the platform administrator to activate or change plan access. This does not charge automatically.</p></Card>}
    {plan&&!allowed(section)?<Card><p>This feature is not available under your current plan. Contact the platform administrator or open Settings to review plan access.</p><Button onClick={()=>navigate('settings')}>View plan access</Button></Card>:content}
  </LandlordLayout>;
  return (
    <div className="connected-shell">
      <header className="connected-header">
        <Link href="/connected" className="brand">
          <BrandLogo />
        </Link>
        <div className="inline-actions">
          {user && platformPermissions.includes('accounts.provision') && <Button variant="secondary" onClick={() => setPlatformView(true)}>Platform administration</Button>}
          <Badge tone="green">Connected account</Badge>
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
          <Link className="text-link" href="/dashboard">
            Open frontend sample preview
          </Link>
          <span>Each account is checked on the server for every request.</span>
        </div>
      </main>
      <LogoutConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} onConfirm={signOut} />
    </div>
  );
}
