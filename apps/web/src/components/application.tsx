'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import Image from 'next/image';
import loginIllustration from '../../../../img/Computer login-pana.png';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  DoorOpen,
  FileText,
  FolderOpen,
  Home,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from './store';
import { ConnectedWorkspace } from './connected';
import { ConnectedInvitation } from './connected-invitation';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, Drawer, Empty, Field, Form, Input, LogoutConfirmDialog, Select, SideAlert } from './ui';
import { canVisit } from '@/lib/domain';
import type { Role, Section } from '@/lib/types';
import { Dashboard, Leases, Properties, Tenants } from './portfolio';
import { Approvals, Deposits, Expenses, Invoices, MoveOuts, Payments } from './finance';
import {
  Accounts,
  AuditLog,
  Notifications,
  Reports,
  Settings,
  Team,
  TenantProfile,
} from './operations';
const nav: { section: Section; label: string; icon: typeof Home; group: string }[] = [
  { section: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'WORKSPACE' },
  { section: 'properties', label: 'Buildings', icon: Building2, group: 'WORKSPACE' },
  { section: 'tenants', label: 'Tenants', icon: Users, group: 'WORKSPACE' },
  { section: 'leases', label: 'Leases', icon: FileText, group: 'WORKSPACE' },
  { section: 'invoices', label: 'Invoices', icon: FolderOpen, group: 'FINANCES' },
  { section: 'payments', label: 'Cash records', icon: Wallet, group: 'FINANCES' },
  { section: 'deposits', label: 'Deposits', icon: Landmark, group: 'FINANCES' },
  { section: 'expenses', label: 'Expenses', icon: BarChart3, group: 'FINANCES' },
  { section: 'approvals', label: 'Approvals', icon: ClipboardCheck, group: 'FINANCES' },
  { section: 'move-outs', label: 'Move-outs', icon: DoorOpen, group: 'MANAGEMENT' },
  { section: 'reports', label: 'Reports', icon: BarChart3, group: 'MANAGEMENT' },
  { section: 'notifications', label: 'Notifications', icon: Bell, group: 'MANAGEMENT' },
  { section: 'team', label: 'Team & access', icon: Users, group: 'MANAGEMENT' },
  { section: 'audit', label: 'Activity & audit', icon: Activity, group: 'MANAGEMENT' },
  { section: 'settings', label: 'Settings', icon: SettingsIcon, group: 'MANAGEMENT' },
  { section: 'profile', label: 'My profile', icon: UserRound, group: 'MY ACCOUNT' },
  { section: 'accounts', label: 'Landlord accounts', icon: Building2, group: 'PLATFORM' },
];
export function Application() {
  const {
    session,
    all,
    state,
    ready,
    error,
    toast,
    logout,
    switchAccount,
    login,
    reset,
    retry,
    notify,
  } = useStore();
  const path = usePathname(),
    router = useRouter();
  const [mobileViewport, setMobileViewport] = useState(false);
  const [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false),
    [help, setHelp] = useState(false),
    [confirmSignOut, setConfirmSignOut] = useState(false),
    [offline, setOffline] = useState(false),
    [query, setQuery] = useState('');
  useEffect(() => {
    const media = window.matchMedia('(max-width:760px)');
    const update = () => setMobileViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!mobile || !mobileViewport) return;
    const previous = document.activeElement as HTMLElement | null;
    const aside = document.getElementById('main-navigation');
    const nodes = () =>
      Array.from(
        aside?.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),select:not(:disabled)',
        ) ?? [],
      );
    nodes()[0]?.focus();
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobile(false);
        e.preventDefault();
      }
      if (e.key === 'Tab') {
        const list = nodes(),
          first = list[0],
          last = list.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          last?.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === last) {
          first?.focus();
          e.preventDefault();
        }
      }
    }
    document.addEventListener('keydown', keyboard);
    return () => {
      document.removeEventListener('keydown', keyboard);
      previous?.focus();
    };
  }, [mobile, mobileViewport]);
  const section = (path.split('/')[1] || 'dashboard') as Section,
    detail = path.split('/')[2];
  useEffect(() => {
    setMobile(false);
    setSearch(false);
    setQuery('');
  }, [path, session?.accountId, session?.role]);
  useEffect(() => {
    const off = () => setOffline(true),
      on = () => setOffline(false);
    window.addEventListener('rental:offline', off);
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.removeEventListener('rental:offline', off);
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, []);
  useEffect(() => {
    if (path === '/') router.replace('/login');
  }, [path, router]);
  if (path === '/connected') return <ConnectedWorkspace />;
  if (path === '/invitation') return <ConnectedInvitation />;
  if (['/login', '/signup', '/forgot-password', '/reset-password', '/invitation'].includes(path))
    return <Auth />;
  if (!ready)
    return (
      <main className="loading-screen">
        <div className="brand">
          <BrandLogo />
        </div>
        <LoaderCircle className="spin" />
        <p>Opening your rental workspace…</p>
      </main>
    );
  if (error)
    return (
      <main className="standalone">
        <h1>Preview data unavailable</h1>
        <Alert tone="error">{error}</Alert>
        <div className="inline-actions">
          <Button onClick={retry}>Try again</Button>
          <Button variant="secondary" onClick={reset}>
            Restore sample data
          </Button>
        </div>
      </main>
    );
  if (!session || ['login', 'forgot-password', 'reset-password', 'invitation'].includes(section))
    return <Auth />;
  const visibleNav = nav.filter((n) => canVisit(session.role, n.section));
  const account = all.accounts.find((a) => a.id === session.accountId);
  const suspended = account?.status === 'Suspended' && session.role !== 'Platform admin';
  function home() {
    router.push(session!.role === 'Platform admin' ? '/accounts' : '/dashboard');
  }
  function persona(role: Role) {
    const tenantId = all.tenants.find((t) => t.accountId === session!.accountId)?.id;
    login({
      accountId: session!.accountId,
      role,
      tenantId: role === 'Tenant' ? tenantId : undefined,
    });
    router.push(role === 'Platform admin' ? '/accounts' : '/dashboard');
  }
  const roles: Role[] = [
    'Landlord',
    ...(['Accountant', 'Assistant', 'Co-owner'] as Role[]).filter((r) =>
      all.members.some(
        (m) => m.accountId === session.accountId && m.role === r && m.status === 'Active',
      ),
    ),
    ...(all.tenants.some((t) => t.accountId === session.accountId) ? ['Tenant' as const] : []),
    'Platform admin',
  ];
  let content: React.ReactNode;
  if (suspended)
    content = (
      <Empty
        title="This landlord account is suspended"
        description="Contact the platform administrator before continuing."
      />
    );
  else if (!canVisit(session.role, section))
    content = (
      <Empty
        title="This page is unavailable for your role"
        description="Return to your workspace or select another preview role."
        action={<Button onClick={home}>Back to overview</Button>}
      />
    );
  else
    switch (section) {
      case 'dashboard':
        content = <Dashboard />;
        break;
      case 'properties':
        content = <Properties detail={detail} />;
        break;
      case 'tenants':
        content = <Tenants detail={detail} />;
        break;
      case 'leases':
        content = <Leases detail={detail} />;
        break;
      case 'invoices':
        content = <Invoices detail={detail} />;
        break;
      case 'payments':
        content = <Payments detail={detail} />;
        break;
      case 'deposits':
        content = <Deposits />;
        break;
      case 'move-outs':
        content = <MoveOuts />;
        break;
      case 'expenses':
        content = <Expenses />;
        break;
      case 'approvals':
        content = <Approvals />;
        break;
      case 'reports':
        content = <Reports />;
        break;
      case 'notifications':
        content = <Notifications />;
        break;
      case 'team':
        content = <Team />;
        break;
      case 'settings':
        content = <Settings />;
        break;
      case 'audit':
        content = <AuditLog />;
        break;
      case 'accounts':
        content = <Accounts />;
        break;
      case 'profile':
        content = <TenantProfile />;
        break;
      default:
        content = <Empty title="Page not found" />;
    }
  const found = [
    ...state.properties.map((x) => ({
      name: x.name,
      type: 'Building',
      path: '/properties/' + x.id,
    })),
    ...state.tenants.map((x) => ({ name: x.name, type: 'Tenant', path: '/tenants/' + x.id })),
    ...state.leases.map((x) => ({ name: x.id, type: 'Lease', path: '/leases/' + x.id })),
    ...state.invoices.map((x) => ({ name: x.id, type: 'Invoice', path: '/invoices/' + x.id })),
    ...state.payments.map((x) => ({ name: x.id, type: 'Receipt', path: '/payments/' + x.id })),
  ]
    .filter(
      (x) =>
        canVisit(session.role, x.path.split('/')[1]) &&
        x.name.toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, 12);
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {mobile && (
        <button
          className="sidebar-backdrop"
          onClick={() => setMobile(false)}
          aria-label="Close navigation"
        />
      )}
      <aside
        id="main-navigation"
        className={'sidebar ' + (mobile ? 'open' : '')}
        aria-label="Main navigation"
        inert={mobileViewport && !mobile}
        aria-hidden={mobileViewport && !mobile ? true : undefined}
      >
        <Link
          className="brand"
          href={session.role === 'Platform admin' ? '/accounts' : '/dashboard'}
        >
          <BrandLogo />
        </Link>
        <button
          className="icon-button sidebar-close"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        >
          <X size={20} />
        </button>
        <div className="account-switch">
          <span className="account-monogram">{account?.name.slice(0, 1)}</span>
          <Select
            aria-label="Landlord account"
            value={session.accountId}
            onChange={(e) => {
              switchAccount(e.target.value);
              home();
            }}
          >
            {all.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <nav>
          {visibleNav.map((item, i) => {
            const group = i === 0 || visibleNav[i - 1].group !== item.group;
            const Icon = item.icon;
            return (
              <div key={item.section}>
                {group && <div className="nav-group">{item.group}</div>}
                <Link
                  href={'/' + item.section}
                  className={'nav-item ' + (section === item.section ? 'active' : '')}
                  aria-current={section === item.section ? 'page' : undefined}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                  {item.section === 'approvals' &&
                    state.expenses.filter((e) => e.status === 'Pending').length +
                      state.requests.filter((r) => r.status === 'Pending').length >
                      0 && (
                      <span className="nav-count">
                        {state.expenses.filter((e) => e.status === 'Pending').length +
                          state.requests.filter((r) => r.status === 'Pending').length}
                      </span>
                    )}
                </Link>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <LifeBuoy size={20} />
            <div>
              <strong>A little guidance?</strong>
              <p>Explore your workspace.</p>
            </div>
            <button onClick={() => setHelp(true)} aria-label="Open workspace guide">
              <ChevronRight size={17} />
            </button>
          </div>
          <button
            className="sidebar-profile"
            onClick={() => setConfirmSignOut(true)}
          >
            <span className="avatar">
              {session.role === 'Tenant'
                ? 'GA'
                : account?.principal
                    .split(' ')
                    .map((x) => x[0])
                    .join('')}
            </span>
            <span>
              <strong>
                {session.role === 'Tenant' ? state.tenants[0]?.name : account?.principal}
              </strong>
              <small>{session.role}</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell" inert={mobileViewport && mobile}>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
              aria-expanded={mobile}
              aria-controls="main-navigation"
            >
              <Menu size={22} />
            </button>
            <span className="topbar-home">
              <Home size={16} />
            </span>
            <ChevronRight size={14} />
            <span>{nav.find((x) => x.section === section)?.label ?? 'Workspace'}</span>
            {detail && (
              <>
                <ChevronRight size={14} />
                <span>{detail}</span>
              </>
            )}
          </div>
          <div className="topbar-actions">
            <button
              className="icon-button"
              onClick={() => setSearch(true)}
              aria-label="Search workspace"
            >
              <Search size={20} />
            </button>
            {canVisit(session.role, 'notifications') && (
              <Link
                className="icon-button notification-bell"
                href="/notifications"
                aria-label="View notifications"
              >
                <Bell size={20} />
                {state.notices.length > 0 && <i />}
              </Link>
            )}
            <span className="topbar-divider" />
            <span className="avatar small">
              {session.role === 'Tenant'
                ? 'GA'
                : account?.principal
                    .split(' ')
                    .map((x) => x[0])
                    .join('')}
            </span>
          </div>
        </header>
        <div className="preview-banner">
          <span>
            <i />
            Frontend preview{' '}
            <span className="banner-extra">
              · Fictional data saved in this browser. Backend not connected.
            </span>
          </span>
          <label>
            <span className="role-label">Preview as</span>
            <Select
              aria-label="Preview role"
              value={session.role}
              onChange={(e) => persona(e.target.value as Role)}
            >
              {roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </label>
        </div>
        {offline && (
          <div className="network-banner" role="alert">
            <span>
              Network-error preview: remote services are unavailable. Your local sample records
              remain available.
            </span>
            <Button variant="secondary" onClick={() => setOffline(false)}>
              Retry connection
            </Button>
          </div>
        )}
        <main
          id="main-content"
          key={session.accountId + session.role + section + detail}
          className="main-content"
        >
          {content}
        </main>
        <footer className="app-footer">
          <span>Rental workspace</span>
          <span>Local frontend preview · cash recording only</span>
        </footer>
      </div>
      {toast && <SideAlert onClose={() => notify('')}>{toast}</SideAlert>}
      <LogoutConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        onConfirm={() => {
          logout();
          router.push('/login');
        }}
      />
      {search && (
        <Drawer
          title="Search your workspace"
          description="Results are limited to the current account and preview role."
          onClose={() => setSearch(false)}
        >
          <Field label="Find a building, tenant or record">
            <Input
              autoFocus
              placeholder="Start typing…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          {found.map((x) => (
            <Link key={x.path} href={x.path} className="list-item">
              <Search size={17} />
              <div>
                <strong>{x.name}</strong>
                <p>{x.type}</p>
              </div>
              <ChevronRight size={16} />
            </Link>
          ))}
          {!found.length && <Empty title="No matching records" />}
        </Drawer>
      )}
      {help && (
        <Drawer title="Your rental workspace" onClose={() => setHelp(false)}>
          <p>
            Use Buildings to add rooms and ownership, Tenants to record contacts, TIN and NIN,
            and Leases to set rental terms.
          </p>
          <p>
            Cash records show receipts and allocations. Security deposits have a separate ledger.
            Staff expenses and corrections appear in Approvals for the landlord.
          </p>
          <Alert>
            Use the account and role selectors to review the frontend. They are preview tools; real
            authorization and integrations will be built later.
          </Alert>
          <Button onClick={() => setHelp(false)}>Got it</Button>
        </Drawer>
      )}
    </div>
  );
}
function Auth() {
  const path = usePathname(), router = useRouter();
  const signupRequest=useRef({input:'',key:''});
  const [signupCatalog,setSignupCatalog]=useState<{trialDays:number;plans:{id:string;name:string;unitLimit:number|null;monthly:number|null;annually:number|null;currency?:string;isContactOnly?:boolean}[]}|null>(null),[selectedPlan,setSelectedPlan]=useState(''),[selectedInterval,setSelectedInterval]=useState<'monthly'|'yearly'>('monthly'),[trialError,setTrialError]=useState('');
  useEffect(()=>{if(path!=='/signup')return;let current=true;setTrialError('');const params=new URLSearchParams(window.location.search);const requested=params.get('plan');const reqInterval=params.get('interval');if(reqInterval==='yearly'||reqInterval==='monthly')setSelectedInterval(reqInterval);foundationClient.request<{trialDays?:number;plans:{id:string;name:string;unitLimit?:number|null;monthly?:number|null;annually?:number|null;currency?:string;isContactOnly?:boolean;trialDays?:number;trialMonths?:number}[]}>('/public/billing',{credentials:'omit'}).then(data=>{const selfServe=(data.plans??[]).filter(plan=>!plan.isContactOnly);if(!selfServe.length)throw Error();const chosen=selfServe.find(plan=>plan.id===requested)??selfServe[0];if(current){setSignupCatalog({trialDays:data.trialDays??chosen.trialDays??14,plans:selfServe.map(p=>({id:p.id,name:p.name,unitLimit:p.unitLimit??null,monthly:p.monthly??null,annually:p.annually??null,currency:p.currency}))});setSelectedPlan(chosen.id);}}).catch(()=>{if(current)setTrialError('Trial settings could not be loaded. Refresh the page to try again.');});return()=>{current=false;};},[path]);
  const [feedback, setFeedback] = useState(''),
    [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(new URLSearchParams(window.location.search).has('expired'));
    setFeedback('');
  }, [path]);
  const registering=path==='/signup';
  const reset = path === '/forgot-password',
    complete = path === '/reset-password';
  return (
    <main className="auth-layout">
      <section className="auth-story" aria-label="Rental">
        <Link className="brand" href="/login">
          <BrandLogo />
        </Link>
        <div className="auth-illustration">
          <Image
            src={loginIllustration}
            alt="A person using a laptop beside a sign-in screen"
            className="auth-illustration-image"
            sizes="(max-width: 760px) 1px, 50vw"
            preload
          />
        </div>
      </section>
      <section className="auth-form-panel" aria-label={registering ? 'Create landlord account' : reset || complete ? 'Password recovery' : 'Sign in'}>
        <div className="auth-form-inner">
          <div className="auth-mobile-brand"><BrandLogo /></div>
          {reset || complete ? (
            <>
              <Link className="back-link" href="/login"><ArrowLeft size={15} />Back to sign in</Link>
              <h1 className="auth-heading">{reset ? 'Reset your password' : 'Choose a new password'}</h1>
              <p className="muted">{reset ? 'Enter the email linked to your account.' : 'Create a strong password for your account.'}</p>
              <Form
                onCancel={() => router.push('/login')}
                submit={reset ? 'Request reset link' : 'Save new password'}
                onSubmit={async (f) => {
                  if (complete && f.get('password') !== f.get('confirm')) throw new Error('Passwords must match.');
                  if (reset) {
                    const result = await foundationClient.recover(String(f.get('email')));
                    setFeedback(result.message);
                  } else {
                    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
                    const result = await foundationClient.reset(token, String(f.get('password')));
                    window.history.replaceState(null, '', '/reset-password');
                    setFeedback(result.message);
                  }
                }}
              >
                {reset ? (
                  <Field label="Email address"><Input name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></Field>
                ) : (
                  <>
                    <Field label="New password"><Input name="password" type="password" autoComplete="new-password" minLength={12} required /></Field>
                    <Field label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" minLength={12} required /></Field>
                  </>
                )}
              </Form>
            </>
          ) : registering ? (
            <>
              <h1 className="auth-heading">Start your free trial</h1>
              <p className="muted">{signupCatalog?`Try your chosen plan free for ${signupCatalog.trialDays} days. Every plan includes all features; no payment is collected automatically.`:trialError?'Current trial settings are unavailable.':'Loading current trial settings…'}</p>
              {trialError&&<Alert tone="error">{trialError}</Alert>}
              {signupCatalog&&<Form onCancel={()=>router.push('/login')} submit="Start free trial" onSubmit={async f=>{
                const input={name:String(f.get('name')),email:String(f.get('email')),phone:String(f.get('phone')),password:String(f.get('password')),planId:selectedPlan||signupCatalog.plans[0]?.id,billingInterval:selectedInterval};
                const signature=JSON.stringify(input);
                if(signupRequest.current.input!==signature)signupRequest.current={input:signature,key:crypto.randomUUID()};
                await foundationClient.signup(input,signupRequest.current.key);
                signupRequest.current={input:'',key:''};router.push('/connected');
              }}>
                <Field label="Plan">
                  <Select name="planId" value={selectedPlan} onChange={e=>setSelectedPlan(e.target.value)}>
                    {signupCatalog.plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name}{plan.unitLimit!==null?` — Up to ${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`:' — Unlimited rooms'}</option>)}
                  </Select>
                </Field>
                <Field label="Billing preference" hint="Used after your free trial when an administrator activates your plan.">
                  <Select name="billingInterval" value={selectedInterval} onChange={e=>setSelectedInterval(e.target.value as 'monthly'|'yearly')}>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly (2 months free)</option>
                  </Select>
                </Field>
                <Field label="Full name"><Input name="name" autoComplete="name" required maxLength={200} /></Field>
                <Field label="Email address"><Input name="email" type="email" autoComplete="email" required maxLength={254} /></Field>
                <Field label="Phone number" hint="Include your country code, for example +256."><Input name="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={40} pattern={String.raw`\+?[0-9\s\(\)\-]+`} /></Field>
                <Field label="Password" hint="Use at least 12 characters."><Input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
              </Form>}
              <p className="muted">Already have an account? <Link className="text-link" href="/login">Sign in</Link></p>
            </>
          ) : (
            <>
              <h1 className="auth-heading">Sign in</h1>
              {expired && <Alert>Your session has ended. Sign in to continue.</Alert>}
              <Form
                onCancel={() => router.push('/login')}
                submit="Sign in"
                onSubmit={async (f) => {
                  await foundationClient.signIn(String(f.get('email')), String(f.get('password')));
                  const invitation = new URLSearchParams(window.location.hash.slice(1)).get('invitation');
                  router.push(invitation ? '/invitation#token=' + encodeURIComponent(invitation) : '/connected');
                }}
              >
                <Field label="Email address"><Input name="email" type="email" autoComplete="username" required placeholder="you@example.com" /></Field>
                <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
                <Link className="text-link forgot-link" href="/forgot-password">Forgot password?</Link>
              </Form>
              <p className="muted">New to the platform? <Link className="text-link" href="/signup">Get started free</Link></p>
            </>
          )}
          {feedback && <SideAlert onClose={() => setFeedback('')}>{feedback}</SideAlert>}
          <a className="back-link" href={process.env.NEXT_PUBLIC_LANDING_URL??'http://127.0.0.1:3001'}>Back to the website</a>
        </div>
      </section>
    </main>
  );
}
