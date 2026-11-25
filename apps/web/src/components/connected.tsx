'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountAdministration } from './account-administration';
import { PlatformWorkspace } from './platform-workspace';
import { LandlordLayout, landlordNavigation, type LandlordSection } from './landlord-layout';
import { LandlordDashboard } from './landlord-dashboard';
import { ConnectedAudit } from './connected-audit';
import { PropertyWorkspace } from './property-workspace';
import { TenantWorkspace } from './tenant-workspace';
import { TenantPortal } from './tenant-portal';
import { LeaseWorkspace } from './lease-workspace';
import { InvoiceWorkspace } from './invoice-workspace';
import { FinanceWorkspace } from './finance-workspace';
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
} from 'lucide-react';
import {
  ApiFailure,
  foundationClient,
  type AuthorizedContext,
  type ConnectedFile,
  type ConnectedUser,
} from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Field, KV, LogoutConfirmDialog, PageHeading, Select, SideAlert } from './ui';
type Foundation = Awaited<ReturnType<typeof foundationClient.foundation>>;
export function ConnectedWorkspace() {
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
  useEffect(() => {
    const changed = () => {
      const value = window.location.hash.slice(1);
      setSection(landlordNavigation.some((item) => item.id === value) ? value as LandlordSection : 'overview');
    };
    changed();
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  function navigate(next: LandlordSection) {
    setSection(next);
    window.location.hash = next;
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
    setRequestedProperty('');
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
        foundationClient.resources(context.accountId),
        foundationClient.files(context.accountId),
      ]);
      if (current !== sequence.current) return;
      setActive(context);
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
  const visible = (sections: LandlordSection[]) => !isLandlord || sections.includes(section);
  const content = (<>
        {!isLandlord && <>
        <PageHeading
          eyebrow="YOUR SECURE ACCOUNT"
          title={user ? 'Welcome, ' + user.displayName + '.' : 'Your account'}
          description="Choose an authorized landlord account to continue."
        />
        <Alert>
          Authentication and account boundaries are connected to the backend. Rental business
          modules will be connected in their later phases. The frontend preview remains available
          separately.
        </Alert>
        </>}
        {error && <Alert tone="error">{error}</Alert>}
        {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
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
            {isLandlord && active && details && section === 'overview' && <LandlordDashboard
              key={active.contextId} accountId={active.accountId} name={user.displayName}
              defaultCurrency={details.account.currency} timezone={details.account.timezone}
              refreshVersion={propertyRefreshVersion} onNavigate={navigate}
              onProperty={(id) => { setRequestedProperty(id); navigate('properties'); }} />}
            {isLandlord && active && section === 'audit' && <ConnectedAudit key={active.contextId} accountId={active.accountId} />}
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
                  This identity has no active landlord membership or tenant context. Platform
                  administration does not automatically grant portfolio access.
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
                        <Field
                          label="Choose a test document"
                          hint="PDF, JPG or PNG, up to 10 MB. Use synthetic documents in this development environment."
                        >
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            disabled={busy}
                            onChange={(e) => setChosen(e.target.files?.[0] ?? null)}
                          />
                        </Field>
                        <Button disabled={busy || !chosen || !parent} onClick={upload}>
                          <Upload size={16} />
                          {busy ? 'Processing…' : 'Upload and verify'}
                        </Button>
                      </>
                    )}
                  </div>
                  <DataTable
                    rows={files}
                    columns={[
                      {
                        label: 'File',
                        render: (f) => (
                          <span>
                            <strong>{f.filename}</strong>
                            <small>{f.byteSize.toLocaleString()} bytes</small>
                          </span>
                        ),
                      },
                      {
                        label: 'Scan state',
                        render: (f) => (
                          <Badge tone={f.scanState === 'clean' ? 'green' : 'amber'}>
                            {f.scanState}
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
                key={'properties:' + active.contextId}
                initialPropertyId={requestedProperty}
                accountId={active.accountId}
                refreshVersion={propertyRefreshVersion}
                currency={details.account.currency}
                timezone={details.account.timezone}
                onChanged={() => {
                  const context = active;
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
            {active?.contextType === 'membership' && visible(['tenants']) && (
              <TenantWorkspace
                key={'tenants:' + active.contextId}
                accountId={active.accountId}
                accountName={active.accountName}
                onNavigate={isLandlord ? navigate : undefined}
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
            {active?.contextType === 'tenant' && active.tenantId && (
              <TenantPortal key={'portal:' + active.contextId} accountId={active.accountId} />
            )}
            {active && (active.contextType === 'membership' || active.tenantId) && visible(['leases', 'move-outs']) && (
              <LeaseWorkspace
                key={'leases:' + active.contextId}
                accountId={active.accountId}
                tenantView={active.contextType === 'tenant'}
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
              />
            )}
            {active?.contextType === 'membership' && visible(['payments', 'deposits', 'move-outs']) && (
              <FinanceWorkspace
                key={'finance:' + active.contextId + (isLandlord ? section : '')}
                view={isLandlord ? section as 'payments' | 'deposits' | 'move-outs' : 'all'}
                accountId={active.accountId}
                role={active.role}
                leases={resources
                  .filter((r) => r.leaseRecord)
                  .map((r) => ({ id: r.id, name: r.name, leaseState: r.leaseState }))}
                refreshVersion={propertyRefreshVersion}
                onChanged={() => setPropertyRefreshVersion((v) => v + 1)}
              />
            )}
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
                        <small>{new Date(s.createdAt).toLocaleString()}</small>
                      </span>
                    ),
                  },
                  {
                    label: 'Status',
                    render: (s) => <Badge>{s.revokedAt ? 'Revoked' : 'Active'}</Badge>,
                  },
                  {
                    label: 'Action',
                    render: (s) =>
                      !s.revokedAt ? (
                        <Button
                          variant="ghost"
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
  if (isLandlord && user) return <LandlordLayout user={user} contexts={contexts} active={active}
    section={section} busy={busy} onSelect={select} onNavigate={navigate} onSignOut={signOut}
    onPlatform={platformPermissions.includes('accounts.provision') ? () => setPlatformView(true) : undefined}>
    {content}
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
