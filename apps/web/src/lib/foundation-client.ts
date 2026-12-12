'use client';
export interface AuthorizedContext {
  accountId: string;
  accountName: string;
  contextId: string;
  contextType: 'membership' | 'tenant';
  role: string;
  tenantId?: string | null;
  isSuperAdmin?: boolean;
}
export interface ConnectedUser {
  id: string;
  displayName: string;
  normalizedLogin?: string;
  email?: string;
}
export interface BuildingAssignmentScope {
  propertyId: string;
  propertyName: string;
  buildingRole: 'manager' | 'staff' | 'accountant';
  isPrimary: boolean;
  permissions: string[];
}
export interface BuildingScope {
  isSuperAdmin: boolean;
  defaultPropertyId: string | null;
  primaryPropertyId: string | null;
  assignments: BuildingAssignmentScope[];
}
export interface AccountPlan {
  version: number;
  planId: string | null;
  planName: string;
  state: 'legacy' | 'trial' | 'active' | 'expired';
  status?: 'trial' | 'active' | 'past_due' | 'cancelled';
  billingInterval?: 'monthly' | 'yearly' | null;
  priceAtSignup?: number | string | null;
  currency?: string | null;
  unitLimitOverride?: number | null;
  usage?: number;
  effectiveLimit?: number | null;
  warningThreshold?: number;
  nearLimit?: boolean;
  startsAt: string | null;
  endsAt: string | null;
  features: string[];
  readOnly: boolean;
  blocked: boolean;
  trialBannerText?: string | null;
  trialBannerContact?: string | null;
}
export interface ConnectedFile {
  id: string;
  parentId: string;
  filename: string;
  contentType: string;
  byteSize: number;
  scanState: string;
  version: number;
}
const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:4000';
export interface CapacityUpgrade {
  usage: number;
  limit: number;
  planId: string | null;
  name: string | null;
  price: number | string | null;
  currency: string | null;
  interval: 'monthly' | 'yearly' | null;
  savingPerIncludedUnit: number | null;
  contactSales: boolean;
}
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly upgrade?: CapacityUpgrade,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
class FoundationClient {
  private access: string | null = null;
  private verification: string | null = null;
  private epoch = 0;
  private refreshFlight: Promise<{
    accessToken: string;
    user: ConnectedUser;
    contexts: AuthorizedContext[];
  }> | null = null;
  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(base + '/api/v1' + path, {
        ...options,
        credentials: options.credentials??'include',
        cache: 'no-store',
        headers: {
          ...(options.body instanceof Blob ? {} : { 'Content-Type': 'application/json' }),
          ...(this.access&&options.credentials!=='omit' ? { Authorization: 'Bearer ' + this.access } : {}),
          ...options.headers,
        },
      });
    } catch {
      throw new ApiFailure(
        0,
        'The backend could not be reached. Check the connection and try again.',
      );
    }
    const envelope = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiFailure(
        response.status,
        envelope?.error?.message ?? 'The request could not be completed.',
        envelope?.error?.code,
        envelope?.error?.upgrade,
        envelope?.error?.fields,
      );
    return envelope.data as T;
  }
  async signIn(email: string, password: string) {
    const data = await this.request<{
      accessToken: string;
      csrfToken: string;
      user: ConnectedUser;
      contexts: AuthorizedContext[];
    }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    this.access = data.accessToken;
    this.verification = data.csrfToken;
    this.epoch++;
    return data;
  }
  async signup(input:{name:string;email:string;phone:string;password:string;planId?:string;billingInterval?:'monthly'|'yearly'},key:string) {
    const data=await this.request<{accessToken:string;csrfToken:string;user:ConnectedUser;contexts:AuthorizedContext[]}>('/auth/signup',{
      method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(input),
    });
    this.access=data.accessToken;this.verification=data.csrfToken;this.epoch++;
    return data;
  }
  async restore() {
    if (!this.refreshFlight)
      this.refreshFlight = this.restoreOnce().finally(() => {
        this.refreshFlight = null;
      });
    return this.refreshFlight;
  }
  private async restoreOnce() {
    const c = await this.request<{ csrfToken: string }>('/auth/csrf');
    this.verification = c.csrfToken;
    const data = await this.request<{
      accessToken: string;
      user: ConnectedUser;
      contexts: AuthorizedContext[];
    }>('/auth/refresh', { method: 'POST', headers: { 'X-CSRF-Token': c.csrfToken } });
    this.access = data.accessToken;
    this.epoch++;
    return data;
  }
  async me() {
    return this.request<{
      user: ConnectedUser;
      contexts: AuthorizedContext[];
      platformPermissions: string[];
      activeContext: {
        accountId: string;
        contextId: string;
        contextType: 'membership' | 'tenant';
        role: string;
      } | null;
    }>('/auth/me');
  }
  async select(context: AuthorizedContext) {
    const sequence = ++this.epoch;
    const result = await this.request<{ accessToken: string }>('/auth/active-account', {
      method: 'POST',
      body: JSON.stringify({
        accountId: context.accountId,
        contextId: context.contextId,
        contextType: context.contextType,
      }),
    });
    if (sequence !== this.epoch) throw new ApiFailure(409, 'Account selection changed. Try again.');
    this.access = result.accessToken;
  }
  async signOut() {
    try {
      if (!this.verification) {
        const c = await this.request<{ csrfToken: string }>('/auth/csrf');
        this.verification = c.csrfToken;
      }
      await this.request('/auth/logout', {
        method: 'POST',
        headers: { 'X-CSRF-Token': this.verification },
      });
    } finally {
      this.access = null;
      this.verification = null;
      this.epoch++;
    }
  }
  async recover(email: string) {
    return this.request<{ message: string }>('/auth/recovery/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }
  async reset(token: string, password: string) {
    return this.request<{ message: string }>('/auth/recovery/complete', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    });
  }
  async foundation(account: string) {
    return this.request<{
      account: { id: string; name: string; currency: string; timezone: string };
      role: string;
      isSuperAdmin?: boolean;
      buildingScope?: BuildingScope | null;
      services: {
        database: boolean;
        queue: boolean;
        storageAvailable: boolean;
        storageDriver: string;
        recoveryTransport: string;
      };
      domainModulesConnected: boolean;
      navigation?: {
        hasParkingSlots: boolean;
        hasStaff: boolean;
        hasPendingApprovals: boolean;
      };
    }>('/accounts/' + account + '/foundation');
  }
  async updateMyProfile(displayName: string) {
    return this.request<{ id: string; displayName: string; email: string }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ displayName }),
    });
  }
  async changeMyPassword(currentPassword: string, newPassword: string) {
    const data = await this.request<{ updated: boolean; accessToken: string; expiresIn: number }>(
      '/auth/password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      },
    );
    if (data.accessToken) this.access = data.accessToken;
    return data;
  }
  async subscription(account:string){return this.request<AccountPlan>('/accounts/'+account+'/subscription');}
  async resources(account: string) {
    const rows: {
      id: string;
      name: string;
      kind: string;
      propertyRecord?: boolean;
      leaseRecord?: boolean;
      leaseState?: string;
      tenantRecord?: boolean;
    }[] = [];
    let after: string | undefined;
    for (;;) {
      const page = await this.request<
        {
          id: string;
          name: string;
          kind: string;
          propertyRecord?: boolean;
          leaseRecord?: boolean;
          leaseState?: string;
          tenantRecord?: boolean;
        }[]
      >('/accounts/' + account + '/foundation/resources' + (after ? '?after=' + after : ''));
      rows.push(...page);
      if (page.length < 100) return rows;
      const last = page.at(-1)!.id;
      if (last === after) throw new Error('The resource list did not advance.');
      after = last;
    }
  }
  async files(account: string) {
    return this.request<ConnectedFile[]>('/accounts/' + account + '/files');
  }
  async sessions() {
    return this.request<
      {
        id: string;
        createdAt: string;
        expiresAt: string;
        revokedAt: string | null;
        current: boolean;
      }[]
    >('/auth/sessions');
  }
  async revoke(id: string) {
    return this.request('/auth/sessions/' + id + '/revoke', { method: 'POST' });
  }
  async upload(
    account: string,
    parentId: string,
    file: File,
    sensitivity: 'standard' | 'identity' = 'standard',
  ) {
    if (
      file.size <= 0 ||
      file.size > 10485760 ||
      !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)
    )
      throw new ApiFailure(400, 'Choose a PDF, JPG or PNG file, up to 10 MB.');
    const bytes = await file.arrayBuffer(),
      hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    const intent = await this.request<{ id: string; version: number; upload: { url: string } }>(
      '/accounts/' + account + '/files/upload-intents',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          parentId,
          filename: file.name,
          contentType: file.type,
          byteSize: file.size,
          sha256: hash,
          sensitivity,
        }),
      },
    );
    const uploaded = await fetch(base + intent.upload.url, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
    });
    if (!uploaded.ok)
      throw new ApiFailure(uploaded.status, 'The file content could not be uploaded.');
    return this.request<ConnectedFile>(
      '/accounts/' + account + '/files/' + intent.id + '/complete',
      {
        method: 'POST',
        headers: { 'If-Match': String(intent.version), 'Idempotency-Key': crypto.randomUUID() },
        body: '{}',
      },
    );
  }
  async retryScan(account: string, file: Pick<ConnectedFile, 'id' | 'version'>) {
    return this.request<ConnectedFile>('/accounts/' + account + '/files/' + file.id + '/complete', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'If-Match': String(file.version) },
      body: '{}',
    });
  }
  async download(account: string, file: Pick<ConnectedFile, 'id' | 'filename'>) {
    const ticket = await this.request<{ url: string }>(
      '/accounts/' + account + '/files/' + file.id + '/download',
    );
    const response = await fetch(base + ticket.url, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new ApiFailure(response.status, 'This file is no longer available.');
    const blob = await response.blob(),
      url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async downloadAuthorized(path: string, fallbackFilename: string) {
    let response: Response;
    try {
      response = await fetch(base + '/api/v1' + path, {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...(this.access ? { Authorization: 'Bearer ' + this.access } : {}),
        },
      });
    } catch {
      throw new ApiFailure(0, 'The backend could not be reached. Check the connection and try again.');
    }
    if (!response.ok) {
      const envelope = await response.json().catch(() => null);
      throw new ApiFailure(
        response.status,
        envelope?.error?.message ?? 'The export could not be downloaded.',
      );
    }
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match?.[1] ?? fallbackFilename;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return {
      filename,
      exportId: response.headers.get('X-Export-Id'),
      sha256: response.headers.get('X-Export-SHA256'),
    };
  }
}
export const foundationClient = new FoundationClient();
