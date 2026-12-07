import { expect, test, type Page } from '@playwright/test';

const ACCOUNT_ID = 'acct-p4';
const API_ROOT = `/accounts/${ACCOUNT_ID}`;

const ALL_FEATURES = [
  'dashboard', 'buildings', 'tenants', 'leases', 'invoices', 'cash_records',
  'deposits', 'expenses', 'approvals', 'reports', 'exports', 'ownership_reports',
  'accounting_tax', 'report_snapshots', 'reminders', 'support', 'team', 'audit',
];

type FixtureOpts = {
  role?: 'landlord' | 'assistant';
  features?: string[];
  activationFails?: boolean;
  withReservation?: boolean;
  initialHeldDeposit?: string;
  initialMoveOutSaved?: boolean;
};

async function setupPart4Fixture(page: Page, opts: FixtureOpts = {}) {
  const role = opts.role ?? 'landlord';
  const features = opts.features ?? ALL_FEATURES;
  let heldDeposit = opts.initialHeldDeposit ?? '900000';
  let moveOutState: {
    id: string;
    state: string;
    version: number;
    noticeOn: string;
    intendedVacatingOn: string;
    actualVacatingOn: string | null;
    inspectionState: string;
    keysReturned: boolean;
    notes: string;
    checks: Array<{ code: string; state: string; notes: string }>;
  } | null = opts.initialMoveOutSaved
    ? {
        id: 'mo-1',
        state: 'in_progress',
        version: 1,
        noticeOn: '2026-12-01',
        intendedVacatingOn: '2026-12-15',
        actualVacatingOn: null,
        inspectionState: 'required',
        keysReturned: false,
        notes: 'Initial notice received',
        checks: [
          { code: 'final_rent', state: 'pending', notes: '' },
          { code: 'credit', state: 'pending', notes: '' },
          { code: 'advance', state: 'pending', notes: '' },
          { code: 'deposit', state: 'pending', notes: '' },
          { code: 'authorization', state: 'pending', notes: '' },
          { code: 'remaining_debt', state: 'pending', notes: '' },
          { code: 'availability', state: 'pending', notes: '' },
        ],
      }
    : null;
  let leaseState = 'active';
  let roomOccupied = true;

  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/api/v1'.length);
    const method = req.method();
    const reply = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data } });

    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      const body = req.postData() ? JSON.parse(req.postData()!) : null;
      requests.push({ method, path, body });

      if (path === '/auth/active-account') {
        return reply({ accessToken: 'token' });
      }
      if (path === API_ROOT + '/tenants') {
        return reply({ id: 'tenant-new', fullName: body.fullName ?? 'New Tenant' }, 201);
      }
      if (path === API_ROOT + '/leases') {
        return reply({ id: 'lease-new', storedState: 'draft', version: 1 }, 201);
      }
      if (path === API_ROOT + '/leases/lease-new/activate') {
        if (opts.activationFails) {
          return route.fulfill({
            status: 409,
            json: { error: { code: 'CONFLICT', message: 'Room already has an overlapping occupancy.' } },
          });
        }
        return reply({ id: 'lease-new', storedState: 'active', version: 2 });
      }
      if (path === API_ROOT + '/leases/lease-occ/move-out') {
        moveOutState = {
          id: 'mo-1',
          state: 'in_progress',
          version: (moveOutState?.version ?? 0) + 1,
          noticeOn: body.noticeOn,
          intendedVacatingOn: body.intendedVacatingOn,
          actualVacatingOn: body.actualVacatingOn ?? null,
          inspectionState: body.inspectionState,
          keysReturned: Boolean(body.keysReturned),
          notes: body.notes ?? '',
          checks: moveOutState?.checks ?? [
            { code: 'final_rent', state: 'pending', notes: '' },
            { code: 'credit', state: 'pending', notes: '' },
            { code: 'advance', state: 'pending', notes: '' },
            { code: 'deposit', state: 'pending', notes: '' },
            { code: 'authorization', state: 'pending', notes: '' },
            { code: 'remaining_debt', state: 'pending', notes: '' },
            { code: 'availability', state: 'pending', notes: '' },
          ],
        };
        return reply(moveOutState);
      }
      if (path === API_ROOT + '/deposits/entries') {
        const nextHeld = Math.max(0, Number(heldDeposit) - Number(body.amount ?? 0));
        heldDeposit = String(nextHeld);
        return reply({ id: 'dep-entry-1', type: body.type });
      }
      if (path === API_ROOT + '/move-outs/leases/lease-occ/checks') {
        if (moveOutState) {
          moveOutState = {
            ...moveOutState,
            checks: moveOutState.checks.map((c) =>
              c.code === body.checkCode ? { ...c, state: body.state, notes: body.notes ?? '' } : c,
            ),
          };
        }
        return reply({ ok: true });
      }
      if (path === API_ROOT + '/move-outs/leases/lease-occ/complete') {
        leaseState = 'terminated';
        roomOccupied = false;
        if (moveOutState) moveOutState = { ...moveOutState, state: 'completed' };
        return reply({ status: 'completed', leaseId: 'lease-occ', outcome: body.outcome });
      }
      return reply({ ok: true });
    }

    // GET routes
    if (path === '/auth/me') {
      const ctx = {
        accountId: ACCOUNT_ID,
        accountName: 'Part 4 Portfolio',
        contextId: 'mem-1',
        contextType: 'membership',
        role,
      };
      return reply({
        user: { id: 'user-1', displayName: role === 'landlord' ? 'Landlord One' : 'Staff One', isPlatformAdmin: false },
        activeContext: ctx,
        contexts: [ctx],
      });
    }
    if (path === '/auth/sessions') return reply([]);
    if (path === API_ROOT + '/subscription') {
      return reply({
        state: 'active',
        planName: 'Growth',
        readOnly: false,
        blocked: false,
        features,
      });
    }
    if (path === API_ROOT + '/foundation') {
      return reply({
        account: { id: ACCOUNT_ID, name: 'Part 4 Portfolio', currency: 'UGX', timezone: 'Africa/Kampala' },
        role,
        services: {},
        navigationFlags: { hasParkingSlots: false, hasStaff: false, hasPendingApprovals: false },
      });
    }
    if (path === API_ROOT + '/foundation/resources') return reply([]);
    if (path === API_ROOT + '/files') return reply([]);
    if (path === API_ROOT + '/tenants') return reply({ items: [], nextAfter: null });
    if (path === API_ROOT + '/leases') return reply({ items: [], nextAfter: null });
    if (path === API_ROOT + '/leases/capabilities') return reply({ readLeases: true, createLease: false });
    if (path === API_ROOT + '/members') return reply({ items: [], invitations: [], permissions: [] });
    if (path === API_ROOT + '/properties/capabilities') {
      return reply({ readProperties: true, createProperty: true, canAutoActivateSoleOwner: true, ownershipParties: [], currencies: [{ code: 'UGX', minorUnits: 0 }] });
    }
    if (path === API_ROOT + '/properties') {
      return reply({
        items: [
          { id: 'b-active', name: 'Ntinda Court', propertyType: 'apartment_building', state: 'active', currency: 'UGX', timezone: 'Africa/Kampala', addressLine1: 'Plot 1', city: 'Kampala', totalFloors: 3, totalParkingSlots: 2, version: 1, manage: true, manageOwnership: true },
          { id: 'b-draft', name: 'Draft Annex', propertyType: 'apartment_building', state: 'draft', currency: 'UGX', timezone: 'Africa/Kampala', addressLine1: 'Plot 2', city: 'Kampala', totalFloors: 2, totalParkingSlots: 0, version: 1, manage: true, manageOwnership: true },
        ],
        nextAfter: null,
      });
    }
    if (path === API_ROOT + '/properties/rooms') {
      return reply({
        items: [
          {
            id: 'r-vacant',
            propertyId: 'b-active',
            propertyName: 'Ntinda Court',
            propertyState: 'active',
            propertyTimezone: 'Africa/Kampala',
            name: 'A-102',
            floorWing: '1st',
            roomType: 'apartment',
            bedrooms: 2,
            bathrooms: '1',
            baseRent: '900000',
            defaultDeposit: '900000',
            currency: 'UGX',
            state: 'active',
            version: 1,
            occupancy: 'vacant',
            currentTenantName: null,
            activeLeaseId: null,
            activeLeaseEndExclusive: null,
            moveOutStarted: false,
            leaseExpiredOccupied: false,
            draftLeaseId: null,
            manage: true,
            canAssignLease: true,
            canMoveOut: true,
            canDelete: true,
            deleteBlocker: null,
          },
          {
            id: 'r-draft-bldg',
            propertyId: 'b-draft',
            propertyName: 'Draft Annex',
            propertyState: 'draft',
            propertyTimezone: 'Africa/Kampala',
            name: 'D-01',
            floorWing: 'Ground',
            roomType: 'shop',
            bedrooms: null,
            bathrooms: null,
            baseRent: '500000',
            defaultDeposit: '500000',
            currency: 'UGX',
            state: 'active',
            version: 1,
            occupancy: 'vacant',
            currentTenantName: null,
            activeLeaseId: null,
            activeLeaseEndExclusive: null,
            moveOutStarted: false,
            leaseExpiredOccupied: false,
            draftLeaseId: null,
            manage: true,
            canAssignLease: true,
            canMoveOut: true,
            canDelete: true,
            deleteBlocker: null,
          },
          {
            id: 'r-occ',
            propertyId: 'b-active',
            propertyName: 'Ntinda Court',
            propertyState: 'active',
            propertyTimezone: 'Africa/Kampala',
            name: 'A-101',
            floorWing: '1st',
            roomType: 'apartment',
            bedrooms: 2,
            bathrooms: '1',
            baseRent: '900000',
            defaultDeposit: '900000',
            currency: 'UGX',
            state: 'active',
            version: 1,
            occupancy: roomOccupied ? 'occupied' : 'vacant',
            currentTenantName: roomOccupied ? 'Sarah Nakato' : null,
            activeLeaseId: roomOccupied ? 'lease-occ' : null,
            activeLeaseEndExclusive: null,
            moveOutStarted: Boolean(moveOutState && moveOutState.state !== 'completed'),
            leaseExpiredOccupied: false,
            draftLeaseId: null,
            manage: true,
            canAssignLease: true,
            canMoveOut: true,
            canDelete: false,
            deleteBlocker: 'Active lease',
          },
        ],
      });
    }
    if (path === API_ROOT + '/leases/options') {
      return reply({
        units: [
          { id: 'r-vacant', propertyId: 'b-active', propertyName: 'Ntinda Court', name: 'A-102', currency: 'UGX', timezone: 'Africa/Kampala', baseRent: '900000', defaultDeposit: '900000' },
        ],
        tenants: [{ id: 't-1', fullName: 'Sarah Nakato' }],
      });
    }
    if (path === API_ROOT + '/tenants/capabilities') {
      return reply({ readTenants: true, createTenant: true });
    }
    if (path === API_ROOT + '/leases/lease-new') {
      return reply({
        id: 'lease-new',
        propertyId: 'b-active',
        propertyName: 'Ntinda Court',
        unitId: 'r-vacant',
        unitName: 'A-102',
        tenantId: 't-1',
        tenantName: 'Sarah Nakato',
        storedState: 'draft',
        currency: 'UGX',
        startOn: '2026-12-07',
        endExclusive: null,
        today: '2026-12-07',
        version: 1,
        permissions: { manage: true, activate: true, amend: false, renew: false, moveout: false, uploadDocument: false },
        conversionReservations: opts.withReservation
          ? [{ id: 'res-1', version: 1, startOn: '2026-12-07', endExclusive: '2026-12-20' }]
          : [],
        termsVersions: [],
        events: [],
      });
    }
    if (path === API_ROOT + '/leases/lease-occ') {
      return reply({
        id: 'lease-occ',
        propertyId: 'b-active',
        propertyName: 'Ntinda Court',
        unitId: 'r-occ',
        unitName: 'A-101',
        tenantId: 't-1',
        tenantName: 'Sarah Nakato',
        storedState: leaseState,
        currency: 'UGX',
        startOn: '2026-11-01',
        endExclusive: null,
        today: '2026-12-07',
        version: 1,
        permissions: { manage: true, activate: false, amend: true, renew: false, moveout: true, uploadDocument: false },
        termsVersions: [],
        events: [],
      });
    }
    if (path === API_ROOT + '/leases/lease-occ/move-out') {
      return reply(moveOutState);
    }
    if (path === API_ROOT + '/payments/record-context/lease-occ') {
      return reply({
        today: '2026-12-07',
        currency: 'UGX',
        totalDue: '250000',
        creditAvailable: '50000',
        oldestInvoice: { id: 'inv-1', invoiceNumber: 'INV-2026-01', dueOn: '2026-12-05', balanceDue: '250000' },
        invoice: null,
      });
    }
    if (path === API_ROOT + '/deposits/leases/lease-occ') {
      return reply({
        summary: {
          leaseId: 'lease-occ',
          currency: 'UGX',
          initialExpectedAmount: '900000',
          netReceived: '900000',
          netDeducted: '0',
          netRefunded: String(900000 - Number(heldDeposit)),
          heldBalance: heldDeposit,
        },
        entries: [],
      });
    }
    if (path === API_ROOT + '/payments/record-options') {
      return reply({
        canRecord: true,
        leases: [{ id: 'lease-occ', tenantName: 'Sarah Nakato', propertyName: 'Ntinda Court', unitName: 'A-101', currency: 'UGX', startOn: '2026-11-01' }],
        filterLeases: [],
      });
    }

    return reply({ items: [] });
  });

  await page.goto('/connected#rooms');
  return { requests };
}

