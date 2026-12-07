import { expect, test, type Page } from '@playwright/test';

async function createBuilding(page: Page, scenario: 'manual' | 'sole' | 'coowners' | 'blocked') {
  const account = { id: 'building-fixture', name: 'Rental workspace', currency: 'RWF', timezone: 'Africa/Kampala' };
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
      if (scenario === 'sole' || scenario === 'blocked') expect(request.postDataJSON().autoActivateSoleOwner).toBe(true);
      else expect(request.postDataJSON().autoActivateSoleOwner).toBeUndefined();
      building = scenario === 'sole' ? { ...draft, state: 'active', version: 3 } : draft;
      return route.fulfill({ json: { data: {
        ...building,
        ...(scenario === 'blocked' ? { activationWarning: 'Ownership needs review before this building can be activated.' } : {}),
      } } });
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
        canAutoActivateSoleOwner: scenario !== 'manual',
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
  await expect(form.getByLabel('Building currency')).toHaveCount(0);
  await form.getByLabel('Building name').fill(draft.name);
  await form.getByLabel('Total floors').fill('2');
  await form.getByLabel('Total parking slots').fill('0');
  await form.getByLabel('Street address').fill(draft.addressLine1);
  await form.getByLabel('City', { exact: true }).fill(draft.city);
  if (scenario === 'coowners') await form.getByLabel('This building has co-owners').check();
  await form.getByRole('button', { name: 'Save building' }).click();
  if (scenario === 'sole') await expect(portfolio.getByRole('button', { name: draft.name, exact: true })).toBeVisible();
  else await expect(page.getByRole('dialog', { name: draft.name })).toBeVisible();
  return portfolio;
}

test('PROP-004 LP-16: an RWF building shows a temporary activation confirmation', async ({ page }) => {
  const portfolio = await createBuilding(page, 'manual');
  await page.getByRole('button', { name: 'Close panel' }).click();
  const actions = portfolio.getByRole('button', { name: 'More actions for Kigali Court' });
  await page.clock.install();
  await actions.click();
  await page.getByRole('menuitem', { name: 'Activate', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: 'Building successfully activated.' });
  await expect(notice).toBeVisible();
  await expect(portfolio.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(7000);
  await expect(notice).toBeHidden();
  await actions.click();
  await expect(page.getByRole('menuitem', { name: 'Activate', exact: true })).toHaveCount(0);
});

test('OWN-009 LP-16/17: save an active sole-owner building and keep the ownership history reachable', async ({ page }) => {
  const portfolio = await createBuilding(page, 'sole');
  await expect(page.getByRole('status').filter({ hasText: 'Building saved and activated.' })).toBeVisible();
  await portfolio.getByRole('button', { name: 'More actions for Kigali Court' }).click();
  await expect(page.getByRole('menuitem', { name: 'Activate', exact: true })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Ownership', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Kigali Court' });
  await expect(detail.getByRole('tab', { name: 'Ownership', selected: true })).toBeVisible();
  await expect(detail.getByRole('tab', { name: 'Rental rooms' })).toHaveCount(0);
});

test('choosing co-owners opens the manual ownership workflow', async ({ page }) => {
  await createBuilding(page, 'coowners');
  const detail = page.getByRole('dialog', { name: 'Kigali Court' });
  await expect(detail.getByRole('tab', { name: 'Ownership', selected: true })).toBeVisible();
  await expect(detail.getByText('Building saved. Configure valid ownership before activation.')).toBeVisible();
});

test('a blocked automatic building activation explains the saved draft state', async ({ page }) => {
  await createBuilding(page, 'blocked');
  const detail = page.getByRole('dialog', { name: 'Kigali Court' });
  await expect(detail.getByText('Ownership needs review before this building can be activated.')).toBeVisible();
  await expect(detail.getByText('Building saved. Configure valid ownership before activation.')).toBeVisible();
});
