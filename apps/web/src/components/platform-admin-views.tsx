'use client';
import { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Home, Mail, Plus, ShieldCheck, Users } from 'lucide-react';
import { foundationClient, type ConnectedUser } from '@/lib/foundation-client';
import { formatDateTime, formatEnumLabel } from '@/lib/display';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Input, PageHeading } from './ui';

type OverviewData = {
  metrics: {
    totalAccounts: number;
    activeAccounts: number;
    draftAccounts: number;
    totalBuildings: number;
    totalActiveUnits: number;
    totalTenants: number;
    totalSubscriptions: number;
    activeSubscriptions: number;
    trialSubscriptions: number;
    pastDueSubscriptions: number;
    newEnquiries: number;
    openSupportTickets: number;
    platformAdmins: number;
  };
  recentAccounts: Array<{
    id: string;
    name: string;
    state: string;
    currency: string;
    planName: string;
    subscriptionStatus: string;
    activeUnits: number;
  }>;
  recentEnquiries: Array<{
    id: string;
    source: string;
    name: string;
    email: string;
    company: string | null;
    unitCount: number | null;
    status: string;
    createdAt: string;
  }>;
};

type AdminUserRow = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  active: boolean;
  grantState: string;
  isCurrentUser: boolean;
};

export function PlatformOverview({
  onNavigate,
}: {
  onNavigate: (tab: 'accounts' | 'billing' | 'enquiries' | 'support' | 'users') => void;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await foundationClient.request<OverviewData>('/platform/overview'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const m = data?.metrics;

  return (
    <section aria-label="Platform overview">
      <div className="between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <PageHeading
          title="Platform Overview"
          description="High-level summary of landlord accounts, registered units, subscriptions, and incoming enquiries across the system."
        />
        <Button variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <p role="status">Loading overview…</p>}

      {m && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 16,
              marginBottom: 20,
            }}
          >
            {[
              {
                label: 'Total Landlord Accounts',
                value: m.totalAccounts,
                sub: `${m.activeAccounts} active · ${m.draftAccounts} draft`,
                icon: Building2,
                tint: '#eef2ff',
                color: '#4338ca',
                onClick: () => onNavigate('accounts'),
              },
              {
                label: 'Total Active Units',
                value: m.totalActiveUnits,
                sub: `Across ${m.totalBuildings} building(s) · ${m.totalTenants} tenant(s)`,
                icon: Home,
                tint: '#e7f6f2',
                color: '#087a6d',
                onClick: () => onNavigate('accounts'),
              },
              {
                label: 'Active & Trial Subscriptions',
                value: m.activeSubscriptions + m.trialSubscriptions,
                sub:
                  m.pastDueSubscriptions > 0
                    ? `${m.pastDueSubscriptions} past due`
                    : `${m.activeSubscriptions} paid · ${m.trialSubscriptions} trial`,
                icon: CheckCircle2,
                tint: '#ecfdf5',
                color: '#047857',
                onClick: () => onNavigate('billing'),
              },
              {
                label: 'Open Enquiries & Support',
                value: m.newEnquiries + m.openSupportTickets,
                sub: `${m.newEnquiries} new enquiries · ${m.openSupportTickets} open tickets`,
                icon: Mail,
                tint: '#fff7ed',
                color: '#c2410c',
                onClick: () => onNavigate('enquiries'),
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={kpi.onClick}
                  style={{
                    textAlign: 'left',
                    background: '#fff',
                    border: '1px solid #e2eaee',
                    borderRadius: 14,
                    padding: '18px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, color: '#5b727d', marginBottom: 6 }}>{kpi.label}</div>
                    <div style={{ fontSize: 30, fontWeight: 700, color: '#102d36', lineHeight: 1.1 }}>{kpi.value}</div>
                    <div style={{ fontSize: 12, color: '#5b727d', marginTop: 8 }}>{kpi.sub}</div>
                  </div>
                  <span
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 999,
                      background: kpi.tint,
                      color: kpi.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
            <Card
              title="Landlord accounts"
              action={
                <Button variant="secondary" onClick={() => onNavigate('accounts')}>
                  View all
                </Button>
              }
            >
              <DataTable
                search={false}
                rows={data.recentAccounts}
                columns={[
                  { label: 'Account', render: (a) => <strong>{a.name}</strong> },
                  { label: 'Plan', render: (a) => a.planName },
                  { label: 'Units', render: (a) => String(a.activeUnits) },
                  {
                    label: 'Status',
                    render: (a) => (
                      <Badge tone={a.subscriptionStatus === 'past_due' ? 'red' : 'green'}>
                        {a.subscriptionStatus}
                      </Badge>
                    ),
                  },
                ]}
              />
            </Card>

            <Card
              title="Recent public enquiries"
              action={
                <Button variant="secondary" onClick={() => onNavigate('enquiries')}>
                  Open queue
                </Button>
              }
            >
              <DataTable
                search={false}
                rows={data.recentEnquiries}
                columns={[
                  {
                    label: 'Contact',
                    render: (e) => (
                      <span>
                        <strong>{e.name}</strong>
                        <small>{e.email}</small>
                      </span>
                    ),
                  },
                  {
                    label: 'Source',
                    render: (e) => <Badge>{e.source}</Badge>,
                  },
                  {
                    label: 'Status',
                    render: (e) => (
                      <Badge tone={e.status === 'new' ? 'red' : 'green'}>{e.status.replace('_', ' ')}</Badge>
                    ),
                  },
                  { label: 'Received', render: (e) => formatDateTime(e.createdAt) },
                ]}
              />
            </Card>
          </div>
        </>
      )}
    </section>
  );
}

export function PlatformUsers() {
  const [items, setItems] = useState<AdminUserRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await foundationClient.request<{ items: AdminUserRow[] }>('/platform/users');
      setItems(res.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createAdmin() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await foundationClient.request('/platform/users', {
        method: 'POST',
        body: JSON.stringify({ displayName: displayName.trim(), email: email.trim(), password }),
      });
      setAdding(false);
      setDisplayName('');
      setEmail('');
      setPassword('');
      await load();
      setNotice('Platform administrator created.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleState(user: AdminUserRow) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await foundationClient.request('/platform/users/' + user.id, {
        method: 'PATCH',
        body: JSON.stringify({ active: !user.active }),
      });
      await load();
      setNotice(`${user.displayName} ${user.active ? 'revoked' : 'reactivated'}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="System user management">
      <div className="between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <PageHeading
          title="System Users"
          description="Manage platform administrators who can configure plans, manage landlord accounts, and review enquiries."
        />
        <Button
          variant="primary"
          onClick={() => {
            setAdding(true);
            setError('');
          }}
        >
          <Plus size={15} /> Add Platform Admin
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}

      <Card
        title="Platform administrators"
        action={
          <Button variant="secondary" disabled={busy} onClick={() => void load()}>
            Refresh
          </Button>
        }
      >
        <DataTable
          rows={items}
          columns={[
            {
              label: 'User',
              render: (u) => (
                <span>
                  <strong>{u.displayName}</strong>
                  <small>{u.email}</small>
                </span>
              ),
            },
            {
              label: 'Role',
              render: (u) => (
                <Badge tone="green">
                  <Users size={12} aria-hidden="true" /> {u.role}
                </Badge>
              ),
            },
            {
              label: 'Status',
              render: (u) => <Badge tone={u.active ? 'green' : 'red'}>{u.active ? 'Active' : 'Revoked'}</Badge>,
            },
            {
              label: 'Action',
              render: (u) =>
                u.isCurrentUser ? (
                  <span className="muted">Current account</span>
                ) : (
                  <Button variant={u.active ? 'danger' : 'secondary'} disabled={busy} onClick={() => void toggleState(u)}>
                    {u.active ? 'Revoke access' : 'Reactivate'}
                  </Button>
                ),
            },
          ]}
        />
      </Card>

      {adding && (
        <Drawer
          title="Add Platform Administrator"
          description="Create a new system administrator with the Platform Admin role."
          onClose={() => setAdding(false)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Full name">
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={120} placeholder="e.g. Sarah Namukasa" />
            </Field>
            <Field label="Email address">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} placeholder="sarah@dsmpride.com" />
            </Field>
            <Field label="Role">
              <Input value="Platform Admin" disabled />
            </Field>
            <Field label="Initial password" hint="Minimum 12 characters. Share securely with the new admin.">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={12} maxLength={128} />
            </Field>
            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void createAdmin()}>
                {busy ? 'Creating…' : 'Create Platform Admin'}
              </Button>
              <Button variant="secondary" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </section>
  );
}

export function PlatformAccountSettings({
  user,
  sessions,
  onRevoke,
  onUserUpdated,
}: {
  user: ConnectedUser;
  sessions: Awaited<ReturnType<typeof foundationClient.sessions>>;
  onRevoke: (id: string, current: boolean) => Promise<void>;
  onUserUpdated: (name: string) => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <section aria-label="Account settings">
      <PageHeading
        title="Account Settings"
        description="Update your platform administrator profile, change your password, and review active sessions."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18, marginBottom: 20 }}>
        <Card title="Profile details">
          <form
            className="form-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              setNotice('');
              try {
                const updated = await foundationClient.request<{ displayName: string }>('/platform/account/profile', {
                  method: 'PATCH',
                  body: JSON.stringify({ displayName: displayName.trim() }),
                });
                onUserUpdated(updated.displayName);
                setNotice('Profile name updated.');
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Display name">
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={120} />
            </Field>
            {user.normalizedLogin && (
              <Field label="Sign-in email">
                <Input value={user.normalizedLogin} disabled />
              </Field>
            )}
            <Field label="Role">
              <Input value="Platform Admin" disabled />
            </Field>
            <div className="form-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save profile'}
              </Button>
            </div>
          </form>
        </Card>

        <Card title="Change password">
          <form
            className="form-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              if (newPassword !== confirmPassword) {
                setError('New password and confirmation do not match.');
                return;
              }
              setBusy(true);
              setError('');
              setNotice('');
              try {
                await foundationClient.request('/platform/account/password', {
                  method: 'POST',
                  body: JSON.stringify({
                    currentPassword,
                    newPassword,
                    revokeOtherSessions: revokeOthers,
                  }),
                });
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                setNotice('Password changed successfully.');
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Current password">
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" />
            </Field>
            <Field label="New password" hint="Minimum 12 characters.">
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password">
              <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" />
            </Field>
            <label className="confirm">
              <input type="checkbox" checked={revokeOthers} onChange={(e) => setRevokeOthers(e.target.checked)} /> Sign
              out all other sessions
            </label>
            <div className="form-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Updating…' : 'Change password'}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card title="Active & recent sessions" action={<ShieldCheck size={18} aria-hidden="true" />}>
        <DataTable
          search={false}
          rows={sessions}
          columns={[
            {
              label: 'Session',
              render: (s) => (
                <span>
                  <strong>{s.current ? 'Current session' : 'Other session'}</strong>
                  <small>Started {formatDateTime(s.createdAt)}</small>
                </span>
              ),
            },
            { label: 'Status', render: (s) => <Badge>{formatEnumLabel(s.revokedAt ? 'revoked' : 'active')}</Badge> },
            {
              label: 'Action',
              render: (s) =>
                s.revokedAt ? (
                  'Recorded'
                ) : (
                  <Button
                    variant="danger"
                    onClick={async () => {
                      try {
                        await onRevoke(s.id, s.current);
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    Revoke
                  </Button>
                ),
            },
          ]}
        />
      </Card>
    </section>
  );
}
