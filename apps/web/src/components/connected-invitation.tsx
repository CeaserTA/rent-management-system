'use client';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';
import { useEffect, useState } from 'react';
import { accountsClient } from '@/lib/accounts-client';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Button, Card, Field, Form, Input, PageHeading, SideAlert } from './ui';
export function ConnectedInvitation() {
  const [linkVersion, setLinkVersion] = useState(0);
  const [token, setToken] = useState(''),
    [details, setDetails] = useState<Awaited<ReturnType<typeof accountsClient.inspect>> | null>(
      null,
    ),
    [signedIn, setSignedIn] = useState(''),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const changed = () => setLinkVersion((version) => version + 1);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    let current = true;
    setDetails(null);
    setError('');
    setMessage('');
    setSignedIn('');
    setLoading(true);
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    setToken(value);
    (async () => {
      try {
        if (!value) throw new Error('This invitation link is missing its token.');
        const d = await accountsClient.inspect(value);
        if (current) setDetails(d);
        try {
          const me = await foundationClient.me();
          if (current) setSignedIn(me.user.normalizedLogin ?? me.user.displayName);
        } catch {}
      } catch (e) {
        if (current) setError((e as Error).message);
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [linkVersion]);
  async function accept(password?: string) {
    const result = await accountsClient.accept(token, password);
    setMessage(result.message);
    setDetails(null);
    window.history.replaceState(null, '', '/invitation');
  }
  return (
    <main className="standalone invitation-workspace">
      <Link href="/login" className="brand invitation-brand"><BrandLogo /></Link>
      <PageHeading
        eyebrow="YOUR ACCOUNT INVITATION"
        title={
          details?.role === 'tenant' ? 'Join your tenant portal' : 'Join your landlord account'
        }
        description="Review the account and access offered to you."
      />
      {loading && <p>Checking your invitation…</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {message && (
        <>
          <SideAlert>{message}</SideAlert>
          <Link className="button primary" href="/login">
            Sign in to your account
          </Link>
        </>
      )}
      {details && (
        <Card
          title={details.accountName}
          subtitle={'Invited as ' + details.role + ' · ' + details.recipientHint}
        >
          {details.requiresSignIn ? (
            <>
              {signedIn ? (
                <>
                  <p>Signed in as {signedIn}.</p>
                  <Form
                    submit="Accept invitation"
                    onCancel={() => window.location.assign('/login#invitation=' + token)}
                    onSubmit={() => accept()}
                  >
                    <p>Accept this invitation with the identity it was addressed to.</p>
                  </Form>
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await foundationClient.signOut();
                        setSignedIn('');
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    Use a different account
                  </Button>
                </>
              ) : (
                <>
                  <p>
                    Sign in with your existing account to accept. Your current password will be
                    kept.
                  </p>
                  <Link className="button primary" href={'/login#invitation=' + token}>
                    Sign in to accept
                  </Link>
                </>
              )}
            </>
          ) : (
            <Form
              submit="Accept invitation"
              onCancel={() => window.location.assign('/login')}
              onSubmit={async (f) => {
                if (f.get('password') !== f.get('confirm'))
                  throw new Error('Passwords must match.');
                await accept(String(f.get('password')));
              }}
            >
              <Field label="New account password">
                <Input
                  type="password"
                  name="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm account password">
                <Input
                  type="password"
                  name="confirm"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </Field>
            </Form>
          )}
        </Card>
      )}
      <p>
        <Link className="text-link" href="/login">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
