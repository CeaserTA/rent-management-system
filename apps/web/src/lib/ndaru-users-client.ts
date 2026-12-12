'use client';
import { foundationClient } from './foundation-client';

export type NdaruBuildingRole = 'manager' | 'staff' | 'accountant';

export interface NdaruBuildingAssignment {
  propertyId: string;
  propertyName?: string;
  buildingRole: NdaruBuildingRole;
  isPrimary: boolean;
}

export interface NdaruUserRecord {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  roleCode: string;
  isSuperAdmin: boolean;
  isPrincipal: boolean;
  defaultPropertyId: string | null;
  state: 'invited' | 'active' | 'revoked';
  version: number;
  assignments: NdaruBuildingAssignment[];
  latestInvitation: {
    id: string;
    state: string;
    deliveryState: 'queued' | 'delivered' | 'failed';
    expiresAt: string;
    version: number;
    createdAt: string;
  } | null;
}

export interface NdaruBuildingSummary {
  id: string;
  name: string;
  state: string;
}

export interface NdaruUsersResponse {
  users: NdaruUserRecord[];
  buildings: NdaruBuildingSummary[];
}

export interface NdaruUserCreateInput {
  displayName: string;
  email: string;
  isSuperAdmin: boolean;
  defaultPropertyId?: string | null;
  assignments: { propertyId: string; buildingRole: NdaruBuildingRole; isPrimary: boolean }[];
  reason?: string;
}

export interface NdaruUserAccessInput {
  isSuperAdmin: boolean;
  defaultPropertyId?: string | null;
  assignments: { propertyId: string; buildingRole: NdaruBuildingRole; isPrimary: boolean }[];
  reason: string;
  confirmed: true;
}

export const ndaruUsersClient = {
  list(accountId: string) {
    return foundationClient.request<NdaruUsersResponse>(
      `/accounts/${accountId}/ndaru-users`,
    );
  },
  create(accountId: string, input: NdaruUserCreateInput, idempotencyKey: string) {
    return foundationClient.request<{
      id: string;
      invitationId: string;
      email: string;
      displayName: string;
      isSuperAdmin: boolean;
      defaultPropertyId: string | null;
      assignments: NdaruBuildingAssignment[];
      state: string;
      deliveryState: string;
      setupUrl?: string;
      testToken?: string;
    }>(`/accounts/${accountId}/ndaru-users`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(input),
    });
  },
  updateAccess(
    accountId: string,
    membershipId: string,
    input: NdaruUserAccessInput,
    version: number,
    idempotencyKey: string,
  ) {
    return foundationClient.request<{ id: string; version: number }>(
      `/accounts/${accountId}/ndaru-users/${membershipId}/access`,
      {
        method: 'POST',
        headers: {
          'If-Match': String(version),
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(input),
      },
    );
  },
  deactivate(
    accountId: string,
    membershipId: string,
    reason: string,
    version: number,
    idempotencyKey: string,
  ) {
    return foundationClient.request<{ id: string; state: string }>(
      `/accounts/${accountId}/ndaru-users/${membershipId}/deactivate`,
      {
        method: 'POST',
        headers: {
          'If-Match': String(version),
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ reason, confirmed: true }),
      },
    );
  },
  resendInvitation(
    accountId: string,
    invitationId: string,
    version: number,
    idempotencyKey: string,
  ) {
    return foundationClient.request<{
      id: string;
      deliveryState: string;
      setupUrl?: string | null;
    }>(`/accounts/${accountId}/invitations/${invitationId}/resend`, {
      method: 'POST',
      headers: {
        'If-Match': String(version),
        'Idempotency-Key': idempotencyKey,
      },
      body: '{}',
    });
  },
};
