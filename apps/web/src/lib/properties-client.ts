'use client';
import { foundationClient } from './foundation-client';
import { command } from './accounts-client';
export type Property = {
  id: string;
  name: string;
  propertyType: string;
  totalFloors: number | null;
  totalParkingSlots: number | null;
  addressLine1: string;
  city: string;
  district: string;
  countryCode: string;
  currency: string;
  timezone: string;
  state: string;
  version: number;
  today?: string;
  manage: boolean;
  manageOwnership: boolean;
  ownershipReady: boolean;
  ownershipMode?: 'sole' | 'joint' | null;
  deleteBlocker?: 'records' | 'ownership' | null;
  units: number;
  vacant: number;
  reserved: number;
  occupied: number;
};
export type PropertyInput = Pick<
  Property,
  | 'name'
  | 'propertyType'
  | 'addressLine1'
  | 'countryCode'
  | 'currency'
  | 'timezone'
  | 'totalFloors'
  | 'totalParkingSlots'
> & Partial<Pick<Property, 'city' | 'district'>>;
export type RoomType = 'apartment' | 'shop' | 'office';
export type Unit = {
  id: string;
  propertyId: string;
  name: string;
  floorWing: string;
  roomType?: RoomType;
  bedrooms: number | null;
  bathrooms: string | null;
  baseRent: string;
  defaultDeposit: string;
  currency: string;
  state: string;
  version: number;
  occupancy: string;
};
export type RoomRecord = Unit & {
  roomType: RoomType;
  propertyName: string;
  propertyState: string;
  propertyTimezone: string;
  manage: boolean;
  canAssignLease: boolean;
  canMoveOut: boolean;
  currentTenantName: string | null;
  activeLeaseId: string | null;
  activeLeaseEndExclusive: string | null;
  moveOutStarted: boolean;
  leaseExpiredOccupied: boolean;
  draftLeaseId: string | null;
};
export type UnitInput = Pick<
  Unit,
  'name' | 'floorWing' | 'roomType' | 'baseRent' | 'defaultDeposit'
> & {
  bedrooms?: number | null;
  bathrooms?: string | null;
};
export type Share = { partyId: string; percentage: string; legalName?: string };
export type Arrangement = {
  id: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  state: string;
  version: number;
  shares: Share[];
};
export type Draft = Pick<Arrangement, 'effectiveFrom' | 'effectiveTo' | 'shares'>;
export type Reservation = {
  id: string;
  unitId: string;
  tenantId: string | null;
  tenantName: string | null;
  startOn: string;
  endExclusive: string;
  expiresAt: string;
  state: string;
  reason: string;
  version: number;
};
export type ReservationInput = Pick<
  Reservation,
  'startOn' | 'endExclusive' | 'expiresAt' | 'reason'
> & { tenantId: string };
export type Options = {
  landlordPartyId: string | null;
  parties: { id: string; legalName: string }[];
};
const root = (account: string) => '/accounts/' + account + '/properties';
export const propertiesClient = {
  capabilities: (account: string) =>
    foundationClient.request<{
      readProperties: boolean;
      createProperty: boolean;
      canAutoActivateSoleOwner?: boolean;
      landlordPartyId: string | null;
      currencies: { code: string; minorUnits: number }[];
      ownershipParties: { id: string; legalName: string }[];
    }>(root(account) + '/capabilities'),
  async list(account: string, filters: Record<string, string> = {}) {
    const result: Property[] = [];
    let after: string | null = null;
    do {
      const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
      if (after) query.set('after', after);
      const page = await foundationClient.request<{ items: Property[]; nextAfter: string | null }>(
        root(account) + '?' + query.toString(),
      );
      result.push(...page.items);
      if (after && after === page.nextAfter)
        throw new Error('The building list did not advance. Refresh and retry.');
      after = page.nextAfter;
    } while (after);
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
  create: (a: string, input: PropertyInput, autoActivateSoleOwner = false) =>
    command<Property & { activationWarning?: string }>(root(a), {
      ...input,
      ...(autoActivateSoleOwner ? { autoActivateSoleOwner } : {}),
    }),
  edit: (a: string, p: Property, input: PropertyInput) =>
    command<Property>(root(a) + '/' + p.id, input, p.version),
  activate: (a: string, p: Property) => command(root(a) + '/' + p.id + '/activate', {}, p.version),
  deleteProperty: (a: string, p: Property, reason: string) =>
    command(root(a) + '/' + p.id + '/delete', { reason }, p.version),
  rooms: (account: string, filters: Record<string, string> = {}) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
    const qs = query.toString();
    return foundationClient
      .request<{ items: RoomRecord[] }>(root(account) + '/rooms' + (qs ? '?' + qs : ''))
      .then((res) => res.items ?? []);
  },
  units: (a: string, p: string, asOf?: string) =>
    foundationClient.request<Unit[]>(root(a) + '/' + p + '/units' + (asOf ? '?asOf=' + asOf : '')),
  unit: (a: string, p: string, u: Unit | null, input: UnitInput) =>
    command<Unit>(root(a) + '/' + p + '/units' + (u ? '/' + u.id : ''), input, u?.version),
  deleteUnit: (a: string, p: string, u: Unit, reason: string) =>
    command(root(a) + '/' + p + '/units/' + u.id + '/delete', { reason }, u.version),
  ownership: (a: string, p: string) =>
    foundationClient.request<Arrangement[]>(root(a) + '/' + p + '/ownership'),
  options: (a: string, p: string) =>
    foundationClient.request<Options>(root(a) + '/' + p + '/ownership-options'),
  draft: (a: string, p: string, d: Arrangement | null, input: Draft) =>
    command<Arrangement>(
      root(a) + '/' + p + '/ownership' + (d ? '/' + d.id : ''),
      input,
      d?.version,
    ),
  activateOwnership: (a: string, p: string, d: Arrangement, previous?: Arrangement) =>
    command(
      root(a) + '/' + p + '/ownership/' + d.id + '/activate',
      previous ? { previousId: previous.id, previousVersion: previous.version } : {},
      d.version,
    ),
  reservations: (a: string, p: string, u: string) =>
    foundationClient.request<Reservation[]>(root(a) + '/' + p + '/units/' + u + '/reservations'),
  reserve: (a: string, p: string, u: string, input: ReservationInput) =>
    command(root(a) + '/' + p + '/units/' + u + '/reservations', input),
  linkReservationTenant: (a: string, p: string, u: string, r: Reservation, tenantId: string) =>
    command(root(a) + '/' + p + '/units/' + u + '/reservations/' + r.id + '/tenant', { tenantId }, r.version),
  cancel: (a: string, p: string, u: string, r: Reservation, reason: string) =>
    command(
      root(a) + '/' + p + '/units/' + u + '/reservations/' + r.id + '/cancel',
      { reason },
      r.version,
    ),
};