test('Part 4: Assign tenant locks Building and Room, supports inline tenant creation, defaults, and reservation conversion', async ({ page }) => {
  const { requests } = await setupPart4Fixture(page, { withReservation: true });

  await page.getByRole('button', { name: 'Actions for A-102' }).click();
  await page.getByRole('menuitem', { name: /Assign tenant/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Assign tenant' });
  await expect(dialog.getByLabel('Building')).toHaveValue('Ntinda Court');
  await expect(dialog.getByLabel('Building')).toBeDisabled();
  await expect(dialog.getByLabel('Room')).toHaveValue('A-102 · UGX');
  await expect(dialog.getByLabel('Room')).toBeDisabled();
  await expect(dialog.getByLabel('Rent per billing period')).toHaveValue('900000');
  await expect(dialog.getByLabel('Security deposit')).toHaveValue('900000');

  // Inline tenant creation
  await dialog.getByLabel('Tenant').selectOption('new-tenant');
  const tenantDialog = page.getByRole('dialog', { name: 'Add new tenant' });
  await tenantDialog.getByLabel('Full name').fill('David Kato');
  await tenantDialog.getByLabel(/Phone/i).fill('+256701999888');
  await tenantDialog.getByRole('button', { name: /Save tenant/i }).click();
  await expect(dialog.getByLabel('Tenant')).toHaveValue('tenant-new');

  await dialog.getByLabel('Lease start date').fill('2026-12-07');
  await dialog.getByRole('button', { name: 'Save & activate' }).click();

  // Eligible reservation conversion step appears
  const resDialog = page.getByRole('dialog', { name: 'Convert eligible reservation' });
  await expect(resDialog).toBeVisible();
  await resDialog.getByRole('button', { name: 'Activate lease' }).click();

  await expect(page.getByText(/Lease created and activated for Sarah Nakato in Ntinda Court · A-102/)).toBeVisible();
  expect(requests.some((r) => r.path.endsWith('/leases/lease-new/activate'))).toBe(true);
});

test('Part 4: Assign tenant on inactive draft building explains setup requirement and links to Building setup', async ({ page }) => {
  await setupPart4Fixture(page);

  await page.getByRole('button', { name: 'Actions for D-01' }).click();
  await page.getByRole('menuitem', { name: /Assign tenant/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Building setup required' });
  await expect(dialog.getByText(/Draft Annex/).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Go to Building setup' }).click();
  await expect(page).toHaveURL(/building=b-draft&tab=ownership#properties$/);
});

test('Part 4: Assign tenant draft recovery keeps saved draft when activation fails', async ({ page }) => {
  await setupPart4Fixture(page, { activationFails: true });

  await page.getByRole('button', { name: 'Actions for A-102' }).click();
  await page.getByRole('menuitem', { name: /Assign tenant/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Assign tenant' });
  await dialog.getByLabel('Tenant').selectOption('t-1');
  await dialog.getByLabel('Lease start date').fill('2026-12-07');
  await dialog.getByRole('button', { name: 'Save & activate' }).click();

  await expect(page.getByText(/Lease draft saved for A-102, but activation failed/)).toBeVisible();
});

test('Part 4: Resumable Unassign tenant flow enforces deposit & checklist gates, supports refund, and completes move-out', async ({ page }) => {
  const { requests } = await setupPart4Fixture(page, { initialHeldDeposit: '900000' });

  // Open Unassign tenant from A-101
  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await page.getByRole('menuitem', { name: /Unassign tenant/ }).click();

  const drawer = page.getByRole('dialog', { name: 'Unassign tenant' });
  await expect(drawer.getByRole('heading', { name: '1. Move-out details' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: '2. Final balance' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: '3. Deposit summary' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: '4. Closure' })).toBeVisible();

  // Complete move-out is blocked while gates are unmet
  await expect(drawer.getByRole('button', { name: 'Complete move-out' })).toBeDisabled();

  // Step 1: save partial details, close drawer, and resume via Continue move-out
  await drawer.getByLabel('Notice date').fill('2026-12-01');
  await drawer.getByLabel('Intended vacating date').fill('2026-12-10');
  await drawer.getByLabel('Notes').fill('First walkthrough scheduled');
  await drawer.getByRole('button', { name: 'Save move-out details' }).click();
  await expect(drawer.getByText(/Move-out details saved\. You can leave/)).toBeVisible();

  await drawer.getByRole('button', { name: 'Close' }).click();

  // Resume via Continue move-out
  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await page.getByRole('menuitem', { name: /Continue move-out/ }).click();
  const resumed = page.getByRole('dialog', { name: 'Unassign tenant' });
  await expect(resumed.getByLabel('Notes')).toHaveValue('First walkthrough scheduled');

  // Complete Step 1 gates: actual vacating date, inspection ready, keys returned
  await resumed.getByLabel('Actual vacating date').fill('2026-12-07');
  await resumed.getByLabel('Inspection / repairs').selectOption('ready');
  await resumed.getByLabel('Keys returned').check();
  await resumed.getByRole('button', { name: 'Update move-out details' }).click();

  // Step 3: refund held deposit to clear deposit gate
  await resumed.getByRole('button', { name: 'Refund deposit' }).click();
  await resumed.getByLabel('Reason', { exact: true }).fill('Full deposit refunded at move-out');
  await resumed.getByLabel(/I confirm this deposit refund/).check();
  await resumed.getByRole('button', { name: 'Confirm refund' }).click();
  await expect(resumed.getByText('Deposit refund recorded.')).toBeVisible();

  // Step 4: confirm all 7 review checks and complete move-out
  await resumed.getByRole('button', { name: 'Confirm all remaining checks' }).click();
  await expect(resumed.getByText('All move-out review checks confirmed.')).toBeVisible();

  await resumed.getByLabel('Unpaid balance at move-out').selectOption('carried_over');
  await resumed.getByLabel('Closure reason').fill('Final settlement and keys handed over');
  await resumed.getByLabel(/I confirm final move-out closure/).check();
  await resumed.getByRole('button', { name: 'Complete move-out' }).click();

  await expect(page.getByText('Move-out financial closure completed and room released.')).toBeVisible();
  const completeCall = requests.find((r) => r.path.endsWith('/move-outs/leases/lease-occ/complete'));
  expect(completeCall).toBeTruthy();
  expect((completeCall!.body as { residualDebtDisposition: string }).residualDebtDisposition).toBe('carried_over');
});

test('Part 4: User without move-out closure permission cannot complete final move-out', async ({ page }) => {
  await setupPart4Fixture(page, {
    role: 'landlord',
    features: ['dashboard', 'buildings', 'tenants', 'leases'],
    initialMoveOutSaved: true,
    initialHeldDeposit: '0',
  });

  await page.getByRole('button', { name: 'Actions for A-101' }).click();
  await page.getByRole('menuitem', { name: /Continue move-out/ }).click();

  const drawer = page.getByRole('dialog', { name: 'Unassign tenant' });
  await expect(drawer.getByText(/Only a landlord or authorized manager with move-out closure permission/)).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Complete move-out' })).toHaveCount(0);
});
