'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { foundationClient } from '@/lib/foundation-client';
import loginIllustration from '../../../../img/Computer login-pana.png';
import { BrandLogo } from './brand-logo';
import { ConnectedWorkspace } from './connected';
import { ConnectedInvitation } from './connected-invitation';
import { Alert, Field, Form, Input, SideAlert } from './ui';

export function Application() {
  const path = usePathname();
  const router = useRouter();
  const authRoute = ['/login', '/forgot-password', '/reset-password'].includes(path);

  useEffect(() => {
    if (!authRoute && path !== '/connected' && path !== '/invitation') {
      router.replace('/login');
    }
  }, [authRoute, path, router]);

  if (path === '/connected') return <ConnectedWorkspace />;
  if (path === '/invitation') return <ConnectedInvitation />;
  return authRoute ? <Auth /> : null;
}

function Auth() {
  const path = usePathname(), router = useRouter();
  const [feedback, setFeedback] = useState(''),
    [expired, setExpired] = useState(false),
    [accessRequired, setAccessRequired] = useState(false);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setExpired(query.has('expired'));
    setAccessRequired(query.get('access') === 'required');
    setFeedback('');
  }, [path]);
  const reset = path === '/forgot-password',
    complete = path === '/reset-password';
  return (
    <main className="auth-layout">
      <section className="auth-story" aria-label="Ndaru Rentals">
        <Link className="brand" href="/login">
          <BrandLogo />
        </Link>
        <div className="auth-illustration">
          <Image
            src={loginIllustration}
            alt="Ndaru Rentals property management sign-in"
            className="auth-illustration-image"
            sizes="(max-width: 760px) 1px, 50vw"
            preload
          />
        </div>
      </section>
      <section className="auth-form-panel" aria-label={reset || complete ? 'Password recovery' : 'Sign in'}>
        <div className="auth-form-inner">
          <div className="auth-mobile-brand"><BrandLogo /></div>
          {reset || complete ? (
            <>
              <Link className="back-link" href="/login"><ArrowLeft size={15} />Back to sign in</Link>
              <h1 className="auth-heading">{reset ? 'Reset your password' : 'Choose a new password'}</h1>
              <p className="muted">{reset ? 'Enter the email linked to your Ndaru Rentals account.' : 'Create a strong password for your account.'}</p>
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
                  <Field label="Email address"><Input name="email" type="email" autoComplete="email" required placeholder="you@ndarurentals.example" /></Field>
                ) : (
                  <>
                    <Field label="New password"><Input name="password" type="password" autoComplete="new-password" minLength={12} required /></Field>
                    <Field label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" minLength={12} required /></Field>
                  </>
                )}
              </Form>
            </>
          ) : (
            <>
              <h1 className="auth-heading">Sign in to Ndaru Rentals</h1>
              <p className="muted">Private property management workspace for Ndaru Rentals.</p>
              {expired && <Alert>Your session has ended. Sign in to continue.</Alert>}
              {accessRequired && <Alert>Use an account with access to Ndaru Rentals.</Alert>}
              <Form
                onCancel={() => router.push('/login')}
                submit="Sign in"
                onSubmit={async (f) => {
                  const signIn = await foundationClient.signIn(String(f.get('email')), String(f.get('password')));
                  const invitation = new URLSearchParams(window.location.hash.slice(1)).get('invitation');
                  if (!invitation && !signIn.contexts.length) {
                    await foundationClient.signOut().catch(() => {});
                    throw new Error('Use an account with access to Ndaru Rentals.');
                  }
                  router.push(invitation ? '/invitation#token=' + encodeURIComponent(invitation) : '/connected');
                }}
              >
                <Field label="Email address"><Input name="email" type="email" autoComplete="username" required placeholder="you@ndarurentals.example" /></Field>
                <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
                <Link className="text-link forgot-link" href="/forgot-password">Forgot password?</Link>
              </Form>
              <p className="muted">Need an account? Ask a Ndaru Rentals Super Admin to send you an invitation.</p>
            </>
          )}
          {feedback && <SideAlert onClose={() => setFeedback('')}>{feedback}</SideAlert>}
        </div>
      </section>
    </main>
  );
}
