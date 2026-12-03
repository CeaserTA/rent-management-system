'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity, BarChart3, Bell, Building2, Car, ChevronRight, ClipboardCheck,
  DoorOpen, FileText, FolderOpen, Home, Landmark, LayoutDashboard,
  LifeBuoy, LogOut, Menu, Search, Settings, Users, Wallet, X,
} from 'lucide-react';
import type { AuthorizedContext, ConnectedUser } from '@/lib/foundation-client';
import { Drawer, Field, Input, LogoutConfirmDialog, Select } from './ui';

export const landlordNavigation = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'properties', label: 'Buildings', icon: Building2, group: 'WORKSPACE' },
  { id: 'parking', label: 'Parking', icon: Car, group: 'WORKSPACE' },
  { id: 'tenants', label: 'Tenants', icon: Users, group: 'WORKSPACE' },
  { id: 'leases', label: 'Leases', icon: FileText, group: 'WORKSPACE' },
  { id: 'invoices', label: 'Invoices', icon: FolderOpen, group: 'FINANCES' },
  { id: 'payments', label: 'Cash records', icon: Wallet, group: 'FINANCES' },
  { id: 'deposits', label: 'Deposits', icon: Landmark, group: 'FINANCES' },
  { id: 'expenses', label: 'Expenses', icon: BarChart3, group: 'FINANCES' },
  { id: 'approvals', label: 'Approvals', icon: ClipboardCheck, group: 'FINANCES' },
  { id: 'move-outs', label: 'Move-outs', icon: DoorOpen, group: 'MANAGEMENT' },
  { id: 'reports', label: 'Reports', icon: BarChart3, group: 'MANAGEMENT' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'MANAGEMENT' },
  { id: 'support', label: 'Support', icon: LifeBuoy, group: 'MANAGEMENT' },
  { id: 'team', label: 'Team & access', icon: Users, group: 'MANAGEMENT' },
  { id: 'audit', label: 'Activity & audit', icon: Activity, group: 'MANAGEMENT' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'MANAGEMENT' },
] as const;
export type LandlordSection = (typeof landlordNavigation)[number]['id'];

