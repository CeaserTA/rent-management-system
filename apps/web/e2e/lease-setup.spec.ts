import { expect, test, type Page } from '@playwright/test';
import type { LeaseInput } from '../src/lib/leases-client';

const accountId = 'lease-setup-fixture';
const root = `/accounts/${accountId}`;
const leases = `${root}/leases`;
const leasePath = `${leases}/new-lease`;
const account = { id: accountId, name: 'Rental workspace', currency: 'UGX', timezone: 'Africa/Kampala' };
const user = { id: 'setup-landlord', displayName: 'Landlord', email: 'landlord@example.test' };
const context = { accountId, accountName: account.name, contextId: 'landlord', contextType: 'membership', role: 'landlord' };
const units = [
  { id: 'unit-1', propertyId: 'building-a', name: 'A-01', propertyName: 'Kigali Court', currency: 'UGX', baseRent: '450000.0000', defaultDeposit: '400000.0000' },
  { id: 'unit-2', propertyId: 'building-a', name: 'A-02', propertyName: 'Kigali Court', currency: 'UGX', baseRent: '500000.0000', defaultDeposit: '350000.0000' },
  { id: 'unit-3', propertyId: 'building-b', name: 'B-01', propertyName: 'Hill Court', currency: 'UGX', baseRent: '200000', defaultDeposit: '0' },
];

async function configure(page: Page, settings: { failure?: boolean; reservation?: boolean; activatePermission?: boolean; rejectFeePrecision?: boolean } = {}) {
  let saved: LeaseInput | undefined;
  let active = false;
  let activationRequests = 0;
  const hold = { id: 'existing-hold', version: 3, startOn: '2026-12-31', endExclusive: '2027-01-04' };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/api/v1'.length);
    if (path === leases && request.method() === 'POST') {
      if (settings.rejectFeePrecision) {
        return route.fulfill({ status: 400, json: { error: { message: 'Amount exceeds configured currency precision.' } } });
      }
      saved = request.postDataJSON();
      return route.fulfill({ json: { data: { id: 'new-lease', version: 1 } } });
    }
    if (path === `${leasePath}/activate`) {
      activationRequests++;
      expect(request.headers()['if-match']).toBe('1');
      expect(request.postDataJSON()).toMatchObject({ confirmed: true, reason: 'Initial lease created and activated' });
      if (settings.reservation) expect(request.postDataJSON()).toMatchObject({ reservationId: hold.id, reservationVersion: 3 });
      if (settings.failure) return route.fulfill({ status: 409, json: { error: { message: 'This room is already occupied.' } } });
      active = true;
      return route.fulfill({ json: { data: { id: 'new-lease', version: 2 } } });
    }
    if (path === `${root}/tenants` && request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ fullName: 'New Tenant', phone: '', email: 'new@example.test', preferredChannel: 'email', language: 'en' });
      return route.fulfill({ json: { data: { id: 'added-tenant', fullName: 'New Tenant' } } });
    }
    const lease = saved && {
      ...saved, id: 'new-lease', state: active ? 'active' : 'draft', storedState: active ? 'active' : 'draft',
      tenantName: saved.tenantId === 'added-tenant' ? 'New Tenant' : 'Sample Tenant',
      propertyName: 'Kigali Court', unitName: 'A-01', timezone: account.timezone, currency: 'UGX', version: active ? 2 : 1,
      previousLeaseId: null, today: '2026-12-04', terms: saved.terms, termsVersions: [saved.terms], events: [],
      deposit: { expectedAmount: saved.terms.deposit },
      permissions: { manage: true, activate: settings.activatePermission !== false, documents: false, moveout: false },
      conversionReservations: !active && settings.reservation ? [hold] : [],
    };
    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [`${root}/subscription`]: { state: 'active', planName: 'Starter', features: ['leases', 'tenants'] },
      [`${root}/foundation`]: { account, role: 'landlord', services: {}, domainModulesConnected: true },
      [`${root}/foundation/resources`]: [],
      [`${root}/files`]: [],
      [`${root}/tenants/capabilities`]: { createTenant: true },
      [`${leases}/capabilities`]: { readLeases: true, createLease: true },
      [`${leases}/options`]: { units, tenants: [{ id: 'tenant-1', fullName: 'Sample Tenant' }] },
      [leases]: { items: lease ? [lease] : [], nextAfter: null },
      [leasePath]: lease,
      [`${leasePath}/move-out`]: null,
      [`${leasePath}/schedule-preview`]: { items: [], nextIndex: null },
    };
    await route.fulfill({ json: { data: responses[path] ?? null } });
  });
  await page.goto('/connected#leases');
  await page.getByRole('button', { name: 'New lease', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: 'New lease', exact: true });
  const tenant = form.getByLabel('Tenant', { exact: true });
  const building = form.getByLabel('Building', { exact: true });
  const unit = form.getByLabel('Room', { exact: true });
  await expect(unit).toBeDisabled();
  await tenant.selectOption('tenant-1');
  await building.selectOption('building-a');
  await expect(unit.locator('option')).toHaveCount(3);
  await expect(unit.locator('option[value="unit-3"]')).toHaveCount(0);
  await unit.selectOption('unit-1');
  await form.getByLabel('Lease start date').fill('2026-12-31');
  return { form, tenant, unit, saved: () => saved, activationRequests: () => activationRequests };
}

