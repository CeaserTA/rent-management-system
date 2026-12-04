import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const accountId = 'lease-layout-fixture';
const leaseId = 'layout-draft';
const account = { id: accountId, name: 'Rental workspace', currency: 'UGX', timezone: 'Africa/Kampala' };
const context = { accountId, accountName: account.name, contextId: 'landlord', contextType: 'membership', role: 'landlord' };
const user = { id: 'layout-landlord', displayName: 'Landlord', email: 'landlord@example.test' };
const terms = {
  id: 'terms', billingCycle: 'monthly', rent: '2000000', deposit: '2000000', dueDay: 5,
  dueOffset: null, graceDays: 2, feeEnabled: false, feeType: null, feeValue: '0',
  prorationRule: 'none', advancePeriods: 0,
};
const draft = {
  id: leaseId, state: 'draft', storedState: 'draft', startOn: '2026-12-04', endExclusive: null,
  tenantName: 'Sarah Namusoke', propertyName: 'Bukoto Court', unitName: 'Unit A-01',
  currency: 'UGX', timezone: account.timezone, version: 1, previousLeaseId: null, today: '2026-12-04',
  terms, termsVersions: [terms], events: [], activationReady: true, conversionReservations: [],
  permissions: { manage: true, activate: true, documents: true, moveout: true },
  deposit: { expectedAmount: '2000000' },
};

test('LEASE-001 LP-21 LP-22: lease sheet layout, deep link and draft actions', async ({ page }) => {
  let cancelled = false;
  const root = '/accounts/' + accountId;
  const leases = root + '/leases';
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1'.length);
    if (path === leases + '/' + leaseId + '/cancel') {
      expect(route.request().postDataJSON()).toEqual({ reason: 'Fixture cancellation', confirmed: true });
      expect(route.request().headers()['if-match']).toBe('1');
      cancelled = true;
    }
    const lease = cancelled ? { ...draft, state: 'cancelled', storedState: 'cancelled', version: 2 } : draft;
    const responses: Record<string, unknown> = {
      '/auth/me': { user, contexts: [context], activeContext: context },
      '/auth/sessions': [],
      '/auth/active-account': { accessToken: 'synthetic-token' },
      [root + '/subscription']: { state: 'trial', planName: 'Starter', endsAt: '2027-01-04T00:00:00Z', features: ['leases'] },
      [root + '/foundation']: { account, role: 'landlord', services: {}, domainModulesConnected: true },
      [root + '/foundation/resources']: [],
      [root + '/files']: [],
      [leases + '/capabilities']: { readLeases: true, createLease: true },
      [leases]: { items: [lease], nextAfter: null },
      [leases + '/' + leaseId]: lease,
      [leases + '/' + leaseId + '/documents']: [],
      [leases + '/' + leaseId + '/move-out']: null,
      [leases + '/' + leaseId + '/schedule-preview']: { items: [], nextIndex: null },
      [leases + '/' + leaseId + '/cancel']: lease,
    };
    await route.fulfill({ json: { data: responses[path] ?? null } });
  });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/connected?source=layout#leases');
  await page.getByRole('button', { name: 'Dismiss trial banner' }).click();
  await expect(page.getByRole('button', { name: 'Dismiss trial banner' })).toHaveCount(0);
  const list = page.getByRole('region', { name: 'Leases workspace' });
  const open = list.getByRole('button', { name: 'Open lease' });
  await open.click();
  const sheet = page.getByRole('dialog', { name: draft.tenantName });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/source=layout&lease=layout-draft#leases$/);
  await page.reload();
  await expect(sheet).toBeVisible();

  for (const width of [1366, 1024, 390]) {
    await page.setViewportSize({ width, height: 768 });
    const summary = sheet.getByRole('tabpanel', { name: 'Summary' });
    await expect(summary).toContainText('Open-ended');
    await expect(summary.getByText('UGX 2,000,000', { exact: true })).toHaveCount(2);
    const layout = await sheet.evaluate(async element => {
      await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
      const bounds = element.getBoundingClientRect();
      const body = element.querySelector('.lease-sheet-body')!;
      const tabs = element.querySelector('[role=tablist]')!;
      const listTable = document.querySelector('.lease-list-card .table-scroll')!;
      return {
        width: Math.round(bounds.width), right: Math.round(bounds.right),
        pageFits: document.documentElement.scrollWidth === innerWidth,
        bodyFits: body.scrollWidth === body.clientWidth && body.scrollHeight === body.clientHeight,
        tabsFit: tabs.scrollWidth === tabs.clientWidth,
        listFits: listTable.scrollWidth === listTable.clientWidth,
        valuesFit: [...element.querySelectorAll('.lease-stat-number')].every(value =>
          getComputedStyle(value).whiteSpace === 'nowrap' && value.scrollWidth <= value.clientWidth),
      };
    });
    expect(layout).toEqual({ width: Math.min(width, 680), right: width, pageFits: true, bodyFits: true, tabsFit: true, listFits: true, valuesFit: true });
  }
  expect((await new AxeBuilder({ page }).include('.lease-detail-sheet').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);

  await sheet.getByText('Payment terms', { exact: true }).click();
  await expect(sheet.getByText('Day 5 monthly')).toBeVisible();
  const summaryTab = sheet.getByRole('tab', { name: 'Summary' });
  await summaryTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(sheet.getByRole('tab', { name: 'Rent schedule' })).toBeFocused();
  await expect(sheet.getByRole('tabpanel', { name: 'Rent schedule' })).toBeVisible();

  const more = sheet.getByRole('button', { name: 'More lease actions' });
  await more.focus();
  await page.keyboard.press('ArrowDown');
  await expect(sheet.getByRole('menuitem', { name: 'Technical details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(sheet).toBeVisible();
  await more.click();
  await sheet.getByRole('menuitem', { name: 'Cancel draft' }).click();
  const cancel = page.getByRole('alertdialog', { name: 'Cancel lease draft?' });
  await expect(cancel).toBeVisible();
  await cancel.getByRole('button', { name: 'Keep draft' }).click();
  await expect(cancel).toBeHidden();
  await expect(more).toBeFocused();
  expect(cancelled).toBe(false);
  await more.click();
  await sheet.getByRole('menuitem', { name: 'Cancel draft' }).click();
  await cancel.getByLabel('Reason for lease change').fill('Fixture cancellation');
  await cancel.getByRole('checkbox').check();
  await cancel.getByRole('button', { name: 'Confirm draft cancellation' }).click();
  await expect(cancel).toBeHidden();
  await expect(sheet.getByText('Lease draft cancelled.')).toBeVisible();
  expect(cancelled).toBe(true);
  await sheet.getByRole('button', { name: 'Close lease details' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/source=layout#leases$/);
  await expect(open).toBeFocused();
  await page.goto('/connected?lease=missing');
  await expect(page.getByRole('dialog', { name: 'Lease details' }).getByText('Lease details unavailable')).toBeVisible();
});
