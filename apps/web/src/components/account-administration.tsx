'use client';
import { useEffect, useState } from 'react';
import {
  accountsClient,
  type AccountProfile,
  type Party,
  type Capabilities,
} from '@/lib/accounts-client';
import { formatEnumLabel } from '@/lib/display';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Form, Input, Select } from './ui';
export function AccountAdministration({
  accountId,
  role,
  onProfileChanged,
}: {
  accountId?: string;
  role?: string;
  onProfileChanged: () => void;
}) {
  const [profile, setProfile] = useState<AccountProfile | null>(null),
    [parties, setParties] = useState<Party[]>([]),
    [capabilities, setCapabilities] = useState<Capabilities | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [mode, setMode] = useState<
      'party' | 'profile' | null
    >(null),
    [selectedParty, setSelectedParty] = useState<Party | null>(null);
  async function load() {
    setError('');
    try {
      if (accountId) {
        const [p, c] = await Promise.all([
          accountsClient.profile(accountId),
          accountsClient.capabilities(accountId),
        ]);
        setProfile(p);
        setCapabilities(c);
        if (c.readParties) setParties(await accountsClient.parties(accountId));
        else setParties([]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, [accountId]);
  async function done(text: string) {
    setMode(null);
    setMessage(text);
    await load();
    onProfileChanged();
  }
  return (
    <section className="account-administration" aria-label="Organization administration">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {accountId && profile && capabilities?.manageMembers && (
        <Card
          title="Organization profile"
          subtitle={profile.name}
          action={
            <Button variant="secondary" onClick={() => setMode('profile')}>
              Edit organization profile
            </Button>
          }
        >
          <p className="muted">
            Default currency: {profile.defaultCurrency}
          </p>
          <details className="invoice-tech-details" style={{ margin: '0 23px 20px' }}>
            <summary>Other details</summary>
            <dl className="invoice-calc-dl technical">
              <div><dt>Calendar / timezone</dt><dd>{profile.timezone}</dd></div>
              <div><dt>Locale</dt><dd>{profile.locale}</dd></div>
            </dl>
          </details>
        </Card>
      )}
      {accountId && capabilities?.readParties && (
        <Card
          title="Ownership parties"
          subtitle="Maintain owner contact details. Manage sign-in access in Users."
          action={
            capabilities.manageParties ? (
              <Button
                onClick={() => {
                  setSelectedParty(null);
                  setMode('party');
                }}
              >
                Add ownership party
              </Button>
            ) : undefined
          }
        >
          <DataTable
            rows={parties}
            searchOnlyWhenPaginated
            searchLabel="Search parties"
            empty="No ownership parties yet"
            emptyDescription="Add the people or companies that own your buildings to assign ownership shares."
            columns={[
              {
                label: 'Name',
                render: (p) => (
                  <span>
                    <strong>{p.legalName}</strong>
                    <small>
                      {p.id === profile?.landlordPartyId ? 'Operating landlord' : formatEnumLabel(p.partyType)}
                    </small>
                  </span>
                ),
              },
              {
                label: 'Contact',
                render: (p) => (
                  <span>
                    {p.email || '—'}
                    <small>{p.phone || '—'}</small>
                  </span>
                ),
              },
              { label: 'Status', render: (p) => <Badge>{formatEnumLabel(p.state)}</Badge> },
              {
                label: 'Action',
                render: (p) =>
                  capabilities.manageParties ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSelectedParty(p);
                        setMode('party');
                      }}
                    >
                      Edit party
                    </Button>
                  ) : (
                    'Read only'
                  ),
              },
            ]}
          />
        </Card>
      )}
      {mode === 'profile' && profile && accountId && (
        <Drawer
          title="Edit organization profile"
          description="Save these settings to Ndaru Rentals."
          onClose={() => setMode(null)}
        >
          <Form
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await accountsClient.updateProfile(
                accountId,
                {
                  name: String(f.get('name')),
                  defaultCurrency: String(f.get('currency')),
                  timezone: String(f.get('timezone')),
                  locale: String(f.get('locale')),
                },
                profile.version,
              );
              await done('Organization profile updated.');
            }}
          >
            <Field label="Account name">
              <Input name="name" defaultValue={profile.name} required maxLength={200} />
            </Field>
            <AccountDefaults profile={profile} />
          </Form>
        </Drawer>
      )}
      {mode === 'party' && accountId && (
        <Drawer
          title={selectedParty ? 'Edit ownership party' : 'Add ownership party'}
          description="Save ownership contact details to this landlord account."
          onClose={() => setMode(null)}
        >
          <Form
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const input = {
                partyType: String(f.get('type')) as 'person' | 'organization',
                legalName: String(f.get('legal')),
                email: String(f.get('email')),
                phone: String(f.get('phone')),
                address: String(f.get('address')),
                operatingLandlord: f.get('operating') === 'on',
              };
              if (selectedParty)
                await accountsClient.updateParty(accountId, selectedParty, {
                  ...input,
                  state: String(f.get('state')),
                });
              else await accountsClient.createParty(accountId, input);
              await done('Ownership-party profile saved.');
            }}
          >
            <Field label="Legal name">
              <Input
                name="legal"
                required
                maxLength={200}
                defaultValue={selectedParty?.legalName}
              />
            </Field>
            <Field label="Party type">
              <Select name="type" defaultValue={selectedParty?.partyType ?? 'person'}>
                <option value="person">Person</option>
                <option value="organization">Organization</option>
              </Select>
            </Field>
            <Field label="Email">
              <Input
                name="email"
                type="email"
                maxLength={254}
                defaultValue={selectedParty?.email ?? ''}
              />
            </Field>
            <Field label="Phone">
              <Input name="phone" maxLength={40} defaultValue={selectedParty?.phone ?? ''} />
            </Field>
            <Field label="Address">
              <Input name="address" maxLength={500} defaultValue={selectedParty?.address ?? ''} />
            </Field>
            {role === 'landlord' && !profile?.landlordPartyId && (
              <label className="confirm">
                <input type="checkbox" name="operating" />
                This is the operating landlord's ownership-party record.
              </label>
            )}
            {selectedParty && (
              <Field label="Party status">
                <Select name="state" defaultValue={selectedParty.state}>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </Select>
              </Field>
            )}
          </Form>
        </Drawer>
      )}
    </section>
  );
}
function AccountDefaults({ profile }: { profile?: AccountProfile }) {
  return (
    <>
      <Field label="Default currency">
        <Select name="currency" defaultValue={profile?.defaultCurrency ?? 'UGX'}>
          <option value="UGX">UGX</option>
          <option value="USD">USD</option>
          <option value="RWF">RWF</option>
        </Select>
      </Field>
      <Field label="Timezone">
        <Input name="timezone" required defaultValue={profile?.timezone ?? 'Africa/Nairobi'} />
      </Field>
      <Field label="Locale">
        <Input name="locale" required defaultValue={profile?.locale ?? 'en-UG'} />
      </Field>
    </>
  );
}
