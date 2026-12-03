'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useState } from 'react';
import {
  Building2,
  ChevronRight,
  CreditCard,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PlatformBilling } from './platform-billing';
import { PlatformEnquiries } from './platform-enquiries';
import { PlatformAccountSettings, PlatformOverview, PlatformUsers } from './platform-admin-views';
import type { ConnectedUser } from '@/lib/foundation-client';
import { foundationClient } from '@/lib/foundation-client';
import { AccountAdministration } from './account-administration';
import { Alert, Badge, LogoutConfirmDialog } from './ui';
import { PlatformSupportInbox } from './support';

type PlatformTab = 'overview' | 'accounts' | 'billing' | 'enquiries' | 'support' | 'users' | 'account';

export function PlatformWorkspace({
  user,
  sessions,
  onSignOut,
  onRevoke,
  onPortfolio,
}: {
  user: ConnectedUser;
  sessions: Awaited<ReturnType<typeof foundationClient.sessions>>;
  onSignOut: () => Promise<void>;
  onRevoke: (id: string, current: boolean) => Promise<void>;
  onPortfolio?: () => void;
}) {
  const [tab, setTab] = useState<PlatformTab>('overview');
  const [displayName, setDisplayName] = useState(user.displayName);
  const [newEnquiries, setNewEnquiries] = useState<number>(0);
  const [error, setError] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useEffect(() => {
    let live = true;
    foundationClient
      .request<{ newCount: number }>('/platform/enquiries/summary')
      .then((r) => {
        if (live) setNewEnquiries(r.newCount);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const titleMap: Record<PlatformTab, string> = {
    overview: 'Overview',
    accounts: 'Landlord accounts',
    billing: 'Billing & pricing',
    enquiries: 'Enquiries',
    support: 'Support messages',
    users: 'System users',
    account: 'Account settings',
  };

  return (
    <div className="app-shell platform-workspace">
      <a href="#platform-content" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Platform navigation">
        <Link href="/connected" className="brand">
          <BrandLogo />
        </Link>
        <div className="account-switch">
          <ShieldCheck size={19} />
          <strong>Platform administration</strong>
        </div>
        <nav>
          <div className="nav-group">PLATFORM</div>
          <button
            className={'nav-item ' + (tab === 'overview' ? 'active' : '')}
            aria-current={tab === 'overview' ? 'page' : undefined}
            onClick={() => setTab('overview')}
          >
            <LayoutDashboard size={18} />
            Overview
          </button>
          <button
            className={'nav-item ' + (tab === 'accounts' ? 'active' : '')}
            aria-current={tab === 'accounts' ? 'page' : undefined}
            onClick={() => setTab('accounts')}
          >
            <Building2 size={18} />
            Landlord accounts
          </button>
          <button
            className={'nav-item ' + (tab === 'billing' ? 'active' : '')}
            aria-current={tab === 'billing' ? 'page' : undefined}
            onClick={() => setTab('billing')}
          >
            <CreditCard size={18} />
            Billing &amp; pricing
          </button>
          <button
            className={'nav-item ' + (tab === 'enquiries' ? 'active' : '')}
            aria-current={tab === 'enquiries' ? 'page' : undefined}
            onClick={() => setTab('enquiries')}
          >
            <Mail size={18} />
            Enquiries
            {newEnquiries > 0 && <Badge tone="red">{newEnquiries}</Badge>}
          </button>
          <button
            className={'nav-item ' + (tab === 'support' ? 'active' : '')}
            aria-current={tab === 'support' ? 'page' : undefined}
            onClick={() => setTab('support')}
          >
            <MessageSquare size={18} />
            Support messages
          </button>
          <button
            className={'nav-item ' + (tab === 'users' ? 'active' : '')}
            aria-current={tab === 'users' ? 'page' : undefined}
            onClick={() => setTab('users')}
          >
            <Users size={18} />
            System users
          </button>
          <button
            className={'nav-item ' + (tab === 'account' ? 'active' : '')}
            aria-current={tab === 'account' ? 'page' : undefined}
            onClick={() => setTab('account')}
          >
            <Settings size={18} />
            Account settings
          </button>
          {onPortfolio && (
            <button className="nav-item" onClick={onPortfolio}>
              <Home size={18} />
              Authorized portfolios
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <button className="sidebar-profile" aria-label="Sign out" onClick={() => setConfirmSignOut(true)}>
            <span className="avatar">{initials}</span>
            <span>
              <strong title={displayName}>{displayName}</strong>
              <small title="Platform Administrator">Platform admin</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <Home size={16} />
            <ChevronRight size={14} />
            <span>{titleMap[tab]}</span>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              onClick={() => setTab('account')}
              title="Manage your platform admin account"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'transparent',
                border: '1px solid #dce4e8',
                borderRadius: 999,
                padding: '4px 12px 4px 4px',
                fontSize: 13,
                fontWeight: 600,
                color: '#102d36',
              }}
            >
              <span className="avatar small">{initials}</span>
              <span>{displayName}</span>
            </button>
          </div>
        </header>
        <main id="platform-content" className="main-content">
          {error && <Alert tone="error">{error}</Alert>}
          {tab === 'overview' && <PlatformOverview onNavigate={(target) => setTab(target)} />}
          <div hidden={tab !== 'accounts'}>
            <AccountAdministration
              platformDashboard
              platformPermissions={['accounts.provision']}
              resources={[]}
              onProfileChanged={() => {}}
            />
          </div>
          {tab === 'billing' && <PlatformBilling />}
          {tab === 'enquiries' && <PlatformEnquiries currentUserId={user.id} onNewCountChange={setNewEnquiries} />}
          {tab === 'support' && <PlatformSupportInbox />}
          {tab === 'users' && <PlatformUsers />}
          {tab === 'account' && (
            <PlatformAccountSettings
              user={{ ...user, displayName }}
              sessions={sessions}
              onRevoke={onRevoke}
              onUserUpdated={setDisplayName}
            />
          )}
        </main>
        <footer className="app-footer">
          <span>Rental workspace</span>
          <span>Platform administration</span>
        </footer>
      </div>
      <LogoutConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        onConfirm={() => onSignOut().catch((e) => setError(e.message))}
      />
    </div>
  );
}
