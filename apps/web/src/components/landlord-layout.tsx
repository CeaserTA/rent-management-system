'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity, BarChart3, Bell, Building2, Car, ChevronRight, ClipboardCheck, DoorOpen,
  FileText, FolderOpen, Home, Landmark, LifeBuoy, LogOut, Menu,
  Search, Settings, Users, Wallet, X,
} from 'lucide-react';
import type { AuthorizedContext, ConnectedUser } from '@/lib/foundation-client';
import { Drawer, Field, Input, LogoutConfirmDialog, Select } from './ui';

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
  { id: 'support', label: 'Support', icon: LifeBuoy, group: 'Management', keywords: 'more help tickets messages' },
  { id: 'team', label: 'Team & access', icon: Users, group: 'Management', keywords: 'more staff accountant assistant co-owner permissions ownership parties' },
  { id: 'audit', label: 'Activity & audit', icon: Activity, group: 'Management', keywords: 'more history log events' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Management', keywords: 'more profile plan sessions files' },
] as const;

export type LandlordSection = (typeof landlordNavigation)[number]['id'];

export const tenantsLeasesSections: readonly LandlordSection[] = ['tenants', 'leases'];
export const moneySections: readonly LandlordSection[] = ['invoices', 'payments', 'deposits', 'expenses'];

export function LandlordLayout({
  user,
  contexts,
  active,
  section,
  busy,
  onSelect,
  onNavigate,
  onSignOut,
  onPlatform,
  allowedSections,
  children,
}: {
  user: ConnectedUser;
  contexts: AuthorizedContext[];
  active: AuthorizedContext | null;
  section: LandlordSection;
  busy: boolean;
  onSelect: (context: AuthorizedContext) => Promise<void>;
  onNavigate: (section: LandlordSection) => void;
  onSignOut: () => Promise<void>;
  onPlatform?: () => void;
  allowedSections?: readonly LandlordSection[];
  children: ReactNode;
}) {
  const [mobile, setMobile] = useState(false);
  const [small, setSmall] = useState(false);
  const [search, setSearch] = useState(false);
  const [help, setHelp] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [query, setQuery] = useState('');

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
          <span className="account-monogram">{active?.accountName[0] ?? 'R'}</span>
          <Select
            aria-label="Authorized landlord account"
            disabled={busy}
            value={active?.contextId ?? ''}
            onChange={(event) => {
              const context = contexts.find((item) => item.contextId === event.target.value);
              if (context) void onSelect(context);
            }}
          >
            <option value="">Choose an account</option>
            {contexts.map((context) => (
              <option key={context.contextId} value={context.contextId}>
                {context.accountName} · {context.role}
              </option>
            ))}
          </Select>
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
          {onPlatform && (
            <button className="nav-item" onClick={onPlatform}>
              <Building2 size={18} />Platform administration
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <LifeBuoy size={20} />
            <div><strong>A little guidance?</strong><p>Explore your workspace.</p></div>
            <button aria-label="Workspace guidance" onClick={() => setHelp(true)}><ChevronRight size={17} /></button>
          </div>
          <button className="sidebar-profile" aria-label="Sign out" onClick={() => setConfirmSignOut(true)}>
            <span className="avatar">{initials}</span>
            <span><strong>{user.displayName}</strong><small>Landlord</small></span>
            <LogOut size={17} />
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
            <span className="avatar small">{initials}</span>
          </div>
        </header>
        <main id="landlord-content" className="main-content" key={active?.contextId ?? 'choose'}>
          {children}
        </main>
        <footer className="app-footer">
          <span>Rental workspace</span>
          <span>{active?.accountName ?? 'Your landlord account'} · Cash recording</span>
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
      <LogoutConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} onConfirm={onSignOut} />
    </div>
  );
}

export function WorkspaceGuidance({ onClose }: { onClose: () => void }) {
  return (
    <Drawer title="Your rental workspace" description="Manage your own portfolio from the sidebar." onClose={onClose}>
      <p>Under Property, use Buildings to add a building and manage ownership. Open Rooms to manage its rooms and reservations. Use Tenants for tenant details and Leases to create leases or complete a move-out.</p>
      <p>Find invoices, cash records, deposits and expenses under Finances. Reports, notifications, support, team access, audit history and settings are under Management.</p>
    </Drawer>
  );
}
