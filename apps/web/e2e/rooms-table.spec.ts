import { expect, test, type Page } from '@playwright/test';

const account = { id: 'rooms-account', name: 'Rooms Rentals', currency: 'UGX', timezone: 'Africa/Kampala' };
const root = '/accounts/' + account.id;
const properties = root + '/properties';
const user = { id: 'rooms-user', displayName: 'Example Landlord' };
const context = { accountId: account.id, accountName: account.name, contextId: 'rooms-ctx', contextType: 'membership', role: 'landlord' };

const b1 = {
  id: 'b-1', name: 'Acacia Heights', propertyType: 'apartment_building', addressLine1: 'Plot 1',
  city: 'Kampala', district: 'Central', countryCode: 'UG', currency: 'UGX', timezone: 'Africa/Kampala',
  state: 'active', version: 1, manage: true, manageOwnership: true, ownershipReady: true,
  totalFloors: 3, totalParkingSlots: 4, units: 2, vacant: 1, reserved: 0, occupied: 1,
};
const b2 = {
  ...b1, id: 'b-2', name: 'Kigali Plaza', city: 'Kigali', currency: 'RWF', units: 1, vacant: 1, occupied: 0,
};

function makeRoom(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r-1',
    propertyId: 'b-1',
    propertyName: 'Acacia Heights',
    propertyState: 'active',
    propertyTimezone: 'Africa/Kampala',
    name: 'A-101',
    floorWing: '1st',
    roomType: 'apartment',
    bedrooms: 2,
    bathrooms: '1',
    baseRent: '800000',
    defaultDeposit: '800000',
    currency: 'UGX',
    state: 'active',
    version: 1,
    occupancy: 'vacant',
    manage: true,
    canAssignLease: true,
    canMoveOut: true,
    currentTenantName: null,
    activeLeaseId: null,
    activeLeaseEndExclusive: null,
    moveOutStarted: false,
    leaseExpiredOccupied: false,
    draftLeaseId: null,
    ...overrides,
  };
}

async function setupRooms(
  page: Page,
  opts: {
    buildings?: typeof b1[];
    rooms?: ReturnType<typeof makeRoom>[];
    limitReached?: boolean;
    readOnly?: boolean;
    query?: string;
  } = {},
) {
  const buildings = opts.buildings ?? [b1, b2];
  let roomList = opts.rooms ?? [
    makeRoom({ id: 'r-1', name: 'A-101', roomType: 'apartment', bedrooms: 2, bathrooms: '1', occupancy: 'vacant', draftLeaseId: 'draft-1' }),
    makeRoom({ id: 'r-2', name: 'Shop 1', floorWing: 'Ground', roomType: 'shop', bedrooms: null, bathrooms: null, baseRent: '1200000', defaultDeposit: '1200000', occupancy: 'occupied', currentTenantName: 'Amina Tenant', activeLeaseId: 'lease-1', leaseExpiredOccupied: true }),
    makeRoom({ id: 'r-3', name: 'Office 2', propertyId: 'b-2', propertyName: 'Kigali Plaza', currency: 'RWF', floorWing: '2nd', roomType: 'office', bedrooms: null, bathrooms: null, baseRent: '500000', defaultDeposit: '500000', occupancy: 'occupied', currentTenantName: 'John Tenant', activeLeaseId: 'lease-2', moveOutStarted: true }),
    makeRoom({ id: 'r-arch', name: 'Old-99', state: 'archived', occupancy: 'vacant' }),
  ];
  const createdPayloads: { path: string; body: Record<string, unknown> }[] = [];
  const reservations = [
    { id: 'res-1', unitId: 'r-1', startOn: '2026-12-10', endExclusive: '2026-12-20', expiresAt: '2026-12-09T12:00:00Z', state: 'active', reason: 'Prospective tenant hold', version: 1 },
  ];

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data: unknown) => route.fulfill({ json: { data } });

    if (req.method() === 'POST') {
      const body = (req.postDataJSON?.() ?? {}) as Record<string, unknown>;
      createdPayloads.push({ path, body });
      if (path.endsWith('/units') && opts.limitReached) {
        return route.fulfill({
          status: 409,
          json: {
            error: {
              code: 'UNIT_LIMIT_REACHED',
              message: 'Your plan allows 5 active rooms.',
              upgrade: { usage: 5, limit: 5, planId: 'growth', name: 'Growth', price: 150000, currency: 'UGX', interval: 'monthly', savingPerIncludedUnit: 5000, contactSales: false },
            },
          },
        });
      }
      if (path.endsWith('/units')) {
        const pid = path.split('/').at(-2)!;
        const b = buildings.find((x) => x.id === pid) ?? b1;
        const added = makeRoom({
          id: 'r-new-' + createdPayloads.length,
          propertyId: b.id,
          propertyName: b.name,
          currency: b.currency,
          name: String(body.name ?? 'New Room'),
          floorWing: String(body.floorWing ?? ''),
          roomType: String(body.roomType ?? 'apartment'),
          bedrooms: body.bedrooms ?? null,
          bathrooms: body.bathrooms ?? null,
          baseRent: String(body.baseRent ?? '0'),
          defaultDeposit: String(body.defaultDeposit ?? '0'),
        });
        roomList = [...roomList, added];
        return reply(added);
      }
      return reply({ ok: true });
    }

    if (path === properties) {
      return reply({ items: buildings, nextAfter: null });
    }
    if (path === properties + '/rooms') {
      const pid = url.searchParams.get('propertyId');
      const rt = url.searchParams.get('roomType');
      const occ = url.searchParams.get('occupancy');
      const inc = url.searchParams.get('includeArchived') === 'true';
      const items = roomList.filter((r) => {
        if (!inc && r.state === 'archived') return false;
        if (pid && r.propertyId !== pid) return false;
        if (rt && r.roomType !== rt) return false;
        if (occ && (r.state === 'archived' || r.occupancy !== occ)) return false;
        return true;
      });
      return reply({ items });
    }
    if (path.endsWith('/reservations')) {
      return reply(reservations);
    }

    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'token' },
      [root + '/subscription']: { state: 'active', planName: 'Starter', features: ['buildings', 'leases'], readOnly: Boolean(opts.readOnly) },
      [root + '/foundation']: { account, role: 'landlord', services: {} },
      [root + '/foundation/resources']: [],
      [root + '/files']: [],
      [root + '/leases/options']: { units: [], tenants: [{ id: 'tenant-1', fullName: 'Amina Tenant' }], nextUnit: null, nextTenant: null },
    [root + '/tenants/capabilities']: { createTenant: true },
    [root + '/leases/capabilities']: { readLeases: true, createLease: true },
      [root + '/leases']: { items: [], nextAfter: null },
    };
    return reply(responses[path] ?? null);
  });

  await page.goto('/connected' + (opts.query ?? '') + '#rooms');
  return { createdPayloads };
}

