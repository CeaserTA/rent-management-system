import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const owner = JSON.parse(readFileSync('../../.cache/phase3/fixtures.json', 'utf8'));
const base = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (owner.label !== 'SYNTHETIC_PHASE_3_ONLY' || base.label !== 'SYNTHETIC_PHASE_1_ONLY')
  throw new Error('Synthetic local fixtures only');
const day = (n = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
async function login(page: Page, email = owner.email, password = owner.password) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  const mobileLandlord = (page.viewportSize()?.width ?? 1440) <= 760 && email === owner.email;
  if (mobileLandlord) await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  const selected = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  await expect(selected).toBeVisible();
  const accountName =
    'Synthetic Phase 3 account ' + owner.email.slice('phase3-'.length).split('@')[0];
  const option = selected
    .locator('option')
    .filter({ hasText: accountName + ' · ' + (email === owner.email ? 'landlord' : 'coowner') });
  await expect(option).toHaveCount(1);
  await selected.selectOption((await option.getAttribute('value')) as string);
  if (mobileLandlord) {
    await expect(page.locator('#landlord-navigation select')).toBeEnabled();
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  }
  if (email === owner.email)
    await page
      .getByRole('navigation', { name: 'Landlord workspace' })
      .getByRole('link', { name: 'Buildings', exact: true })
      .click();
  await expect(page.getByRole('region', { name: 'Building portfolio' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh buildings', exact: true })).toBeEnabled();
}
const portfolio = (page: Page) => page.getByRole('region', { name: 'Building portfolio' });
async function createProperty(page: Page, name: string) {
  await portfolio(page).getByRole('button', { name: 'Add building', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Building name', { exact: true }).fill(name);
  await d.getByLabel('Total floors', { exact: true }).fill('4');
  await d.getByLabel('Total parking slots', { exact: true }).fill('12');
  await d.getByLabel('Street address', { exact: true }).fill('Synthetic Browser Street');
  await d.getByLabel('City', { exact: true }).fill('Jinja');
  await d.getByLabel('Building currency', { exact: true }).selectOption('RWF');
  const coOwners = d.getByLabel('This building has co-owners');
  if (await coOwners.isVisible()) await coOwners.check();
  await d.getByRole('button', { name: 'Save building', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(portfolio(page).getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(portfolio(page).getByText('RWF', { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(portfolio(page).getByText(/Floors: 4 .*Parking slots: 12/)).toBeVisible();
  await portfolio(page).getByRole('tab', { name: /^Ownership/ }).click();
  await expect(
    portfolio(page).getByRole('button', { name: 'Draft ownership arrangement', exact: true }),
  ).toBeEnabled();
}
async function sole(page: Page) {
  await portfolio(page).getByRole('tab', { name: /^Ownership/ }).click();
  await portfolio(page)
    .getByRole('button', { name: 'Draft ownership arrangement', exact: true })
    .click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Ownership starts', { exact: true }).fill(day(-2));
  await d.getByLabel('Ownership party 1', { exact: true }).selectOption(owner.landlordPartyId);
  await d.getByRole('button', { name: 'Save ownership draft', exact: true }).click();
  await expect(d).toBeHidden();
  await portfolio(page)
    .getByRole('button', { name: 'Activate ownership', exact: true })
    .last()
    .click();
  d = page.getByRole('dialog');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm ownership activation', exact: true }).click();
  await expect(d).toBeHidden();
  await portfolio(page).getByRole('button', { name: 'Activate building', exact: true }).click();
  const notification = page.getByRole('status').filter({ hasText: 'Building successfully activated.' });
  await expect(notification).toBeVisible();
  await expect(notification).toBeHidden({ timeout: 7000 });
}
async function unit(page: Page, name = 'Browser Unit') {
  await portfolio(page).getByRole('tab', { name: /^Rental rooms/ }).click();
  await portfolio(page).getByRole('button', { name: 'Add room', exact: true }).first().click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Room name', { exact: true }).fill(name);
  await d.getByLabel('Base rent', { exact: true }).fill('450000');
  await d.getByLabel('Default security deposit', { exact: true }).fill('450000');
  await d.getByRole('button', { name: 'Save room', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(portfolio(page).getByRole('row').filter({ hasText: name })).toBeVisible();
}
test('PROP-001 PROP-004 PROP-005 PROP-009 OWN-009 LP-16/17: connected sole building, unit and reservation cancellation', async ({
  page,
}) => {
  await login(page);
  await createProperty(page, 'Browser Sole ' + randomUUID());
  await sole(page);
  await unit(page);
  await portfolio(page).getByRole('button', { name: 'Reserve room', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Reservation starts', { exact: true }).fill(day());
  await d.getByLabel('Reservation ends (exclusive)', { exact: true }).fill(day(3));
  await d
    .getByLabel('Hold expires (your device time)', { exact: true })
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await d.getByLabel('Reservation reason', { exact: true }).fill('Synthetic browser hold');
  await d.getByRole('button', { name: 'Create reservation', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(portfolio(page).getByRole('row').filter({ hasText: 'Browser Unit' })).toContainText(
    'Reserved',
  );
  await portfolio(page)
    .getByRole('button', { name: 'More actions for Browser Unit', exact: true })
    .click();
  await page.getByRole('menuitem', { name: /View reservations/ }).click();
  await portfolio(page).getByRole('button', { name: 'Cancel reservation', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Reason for change', { exact: true }).fill('Synthetic browser cancellation');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm change', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(portfolio(page).getByRole('row').filter({ hasText: 'Browser Unit' })).toContainText(
    'Vacant',
  );
  await page.screenshot({ path: '../../.cache/phase3-property-desktop.png', fullPage: true });
});
test('OWN-009 ACC-009 ACC-011 LP-17: connected joint successor keeps the original sole shares', async ({
  page,
}) => {
  await login(page);
  await createProperty(page, 'Browser Joint ' + randomUUID());
  await sole(page);
  await portfolio(page).getByRole('tab', { name: /^Ownership/ }).click();
  await portfolio(page)
    .getByRole('button', { name: 'Draft ownership arrangement', exact: true })
    .click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Ownership starts', { exact: true }).fill(day(10));
  await d.getByLabel('Share percentage 1', { exact: true }).fill('60');
  await d.getByRole('button', { name: 'Add ownership share', exact: true }).click();
  await d.getByLabel('Ownership party 2', { exact: true }).selectOption(owner.coPartyId);
  await d.getByLabel('Share percentage 2', { exact: true }).fill('40');
  await expect(d.getByText(/Total: 100%/)).toBeVisible();
  await d.getByRole('button', { name: 'Save ownership draft', exact: true }).click();
  await expect(d).toBeHidden();
  await portfolio(page).getByRole('button', { name: 'Activate ownership', exact: true }).click();
  d = page.getByRole('dialog');
  const previous = d.getByLabel('Earlier arrangement to close', { exact: true });
  await previous.selectOption({ index: 1 });
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm ownership activation', exact: true }).click();
  await expect(d).toBeHidden();
  const region = portfolio(page);
  await expect(region.getByRole('row').filter({ hasText: 'Retired' })).toContainText('100%');
  await expect(region.getByRole('row').filter({ hasText: '60%' })).toContainText('40%');
});
test('OWN-008 AUTH-004 PROP-012 LP-16/17: co-owner sees the explicitly granted building without management controls', async ({
  page,
}) => {
  await login(page, base.users.unlinked.email, base.users.unlinked.password);
  const region = portfolio(page);
  await expect(region.getByRole('button', { name: 'Add building', exact: true })).toHaveCount(0);
  await expect(
    region.locator('.property-list-card tbody tr'),
  ).toHaveCount(1);
  await expect(region.getByRole('button', { name: 'Edit building', exact: true })).toHaveCount(0);
  await expect(region.getByRole('button', { name: 'Add room', exact: true })).toHaveCount(0);
  await region.getByRole('tab', { name: /^Ownership/ }).click();
  await expect(
    region.getByRole('button', { name: 'Draft ownership arrangement', exact: true }),
  ).toHaveCount(0);
});
test('PROP-001 PROP-007 LP-16: mobile building editing, archive confirmation and selected accessibility checks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const name = 'Browser Mobile ' + randomUUID();
  await createProperty(page, name);
  await portfolio(page).getByRole('button', { name: 'Edit building', exact: true }).click();
  let d = page.getByRole('dialog');
  await expect(d.getByText('Changes are saved in this browser preview only.')).toHaveCount(0);
  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  ).toBeTruthy();
  await page.screenshot({ path: '../../.cache/phase3-property-mobile.png', fullPage: true });
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await portfolio(page).getByRole('button', { name: 'Archive building', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Reason for change', { exact: true }).fill('Synthetic mobile archive');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm change', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    portfolio(page).getByText('Building archived. Use the archive filter to view its history.', {
      exact: true,
    }),
  ).toBeVisible();
});

test('AUTH-007 ACC-006 LP-16: delayed landlord refresh cannot overwrite a same-account tenant context', async ({
  page,
}) => {
  await login(page);
  let holdNext = true,
    intercepted = false,
    release!: () => void,
    responded!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const responseDone = new Promise<void>((resolve) => {
    responded = resolve;
  });
  await page.route(
    '**/api/v1/accounts/' + owner.accountId + '/foundation/resources*',
    async (route) => {
      if (!holdNext) {
        await route.continue();
        return;
      }
      holdNext = false;
      const response = await route.fetch();
      intercepted = true;
      await waiting;
      await route.fulfill({ response });
      responded();
    },
  );
  try {
    await createProperty(page, 'Browser delayed context ' + randomUUID());
    await expect.poll(() => intercepted).toBeTruthy();
    await page
      .getByRole('combobox', { name: 'Authorized landlord account', exact: true })
      .selectOption(owner.tenantContextId);
    await expect(portfolio(page)).toHaveCount(0);
    const parents = page.getByRole('combobox', { name: 'Authorized parent record', exact: true });
    await expect(parents.locator('option')).toHaveText(['Synthetic same-account tenant parent']);
    release();
    await responseDone;
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    await expect(parents.locator('option')).toHaveText(['Synthetic same-account tenant parent']);
  } finally {
    release();
  }
});
