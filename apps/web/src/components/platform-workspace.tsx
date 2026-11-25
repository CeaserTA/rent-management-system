'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useState } from 'react';
import { Building2, ChevronRight, Home, LogOut, ShieldCheck } from 'lucide-react';
import type { ConnectedUser } from '@/lib/foundation-client';
import { foundationClient } from '@/lib/foundation-client';
import { AccountAdministration } from './account-administration';
import { Alert, Badge, Button, Card, DataTable, LogoutConfirmDialog, PageHeading } from './ui';

export function PlatformWorkspace({ user, sessions, onSignOut, onRevoke, onPortfolio }: {
  user: ConnectedUser;
  sessions: Awaited<ReturnType<typeof foundationClient.sessions>>;
  onSignOut: () => Promise<void>;
  onRevoke: (id: string, current: boolean) => Promise<void>;
  onPortfolio?: () => void;
}) {
  const [tab, setTab] = useState<'accounts' | 'sessions'>('accounts');
  const [error, setError] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const initials = user.displayName.split(' ').map((part) => part[0]).join('').slice(0, 2);
  const title = tab === 'accounts' ? 'Landlord accounts' : 'Your sessions';
  return (
    <div className="app-shell platform-workspace">
      <a href="#platform-content" className="skip-link">Skip to content</a>
      <aside className="sidebar" aria-label="Platform navigation">
        <Link href="/connected" className="brand"><BrandLogo /></Link>
        <div className="account-switch"><ShieldCheck size={19} /><strong>Platform administration</strong></div>
        <nav>
          <div className="nav-group">PLATFORM</div>
          <button className={'nav-item ' + (tab === 'accounts' ? 'active' : '')} aria-current={tab === 'accounts' ? 'page' : undefined} onClick={() => setTab('accounts')}><Building2 size={18} />Landlord accounts</button>
          <button className={'nav-item ' + (tab === 'sessions' ? 'active' : '')} aria-current={tab === 'sessions' ? 'page' : undefined} onClick={() => setTab('sessions')}><ShieldCheck size={18} />Your sessions</button>
          {onPortfolio && <button className="nav-item" onClick={onPortfolio}><Home size={18} />Authorized portfolios</button>}
        </nav>
        <div className="sidebar-bottom">
          <button className="sidebar-profile" aria-label="Sign out" onClick={() => setConfirmSignOut(true)}>
            <span className="avatar">{initials}</span><span><strong>{user.displayName}</strong><small>Platform admin</small></span><LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb"><Home size={16} /><ChevronRight size={14} /><span>{title}</span></div>
          <div className="topbar-actions"><Badge tone="green">Connected account</Badge><span className="avatar small">{initials}</span></div>
        </header>
        <main id="platform-content" className="main-content">
          {error && <Alert tone="error">{error}</Alert>}
          <div hidden={tab !== 'accounts'}>
            <AccountAdministration platformDashboard platformPermissions={['accounts.provision']} resources={[]} onProfileChanged={() => {}} />
          </div>
          {tab === 'sessions' && <>
            <PageHeading eyebrow="YOUR SECURE ACCOUNT" title="Your sessions" description="Review and revoke your signed-in sessions." />
            <Card><DataTable search={false} rows={sessions} columns={[
              { label: 'Session', render: (s) => <span><strong>{s.current ? 'Current session' : 'Other session'}</strong><small>{new Date(s.createdAt).toLocaleString()}</small></span> },
              { label: 'Status', render: (s) => <Badge>{s.revokedAt ? 'Revoked' : 'Active'}</Badge> },
              { label: 'Action', render: (s) => s.revokedAt ? 'Recorded' : <Button variant="ghost" onClick={async () => {
                try { await onRevoke(s.id, s.current); } catch (e) { setError((e as Error).message); }
              }}>Revoke</Button> },
            ]} /></Card>
          </>}
        </main>
        <footer className="app-footer"><span>Rental workspace</span><span>Platform administration</span></footer>
      </div>
      <LogoutConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        onConfirm={() => onSignOut().catch((e) => setError(e.message))}
      />
    </div>
  );
}
