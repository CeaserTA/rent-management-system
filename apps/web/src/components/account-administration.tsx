'use client';
import { useEffect, useState } from 'react';
import {
  accountsClient,
  type AccountProfile,
  type Member,
  type Party,
  type Grant,
  type PlatformAccount,
  type Invitation,
  type Capabilities,
  type PrincipalInvitationResult,
} from '@/lib/accounts-client';
import { Plus } from 'lucide-react';
import {AccountPlanEditor} from './account-plan-editor';
import { formatDateTime, formatEnumLabel } from '@/lib/display';
import { Alert, Badge, Button, Card, CopyReference, DataTable, Drawer, Field, Form, Input, PageHeading, Select } from './ui';
type Resource = {
  id: string;
  name: string;
  kind: string;
  propertyRecord?: boolean;
  leaseRecord?: boolean;
  leaseState?: string;
  tenantRecord?: boolean;
};
export function AccountAdministration({
  accountId,
  role,
  platformPermissions,
  resources,
  onProfileChanged,
  platformDashboard = false,
  view = 'all',
}: {
  accountId?: string;
  role?: string;
  platformPermissions: string[];
  resources: Resource[];
  onProfileChanged: () => void;
  platformDashboard?: boolean;
  view?: 'all' | 'profile' | 'team';
}) {
  const [setup, setSetup] = useState<(PrincipalInvitationResult['invitation'] & { name: string }) | null>(null);
  const [planAccount,setPlanAccount]=useState<PlatformAccount|null>(null);
  const [generating, setGenerating] = useState(false);
  const [platform, setPlatform] = useState<PlatformAccount[]>([]),
    [profile, setProfile] = useState<AccountProfile | null>(null),
    [members, setMembers] = useState<Member[]>([]),
    [parties, setParties] = useState<Party[]>([]),
    [invitations, setInvitations] = useState<Invitation[]>([]),
    [capabilities, setCapabilities] = useState<Capabilities | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [mode, setMode] = useState<
      'provision' | 'invite' | 'access' | 'revoke' | 'party' | 'profile' | null
    >(null),
    [selectedMember, setSelectedMember] = useState<Member | null>(null),
    [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const isOperator = platformPermissions.includes('accounts.provision');
  async function load() {
    setError('');
    try {
      if (isOperator) setPlatform(await accountsClient.platform());
      if (accountId) {
        const [p, c] = await Promise.all([
          accountsClient.profile(accountId),
          accountsClient.capabilities(accountId),
        ]);
        setProfile(p);
        setCapabilities(c);
        if (c.manageMembers && view!=='profile') {
          const [m, i] = await Promise.all([
            accountsClient.members(accountId),
            accountsClient.invitations(accountId),
          ]);
          setMembers(m);
          setInvitations(i);
        } else {
          setMembers([]);
          setInvitations([]);
        }
        if (c.readParties) setParties(await accountsClient.parties(accountId));
        else setParties([]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, [accountId, isOperator]);
  async function done(text: string) {
    setMode(null);
    setMessage(text);
    await load();
    onProfileChanged();
  }
  async function run(action: () => Promise<unknown>, text: string) {
    setError('');
    try {
      await action();
      await done(text);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function generateSetupLink(account: PlatformAccount) {
    setGenerating(true);
    setSetup(null);
    setError('');
    try {
      const result = await accountsClient.reissuePrincipal(account);
      setSetup({ ...result.invitation, name: account.name });
      await done('A new setup link is ready. Previous invitation links no longer work.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }
  return (
    <section className="account-administration" aria-label="Account administration">
      {isOperator && platformDashboard && (
        <PageHeading eyebrow="PLATFORM ADMINISTRATION" title="Landlord accounts"
          description="Provision independent accounts. Each landlord manages their own portfolio.">
          <Button onClick={() => setMode('provision')}><Plus size={17} />Provision account</Button>
        </PageHeading>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {planAccount&&<AccountPlanEditor account={planAccount} onClose={()=>setPlanAccount(null)} />}
      {setup?.setupUrl && (
        <Card title={'Account setup link: ' + setup.name} className="setup-link-card">
          <p>Share this single-use link with the intended principal landlord. It expires {formatDateTime(setup.expiresAt)}.</p>
          <Field label="Landlord setup link"><Input readOnly value={setup.setupUrl} onFocus={(e) => e.target.select()} /></Field>
          <div className="inline-actions">
            <Button variant="secondary" onClick={async () => {
              try {
                await navigator.clipboard.writeText(setup.setupUrl!);
                setMessage('Setup link copied. You can paste it into WhatsApp or another message.');
              } catch { setError('Select and copy the setup link from the field above.'); }
            }}>Copy setup link</Button>
            <a className="button secondary" href={setup.setupUrl} target="_blank" rel="noopener noreferrer">Open setup link</a>
            <Button variant="ghost" onClick={() => setSetup(null)}>Dismiss link</Button>
          </div>
          <p className="muted">On this computer, open the link directly. To share it with another device, the application must be reachable at a public address.</p>
        </Card>
      )}
      {isOperator && (
        <Card
          title={platformDashboard ? undefined : 'Landlord accounts'}
          subtitle="Provision an independent account. The principal landlord must accept before it becomes active."
          action={<Button onClick={() => setMode('provision')}>Create landlord account</Button>}
        >
          <DataTable
            rows={platform}
            columns={[
              { label: 'Account', render: (a) => <span><strong>{a.name}</strong><CopyReference value={a.id} buttonLabel="Copy account ID" revealLabel={`ID ${a.id.slice(0, 8)}…`} /></span> },
              { label: 'Principal landlord', render: (a) => <span>{a.principalName}<small>{a.principalEmail}</small></span> },
              { label: 'Currency', render: (a) => <span>{a.currency}<small>{a.timezone}</small></span> },
              {
                label: 'Status',
                render: (a) => (
                  <Badge tone={a.state === 'active' ? 'green' : 'amber'}>
                    {a.state === 'draft' ? 'Awaiting principal' : formatEnumLabel(a.state)}
                  </Badge>
                ),
              },
              {
                label: 'Action',
                render: (a) =>
                  <div className="inline-actions"><Button variant="ghost" onClick={()=>setPlanAccount(a)}>Manage plan</Button>{a.state === 'draft' ? (
                    <Button
                      variant="ghost"
                      disabled={generating}
                      onClick={() => void generateSetupLink(a)}
                    >
                      Generate setup link
                    </Button>
                  ) : (
                    null
                  )}</div>,
              },
            ]}
          />
        </Card>
      )}
      {view !== 'team' && accountId && profile && capabilities?.manageMembers && (
        <Card
          title="Landlord profile"
          subtitle={profile.name}
          action={
            <Button variant="secondary" onClick={() => setMode('profile')}>
              Edit landlord profile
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
      {view !== 'profile' && accountId && capabilities?.manageMembers && (
        <Card
          title="Team & access"
          subtitle="Invite an optional accountant, assistant or co-owner and choose their access."
          action={
            <Button
              onClick={() => {
                setSelectedMember(null);
                setMode('invite');
              }}
            >
              Invite member
            </Button>
          }
        >
          <DataTable
            rows={members}
            searchOnlyWhenPaginated
            searchLabel="Search team"
            empty="No team members yet"
            emptyDescription="Invite an accountant, assistant or co-owner to give them limited access."
            columns={[
              {
                label: 'Person',
                render: (m) => (
                  <span>
                    <strong>{m.displayName}</strong>
                    <small>{m.email}</small>
                  </span>
                ),
              },
              { label: 'Role', render: (m) => formatEnumLabel(m.role) },
              { label: 'Status', render: (m) => <Badge>{formatEnumLabel(m.state)}</Badge> },
              {
                label: 'Actions',
                render: (m) =>
                  m.role === 'landlord' ? (
                    <span className="muted">Principal landlord</span>
                  ) : (
                    <div className="inline-actions">
                      {m.state === 'active' && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setSelectedMember(m);
                            setMode('access');
                          }}
                        >
                          Edit permissions
                        </Button>
                      )}
                      {m.state !== 'revoked' && (
                        <Button
                          variant="danger"
                          onClick={() => {
                            setSelectedMember(m);
                            setMode('revoke');
                          }}
                        >
                          Revoke access
                        </Button>
                      )}
                    </div>
                  ),
              },
            ]}
          />
          <h3>Invitations</h3>
          <DataTable
            search={false}
            rows={invitations}
            empty="No invitations sent yet"
            emptyDescription="Invitations you send to team members appear here with their status."
            columns={[
              { label: 'Recipient', render: (i) => i.email },
              { label: 'Role', render: (i) => formatEnumLabel(i.role) },
              { label: 'Status', render: (i) => <Badge>{formatEnumLabel(i.state)}</Badge> },
              { label: 'Expires', render: (i) => formatDateTime(i.expiresAt) },
              {
                label: 'Action',
                render: (i) =>
                  ['pending', 'expired'].includes(i.state) ? (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void run(
                          () => accountsClient.resend(accountId, i),
                          'Invitation reissued; delivery is queued.',
                        )
                      }
                    >
                      Reissue invitation
                    </Button>
                  ) : (
                    'Recorded'
                  ),
              },
            ]}
          />
        </Card>
      )}
      {view !== 'profile' && accountId && capabilities?.readParties && (
        <Card
          title="Ownership parties"
          subtitle="Maintain owner contact details. Grant login access separately through an invitation."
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
      {mode === 'provision' && (
        <Drawer
          title="Create landlord account"
          description="Create a draft account and invite its intended landlord."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Create account and invitation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const result = await accountsClient.provision({
                name: String(f.get('name')),
                principalEmail: String(f.get('email')),
                principalName: String(f.get('principal')),
                landlordLegalName: String(f.get('legal')),
                partyType: String(f.get('type')),
                defaultCurrency: String(f.get('currency')),
                timezone: String(f.get('timezone')),
                locale: String(f.get('locale')),
              });
              setSetup({ ...result.invitation, name: String(f.get('name')) });
              await done(
                'Account created. Principal acceptance is required; invitation delivery is queued.',
              );
            }}
          >
            <Field label="Account name">
              <Input name="name" required maxLength={200} />
            </Field>
            <Field label="Principal name">
              <Input name="principal" required maxLength={200} />
            </Field>
            <Field label="Principal email">
              <Input name="email" type="email" required maxLength={254} />
            </Field>
            <Field label="Landlord legal name">
              <Input name="legal" required maxLength={200} />
            </Field>
            <Field label="Landlord party type">
              <Select name="type">
                <option value="person">Person</option>
                <option value="organization">Organization</option>
              </Select>
            </Field>
            <AccountDefaults />
            <Alert>Email delivery is queued by default. A setup link will also be shown here for copying and sharing. Local development stores email in the development mailbox.</Alert>
          </Form>
        </Drawer>
      )}
      {mode === 'profile' && profile && accountId && (
        <Drawer
          title="Edit landlord profile"
          description="Save these settings to the selected landlord account."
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
              await done('Landlord profile updated.');
            }}
          >
            <Field label="Account name">
              <Input name="name" defaultValue={profile.name} required maxLength={200} />
            </Field>
            <AccountDefaults profile={profile} />
          </Form>
        </Drawer>
      )}
      {(mode === 'invite' || mode === 'access') && accountId && (
        <AccessForm
          key={mode + selectedMember?.id}
          accountId={accountId}
          member={mode === 'access' ? selectedMember : null}
          parties={parties}
          resources={resources}
          onCancel={() => setMode(null)}
          onDone={done}
        />
      )}
      {mode === 'revoke' && accountId && selectedMember && (
        <Drawer
          title="Revoke member access"
          description="Remove this person's access to the selected account."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm revocation"
            confirm="I confirm this member should lose access to this landlord account."
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await accountsClient.revoke(accountId, selectedMember, String(f.get('reason')));
              await done(
                'Access revoked. Existing account tokens no longer authorize this member.',
              );
            }}
          >
            <p>
              {selectedMember.displayName} · {selectedMember.email}
            </p>
            <Field label="Revocation reason">
              <Input name="reason" required minLength={3} maxLength={500} />
            </Field>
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
function AccessForm({
  accountId,
  member,
  parties,
  resources,
  onCancel,
  onDone,
}: {
  accountId: string;
  member: Member | null;
  parties: Party[];
  resources: Resource[];
  onCancel: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [role, setRole] = useState(member?.role ?? 'assistant'),
    [partyId, setPartyId] = useState(member?.ownershipPartyId ?? ''),
    [grants, setGrants] = useState<Grant[]>(member?.grants ?? []);
  const toggle = (permission: string, resourceId: string | null) =>
    setGrants((old) =>
      old.some((g) => g.permission === permission && g.resourceId === resourceId)
        ? old.filter((g) => g.permission !== permission || g.resourceId !== resourceId)
        : [...old, { permission, resourceId }],
    );
  const checked = (permission: string, resourceId: string | null) =>
    grants.some((g) => g.permission === permission && g.resourceId === resourceId);
  const parents = role === 'coowner' ? resources.filter((r) => r.kind === 'property') : resources;
  return (
    <Drawer
      title={member ? 'Edit member permissions' : 'Invite member'}
      description={
        member
          ? "Update this member's permissions in the selected account."
          : "Choose this person's access before creating their invitation."
      }
      wide
      onClose={onCancel}
    >
      <Form
        submit={member ? 'Save permissions' : 'Create invitation'}
        onCancel={onCancel}
        onSubmit={async (f) => {
          const payload = { role, ownershipPartyId: role === 'coowner' ? partyId : null, grants };
          if (member)
            await accountsClient.updateAccess(
              accountId,
              member,
              role,
              payload.ownershipPartyId,
              grants,
            );
          else
            await accountsClient.invite(accountId, {
              ...payload,
              email: String(f.get('email')),
              displayName: String(f.get('displayName')),
            });
          await onDone(
            member
              ? 'Permissions updated. The member must refresh their account context.'
              : 'Invitation created. Delivery is queued; local development sends no email.',
          );
        }}
      >
        {!member && (
          <>
            <Field label="Member name">
              <Input name="displayName" required maxLength={200} />
            </Field>
            <Field label="Member email">
              <Input name="email" type="email" required maxLength={254} />
            </Field>
          </>
        )}
        <Field label="Member role">
          <Select
            value={role}
            onChange={(e) => {
              const next = e.target.value;
              setRole(next);
              if (next === 'coowner')
                setGrants((old) =>
                  old.filter(
                    (g) =>
                      ['files.read', 'properties.read'].includes(g.permission) &&
                      resources.some((r) => r.id === g.resourceId && r.kind === 'property'),
                  ),
                );
            }}
          >
            <option value="assistant">Assistant</option>
            <option value="accountant">Accountant</option>
            <option value="coowner">Co-owner</option>
          </Select>
        </Field>
        {role === 'coowner' && (
          <Field label="Ownership-party profile">
            <Select value={partyId} required onChange={(e) => setPartyId(e.target.value)}>
              <option value="">Choose a party</option>
              {parties
                .filter((p) => p.state === 'active')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        {role !== 'coowner' && (
          <fieldset className="permission-options">
            <legend>Account permissions</legend>
            {[
              ['ownership.read', 'View ownership-party profiles'],
              ['ownership.manage', 'Manage ownership-party profiles'],
              ['audit.read', 'View account audit'],
              ['tenants.read', 'View all tenant contacts'],
              ['tenants.manage', 'Create and manage all tenant profiles'],
              ['tenants.identity', 'Access tenant TIN, NIN and national ID copies'],
              ['tenants.invite', 'Manage tenant portal invitations'],
              ['leases.read', 'View all lease terms'],
              ['leases.manage', 'Create and amend all leases'],
              ['leases.activate', 'Activate lease commitments'],
              ['leases.documents', 'Manage private lease documents'],
              ['moveouts.manage', 'Record operational move-out reviews'],
              ['invoices.read', 'View all rent invoices'],
              ['invoices.generate', 'Generate contractual invoices and one-time fees'],
              ['invoices.manage', 'Add itemized invoice charges'],
              ['invoices.correct', 'Request invoice corrections'],

              ['properties.read', 'View all buildings and units'],
              ['properties.manage', 'Create and manage all buildings, units and reservations'],
              ['ownership.activate', 'Manage ownership arrangements for all buildings'],
            ].map(([code, label]) => (
              <label className="confirm" key={code}>
                <input
                  type="checkbox"
                  checked={checked(code, null)}
                  onChange={() => toggle(code, null)}
                />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        <fieldset className="permission-options">
          <legend>Record permissions</legend>
          {!parents.length && (
            <p className="muted">
              No eligible records are available. Add a building before granting co-owner access.
            </p>
          )}
          {parents.map((parent) => (
            <div className="permission-record" key={parent.id}>
              <strong>{parent.name}</strong>
              {[
                ['files.read', 'View private files'],
                ...(parent.tenantRecord
                  ? [
                      ['tenants.read', 'View tenant contacts'],
                      ['tenants.manage', 'Manage tenant profile'],
                      ['tenants.identity', 'Access tenant TIN, NIN and national ID copies'],
                      ['tenants.invite', 'Manage tenant portal access'],
                    ]
                  : []),
                ...(parent.leaseRecord && role !== 'coowner'
                  ? [
                      ['leases.read', 'View lease terms'],
                      ['leases.manage', 'Amend lease terms'],
                      ['leases.activate', 'Activate lease'],
                      ['leases.documents', 'Manage lease documents'],
                      ['moveouts.manage', 'Record move-out review'],
                      ['invoices.read', 'View lease invoices'],
                      ['invoices.generate', 'Generate lease billing'],
                      ['invoices.manage', 'Add lease invoice charges'],
                      ['invoices.correct', 'Request lease invoice corrections'],
                    ]
                  : []),
                ...(parent.propertyRecord
                  ? [
                      ['properties.read', 'View building and units'],
                      ...(role === 'coowner'
                        ? []
                        : [
                            ['properties.manage', 'Manage building, units and reservations'],
                            ['leases.read', 'View building leases'],
                            ['leases.manage', 'Create and amend building leases'],
                            ['leases.activate', 'Activate building leases'],
                            ['leases.documents', 'Manage building lease documents'],
                            ['moveouts.manage', 'Record building move-out reviews'],
                            ['invoices.read', 'View building invoices'],
                            ['invoices.generate', 'Generate building billing'],
                            ['invoices.manage', 'Add building invoice charges'],
                            ['invoices.correct', 'Request building invoice corrections'],

                            ['ownership.activate', 'Manage ownership arrangements'],
                          ]),
                    ]
                  : []),
                ...(role === 'coowner'
                  ? []
                  : [
                      ['files.upload', 'Upload private files'],
                      ['files.identity', 'Access identity evidence'],
                    ]),
              ]
                .filter(
                  ([code]) =>
                    (!parent.tenantRecord || code.startsWith('tenants.')) &&
                    (!parent.leaseRecord ||
                      code.startsWith('leases.') ||
                      code.startsWith('invoices.') ||
                      code === 'moveouts.manage') &&
                    (!code.startsWith('invoices.') ||
                      !parent.leaseRecord ||
                      parent.leaseState === 'active'),
                )
                .map(([code, label]) => (
                  <label className="confirm" key={code}>
                    <input
                      type="checkbox"
                      aria-label={parent.name + ': ' + label}
                      checked={checked(code, parent.id)}
                      onChange={() => toggle(code, parent.id)}
                    />
                    {label}
                  </label>
                ))}
            </div>
          ))}
        </fieldset>
        <Alert>
          Grant only the access this person needs. Co-owner access requires an explicit building
          selection.
        </Alert>
      </Form>
    </Drawer>
  );
}
