import { expect, test, type Page } from '@playwright/test';

const ACCOUNT_ID = 'acct-p5';
const ROOT = `/accounts/${ACCOUNT_ID}`;

const ALL_FEATURES = [
  'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
  'deposits', 'expenses', 'approvals', 'reports', 'exports', 'ownership_reports',
  'accounting_tax', 'report_snapshots', 'reminders', 'support', 'team', 'audit',
];

function makeTenant(overrides: Record<string, unknown> = {}) {
  return {
    id: 't-1',
    fullName: 'Grace Namono',
    contactPersonName: null,
    phone: '+256702333444',
    email: 'grace@example.test',
    preferredChannel: 'sms',
    language: 'en',
    state: 'active',
    version: 1,
    archivedAt: null,
    currentIdentityId: null,
    currentLeaseId: 'lease-1',
    currentPropertyId: 'b-1',
    currentPropertyName: 'Kololo Heights',
    currentUnitId: 'u-1',
    currentUnitName: 'A-101',
    currentCurrency: 'UGX',
    balances: [{ currency: 'UGX', amountDue: '450000' }],
    portalStatus: 'not_invited',
    activePortalLinkId: null,
    activePortalLinkVersion: null,
    canManage: true,
    canInvite: true,
    canRecordPayment: true,
    canAssignLease: true,
    ...overrides,
  };
}

