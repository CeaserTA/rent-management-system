import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
const base = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8')),
  owner = JSON.parse(readFileSync('../../.cache/phase2/fixtures.json', 'utf8'));
if (base.label !== 'SYNTHETIC_PHASE_1_ONLY' || owner.label !== 'SYNTHETIC_PHASE_2_ONLY')
  throw new Error('Only synthetic development accounts are allowed.');
const pass = randomUUID() + '-' + randomUUID();
async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  if (email === base.users.operator.email) {
    await expect(page.getByRole('heading', { name: 'Landlord accounts', exact: true })).toBeVisible();
    return;
  }
  await expect(
    page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
  ).toBeEnabled();
}
async function select(page: Page, accountName?: string) {
  const selector = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  if (accountName) {
    const options = await selector
      .locator('option')
      .evaluateAll((nodes) =>
        nodes.map((n) => ({ value: (n as HTMLOptionElement).value, label: n.textContent ?? '' })),
      );
    const item = options.find((x) => x.label.includes(accountName));
    expect(item).toBeTruthy();
    await selector.selectOption(item!.value);
  } else {
    const options = await selector
      .locator('option')
      .evaluateAll((nodes) =>
        nodes.map((n) => ({ value: (n as HTMLOptionElement).value, label: n.textContent ?? '' })),
      );
    const item =
      options.find((x) => x.label.includes(owner.accountId)) ??
      options.find((x) => x.value && x.label.includes('Synthetic updated account'));
    expect(item).toBeTruthy();
    await selector.selectOption(item!.value);
  }
  if (await page.locator('#landlord-navigation').count())
    await page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Team & access', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ownership parties', exact: true })).toBeVisible();
}
async function inviteUrl(email: string, invitationId?: string) {
  const directory = '../../.cache/phase2/invitations',
    end = Date.now() + 10000;
  while (Date.now() < end) {
    if (existsSync(directory))
      for (const name of readdirSync(directory)) {
        try {
          const item = JSON.parse(readFileSync(join(directory, name), 'utf8'));
          if (item.to === email && (!invitationId || item.invitationId === invitationId))
            return item.url as string;
        } catch {}
      }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Synthetic invitation was not written to the local development inbox.');
}
async function provision(page: Page, email: string, name: string) {
  await page.getByRole('button', { name: 'Provision account', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Account name', { exact: true }).fill(name);
  await d.getByLabel('Principal name', { exact: true }).fill('Browser principal');
  await d.getByLabel('Principal email', { exact: true }).fill(email);
  await d.getByLabel('Landlord legal name', { exact: true }).fill('Browser Principal Legal');
  const provisioning = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/platform/accounts') && r.request().method() === 'POST',
  );
  await d.getByRole('button', { name: 'Create account and invitation', exact: true }).click();
  const created = (await (await provisioning).json()).data;
  await expect(d).toBeHidden();
  await page
    .getByLabel('Account administration')
    .getByRole('textbox', { name: 'Search records', exact: true })
    .first()
    .fill(name);
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Awaiting principal');
  const setupLink = await page.getByLabel('Landlord setup link', { exact: true }).inputValue();
  expect(setupLink).toBe(created.invitation.setupUrl);
  return setupLink;
}
test('ACC-010 AUTH-005 LP-13: browser provisions a draft and the new intended principal accepts', async ({
  page,
}) => {
  const id = randomUUID(),
    email = 'browser-principal-' + id + '@example.test',
    name = 'Browser Account ' + id;
  await login(page, base.users.operator.email, base.users.operator.password);
  const invitation = await provision(page, email, name);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.goto(invitation);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.getByLabel('New account password', { exact: true }).fill(pass);
  await page.getByLabel('Confirm account password', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(
    page.getByText('Invitation accepted. Sign in to open your account.', { exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await login(page, email, pass);
  await select(page, name);
  await expect(page.getByRole('cell').filter({ hasText: 'Browser Principal Legal' })).toBeVisible();
});
test('ACC-010 AUTH-005 LP-13: an existing pending account gets a shareable replacement setup link', async ({ page, context }) => {
  const id = randomUUID(), name = 'Shareable Setup ' + id, email = 'shareable-' + id + '@example.test';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page, base.users.operator.email, base.users.operator.password);
  const original = await provision(page, email, name);
  await page.reload();
  await expect(page.getByRole('complementary', { name: 'Platform navigation' })).toBeVisible();
  await page.getByLabel('Account administration').getByRole('textbox', { name: 'Search records', exact: true }).fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByRole('button', { name: 'Generate setup link', exact: true }).click();
  const link = page.getByLabel('Landlord setup link', { exact: true });
  await expect(link).toBeVisible();
  const replacement = await link.inputValue();
  expect(replacement).not.toBe(original);
  await page.getByRole('button', { name: 'Copy setup link', exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(replacement);
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Open setup link', exact: true }).click();
  const popup = await opened;
  await expect(popup.getByRole('heading', { name, exact: true })).toBeVisible();
  await popup.close();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.goto(original);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Invitation is invalid');
  await page.goto(replacement);
  await page.getByLabel('New account password', { exact: true }).fill(pass);
  await page.getByLabel('Confirm account password', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(page.getByText('Invitation accepted. Sign in to open your account.', { exact: true })).toBeVisible();
  await login(page, email, pass);
  await select(page, name);
});

test('ACC-010 AUTH-004 LP-13: real platform dashboard is responsive and sessions remain available', async ({ page }) => {
  await login(page, base.users.operator.email, base.users.operator.password);
  await expect(page.getByText('Frontend preview', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Preview role' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Authorized landlord account' })).toHaveCount(0);
  await page.screenshot({ path: '../../.cache/admin-dashboard-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(accessibility.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))).toEqual([]);
  await page.screenshot({ path: '../../.cache/admin-dashboard-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Your sessions', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your sessions', exact: true })).toBeVisible();
  await expect(page.getByText('Current session', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Landlord accounts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Landlord accounts', exact: true })).toBeVisible();
});

test('AUTH-003 ACC-004 LP-14: invited staff permissions and immediate revocation work through the real UI', async ({
  page,
  browser,
}) => {
  const id = randomUUID(),
    email = 'browser-staff-' + id + '@example.test',
    name = 'Browser Staff ' + id;
  await login(page, owner.email, owner.password);
  await select(page);
  await page.getByRole('button', { name: 'Invite member', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Member name', { exact: true }).fill(name);
  await d.getByLabel('Member email', { exact: true }).fill(email);
  await d.getByLabel('View ownership-party profiles', { exact: true }).check();
  await d.getByRole('button', { name: 'Create invitation', exact: true }).click();
  await expect(d).toBeHidden();
  const context = await browser.newContext(),
    staffPage = await context.newPage();
  try {
    await staffPage.goto(await inviteUrl(email));
    await staffPage.getByLabel('New account password', { exact: true }).fill(pass);
    await staffPage.getByLabel('Confirm account password', { exact: true }).fill(pass);
    await staffPage.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await expect(
      staffPage.getByText('Invitation accepted. Sign in to open your account.', { exact: true }),
    ).toBeVisible();
    await login(staffPage, email, pass);
    await select(staffPage);
    await expect(
      staffPage.getByRole('button', { name: 'Add ownership party', exact: true }),
    ).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
    ).toBeEnabled();
    await select(page);
    let row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: 'Edit permissions', exact: true }).click();
    d = page.getByRole('dialog');
    await d.getByLabel('Manage ownership-party profiles', { exact: true }).check();
    await d.getByRole('button', { name: 'Save permissions', exact: true }).click();
    await expect(d).toBeHidden();
    await staffPage.reload();
    await expect(
      staffPage.getByRole('combobox', { name: 'Authorized landlord account', exact: true }),
    ).toBeEnabled();
    await select(staffPage);
    await expect(
      staffPage.getByRole('button', { name: 'Add ownership party', exact: true }),
    ).toBeVisible();
    row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: 'Revoke access', exact: true }).click();
    d = page.getByRole('dialog');
    await d.getByLabel('Revocation reason', { exact: true }).fill('End browser test delegation');
    await d.getByRole('checkbox').check();
    await d.getByRole('button', { name: 'Confirm revocation', exact: true }).click();
    await expect(d).toBeHidden();
    await expect(row).toContainText('Revoked');
    await staffPage.getByRole('button', { name: 'Add ownership party', exact: true }).click();
    const denied = staffPage.getByRole('dialog');
    await denied.getByLabel('Legal name', { exact: true }).fill('Denied after revocation');
    await denied.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(denied.getByRole('alert')).toContainText('Sign in again');
    await page.screenshot({ path: '../../.cache/phase2-team-desktop.png', fullPage: true });
  } finally {
    await context.close();
  }
});
test('OWN-001 OWN-002 OWN-008 LP-15: browser creates, edits and archives a party without granting login', async ({
  page,
}) => {
  const name = 'Browser Party ' + randomUUID();
  await login(page, owner.email, owner.password);
  await select(page);
  await page.getByRole('button', { name: 'Add ownership party', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Legal name', { exact: true }).fill(name);
  await d.getByLabel('Email', { exact: true }).fill('party@example.test');
  await d.getByLabel('Phone', { exact: true }).fill('000-synthetic');
  await d.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(d).toBeHidden();
  let row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Edit party', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Address', { exact: true }).fill('Synthetic address');
  await d.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(d).toBeHidden();
  await row.getByRole('button', { name: 'Edit party', exact: true }).click();
  d = page.getByRole('dialog');
  await expect(d.getByLabel('Address', { exact: true })).toHaveValue('Synthetic address');
  await d.getByLabel('Party status', { exact: true }).selectOption('archived');
  await d.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(row).toContainText('Archived');
});
test('AUTH-005 ACC-010 LP-13: existing principal signs in through the invitation fragment flow', async ({
  page,
}) => {
  const name = 'Existing Principal ' + randomUUID();
  await login(page, base.users.operator.email, base.users.operator.password);
  const url = await provision(page, owner.email, name);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.goto(url);
  await page.getByRole('link', { name: 'Sign in to accept', exact: true }).click();
  await page.getByLabel('Email address', { exact: true }).fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(owner.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/invitation#token=*');
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(
    page.getByText('Invitation accepted. Sign in to open your account.', { exact: true }),
  ).toBeVisible();
  await login(page, owner.email, owner.password);
  await select(page, name);
  await page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Landlord profile', exact: true })).toBeVisible();
});

test('OWN-001 AUTH-003 LP-14/15: mobile account administration and invitation form are accessible', async ({
  page,
}) => {
  await login(page, owner.email, owner.password);
  await select(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Invite member', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('Changes are saved in this browser preview only.')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.screenshot({ path: '../../.cache/phase2-invitation-mobile.png', fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
