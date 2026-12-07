import { expect, test, type Page } from '@playwright/test';

const account = { id: 'buildings-account', name: 'Example portfolio', currency: 'UGX', timezone: 'Africa/Kampala' };
const context = { accountId: account.id, accountName: account.name, contextId: 'landlord', contextType: 'membership', role: 'landlord' };
const root = '/accounts/' + account.id;
const properties = root + '/properties';
const owner = { id: 'owner-1', legalName: 'Example Owner' };
const partner = { id: 'owner-2', legalName: 'Example Partner' };
const building = {
  id: 'empty', name: 'Empty Building', state: 'draft', version: 4,
  addressLine1: '1 Market Street', city: 'Kampala', district: 'Central', propertyType: 'apartment_building',
  currency: 'UGX', timezone: account.timezone, countryCode: 'UG', totalFloors: 2, totalParkingSlots: 3,
  manage: true, manageOwnership: true, ownershipReady: false, ownershipMode: null as 'sole' | 'joint' | null,
  deleteBlocker: null as 'records' | 'ownership' | null, units: 0, vacant: 0, reserved: 0, occupied: 0,
};

async function fixture(page: Page, readOnly = false) {
  const rooms = { ...building, id: 'joint', name: 'Joint Building', state: 'active', ownershipMode: 'joint' as const,
    ownershipReady: true, deleteBlocker: 'records' as const, units: 3, occupied: 2, vacant: 1 };
  let records = [building, rooms,
    { ...building, id: 'sole', name: 'Sole Building', state: 'active', ownershipMode: 'sole' as const, ownershipReady: true, deleteBlocker: 'ownership' as const },
    ...Array.from({ length: 10 }, (_, i) => ({ ...building, id: 'sample-' + i, name: 'Sample Building ' + i })),
  ];
  const requests: URLSearchParams[] = [];
  const writes: { path: string; version: string; reason: string }[] = [];
  const unitReads: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data: unknown) => route.fulfill({ json: { data } });
    if (path === properties) {
      requests.push(url.searchParams);
      const includeArchived = url.searchParams.get('includeArchived') === 'true';
      return reply({ items: records.filter((p) => includeArchived || p.state !== 'archived'), nextAfter: null });
    }
    if (path.endsWith('/archive') || path.endsWith('/delete')) {
      const id = path.split('/').at(-2);
      writes.push({ path, version: request.headers()['if-match'], reason: request.postDataJSON().reason });
      records = path.endsWith('/delete') ? records.filter((p) => p.id !== id) :
        records.map((p) => p.id === id ? { ...p, state: 'archived' } : p);
      return reply({});
    }
    if (path === properties + '/rooms') {
      const pid = url.searchParams.get('propertyId');
      unitReads.push(path + url.search);
      return reply({
        items: pid === 'joint' || !pid
          ? [{
              id: 'r-1', propertyId: 'joint', propertyName: 'Joint Building', propertyState: 'active',
              propertyTimezone: 'Africa/Kampala', name: 'A-101', floorWing: '1st', roomType: 'apartment',
              bedrooms: 2, bathrooms: '1', state: 'active', occupancy: 'vacant', currency: 'UGX',
              baseRent: '800000', defaultDeposit: '200000', version: 1, manage: true, canAssignLease: true,
              canMoveOut: true, currentTenantName: null, activeLeaseId: null, activeLeaseEndExclusive: null,
              moveOutStarted: false, leaseExpiredOccupied: false, draftLeaseId: null,
            }]
          : [],
      });
    }
    if (path.endsWith('/units')) {
      unitReads.push(path);
      return reply(path.includes('/joint/') ? [{ id: 'r-1', name: 'A-101', state: 'active', occupancy: 'vacant',
        currency: 'UGX', baseRent: '800000', defaultDeposit: '200000' }] : []);
    }
    if (path.endsWith('/ownership')) return reply(path.includes('/joint/') ? [{
      id: 'arrangement-1', state: 'active', effectiveFrom: '2026-01-01', effectiveTo: null, version: 3,
      shares: [ { partyId: owner.id, legalName: owner.legalName, percentage: '60' },
        { partyId: partner.id, legalName: partner.legalName, percentage: '40' } ],
    }] : []);
    const responses: Record<string, unknown> = {
      '/auth/me': { user: { id: 'user', displayName: 'Example Landlord' }, contexts: [context], activeContext: context },
      '/auth/sessions': [], '/auth/active-account': { accessToken: 'fixture-token' },
      [root + '/subscription']: { state: 'active', planName: 'Starter', features: ['buildings'], readOnly },
      [root + '/foundation']: { account, role: 'landlord', services: {} },
      [root + '/foundation/resources']: [], [root + '/files']: [],
      [properties + '/capabilities']: { readProperties: true, createProperty: true, currencies: [], ownershipParties: [owner, partner] },
    };
    return reply(path.endsWith('/ownership-options') ? { landlordPartyId: owner.id, parties: [owner, partner] } : responses[path] ?? null);
  });
  await page.goto('/connected#properties');
  await expect(page.getByRole('button', { name: building.name, exact: true })).toBeVisible();
  return { requests, writes, unitReads };
}