test('Part 3: zero buildings shows Add a building first with link to Buildings', async ({ page }) => {
  await setupRooms(page, { buildings: [], rooms: [] });
  await expect(page.getByText('Add a building first')).toBeVisible();
  await page.getByRole('button', { name: 'Go to Buildings' }).click();
  await expect(page).toHaveURL(/#properties$/);
});

test('Part 3: cross-building Rooms table columns, filters, sorting, pagination and expired-occupied status', async ({ page }) => {
  const manyRooms = [
    makeRoom({ id: 'r-1', name: 'A-101', roomType: 'apartment', bedrooms: 2, bathrooms: '1', occupancy: 'vacant', draftLeaseId: 'draft-1' }),
    makeRoom({ id: 'r-2', name: 'Shop 1', floorWing: 'Ground', roomType: 'shop', bedrooms: null, bathrooms: null, baseRent: '1200000', defaultDeposit: '1200000', occupancy: 'occupied', currentTenantName: 'Amina Tenant', activeLeaseId: 'lease-1', leaseExpiredOccupied: true }),
    ...Array.from({ length: 10 }, (_, i) => makeRoom({ id: 'r-extra-' + i, name: `B-${200 + i}`, propertyId: 'b-2', propertyName: 'Kigali Plaza', currency: 'RWF' })),
    makeRoom({ id: 'r-arch', name: 'Old-99', state: 'archived', occupancy: 'vacant' }),
  ];
  await setupRooms(page, { rooms: manyRooms });

  await expect(page.getByRole('columnheader', { name: /Room/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Building/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Current tenant/ })).toBeVisible();
  // Assign tenant primary button is directly visible on vacant rows on first visit
  await expect(page.getByRole('button', { name: 'Assign tenant' }).first()).toBeVisible();

  // Pagination: 12 active rooms -> 2 pages
  await expect(page.getByText('Page 1 of 2 (12 rooms)')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2 (12 rooms)')).toBeVisible();
  await page.getByRole('button', { name: 'Previous' }).click();

  // Filter by Type = Shop shows Shop 1 with expired-occupied note and no beds/baths
  await page.getByLabel('Type', { exact: true }).selectOption('shop');
  await expect(page.getByText('Shop 1')).toBeVisible();
  await expect(page.getByText('Amina Tenant')).toBeVisible();
  await expect(page.getByText('Lease past end')).toBeVisible();

  // Clear filters restores the active rooms list
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('Page 1 of 2 (12 rooms)')).toBeVisible();
});

test('Part 3: Add room omits bedrooms/bathrooms for Shop, preselects building from ?building= query, and preserves limit flow', async ({ page }) => {
  const { createdPayloads } = await setupRooms(page, { query: '?building=b-2' });
  await expect(page.getByLabel('Building', { exact: true })).toHaveValue('b-2');

  await page.getByRole('button', { name: 'Add room' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add room' });
  await expect(dialog.getByLabel('Building')).toHaveValue('b-2');
  await expect(dialog.getByLabel('Bedrooms (optional)')).toBeVisible();

  await dialog.getByLabel('Room type').selectOption('shop');
  await expect(dialog.getByLabel('Bedrooms (optional)')).toHaveCount(0);
  await expect(dialog.getByLabel('Bathrooms (optional)')).toHaveCount(0);

  await dialog.getByLabel('Room number or name').fill('S-05');
  await dialog.getByLabel('Floor (optional)').fill('Ground');
  await dialog.getByLabel('Rent').fill('600000');
  await dialog.getByLabel('Default security deposit').fill('600000');
  await dialog.getByRole('button', { name: 'Save room' }).click();

  await expect(page.getByText('Room added.')).toBeVisible();
  const submitted = createdPayloads.find((p) => p.path.endsWith('/b-2/units'));
  expect(submitted?.body).toMatchObject({ name: 'S-05', roomType: 'shop', baseRent: '600000' });
  expect('bedrooms' in (submitted?.body ?? {})).toBe(false);
  expect('bathrooms' in (submitted?.body ?? {})).toBe(false);
});

test('Part 3: Active room limit reached drawer appears on UNIT_LIMIT_REACHED', async ({ page }) => {
  await setupRooms(page, { limitReached: true });
  await page.getByRole('button', { name: 'Add room' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add room' });
  await dialog.getByLabel('Building').selectOption('b-1');
  await dialog.getByLabel('Room number or name').fill('A-102');
  await dialog.getByLabel('Rent').fill('500000');
  await dialog.getByLabel('Default security deposit').fill('500000');
  await dialog.getByRole('button', { name: 'Save room' }).click();
  await expect(page.getByRole('dialog', { name: 'Active room limit reached' })).toBeVisible();
});

test('Part 3: room menu offers Continue lease, Assign tenant, Unassign tenant, Continue move-out, View reservations and works on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupRooms(page);

  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await expect(page.getByRole('menuitem', { name: /^Continue lease/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /^Assign tenant/ })).toBeVisible();
  await page.getByRole('menuitem', { name: /^View reservations/ }).click();
  await expect(page.getByRole('dialog', { name: 'Reservations · A-101' })).toBeVisible();
  await expect(page.getByText('Prospective tenant hold')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Actions for Office 2' }).click();
  await expect(page.getByRole('menuitem', { name: /^Continue move-out/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Actions for Shop 1' }).click();
  await expect(page.getByRole('menuitem', { name: /^Unassign tenant/ })).toBeVisible();
});

test('room reservations require a tenant and older active holds can be linked', async ({ page }) => {
  const { createdPayloads } = await setupRooms(page);
  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await page.getByRole('menuitem', { name: /^Reserve room/ }).click();
  const createDialog = page.getByRole('dialog', { name: 'Reserve room' });
  await createDialog.getByLabel('Find a tenant').fill('Amina');
  const tenant = createDialog.getByLabel('Reserved for');
  await expect(tenant).toHaveValue('');
  await expect(tenant).toHaveAttribute('required', '');
  await tenant.selectOption('tenant-1');
  await createDialog.locator('input[name="start"]').fill('2027-12-10');
  await createDialog.locator('input[name="end"]').fill('2027-12-20');
  await createDialog.locator('input[name="expiry"]').fill('2027-12-09T12:00');
  await createDialog.getByRole('button', { name: 'Create reservation' }).click();
  await expect.poll(() => createdPayloads.find(({ path }) => path.endsWith('/r-1/reservations'))?.body.tenantId).toBe('tenant-1');

  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await page.getByRole('menuitem', { name: /^View reservations/ }).click();
  await expect(page.getByText('Tenant not recorded')).toBeVisible();
  await page.getByRole('button', { name: 'Link tenant', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Link reservation tenant' });
  await linkDialog.getByLabel('Reserved for').selectOption('tenant-1');
  await linkDialog.getByRole('button', { name: 'Link tenant', exact: true }).click();
  await expect.poll(() => createdPayloads.find(({ path }) => path.endsWith('/res-1/tenant'))?.body.tenantId).toBe('tenant-1');
});
