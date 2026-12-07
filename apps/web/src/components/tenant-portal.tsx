'use client';
import { useEffect, useRef, useState } from 'react';
import { tenantsClient, type Portal } from '@/lib/tenants-client';
import { formatChannel, formatDateTime, formatEnumLabel, formatLanguage } from '@/lib/display';
import { Alert, Badge, Button, Card, Drawer, Form, PageHeading } from './ui';
import { ContactFields, readContacts, validateTenantContacts } from './tenant-workspace';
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
        description="Your contact details and preferences in the selected landlord account."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {busy && <p role="status" className="muted">Loading your profile…</p>}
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
          <dl className="invoice-calc-dl" style={{ margin: '20px 23px' }}>
            <div><dt>Phone</dt><dd>{profile.phone ?? 'Not provided'}</dd></div>
            <div><dt>Email</dt><dd>{profile.email ?? 'Not provided'}</dd></div>
            <div><dt>Preferred contact</dt><dd>{formatChannel(profile.preferredChannel)}</dd></div>
            <div><dt>Language</dt><dd>{formatLanguage(profile.language)}</dd></div>
            <div><dt>Tenant status</dt><dd><Badge>{formatEnumLabel(profile.state)}</Badge></dd></div>
          </dl>
          <Alert>
            You can update your contact details and preferences. TIN, NIN, rental terms
            and financial records are managed by your landlord.
          </Alert>
          <p className="muted">
            Your leases, shared documents and invoices appear below. Cash payments are recorded by
            your landlord and show against your invoices.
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
            validate={validateTenantContacts}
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
