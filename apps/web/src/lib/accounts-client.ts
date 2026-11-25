'use client';
import { foundationClient, ApiFailure } from './foundation-client';
export type Grant = { permission: string; resourceId: string | null };
export type AccountProfile = {
  id: string;
  name: string;
  state: string;
  defaultCurrency: string;
  timezone: string;
  locale: string;
  version: number;
  landlordPartyId: string | null;
};
export type Member = {
  id: string;
  displayName: string;
  email: string;
  role: string;
  state: string;
  version: number;
  ownershipPartyId: string | null;
  grants: Grant[];
};
export type Party = {
  id: string;
  partyType: 'person' | 'organization';
  legalName: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  state: string;
  version: number;
};
export type PartyInput = {
  partyType: 'person' | 'organization';
  legalName: string;
  email: string;
  phone: string;
  address: string;
  operatingLandlord: boolean;
};
export type PlatformAccount = {
  id: string;
  name: string;
  state: string;
  version: number;
  principalName: string;
  principalEmail: string;
  currency: string;
  timezone: string;
};
export type PrincipalInvitationResult = {
  id: string;
  invitation: { id: string; expiresAt: string; setupUrl: string | null };
};
export type Invitation = {
  id: string;
  email: string;
  role: string;
  state: string;
  expiresAt: string;
  version: number;
};
export type Capabilities = {
  manageMembers: boolean;
  readParties: boolean;
  manageParties: boolean;
  grants: Grant[];
};
const keys = new Map<string, string>();
export async function command<T>(path: string, body: unknown, version?: number): Promise<T> {
  const identity = path + ':' + JSON.stringify(body) + ':' + version;
  let key = keys.get(identity);
  if (!key) {
    key = crypto.randomUUID();
    if (keys.size > 100) keys.clear();
    keys.set(identity, key);
  }
  try {
    const result = await foundationClient.request<T>(path, {
      method: 'POST',
      headers: {
        'Idempotency-Key': key,
        ...(version === undefined ? {} : { 'If-Match': String(version) }),
      },
      body: JSON.stringify(body),
    });
    keys.delete(identity);
    return result;
  } catch (error) {
    if (error instanceof ApiFailure && error.status >= 400 && error.status < 500)
      keys.delete(identity);
    throw error;
  }
}
const route = (account: string, suffix: string) => '/accounts/' + account + suffix;
async function pages<T extends { id: string }>(path: string): Promise<T[]> {
  const rows: T[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await foundationClient.request<T[]>(
      path + (after ? '?after=' + encodeURIComponent(after) : ''),
    );
    rows.push(...page);
    if (page.length < 100) return rows;
    const last = page[page.length - 1].id;
    if (last === after) throw new Error('The account list did not advance. Please refresh.');
    after = last;
  }
}

export const accountsClient = {
  platform: () =>
    pages<PlatformAccount>('/platform/accounts').then((rows) =>
      rows.sort((a, b) => a.name.localeCompare(b.name)),
    ),
  provision: (input: {
    name: string;
    principalEmail: string;
    principalName: string;
    landlordLegalName: string;
    partyType: string;
    defaultCurrency: string;
    timezone: string;
    locale: string;
  }) => command<PrincipalInvitationResult>('/platform/accounts', input),
  reissuePrincipal: (account: PlatformAccount) =>
    command<PrincipalInvitationResult>('/platform/accounts/' + account.id + '/invitation', {}, account.version),
  profile: (account: string) =>
    foundationClient.request<AccountProfile>(route(account, '/profile')),
  updateProfile: (
    account: string,
    input: Pick<AccountProfile, 'name' | 'defaultCurrency' | 'timezone' | 'locale'>,
    version: number,
  ) => command(route(account, '/profile'), input, version),
  capabilities: (account: string) =>
    foundationClient.request<Capabilities>(route(account, '/capabilities')),
  members: (account: string) =>
    pages<Member>(route(account, '/members')).then((rows) =>
      rows.sort(
        (a, b) => a.role.localeCompare(b.role) || a.displayName.localeCompare(b.displayName),
      ),
    ),
  invitations: (account: string) =>
    pages<Invitation>(route(account, '/invitations')).then((rows) =>
      rows.sort((a, b) => b.expiresAt.localeCompare(a.expiresAt)),
    ),
  invite: (
    account: string,
    input: {
      email: string;
      displayName: string;
      role: string;
      ownershipPartyId: string | null;
      grants: Grant[];
    },
  ) => command(route(account, '/invitations'), input),
  updateAccess: (
    account: string,
    member: Member,
    role: string,
    partyId: string | null,
    grants: Grant[],
  ) =>
    command(
      route(account, '/members/' + member.id + '/access'),
      { role, ownershipPartyId: partyId, grants },
      member.version,
    ),
  revoke: (account: string, member: Member, reason: string) =>
    command(route(account, '/members/' + member.id + '/revoke'), { reason }, member.version),
  resend: (account: string, invitation: Invitation) =>
    command(route(account, '/invitations/' + invitation.id + '/resend'), {}, invitation.version),
  parties: (account: string) =>
    pages<Party>(route(account, '/ownership-parties')).then((rows) =>
      rows.sort((a, b) => a.legalName.localeCompare(b.legalName)),
    ),
  createParty: (account: string, input: PartyInput) =>
    command(route(account, '/ownership-parties'), input),
  updateParty: (account: string, party: Party, input: PartyInput & { state: string }) =>
    command(route(account, '/ownership-parties/' + party.id), input, party.version),
  inspect: (token: string) =>
    foundationClient.request<{
      accountName: string;
      recipientHint: string;
      role: string;
      requiresSignIn: boolean;
    }>('/invitations/inspect', { method: 'POST', body: JSON.stringify({ token }) }),
  accept: (token: string, password?: string) =>
    foundationClient.request<{ message: string }>('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token, ...(password ? { password } : {}) }),
    }),
};
