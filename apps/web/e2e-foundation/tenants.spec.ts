import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
const fixture = JSON.parse(readFileSync('../../.cache/phase4/fixtures.json', 'utf8'));
const base = JSON.parse(readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
if (fixture.label !== 'SYNTHETIC_PHASE_4_ONLY' || base.label !== 'SYNTHETIC_PHASE_1_ONLY')
  throw new Error('Synthetic local data only.');
const region = (page: Page) => page.getByRole('region', { name: 'Tenant records' });
async function login(
  page: Page,
  email = fixture.email,
  password = fixture.password,
  role = 'landlord',
) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await page.waitForURL('**/connected');
  const select = page.getByRole('combobox', { name: 'Authorized landlord account', exact: true });
  await expect(select).toBeEnabled();
  await select.selectOption({ label: fixture.accountName + ' · ' + role });
  if (role === 'landlord')
    await page.getByRole('navigation', { name: 'Landlord workspace' }).getByRole('link', { name: 'Tenants', exact: true }).click();
  if (role === 'tenant')
    await expect(page.getByRole('region', { name: 'My tenant portal' })).toBeVisible();
  else {
    await expect(region(page)).toBeVisible();
    await expect(
      region(page).getByRole('button', { name: 'Refresh tenants', exact: true }),
    ).toBeEnabled();
  }
}
async function create(
  page: Page,
  name: string,
  email = 'browser-tenant-' + randomUUID() + '@example.test',
) {
  await region(page).getByRole('button', { name: 'Add tenant', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Tenant full name', { exact: true }).fill(name);
  await d.getByLabel('Tenant phone', { exact: true }).fill('+999000000011');
  await d.getByLabel('Tenant email', { exact: true }).fill(email);
  await d.getByRole('button', { name: 'Save tenant profile', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(region(page).getByRole('heading', { name, exact: true })).toBeVisible();
  return email;
}
async function identity(page: Page, value: string) {
  await region(page).getByRole('button', { name: 'Record identity', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Issuing country code', { exact: true }).fill('UG');
  await d.getByLabel('Identity identifier', { exact: true }).fill(value);
  await d
    .getByLabel('Identity change reason', { exact: true })
    .fill('Synthetic browser identity only');
  await d.getByRole('button', { name: 'Save protected identity', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    region(page).getByRole('button', { name: 'Record verification', exact: true }),
  ).toBeVisible();
}
async function changeState(page: Page) {
  await region(page).getByRole('button', { name: 'Change tenant status', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('New tenant status', { exact: true }).selectOption('active');
  await d.getByLabel('Reason for change', { exact: true }).fill('Synthetic activation');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm tenant status', exact: true }).click();
  return d;
}
async function invitationUrl(id: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const folder = '../../.cache/phase2/invitations';
    if (existsSync(folder))
      for (const file of readdirSync(folder)) {
        if (!file.endsWith('.json')) continue;
        try {
          const item = JSON.parse(readFileSync(join(folder, file), 'utf8'));
          if (item.invitationId === id) {
            expect(item.kind).toBe('LOCAL_DEVELOPMENT_TENANT_INVITATION_NOT_SENT');
            return item.url as string;
          }
        } catch {}
      }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The synthetic invitation was not spooled.');
}
test('TEN-001 TEN-004 TEN-013 LP-18 LP-19: connected profile, protected identity, verification and activation', async ({
  page,
}) => {
  await login(page);
  const name = 'Browser verified tenant ' + randomUUID(),
    identifier = 'SYNTHETIC-BROWSER-' + randomUUID();
  await create(page, name);
  let d = await changeState(page);
  await expect(d.getByRole('alert')).toContainText('Verify the current identity');
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await identity(page, identifier);
  await region(page).getByRole('button', { name: 'Reveal identifier', exact: true }).click();
  await expect(region(page).getByLabel('Revealed identifier')).toHaveText(
    identifier.replace(/-/g, '').toUpperCase(),
  );
  await region(page).getByRole('button', { name: 'Hide identifier', exact: true }).click();
  await expect(region(page).getByLabel('Revealed identifier')).toHaveCount(0);
  await region(page).getByRole('button', { name: 'Record verification', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Verification result', { exact: true }).selectOption('verified');
  await d
    .getByLabel('Protected verification notes', { exact: true })
    .fill('Synthetic visual identity review');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Save verification result', exact: true }).click();
  await expect(d).toBeHidden();
  d = await changeState(page);
  await expect(d).toBeHidden();
  await expect(region(page).getByText('Tenant status updated.', { exact: true })).toBeVisible();
  await page.screenshot({ path: '../../.cache/phase4-tenants-desktop.png', fullPage: true });
});
test('TEN-013 AUTH-008 LP-19: landlord exception reason, explicit no-expiry and revocation are connected', async ({
  page,
}) => {
  await login(page);
  await create(page, 'Browser exception tenant ' + randomUUID());
  await region(page)
    .getByRole('button', { name: 'Authorize identity exception', exact: true })
    .click();
  let d = page.getByRole('dialog');
  await d
    .getByLabel('Reason for change', { exact: true })
    .fill('Synthetic documented exception reason');
  await d.getByRole('checkbox', { name: 'No expiry for this exception', exact: true }).check();
  await d.getByRole('checkbox', { name: 'I confirm this change.', exact: true }).check();
  await d.getByRole('button', { name: 'Confirm identity exception', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    region(page).getByText('Synthetic documented exception reason', { exact: true }),
  ).toBeVisible();
  d = await changeState(page);
  await expect(d).toBeHidden();
  await region(page)
    .getByRole('button', { name: 'Revoke identity exception', exact: true })
    .click();
  d = page.getByRole('dialog');
  await d.getByLabel('Reason for change', { exact: true }).fill('Synthetic revocation');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Confirm change', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(region(page).getByText(/Current identity is pending or rejected/)).toBeVisible();
});
test('AUTH-006 TEN-010 TEN-012 LP-19 LP-20: intended recipient accepts and edits only their own contacts on mobile', async ({
  page,
}) => {
  await login(page);
  const name = 'Browser invited tenant ' + randomUUID(),
    email = await create(page, name),
    password = randomUUID() + '-' + randomUUID();
  const waiting = page.waitForResponse(
    (r) => r.url().endsWith('/portal-invitations') && r.request().method() === 'POST',
  );
  await region(page).getByRole('button', { name: 'Invite to tenant portal', exact: true }).click();
  const created = (await (await waiting).json()).data;
  const url = await invitationUrl(created.id);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.goto(url);
  await page.getByLabel('New account password', { exact: true }).fill(password);
  await page.getByLabel('Confirm account password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(
    page.getByText('Invitation accepted. Sign in to open your account.', { exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, email, password, 'tenant');
  const portal = page.getByRole('region', { name: 'My tenant portal' });
  await expect(portal.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(region(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reveal identifier', exact: true })).toHaveCount(0);
  await portal.getByRole('button', { name: 'Edit my contact details', exact: true }).click();
  const d = page.getByRole('dialog');
  await expect(d.getByLabel('Tenant full name', { exact: true })).toHaveCount(0);
  await d.getByLabel('Tenant phone', { exact: true }).fill('+999000000012');
  await d.getByLabel('Preferred language', { exact: true }).fill('sw');
  await d.getByRole('button', { name: 'Save my contact details', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(portal.getByText(/999000000012/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  ).toBeTruthy();
  await page.screenshot({ path: '../../.cache/phase4-tenant-portal-mobile.png', fullPage: true });
});
test('TEN-014 FILE-003 LP-18: native identity-copy upload stays quarantined without claiming scanner acceptance', async ({
  page,
}) => {
  await login(page);
  await create(page, 'Browser copy tenant ' + randomUUID());
  await identity(page, 'SYNTHETIC-COPY-' + randomUUID());
  await region(page)
    .getByLabel('Identity document copy', { exact: true })
    .setInputFiles({
      name: 'synthetic-private-copy.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nSYNTHETIC IDENTITY ONLY\n'),
    });
  await region(page).getByRole('button', { name: 'Upload identity copy', exact: true }).click();
  await expect(
    region(page).getByRole('row').filter({ hasText: 'synthetic-private-copy.pdf' }),
  ).toContainText('quarantine');
  await expect(
    region(page).getByRole('button', { name: 'Attach identity copy', exact: true }),
  ).toHaveCount(0);
  await expect(
    region(page).getByRole('button', { name: 'Download identity copy', exact: true }),
  ).toHaveCount(0);
});
test('TEN-012 AUTH-007 LP-18: delayed protected reveal cannot appear after another tenant is selected', async ({
  page,
}) => {
  await login(page);
  const one = 'Browser reveal one ' + randomUUID(),
    two = 'Browser reveal two ' + randomUUID();
  await create(page, one);
  await identity(page, 'SYNTHETIC-DELAYED-' + randomUUID());
  await create(page, two);
  async function select(name: string) {
    await region(page).getByLabel('Tenant search', { exact: true }).fill(name);
    await region(page).getByRole('button', { name: 'Apply tenant filters', exact: true }).click();
    await expect(region(page).getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await select(one);
  let entered = false,
    release!: () => void,
    finish!: () => void;
  const hold = new Promise<void>((r) => (release = r)),
    finished = new Promise<void>((r) => (finish = r));
  await page.route('**/identity/*/reveal', async (route) => {
    const response = await route.fetch();
    entered = true;
    await hold;
    await route.fulfill({ response });
    finish();
  });
  try {
    await region(page).getByRole('button', { name: 'Reveal identifier', exact: true }).click();
    await expect.poll(() => entered).toBeTruthy();
    await select(two);
    release();
    await finished;
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    await expect(region(page).getByLabel('Revealed identifier')).toHaveCount(0);
  } finally {
    release();
  }
});
test('TEN-013 TEN-012 AUTH-004 LP-18 LP-19: verifier-only staff controls exclude identity, profile and exception editing', async ({
  page,
}) => {
  await login(page, base.users.staff.email, base.users.staff.password, 'assistant');
  await expect(
    region(page).getByRole('button', { name: 'Record verification', exact: true }),
  ).toBeVisible();
  for (const name of [
    'Add tenant',
    'Edit tenant',
    'Record identity',
    'Reveal identifier',
    'Authorize identity exception',
    'Upload identity copy',
  ])
    await expect(region(page).getByRole('button', { name, exact: true })).toHaveCount(0);
  await region(page).getByRole('button', { name: 'Record verification', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Verification result', { exact: true }).selectOption('pending');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Save verification result', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    region(page).getByText('Identity verification recorded.', { exact: true }),
  ).toBeVisible();
});
