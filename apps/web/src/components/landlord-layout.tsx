'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity, BarChart3, Bell, Building2, Car, ChevronDown, ChevronRight, ClipboardCheck, DoorOpen,
  FileText, FolderOpen, Home, Landmark, LifeBuoy, LogOut, Menu,
  Search, Settings, UserRound, Users, Wallet, X,
} from 'lucide-react';
import type { AuthorizedContext, BuildingAssignmentScope, ConnectedUser } from '@/lib/foundation-client';
import { Alert, Badge, Button, Drawer, Field, Input, LogoutConfirmDialog, Select } from './ui';

export const landlordNavigation = [
  { id: 'overview', label: 'Dashboard', icon: Home, group: 'Workspace', keywords: 'home summary metrics' },
  { id: 'properties', label: 'Buildings', icon: Building2, group: 'Property', keywords: 'ownership properties' },
  { id: 'rooms', label: 'Rooms', icon: DoorOpen, group: 'Property', keywords: 'rental units reservations occupancy' },
  { id: 'tenants', label: 'Tenants', icon: Users, group: 'Workspace', keywords: 'tenants leases people contacts portal' },
  { id: 'leases', label: 'Leases', icon: FileText, group: 'Workspace', keywords: 'tenants leases move-outs move-out renewals contracts' },
  { id: 'parking', label: 'Parking', icon: Car, group: 'Workspace', keywords: 'slots bookings rates' },
  { id: 'invoices', label: 'Invoices', icon: FolderOpen, group: 'Finances', keywords: 'money billing rent charges' },
  { id: 'payments', label: 'Cash records', icon: Wallet, group: 'Finances', keywords: 'money payments receipts' },
  { id: 'deposits', label: 'Deposits', icon: Landmark, group: 'Finances', keywords: 'money security deposit refund deduction' },
  { id: 'expenses', label: 'Expenses', icon: BarChart3, group: 'Finances', keywords: 'money operating costs bills' },
  { id: 'approvals', label: 'Approvals', icon: ClipboardCheck, group: 'Finances', keywords: 'pending expense requests staff' },
  { id: 'reports', label: 'Reports', icon: BarChart3, group: 'Management', keywords: 'accounting tax ownership exports snapshots' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Management', keywords: 'more sms reminders alerts messages' },
  { id: 'users', label: 'Users', icon: Users, group: 'Management', keywords: 'more staff manager accountant super admin invite roles buildings' },
  { id: 'team', label: 'Team & access', icon: Users, group: 'Management', keywords: 'more staff accountant assistant co-owner permissions ownership parties' },
  { id: 'audit', label: 'Activity & audit', icon: Activity, group: 'Management', keywords: 'more history log events' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Management', keywords: 'more profile sessions files' },
] as const;

export type LandlordSection = (typeof landlordNavigation)[number]['id'];

export const tenantsLeasesSections: readonly LandlordSection[] = ['tenants', 'leases'];
export const moneySections: readonly LandlordSection[] = ['invoices', 'payments', 'deposits', 'expenses'];

export function LandlordLayout({
  user,
  active,
  section,
  busy,
  roleLabel,
  isSuperAdmin,
  buildingOptions,
  selectedBuildingId,
  onSelectBuilding,
  onNavigate,
  onSignOut,
  onUpdateProfile,
  onChangePassword,
  sessions,
  onRevokeSession,
  allowedSections,
  children,
}: {
  user: ConnectedUser;
  active: AuthorizedContext | null;
  section: LandlordSection;
  busy: boolean;
  roleLabel: string;
  isSuperAdmin?: boolean;
  buildingOptions?: BuildingAssignmentScope[];
  selectedBuildingId?: string;
  onSelectBuilding?: (propertyId: string) => void;
  onNavigate: (section: LandlordSection) => void;
  onSignOut: () => Promise<void>;
  onUpdateProfile?: (displayName: string) => Promise<void>;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  sessions?: { id: string; createdAt: string; expiresAt: string; revokedAt: string | null; current: boolean }[];
  onRevokeSession?: (id: string, current: boolean) => Promise<void>;
  allowedSections?: readonly LandlordSection[];
  children: ReactNode;
}) {
  const [mobile, setMobile] = useState(false);
  const [small, setSmall] = useState(false);
  const [search, setSearch] = useState(false);
  const [help, setHelp] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [query, setQuery] = useState('');
  const [profileName, setProfileName] = useState(user.displayName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileMessage, setProfileMessage] = useState('');

  useEffect(() => {
    setProfileName(user.displayName);
  }, [user.displayName]);

  const allowedSet = allowedSections ? new Set<LandlordSection>(allowedSections) : null;
  const isAllowed = (id: LandlordSection) => !allowedSet || allowedSet.has(id);
  const searchableNavigation = landlordNavigation.filter((item) => isAllowed(item.id));

  const initials = user.displayName.split(' ').map((name) => name[0]).join('').slice(0, 2);

  useEffect(() => {
    const media = window.matchMedia('(max-width:760px)');
    const change = () => setSmall(media.matches);
    change();
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    setMobile(false);
    setSearch(false);
    setQuery('');
  }, [section, active?.contextId]);

  useEffect(() => {
    if (!mobile || !small) return;
    const previous = document.activeElement as HTMLElement | null;
    const nodes = () =>
      Array.from(
        document
          .getElementById('landlord-navigation')
          ?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select:not(:disabled)') ?? [],
      );
    nodes()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobile(false);
        event.preventDefault();
      }
      if (event.key === 'Tab') {
        const list = nodes(),
          first = list[0],
          last = list.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          last?.focus();
          event.preventDefault();
        } else if (!event.shiftKey && document.activeElement === last) {
          first?.focus();
          event.preventDefault();
        }
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => {
      document.removeEventListener('keydown', keyboard);
      previous?.focus();
    };
  }, [mobile, small]);

  const currentItem = landlordNavigation.find((item) => item.id === section);
  const parentLabel = currentItem?.group === 'Workspace' ? null : currentItem?.group;
  const searchTerm = query.trim().toLowerCase();
  const filteredSearch = searchableNavigation.filter(
    (item) =>
      !searchTerm ||
      item.label.toLowerCase().includes(searchTerm) ||
      item.keywords.includes(searchTerm) ||
      item.group.toLowerCase().includes(searchTerm),
  );

  function navLink(item: (typeof landlordNavigation)[number]) {
    return (
      <a key={item.id} href={'/connected#' + item.id}
        className={'nav-item' + (item.group === 'Property' ? ' nav-subitem' : '') + (section === item.id ? ' active' : '')}
        aria-current={section === item.id ? 'page' : undefined}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setMobile(false);
          onNavigate(item.id);
        }}>
        <item.icon size={18} aria-hidden="true" />{item.label}
      </a>
    );
  }

  return (
    <div className="app-shell landlord-workspace">
      <a className="skip-link" href="#landlord-content">Skip to content</a>
      {mobile && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobile(false)} />}
      <aside
        id="landlord-navigation"
        className={'sidebar ' + (mobile ? 'open' : '')}
        aria-label="Main navigation"
        inert={small && !mobile}
        aria-hidden={small && !mobile ? true : undefined}
      >
        <Link href="/connected#overview" className="brand" onClick={() => onNavigate('overview')}>
          <BrandLogo />
        </Link>
        <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobile(false)}>
          <X size={20} />
        </button>
        <div className="account-switch">
          <span className="account-monogram">N</span>
          {buildingOptions && buildingOptions.length > 0 && onSelectBuilding ? (
            <Select
              aria-label="Active building"
              disabled={busy}
              value={selectedBuildingId ?? ''}
              onChange={(event) => onSelectBuilding(event.target.value)}
            >
              {isSuperAdmin && <option value="">Ndaru Rentals · All buildings</option>}
              {buildingOptions.map((item) => (
                <option key={item.propertyId} value={item.propertyId}>
                  {item.propertyName}
                  {!isSuperAdmin
                    ? ` · ${item.buildingRole[0].toUpperCase() + item.buildingRole.slice(1)}${item.isPrimary ? ' (Primary)' : ''}`
                    : ''}
                </option>
              ))}
            </Select>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <strong style={{ fontSize: '0.9rem', lineHeight: 1.2 }}>Ndaru Rentals</strong>
              <small className="muted">{roleLabel}</small>
            </div>
          )}
        </div>
        <nav aria-label="Landlord workspace">
          {searchableNavigation.some(({ group }) => group === 'Workspace' || group === 'Property') && (
            <section aria-labelledby="landlord-workspace-label">
              <h2 id="landlord-workspace-label" className="nav-group">Workspace</h2>
              {searchableNavigation.filter(({ id }) => id === 'overview').map(navLink)}
              {searchableNavigation.some(({ group }) => group === 'Property') && (
                <section aria-labelledby="landlord-property-label" className="nav-sublist">
                  <h3 id="landlord-property-label" className="nav-group">Property</h3>
                  {searchableNavigation.filter(({ group }) => group === 'Property').map(navLink)}
                </section>
              )}
              {searchableNavigation.filter(({ id, group }) => id !== 'overview' && group === 'Workspace').map(navLink)}
            </section>
          )}
          {(['Finances', 'Management'] as const).map((group) => {
            const items = searchableNavigation.filter((item) => item.group === group);
            if (!items.length) return null;
            const groupId = 'landlord-nav-' + group.toLowerCase();
            return (
              <section key={group} aria-labelledby={groupId}>
                <h2 className="nav-group" id={groupId}>{group}</h2>
                {items.map(navLink)}
              </section>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <LifeBuoy size={20} />
            <div><strong>A little guidance?</strong><p>Explore your workspace.</p></div>
            <button aria-label="Workspace guidance" onClick={() => setHelp(true)}><ChevronRight size={17} /></button>
          </div>
          <button className="sidebar-profile" aria-label="Open profile" onClick={() => setProfileDrawerOpen(true)}>
            <span className="avatar">{initials}</span>
            <span><strong>{user.displayName}</strong><small>{roleLabel}</small></span>
            <UserRound size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell" inert={small && mobile}>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              aria-controls="landlord-navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={22} />
            </button>
            <a
              href="/connected#overview"
              className="topbar-home"
              aria-label="Dashboard"
              onClick={(event) => {
                event.preventDefault();
                onNavigate('overview');
              }}
            >
              <Home size={16} />
            </a>
            {parentLabel && (
              <>
                <ChevronRight size={14} />
                <span>{parentLabel}</span>
              </>
            )}
            <ChevronRight size={14} />
            <span>{currentItem?.label}</span>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="Find a workspace page" onClick={() => setSearch(true)}>
              <Search size={20} />
            </button>
            {isAllowed('notifications') && <button className="icon-button" aria-label="View notifications" onClick={() => onNavigate('notifications')}>
              <Bell size={20} />
            </button>}
            <span className="topbar-divider" />
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="icon-button"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                onClick={() => setProfileMenuOpen((open) => !open)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  width: 'auto',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '999px',
                }}
              >
                <span className="avatar small">{initials}</span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="User profile menu"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    minWidth: '210px',
                    background: 'var(--surface, #fff)',
                    border: '1px solid var(--border, #e2e8f0)',
                    borderRadius: '10px',
                    boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
                    padding: '0.5rem',
                    zIndex: 60,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                  }}
                >
                  <div style={{ padding: '0.35rem 0.5rem', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                    <strong style={{ display: 'block', fontSize: '0.88rem' }}>{user.displayName}</strong>
                    <small className="muted" style={{ display: 'block' }}>{roleLabel}</small>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="nav-item"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setProfileError('');
                      setProfileMessage('');
                      setProfileDrawerOpen(true);
                    }}
                  >
                    <UserRound size={16} aria-hidden="true" /> My profile
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="nav-item"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setConfirmSignOut(true);
                    }}
                  >
                    <LogOut size={16} aria-hidden="true" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="landlord-content" className="main-content" key={active?.contextId ?? 'choose'}>
          {children}
        </main>
        <footer className="app-footer">
          <span>Ndaru Rentals</span>
          <span>{roleLabel} · Private property management</span>
        </footer>
      </div>
      {search && (
        <Drawer
          title="Search your workspace"
          description="Find a workspace page. Search its records after opening it."
          onClose={() => setSearch(false)}
        >
          <Field label="Find a workspace page">
            <Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} />
          </Field>
          {filteredSearch.map((item) => {
            const group = item.group === 'Workspace' ? null : item.group;
            return (
              <a
                key={item.id}
                href={'/connected#' + item.id}
                className="list-item"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  onNavigate(item.id);
                  setSearch(false);
                }}
              >
                <item.icon size={18} />
                <span>
                  {item.label}
                  {group ? <small className="muted"> · {group}</small> : null}
                </span>
              </a>
            );
          })}
          {!filteredSearch.length && <p className="muted">No matching workspace pages.</p>}
        </Drawer>
      )}
      {help && <WorkspaceGuidance onClose={() => setHelp(false)} />}
      {profileDrawerOpen && (
        <Drawer
          title="My profile"
          description="Update your display name, change your password, or review your active sessions."
          onClose={() => setProfileDrawerOpen(false)}
        >
          {profileError && <Alert tone="error">{profileError}</Alert>}
          {profileMessage && <Alert tone="success">{profileMessage}</Alert>}
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onUpdateProfile) return;
              setProfileError('');
              setProfileMessage('');
              setProfileBusy(true);
              try {
                await onUpdateProfile(profileName.trim());
                setProfileMessage('Display name updated.');
              } catch (err) {
                setProfileError(err instanceof Error ? err.message : 'Unable to update profile.');
              } finally {
                setProfileBusy(false);
              }
            }}
          >
            <Field label="Email address">
              <Input value={user.email ?? user.normalizedLogin ?? ''} disabled />
            </Field>
            <Field label="Role">
              <Input value={roleLabel} disabled />
            </Field>
            <Field label="Display name">
              <Input
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
                maxLength={120}
                disabled={profileBusy}
              />
            </Field>
            <Button type="submit" disabled={profileBusy || !profileName.trim()}>
              Save display name
            </Button>
          </form>

          {onChangePassword && (
            <form
              className="stack"
              style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border, #e2e8f0)' }}
              onSubmit={async (e) => {
                e.preventDefault();
                setProfileError('');
                setProfileMessage('');
                if (newPassword !== confirmPassword) {
                  setProfileError('New passwords must match.');
                  return;
                }
                setProfileBusy(true);
                try {
                  await onChangePassword(currentPassword, newPassword);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setProfileMessage('Password updated. Other active sessions were signed out.');
                } catch (err) {
                  setProfileError(err instanceof Error ? err.message : 'Unable to change password.');
                } finally {
                  setProfileBusy(false);
                }
              }}
            >
              <strong>Change password</strong>
              <Field label="Current password">
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  disabled={profileBusy}
                />
              </Field>
              <Field label="New password" hint="Use at least 12 characters.">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={12}
                  maxLength={128}
                  disabled={profileBusy}
                />
              </Field>
              <Field label="Confirm new password">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={12}
                  maxLength={128}
                  disabled={profileBusy}
                />
              </Field>
              <Button type="submit" variant="secondary" disabled={profileBusy}>
                Update password
              </Button>
            </form>
          )}

          {sessions && sessions.length > 0 && onRevokeSession && (
            <div
              className="stack"
              style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border, #e2e8f0)' }}
            >
              <strong>Active sessions</strong>
              {sessions
                .filter((s) => !s.revokedAt)
                .map((s) => (
                  <div
                    key={s.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <span>
                      <Badge tone={s.current ? 'green' : 'slate'}>
                        {s.current ? 'Current session' : 'Other session'}
                      </Badge>
                    </span>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={profileBusy}
                      onClick={() => void onRevokeSession(s.id, s.current)}
                    >
                      Revoke
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </Drawer>
      )}
      <LogoutConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} onConfirm={onSignOut} />
    </div>
  );
}

export function WorkspaceGuidance({ onClose }: { onClose: () => void }) {
  return (
    <Drawer title="Ndaru Rentals workspace" description="Manage assigned buildings and rental operations from the sidebar." onClose={onClose}>
      <p>Under Property, use Buildings to manage buildings and ownership, and Rooms to manage rental units and reservations. Use Tenants for tenant records and Leases for contracts and move-outs.</p>
      <p>Find invoices, cash records, deposits and expenses under Finances. Reports, notifications, users, audit history and settings are under Management according to your role.</p>
    </Drawer>
  );
}