export function LandlordLayout({ user, contexts, active, section, busy, onSelect, onNavigate, onSignOut, onPlatform, allowedSections, children }: {
  user: ConnectedUser;
  contexts: AuthorizedContext[];
  active: AuthorizedContext | null;
  section: LandlordSection;
  busy: boolean;
  onSelect: (context: AuthorizedContext) => Promise<void>;
  onNavigate: (section: LandlordSection) => void;
  onSignOut: () => Promise<void>;
  onPlatform?: () => void;
  allowedSections?:readonly LandlordSection[];
  children: ReactNode;
}) {
  const [mobile, setMobile] = useState(false);
  const [small, setSmall] = useState(false);
  const [search, setSearch] = useState(false);
  const [help, setHelp] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [query, setQuery] = useState('');
  const navigation=landlordNavigation.filter(item=>!allowedSections||allowedSections.includes(item.id));
  const initials = user.displayName.split(' ').map((name) => name[0]).join('').slice(0, 2);
  useEffect(() => {
    const media = window.matchMedia('(max-width:760px)');
    const change = () => setSmall(media.matches);
    change();
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => { setMobile(false); setSearch(false); setQuery(''); }, [section, active?.contextId]);
  useEffect(() => {
    if (!mobile || !small) return;
    const previous = document.activeElement as HTMLElement | null;
    const nodes = () => Array.from(document.getElementById('landlord-navigation')?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select:not(:disabled)') ?? []);
    nodes()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMobile(false); event.preventDefault(); }
      if (event.key === 'Tab') {
        const list = nodes(), first = list[0], last = list.at(-1);
        if (event.shiftKey && document.activeElement === first) { last?.focus(); event.preventDefault(); }
        else if (!event.shiftKey && document.activeElement === last) { first?.focus(); event.preventDefault(); }
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => { document.removeEventListener('keydown', keyboard); previous?.focus(); };
  }, [mobile, small]);
  return (
    <div className="app-shell landlord-workspace">
      <a className="skip-link" href="#landlord-content">Skip to content</a>
      {mobile && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobile(false)} />}
      <aside id="landlord-navigation" className={'sidebar ' + (mobile ? 'open' : '')}
        aria-label="Main navigation" inert={small && !mobile} aria-hidden={small && !mobile ? true : undefined}>
        <Link href="/connected#overview" className="brand" onClick={() => onNavigate('overview')}>
          <BrandLogo />
        </Link>
        <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobile(false)}><X size={20} /></button>
        <div className="account-switch">
          <span className="account-monogram">{active?.accountName[0] ?? 'R'}</span>
          <Select aria-label="Authorized landlord account" disabled={busy} value={active?.contextId ?? ''}
            onChange={(event) => { const context = contexts.find((item) => item.contextId === event.target.value); if (context) void onSelect(context); }}>
            <option value="">Choose an account</option>
            {contexts.map((context) => <option key={context.contextId} value={context.contextId}>{context.accountName} · {context.role}</option>)}
          </Select>
        </div>
        <nav aria-label="Landlord workspace">
          {navigation.map((item, index) => <div key={item.id}>
            {item.group !== navigation[index - 1]?.group && <div className="nav-group">{item.group}</div>}
            <a href={'/connected#' + item.id} className={'nav-item ' + (item.id === section ? 'active' : '')}
              aria-current={item.id === section ? 'page' : undefined}
              onClick={(event) => { event.preventDefault(); onNavigate(item.id); }}><item.icon size={18} />{item.label}</a>
          </div>)}
          {onPlatform && <button className="nav-item" onClick={onPlatform}><Building2 size={18} />Platform administration</button>}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><LifeBuoy size={20} /><div><strong>A little guidance?</strong><p>Explore your workspace.</p></div><button aria-label="Workspace guidance" onClick={() => setHelp(true)}><ChevronRight size={17} /></button></div>
          <button className="sidebar-profile" aria-label="Sign out" onClick={() => setConfirmSignOut(true)}>
            <span className="avatar">{initials}</span><span><strong>{user.displayName}</strong><small>Landlord</small></span><LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell" inert={small && mobile}>
        <header className="topbar">
          <div className="breadcrumb">
            <button className="icon-button mobile-menu" aria-label="Open navigation" aria-controls="landlord-navigation" aria-expanded={mobile} onClick={() => setMobile(true)}><Menu size={22} /></button>
            <a href="/connected#overview" className="topbar-home" aria-label="Dashboard" onClick={(event) => { event.preventDefault(); onNavigate('overview'); }}><Home size={16} /></a>
            <ChevronRight size={14} /><span>{landlordNavigation.find((item) => item.id === section)?.label}</span>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="Search workspace" onClick={() => setSearch(true)}><Search size={20} /></button>
            <button className="icon-button" aria-label="View notifications" onClick={() => onNavigate('notifications')}><Bell size={20} /></button>
            <span className="topbar-divider" /><span className="avatar small">{initials}</span>
          </div>
        </header>
        <main id="landlord-content" className="main-content" key={active?.contextId ?? 'choose'}>{children}</main>
        <footer className="app-footer"><span>Rental workspace</span><span>{active?.accountName ?? 'Your landlord account'} · Cash recording</span></footer>
      </div>
      {search && <Drawer title="Search your workspace" description="Find a workspace page. Search its records after opening it." onClose={() => setSearch(false)}>
        <Field label="Find a workspace page"><Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
        {navigation.filter((item) => item.label.toLowerCase().includes(query.toLowerCase())).map((item) =>
          <a key={item.id} href={'/connected#' + item.id} className="list-item" onClick={(event) => { event.preventDefault(); onNavigate(item.id); setSearch(false); }}><item.icon size={18} />{item.label}</a>)}
      </Drawer>}
      {help && <Drawer title="Your rental workspace" description="Manage your own portfolio from the sidebar." onClose={() => setHelp(false)}>
        <p>Start with Buildings to add a building, its units and ownership. Add tenant details, then create and activate a lease. Invoices and cash records track rent; deposits are held separately.</p>
        <p>Use Team &amp; access for optional staff and ownership contacts. Settings contains your landlord profile, documents and session controls.</p>
      </Drawer>}
      <LogoutConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} onConfirm={onSignOut} />
    </div>
  );
}
