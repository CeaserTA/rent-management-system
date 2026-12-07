'use client';
import { foundationClient, ApiFailure } from './foundation-client';
export type Contacts = {
  phone: string;
  email: string;
  preferredChannel: 'sms' | 'email';
  language: string;
};
export type TenantBalance = { currency: string; amountDue: string };
export type PortalStatus = 'active' | 'invited' | 'revoked' | 'not_invited' | null;
export type Tenant = Contacts & {
  id: string;
  fullName: string;
  state: string;
  version: number;
  archivedAt: string | null;
  currentIdentityId: string | null;
  contactPersonName?: string | null;
  contactPersonPhone?: string | null;
  contactPersonEmail?: string | null;
  currentLeaseId?: string | null;
  currentPropertyId?: string | null;
  currentPropertyName?: string | null;
  currentUnitId?: string | null;
  currentUnitName?: string | null;
  currentCurrency?: string | null;
  balances?: TenantBalance[];
  portalStatus?: PortalStatus;
  activePortalLinkId?: string | null;
  activePortalLinkVersion?: number | null;
  canManage?: boolean;
  canInvite?: boolean;
  canRecordPayment?: boolean;
  canAssignLease?: boolean;
};
export type TenantInput = Contacts & {
  fullName: string;
  nin?: string;
  tin?: string;
  contactPersonName?: string | null;
  contactPersonPhone?: string | null;
  contactPersonEmail?: string | null;
};
export type TenantIdentifiers = { nin: string; tin: string };
export type TenantDetail = Tenant & {
  identity: { id: string; documentType: string; issuingCountry: string } | null;
  verification: {
    result: string;
    verifiedAt: string | null;
    verifiedBy: string | null;
    verifiedByName: string | null;
  };
  activationReady: boolean;
  permissions: {
    manage: boolean;
    identity: boolean;
    verify: boolean;
    invite: boolean;
    exception: boolean;
  };
};
export type IdentityHistory = {
  documents: { id: string; documentType: string; issuingCountry: string; recordedAt: string }[];
  verifications: {
    id: string;
    documentId: string;
    result: string;
    verifiedBy: string;
    verifiedAt: string;
    notes?: string;
  }[];
  exceptions: {
    id: string;
    authorizedBy: string;
    authorizedAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    version: number;
    state: string;
    reason?: string;
    revokeReason?: string;
  }[];
};
export type IdentityFile = {
  id: string;
  filename: string;
  scanState: string;
  version: number;
  documentId: string | null;
};
export type Portal = Contacts & {
  id: string;
  fullName: string;
  state: string;
  version: number;
  identityStatus: string;
  verifiedAt: string | null;
  activationReady: boolean;
};
export type Access = {
  links: { id: string; state: string; version: number; email: string }[];
  invitations: { id: string; state: string; expiresAt: string; version: number }[];
};
const keys = new Map<string, string>();
async function command<T>(path: string, body: unknown, version?: number): Promise<T> {
  const bytes = new TextEncoder().encode(JSON.stringify({ path, body, version }));
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  let key = keys.get(fingerprint);
  if (!key) {
    key = crypto.randomUUID();
    if (keys.size > 64) keys.clear();
    keys.set(fingerprint, key);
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
    keys.delete(fingerprint);
    return result;
  } catch (e) {
    if (e instanceof ApiFailure && e.status >= 400 && e.status < 500) keys.delete(fingerprint);
    throw e;
  }
}
const root = (a: string) => '/accounts/' + a + '/tenants';
export const tenantsClient = {
  identifiers: (a: string, id: string) => foundationClient.request<TenantIdentifiers>(root(a) + '/' + id + '/identifiers/reveal', { method: 'POST', body: '{}' }),
  capabilities: (a: string) =>
    foundationClient.request<{ readTenants: boolean; createTenant: boolean; captureIdentifiers: boolean }>(
      root(a) + '/capabilities',
    ),
  async list(a: string, filters: Record<string, string> = {}) {
    const rows: Tenant[] = [];
    let after: string | null = null;
    do {
      const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
      if (after) q.set('after', after);
      const page = await foundationClient.request<{ items: Tenant[]; nextAfter: string | null }>(
        root(a) + '?' + q,
      );
      rows.push(...page.items);
      if (after && after === page.nextAfter) throw new Error('The tenant list did not advance.');
      after = page.nextAfter;
    } while (after);
    return rows.sort((a, b) => a.fullName.localeCompare(b.fullName));
  },
  detail: (a: string, id: string) => foundationClient.request<TenantDetail>(root(a) + '/' + id),
  create: (a: string, input: TenantInput) => command<Tenant>(root(a), input),
  edit: (a: string, t: Tenant, input: TenantInput) =>
    command<Tenant>(root(a) + '/' + t.id, input, t.version),
  state: (a: string, t: Tenant, state: string, reason: string) =>
    command(root(a) + '/' + t.id + '/state', { state, reason, confirmed: true }, t.version),
  archive: (a: string, t: Tenant, reason: string) =>
    command(root(a) + '/' + t.id + '/archive', { reason, confirmed: true }, t.version),
  identity: (
    a: string,
    t: Tenant,
    input: { documentType: string; issuingCountry: string; identifier: string; reason: string },
  ) => command(root(a) + '/' + t.id + '/identity', input, t.version),
  history: (a: string, id: string) =>
    foundationClient.request<IdentityHistory>(root(a) + '/' + id + '/identity-history'),
  reveal: (a: string, id: string, doc: string) =>
    foundationClient.request<{ identifier: string }>(
      root(a) + '/' + id + '/identity/' + doc + '/reveal',
      { method: 'POST', body: '{}' },
    ),
  verify: (a: string, t: TenantDetail, result: string, notes: string) =>
    command(
      root(a) + '/' + t.id + '/identity-verifications',
      { documentId: t.currentIdentityId, result, notes, confirmed: true },
      t.version,
    ),
  exception: (a: string, t: Tenant, reason: string, expiresAt: string | null) =>
    command(
      root(a) + '/' + t.id + '/identity-exceptions',
      { reason, expiresAt, confirmed: true },
      t.version,
    ),
  revokeException: (a: string, t: Tenant, id: string, version: number, reason: string) =>
    command(
      root(a) + '/' + t.id + '/identity-exceptions/' + id + '/revoke',
      { reason, confirmed: true },
      version,
    ),
  files: (a: string, id: string) =>
    foundationClient.request<IdentityFile[]>(root(a) + '/' + id + '/identity-files'),
  attach: (a: string, t: TenantDetail, fileId: string) =>
    command(
      root(a) + '/' + t.id + '/identity-files',
      { documentId: t.currentIdentityId, fileId },
      t.version,
    ),
  access: (a: string, id: string) =>
    foundationClient.request<Access>(root(a) + '/' + id + '/portal-access'),
  invite: (a: string, t: Tenant) =>
    command<{ id: string }>(
      root(a) + '/' + t.id + '/portal-invitations',
      { email: t.email },
      t.version,
    ),
  revokeAccess: (a: string, t: Tenant, reason: string) =>
    command(root(a) + '/' + t.id + '/portal-access/revoke', { reason, confirmed: true }, t.version),
  portal: (a: string) => foundationClient.request<Portal>('/accounts/' + a + '/tenant-portal'),
  editPortal: (a: string, p: Portal, input: Contacts) =>
    command('/accounts/' + a + '/tenant-portal/' + p.id, input, p.version),
};