test('LEASE-001 LP-21/22: first lease uses unit defaults and activates with one submit', async ({ page }) => {
  const fixture = await configure(page);
  const { form } = fixture;
  await expect(form.getByLabel('Rent per billing period')).toHaveValue('450000');
  await expect(form.getByLabel('Security deposit', { exact: true })).toHaveValue('400000');
  await expect(form.getByLabel('Billing cycle')).toBeHidden();
  await expect(form.getByLabel('Reason for lease change')).toHaveCount(0);
  await expect(form.getByRole('checkbox')).toHaveCount(0);
  await form.getByRole('button', { name: 'Save & activate' }).click();
  await expect(page.getByText('Lease created and activated for Sample Tenant in Kigali Court · A-01.')).toBeVisible();
  await expect(page.getByLabel('Reservation to convert')).toHaveCount(0);
  expect(fixture.saved()).toMatchObject({ endExclusive: null, reason: 'Initial lease details recorded', terms: {
    rent: '450000', deposit: '400000', billingCycle: 'monthly', dueDay: 31, graceDays: 0,
    feeEnabled: false, prorationRule: 'none', advancePeriods: 0,
  } });
  expect(fixture.activationRequests()).toBe(1);
});

test('lease setup preserves manual amounts and form state when adding a tenant and saving a draft', async ({ page }) => {
  const { form, tenant, unit, saved, activationRequests } = await configure(page);
  const rent = form.getByLabel('Rent per billing period');
  await rent.fill('333000');
  await unit.selectOption('unit-2');
  await expect(rent).toHaveValue('333000');
  await expect(form.getByLabel('Security deposit', { exact: true })).toHaveValue('350000');
  await tenant.selectOption('new-tenant');
  const add = page.getByRole('dialog', { name: 'Add new tenant' });
  await expect(add.getByLabel('Preferred contact channel')).toHaveCount(0);
  await add.getByLabel('Tenant full name').fill('New Tenant');
  await add.getByLabel('Tenant email').fill('new@example.test');
  await add.getByRole('button', { name: 'Save tenant' }).click();
  await expect(tenant).toHaveValue('added-tenant');
  await expect(unit).toHaveValue('unit-2');
  await expect(rent).toHaveValue('333000');
  await expect(form.getByLabel('Lease start date')).toHaveValue('2026-12-31');
  await form.getByText('More terms', { exact: true }).click();
  await form.getByLabel('One-time late fee rule').selectOption('percentage');
  await form.getByText('More terms', { exact: true }).click();
  await form.getByRole('button', { name: 'Save as draft' }).click();
  await expect(form.getByLabel('Late fee percentage')).toBeVisible();
  expect(saved()).toBeUndefined();
  await form.getByLabel('Late fee percentage').fill('5');
  await form.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByText('Lease draft created.')).toBeVisible();
  expect(activationRequests()).toBe(0);
  expect(saved()).toMatchObject({ tenantId: 'added-tenant', unitId: 'unit-2', terms: { rent: '333000', feeValue: '5' } });
});

test('blocked activation keeps the draft and the exact conflict message', async ({ page }) => {
  const fixture = await configure(page, { failure: true });
  await fixture.form.getByRole('button', { name: 'Save & activate' }).click();
  await expect(page.getByText('Lease draft saved.', { exact: true })).toBeVisible();
  await expect(page.getByText('This room is already occupied.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate lease' })).toBeEnabled();
  await expect(page).toHaveURL(/lease=new-lease/);
});

test('a server validation error in the advanced fee opens More terms', async ({ page }) => {
  const { form } = await configure(page, { rejectFeePrecision: true });
  await form.getByText('More terms', { exact: true }).click();
  await form.getByLabel('One-time late fee rule').selectOption('fixed');
  const fee = form.getByLabel('Late fee fixed amount');
  await fee.fill('12.50');
  await form.getByText('More terms', { exact: true }).click();
  await form.getByRole('button', { name: 'Save as draft' }).click();
  await expect(form.getByText('Amount exceeds configured currency precision.')).toBeVisible();
  await expect(fee).toBeVisible();
});

test('eligible reservations require a choice before activation', async ({ page }) => {
  const fixture = await configure(page, { reservation: true });
  await fixture.form.getByRole('button', { name: 'Save & activate' }).click();
  const activation = page.getByRole('dialog', { name: 'Review lease activation' });
  await expect(activation.getByRole('checkbox')).toHaveCount(0);
  expect(fixture.activationRequests()).toBe(0);
  await activation.getByLabel('Reservation to convert').selectOption('existing-hold');
  await activation.getByRole('button', { name: 'Confirm lease activation' }).click();
  await expect(page.getByText('Lease created and activated for Sample Tenant in Kigali Court · A-01.')).toBeVisible();
});

test('users who can create a draft cannot activate without the activation permission', async ({ page }) => {
  const fixture = await configure(page, { activatePermission: false });
  await fixture.form.getByRole('button', { name: 'Save & activate' }).click();
  await expect(page.getByText('Lease draft saved. Someone with permission to activate leases can finish it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate lease' })).toHaveCount(0);
  expect(fixture.activationRequests()).toBe(0);
});