test('PROP-004 OWN-009 LP-16/17: building table filters and owner history stay separate from rooms', async ({ page }) => {
  const { requests, unitReads } = await fixture(page);
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Building name', 'Type', 'Address', 'Floors', 'Parking slots', 'Rooms', 'Ownership', 'Status', 'Actions'], { useInnerText: true });
  await expect(page.getByRole('region', { name: 'Portfolio occupancy' })).toContainText('Active rooms');
  await expect(page.getByLabel('Occupancy', { exact: true })).toBeHidden();
  await page.getByText('Advanced filters', { exact: true }).click();
  await expect(page.getByLabel('As of date')).toBeVisible();
  await page.getByLabel('Occupancy', { exact: true }).selectOption('occupied');
  await page.getByLabel('Owner', { exact: true }).selectOption(owner.id);
  await expect.poll(() => requests.some((params) => params.get('occupancy') === 'occupied' && params.get('ownerId') === owner.id)).toBeTruthy();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Sole Building', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More actions for Sole Building' }).click();
  await expect(page.getByRole('menuitem', { name: /^Delete/ })).toBeDisabled();
  await expect(page.getByText('This building has ownership records.', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Search buildings' }).fill('Joint');
  const row = table.getByRole('row').filter({ hasText: 'Joint Building' });
  await expect(row).toContainText('2 occupied · 1 vacant');
  await expect(row.getByRole('cell', { name: 'Joint', exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Joint Building', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Joint Building' });
  await expect(detail.getByRole('tab', { name: 'Overview', selected: true })).toBeVisible();
  await expect(detail.getByRole('tab', { name: 'Rental rooms' })).toHaveCount(0);
  await detail.getByRole('tab', { name: 'Ownership' }).click();
  await expect(detail.getByText('60%')).toBeVisible();
  await expect(detail.getByText('40%')).toBeVisible();
  expect(unitReads).toEqual([]);
  await detail.getByRole('tab', { name: 'Overview' }).click();
  await detail.getByRole('button', { name: 'View rooms' }).click();
  await expect(page).toHaveURL(/\?building=joint#rooms$/);
  await expect(page.getByText('A-101', { exact: true })).toBeVisible();
  expect(unitReads.at(-1)).toContain('propertyId=joint');
  await page.goBack();
  await page.getByRole('button', { name: 'More actions for Joint Building' }).click();
  await page.getByRole('menuitem', { name: 'View rooms', exact: true }).click();
  await expect(page).toHaveURL(/\?building=joint#rooms$/);
  await expect(page.getByText('A-101', { exact: true })).toBeVisible();
});

test('PROP-004 LP-16: mobile row menu explains blocked deletes and preserves archive and delete confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { writes } = await fixture(page);
  const scroll = page.getByRole('region', { name: /Building name, Type, Address.*table/ });
  expect(await scroll.evaluate((node) => node.scrollWidth > node.clientWidth)).toBeTruthy();
  await page.getByRole('button', { name: 'More actions for Joint Building' }).click();
  await expect(page.getByRole('menuitem', { name: /^Delete/ })).toBeDisabled();
  await expect(page.getByText('This building has rooms, leases, financial records, or files.', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More actions for Empty Building' }).click();
  await expect(page.getByRole('menuitem', { name: /^Activate/ })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit building' });
  await expect(edit.getByLabel('Building name')).toHaveValue('Empty Building');
  await edit.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'More actions for Empty Building' }).click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  const archive = page.getByRole('dialog', { name: 'Archive building' });
  await archive.getByLabel('Reason for change').fill('This building is no longer rented');
  await archive.getByRole('button', { name: 'Confirm change' }).click();
  expect(writes).toEqual([]);
  await archive.getByLabel('I confirm this change.').check();
  await archive.getByRole('button', { name: 'Confirm change' }).click();
  await expect(archive).toBeHidden();
  await page.getByLabel('Show archived').check();
  await expect(page.getByRole('row').filter({ hasText: 'Empty Building' })).toContainText('Archived');
  await page.getByRole('button', { name: 'More actions for Sample Building 0' }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const remove = page.getByRole('dialog', { name: 'Delete building' });
  await remove.getByLabel('Reason for change').fill('Duplicate empty building');
  await remove.getByLabel('I confirm this change.').check();
  await remove.getByRole('button', { name: 'Confirm change' }).click();
  await expect(page.getByRole('button', { name: 'Sample Building 0', exact: true })).toHaveCount(0);
  expect(writes).toEqual([
    { path: properties + '/empty/archive', version: '4', reason: 'This building is no longer rented' },
    { path: properties + '/sample-0/delete', version: '4', reason: 'Duplicate empty building' },
  ]);
  await page.getByRole('button', { name: 'More actions for Joint Building' }).click();
  await page.getByRole('menuitem', { name: 'Ownership', exact: true }).click();
  const draft = page.getByRole('button', { name: 'Draft ownership arrangement' });
  await expect(draft).toBeVisible();
  const bounds = (await draft.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
});

test('PROP-004 LP-16: read-only access can view ownership and rooms without building write actions', async ({ page }) => {
  await fixture(page, true);
  await expect(page.getByRole('button', { name: 'Add building', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'More actions for Empty Building' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Ownership', 'View rooms']);
});
