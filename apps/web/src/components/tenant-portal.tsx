'use client';
import { useEffect, useRef, useState } from 'react';
import { tenantsClient, type Portal } from '@/lib/tenants-client';
import { Alert, Badge, Button, Card, Drawer, Form, PageHeading, SideAlert } from './ui';
import { ContactFields, readContacts } from './tenant-workspace';
export function TenantPortal({ accountId }: { accountId: string }) {
  const [profile, setProfile] = useState<Portal | null>(null),
    [editing, setEditing] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    seq = useRef(0);
  async function load() {
    const current = ++seq.current;
    setError('');
    setBusy(true);
    try {
      const result = await tenantsClient.portal(accountId);
      if (current === seq.current) setProfile(result);
    } catch (e) {
      if (current === seq.current) setError((e as Error).message);
    } finally {
      if (current === seq.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [accountId]);
  return (
    <section className="tenant-portal" aria-label="My tenant portal">
      <PageHeading
        eyebrow="YOUR RENTAL PROFILE"
        title="My tenant profile"
        description="Your contact details and identity-verification status in the selected landlord account."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      {busy && <p>Loading your profile…</p>}
      {profile && (
        <Card
          title={profile.fullName}
          subtitle="Your private tenant profile"
          action={
            <Button disabled={busy} onClick={() => setEditing(true)}>
              Edit my contact details
            </Button>
          }
        >
          <p>
            {profile.phone ?? 'No phone'} · {profile.email ?? 'No email'}
          </p>
          <p>
            Preferred contact: {profile.preferredChannel} · Language: {profile.language}
          </p>
          <p>
            Status: <Badge>{profile.state.replace('_', ' ')}</Badge>
          </p>
          <p>
            Identity verification: <Badge>{profile.identityStatus}</Badge>
            {profile.verifiedAt ? ' · ' + new Date(profile.verifiedAt).toLocaleString() : ''}
          </p>
          {profile.activationReady && profile.identityStatus !== 'verified' && (
            <p>A current landlord-authorized identity exception is recorded.</p>
          )}
          <Alert>
            You can update contacts and preferences. Identity verification, rental terms and
            financial records are managed separately.
          </Alert>
          <p className="muted">
            Your leases, shared documents and invoices appear below. Payment history will appear
            when payment recording is connected.
          </p>
        </Card>
      )}
      {editing && profile && (
        <Drawer
          title="Edit my contact details"
          description="Update contacts and preferences for this tenant profile. Your login identity is kept."
          onClose={() => setEditing(false)}
        >
          <Form
            submit="Save my contact details"
            onCancel={() => setEditing(false)}
            onSubmit={async (f) => {
              await tenantsClient.editPortal(accountId, profile, readContacts(f));
              setEditing(false);
              setMessage('Your contact details were saved.');
              await load();
            }}
          >
            <ContactFields value={profile} />
          </Form>
        </Drawer>
      )}
    </section>
  );
}
