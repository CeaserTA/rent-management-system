import { expect, test } from '@playwright/test';

test('PROP-004 LP-16: an RWF building shows a temporary activation confirmation', async ({ page }) => {
  const account = { id: 'building-fixture', name: 'Rental workspace', currency: 'UGX', timezone: 'Africa/Kampala' };
  const context = { accountId: account.id, accountName: account.name, contextId: 'landlord', contextType: 'membership', role: 'landlord' };
  const user = { id: 'fixture-user', displayName: 'Landlord', email: 'landlord@example.test' };
  const root = `/accounts/${account.id}`;
  const properties = `${root}/properties`;
  const buildingPath = `${properties}/test-building`;
  const draft = {
    id: 'test-building', name: 'Kigali Court', city: 'Kigali', addressLine1: 'Test Street',
    propertyType: 'apartment_building', currency: 'RWF', state: 'draft', version: 1,
    totalFloors: 2, totalParkingSlots: 0, manage: true, ownershipReady: true,
    units: 0, vacant: 0, reserved: 0, occupied: 0,
  };
  let building: typeof draft | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice('/api/v1'.length);
    if (path === properties && request.method() === 'POST') {
      expect(request.postDataJSON()).toMatchObject({ name: draft.name, currency: 'RWF' });
      building = draft;
      return route.fulfill({ json: { data: building } });
    }
    if (path === `${buildingPath}/activate`) {
      expect(request.headers()['if-match']).toBe('1');
      building = { ...draft, state: 'active', version: 2 };
      return route.fulfill({ json: { data: building } });
    }
    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [`${root}/subscription`]: { state: 'active', planName: 'Starter', features: ['buildings'] },
      [`${root}/foundation`]: { account, role: 'landlord', services: {}, domainModulesConnected: true },
      [`${root}/foundation/resources`]: [],
      [`${root}/files`]: [],
      [`${properties}/capabilities`]: {
        readProperties: true, createProperty: true, ownershipParties: [],
        currencies: [{ code: 'RWF', minorUnits: 0 }, { code: 'UGX', minorUnits: 0 }, { code: 'USD', minorUnits: 2 }],
      },
      [properties]: { items: building ? [building] : [], nextAfter: null },
      [`${buildingPath}/units`]: [],
      [`${buildingPath}/ownership`]: [],
    };
    await route.fulfill({ json: { data: responses[path] ?? null } });
  });

  await page.goto('/connected#properties');
  const portfolio = page.getByRole('region', { name: 'Building portfolio' });
  await portfolio.getByRole('button', { name: 'Add building', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: 'Add building' });
  const currency = form.getByLabel('Building currency');
  await expect(currency).toHaveValue('UGX');
  await currency.selectOption('RWF');
  await form.getByLabel('Building name').fill(draft.name);
  await form.getByLabel('Total floors').fill('2');
  await form.getByLabel('Total parking slots').fill('0');
  await form.getByLabel('Street address').fill(draft.addressLine1);
  await form.getByLabel('City', { exact: true }).fill(draft.city);
  await form.getByRole('button', { name: 'Save building' }).click();
  await portfolio.getByRole('button', { name: 'Activate building', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: 'Building successfully activated.' });
  await expect(notice).toBeVisible();
  await expect(notice).toBeHidden({ timeout: 7000 });
  await expect(portfolio.getByRole('heading', { name: draft.name, exact: true })).toBeVisible();
  await expect(portfolio.getByRole('button', { name: 'Activate building', exact: true })).toBeHidden();
});