async function setupTenants(
  page: Page,
  opts: {
    tenants?: ReturnType<typeof makeTenant>[];
    readOnly?: boolean;
    canInvite?: boolean;
    canIdentity?: boolean;
  } = {},
) {
  let tenants = opts.tenants ?? [
    makeTenant({ id: 't-1', fullName: 'Grace Namono' }),
    makeTenant({
      id: 't-2',
      fullName: 'Peter Okello',
      phone: '',
      email: 'peter@example.test',
      preferredChannel: 'email',
      state: 'prospect',
      currentLeaseId: null,
      currentPropertyName: null,
      currentUnitName: null,
      balances: [],
      portalStatus: 'active',
      activePortalLinkId: 'link-1',
      activePortalLinkVersion: 1,
    }),
  ];
  const posts: Array<{ path: string; body: Record<string, unknown> }> = [];

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });

    if (req.method() === 'POST') {
      const body = (req.postDataJSON?.() ?? {}) as Record<string, unknown>;
      posts.push({ path, body });
      if (path === '/auth/active-account') return reply({ accessToken: 'token' });
      if (path === ROOT + '/tenants') {
        const created = makeTenant({
          id: 't-new',
          fullName: body.fullName,
          phone: body.phone ?? '',
          email: body.email ?? '',
          preferredChannel: body.preferredChannel ?? 'sms',
          contactPersonName: body.contactPersonName ?? null,
          contactPersonPhone: body.contactPersonPhone ?? null,
          contactPersonEmail: body.contactPersonEmail ?? null,
          state: 'prospect',
          currentLeaseId: null,
          currentPropertyName: null,
          currentUnitName: null,
          balances: [],
        });
        tenants = [created, ...tenants];
        return reply(created, 201);
      }
      if (path.endsWith('/identifiers/reveal')) {
        return reply({ nin: 'CM90012345678X', tin: '1000998877' });
      }
      if (path.endsWith('/portal-invitations') || path.endsWith('/invite')) {
        tenants = tenants.map((t) => (path.includes(t.id) ? { ...t, portalStatus: 'invited' } : t));
        return reply({ id: 'inv-1', state: 'pending' }, 201);
      }
      return reply({ ok: true });
    }

    if (path === '/auth/me') {
      const ctx = {
        accountId: ACCOUNT_ID,
        accountName: 'Part 5 Portfolio',
        contextId: 'mem-1',
        contextType: 'membership',
        role: 'landlord',
      };
      return reply({ user: { id: 'u-1', displayName: 'Landlord Five', isPlatformAdmin: false }, activeContext: ctx, contexts: [ctx] });
    }
    if (path === '/auth/sessions') return reply([]);
    if (path === ROOT + '/subscription') {
      return reply({ state: 'active', planName: 'Growth', readOnly: Boolean(opts.readOnly), blocked: false, features: ALL_FEATURES });
    }
    if (path === ROOT + '/foundation') {
      return reply({ account: { id: ACCOUNT_ID, name: 'Part 5 Portfolio', currency: 'UGX', timezone: 'Africa/Kampala' }, role: 'landlord', services: {} });
    }
    if (path === ROOT + '/foundation/resources') return reply([]);
    if (path === ROOT + '/files') return reply([]);
    if (path === ROOT + '/tenants/capabilities') {
      return reply({ readTenants: true, createTenant: !opts.readOnly, captureIdentifiers: opts.canIdentity !== false });
    }
    if (path === ROOT + '/tenants') {
      const st = url.searchParams.get('state');
      const inc = url.searchParams.get('includeArchived') === 'true';
      const q = (url.searchParams.get('search') ?? '').toLowerCase();
      const filtered = tenants.filter((t) => {
        if (!inc && t.archivedAt) return false;
        if (st && t.state !== st) return false;
        if (q && !`${t.fullName} ${t.phone} ${t.email}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return reply({ items: filtered, nextAfter: null });
    }
    const detailMatch = path.match(new RegExp(`^${ROOT}/tenants/([^/]+)$`));
    if (detailMatch) {
      const found = tenants.find((t) => t.id === detailMatch[1]) ?? tenants[0];
      return reply({
        ...found,
        identity: null,
        verification: { result: 'unverified', verifiedAt: null, verifiedBy: null, verifiedByName: null },
        activationReady: true,
        permissions: {
          manage: !opts.readOnly,
          identity: opts.canIdentity !== false,
          verify: false,
          invite: opts.canInvite !== false,
          exception: false,
        },
      });
    }
    if (path.endsWith('/identity-history')) {
      return reply({ documents: [{ id: 'doc-1', documentType: 'national_id', issuingCountry: 'UG', recordedAt: '2026-12-01T10:00:00Z' }], verifications: [], exceptions: [] });
    }
    if (path.endsWith('/identity-files')) {
      return reply([
        { id: 'file-clean', filename: 'grace-id.pdf', scanState: 'clean', version: 1, documentId: 'doc-1' },
        { id: 'file-held', filename: 'scan-pending.png', scanState: 'quarantined', version: 1, documentId: null },
      ]);
    }
    if (path.endsWith('/portal-access') || path.endsWith('/access')) {
      const isActive = path.includes('t-2');
      return reply({
        links: isActive ? [{ id: 'link-1', state: 'active', version: 1, email: 'peter@example.test' }] : [],
        invitations: [{ id: 'inv-hist-1', state: 'pending', expiresAt: '2026-12-20T00:00:00Z', version: 1 }],
      });
    }
    if (path === ROOT + '/leases') {
      return reply({
        items: [
          { id: 'lease-1', tenantId: 't-1', tenantName: 'Grace Namono', propertyId: 'b-1', propertyName: 'Kololo Heights', unitId: 'u-1', unitName: 'A-101', startOn: '2026-11-01', endExclusive: null, storedState: 'active', currency: 'UGX', version: 1 },
        ],
        nextAfter: null,
      });
    }
    if (path === ROOT + '/invoices') {
      return reply({
        items: [
          { id: 'inv-1', invoiceNumber: 'INV-2026-11', tenantId: 't-1', leaseId: 'lease-1', dueOn: '2026-12-05', paymentState: 'unpaid', balanceDue: '450000', currency: 'UGX' },
        ],
        nextAfter: null,
      });
    }
    if (path === ROOT + '/payments') {
      return reply([
        { id: 'pay-1', tenantId: 't-1', leaseId: 'lease-1', receiptNumber: 'RCPT-001', receivedAt: '2026-11-02', amountReceived: '500000', currency: 'UGX', state: 'posted', method: 'cash' },
      ]);
    }
    if (path === ROOT + '/payments/record-options') {
      return reply({
        canRecord: true,
        leases: [{ id: 'lease-1', tenantName: 'Grace Namono', propertyName: 'Kololo Heights', unitName: 'A-101', currency: 'UGX', startOn: '2026-11-01' }],
        filterLeases: [],
      });
    }
    if (path === ROOT + '/payments/record-context/lease-1') {
      return reply({ today: '2026-12-07', currency: 'UGX', totalDue: '450000', creditAvailable: '0', oldestInvoice: { id: 'inv-1', invoiceNumber: 'INV-2026-11', dueOn: '2026-12-05', balanceDue: '450000' }, invoice: null });
    }
    return reply({ items: [] });
  });

  await page.goto('/connected#tenants');
  return { posts };
}

test('Part 5: Tenants table displays all required columns, pagination, filters, and mobile layout', async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, i) =>
    makeTenant({ id: `t-${i + 1}`, fullName: i === 0 ? 'Grace Namono' : `Tenant ${i + 1}` }),
  );
  await setupTenants(page, { tenants: many });

  for (const header of ['Tenant name', 'Contact person', 'Phone', 'Email', 'Status', 'Building and Room', 'Balance due', 'Portal access']) {
    await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
  }
  await expect(page.getByText('Kololo Heights · A-101').first()).toBeVisible();
  await expect(page.getByText('UGX 450,000').first()).toBeVisible();
  await expect(page.getByText('Page 1 of 2 (12 tenants)')).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2 (12 tenants)')).toBeVisible();
  await page.getByRole('button', { name: 'Previous' }).click();

  // Mobile responsive check
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText('Grace Namono').first()).toBeVisible();
});

test('Part 5: Add tenant validates Enter a phone number or an email and derives SMS vs Email automatically', async ({ page }) => {
  const { posts } = await setupTenants(page);

  await page.getByRole('button', { name: 'Add tenant' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add tenant' });
  await expect(dialog.getByLabel('Preferred contact channel')).toHaveCount(0);

  await dialog.getByLabel('Tenant full name').fill('Email Only Tenant');
  await dialog.getByRole('button', { name: 'Save tenant profile' }).click();
  await expect(dialog.getByText('Enter a phone number or an email').first()).toBeVisible();

  await dialog.getByLabel('Tenant email').fill('email.only@example.test');
  await dialog.getByRole('button', { name: 'Save tenant profile' }).click();
  await expect(page.getByText('Tenant profile saved.')).toBeVisible();

  const created = posts.find((p) => p.path === ROOT + '/tenants');
  expect(created?.body.preferredChannel).toBe('email');
});

test('Part 5: Tenant detail 5 tabs show ID reveal/scan status, leases, payments, merged Portal invite, and history', async ({ page }) => {
  const { posts } = await setupTenants(page);

  await page.getByRole('button', { name: 'View / Edit' }).first().click();
  const drawer = page.getByRole('dialog', { name: 'Grace Namono' });

  // Overview: TIN/NIN reveal + ID scan status
  await drawer.getByRole('button', { name: 'Reveal TIN and NIN' }).click();
  await expect(drawer.getByText('CM90012345678X')).toBeVisible();
  await expect(drawer.getByText('Held for review')).toBeVisible();

  // Edit tenant shows Notification preferences
  await drawer.getByRole('button', { name: 'Edit tenant' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit tenant profile' });
  await expect(editDialog.getByText('Notification preferences', { exact: true })).toBeVisible();
  await expect(editDialog.getByLabel('Preferred contact channel')).toBeVisible();
  await editDialog.getByRole('button', { name: 'Cancel' }).click();

  // Lease and room tab
  await drawer.getByRole('tab', { name: 'Lease and room' }).click();
  await expect(drawer.getByText('Kololo Heights · A-101')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Open lease' })).toBeVisible();

  // Payments tab
  await drawer.getByRole('tab', { name: 'Payments' }).click();
  await expect(drawer.getByText('INV-2026-11')).toBeVisible();
  await expect(drawer.getByText('RCPT-001')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Record payment' })).toBeVisible();

  // Portal tab: single merged section with Invite to tenant portal + invitation history
  await drawer.getByRole('tab', { name: 'Portal' }).click();
  await expect(drawer.getByRole('button', { name: 'Invite to tenant portal' })).toHaveCount(1);
  await drawer.getByRole('button', { name: 'Invite to tenant portal' }).click();
  expect(posts.some((p) => p.path.endsWith('/portal-invitations') || p.path.endsWith('/invite'))).toBe(true);

  // History tab
  await drawer.getByRole('tab', { name: 'History' }).click();
  await expect(drawer.getByText('National ID')).toBeVisible();
});

test('Part 6: Contact person saves optional name/phone/email, validates phone/email, shows name in table and full details in Overview without Preferred channel/Language or Assign room menu', async ({ page }) => {
  const { posts } = await setupTenants(page);

  // Confirm Assign room is removed from Tenants row menu
  await page.getByRole('button', { name: 'Actions for Grace Namono' }).click();
  await expect(page.getByRole('menuitem', { name: /Assign room/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Add tenant with invalid contact person phone -> inline validation blocks submit
  await page.getByRole('button', { name: 'Add tenant' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add tenant' });
  await dialog.getByLabel('Tenant full name').fill('Miriam Kigozi');
  await dialog.getByLabel('Tenant phone').fill('+256703111222');
  await dialog.getByLabel('Contact person name').fill('John Kigozi');
  await dialog.getByLabel('Contact person phone').fill('0700111222');
  await dialog.getByRole('button', { name: 'Save tenant profile' }).click();
  await expect(dialog.getByText(/Enter a valid international phone number/)).toBeVisible();
  expect(posts.filter((p) => p.path === ROOT + '/tenants').length).toBe(0);

  // Fix contact person phone & email and save
  await dialog.getByLabel('Contact person phone').fill('+256704555666');
  await dialog.getByLabel('Contact person email').fill('john.kigozi@example.test');
  await dialog.getByRole('button', { name: 'Save tenant profile' }).click();
  await expect(page.getByText('Tenant profile saved.')).toBeVisible();

  // Table displays Contact person name
  await expect(page.getByText('John Kigozi')).toBeVisible();

  // Overview shows full Contact person details and omits Preferred contact channel & Language
  await page.getByRole('button', { name: 'Miriam Kigozi', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Miriam Kigozi' });
  await expect(drawer.getByText('John Kigozi')).toBeVisible();
  await expect(drawer.getByText('+256704555666')).toBeVisible();
  await expect(drawer.getByText('john.kigozi@example.test')).toBeVisible();
  await expect(drawer.getByText('Preferred contact channel')).toHaveCount(0);
  await expect(drawer.getByText('Language', { exact: true })).toHaveCount(0);
});
