const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Database } = require('../dist/src/database.js');
const { createApplication } = require('../dist/src/http.js');
const { config } = require('../dist/src/config.js');
const { passwordHash } = require('../dist/src/crypto.js');

const databaseUrl = process.env.MARIADB_TEST_URL;
if (!databaseUrl) throw new Error('MARIADB_TEST_URL is required for mariadb-ndaru tests.');
const target = new URL(databaseUrl);
const databaseName = decodeURIComponent(target.pathname.slice(1));
if (!/(?:_ci|_test)$/i.test(databaseName)) {
  throw new Error('Refusing to run MariaDB Ndaru tests outside a database ending in _ci or _test.');
}

const ORIGIN = 'http://127.0.0.1:3000';
const database = new Database({ DATABASE_URL: databaseUrl });

let app;
let services;
let baseUrl;
let accountId;
let superAdminId;
let superAdminMembershipId;
let superAdminEmail;
let superAdminToken;
let buildingAId;
let buildingBId;
let buildingCId;

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function loginAndSelect(email, password, targetAccountId) {
  const login = await api('POST', '/api/v1/auth/login', {
    body: { email, password },
  });
  assert.equal(login.status, 200, `Login failed for ${email}: ${JSON.stringify(login.json)}`);
  const baseToken = login.json.data.accessToken;
  const ctx = login.json.data.contexts.find(
    (c) => c.accountId === targetAccountId && c.contextType === 'membership',
  );
  assert.ok(ctx, `Expected membership context for ${email}`);
  const sel = await api('POST', '/api/v1/auth/active-account', {
    token: baseToken,
    body: {
      accountId: ctx.accountId,
      contextType: ctx.contextType,
      contextId: ctx.contextId,
    },
  });
  assert.equal(sel.status, 200, `Select context failed: ${JSON.stringify(sel.json)}`);
  return {
    token: sel.json.data.accessToken,
    baseToken,
    context: ctx,
  };
}

before(async () => {
  const suffix = randomUUID().slice(0, 8);
  superAdminId = randomUUID();
  accountId = randomUUID();
  superAdminMembershipId = randomUUID();
  const partyId = randomUUID();
  superAdminEmail = `ndaru-sa-${suffix}@ndaru.test`;
  const hash = await passwordHash('NdaruSuperAdmin!2026');

  await database.tx(async (tx) => {
    await tx.query(
      `INSERT INTO users(id, normalized_login, password_hash, display_name, credential_state, status, auth_version)
       VALUES($1, $2, $3, $4, 'ready', 'active', 1)`,
      [superAdminId, superAdminEmail, hash, 'Ndaru Super Admin'],
    );
    await tx.query(
      `INSERT INTO landlord_accounts(id, principal_user_id, name, state, default_currency, timezone, locale)
       VALUES($1, $2, 'Ndaru Rentals', 'draft', 'UGX', 'Africa/Kampala', 'en-UG')`,
      [accountId, superAdminId],
    );
    await tx.query(
      `INSERT INTO ownership_parties(id, account_id, party_type, legal_name, state)
       VALUES($1, $2, 'organization', 'Ndaru Rentals', 'active')`,
      [partyId, accountId],
    );
    await tx.query(
      `INSERT INTO memberships(id, account_id, user_id, role_code, is_super_admin, state, grant_version)
       VALUES($1, $2, $3, 'landlord', TRUE, 'active', 1)`,
      [superAdminMembershipId, accountId, superAdminId],
    );
    await tx.query(`UPDATE landlord_accounts SET landlord_party_id=$1, state='active' WHERE id=$2`, [
      partyId,
      accountId,
    ]);
    // Deliberately ensure NO row in account_subscriptions for this account!
  });

  const cfg = config({
    NODE_ENV: 'test',
    API_HOST: '127.0.0.1',
    API_PORT: '4099',
    WEB_ORIGIN: ORIGIN,
    DATABASE_URL: databaseUrl,
    ACCOUNTS_DATABASE_URL: databaseUrl,
    AUTH_JWT_SECRET: 'ndaru-test-jwt-secret-minimum-32-characters-1111',
    AUTH_TOKEN_PEPPER: 'ndaru-test-pepper-secret-minimum-32-characters-2222',
    COOKIE_SECURE: 'false',
    RECOVERY_TRANSPORT: 'dev-spool',
    INVITATION_TRANSPORT: 'dev-spool',
    STORAGE_DRIVER: 'local',
    FILE_SCAN_MODE: 'unscanned',
    BACKGROUND_JOBS: 'database-cron',
    BILLING_ENGINE: 'disabled',
    NDARU_ORGANIZATION_ID: accountId,
  });

  const created = await createApplication(cfg, { db: database });
  app = created.app;
  services = created.services;
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  baseUrl = `http://127.0.0.1:${address.port}`;

  const auth = await loginAndSelect(superAdminEmail, 'NdaruSuperAdmin!2026', accountId);
  superAdminToken = auth.token;

  // Create three buildings (A, B, C) under Ndaru Rentals with NO subscription row!
  for (const label of ['Building A', 'Building B', 'Building C']) {
    const res = await api('POST', `/api/v1/accounts/${accountId}/properties`, {
      token: superAdminToken,
      headers: { 'Idempotency-Key': randomUUID() },
      body: {
        name: `${label} ${suffix}`,
        propertyType: 'apartment_building',
        addressLine1: `Plot 1 ${label}`,
        city: 'Kampala',
        district: 'Central',
        countryCode: 'UG',
        currency: 'UGX',
        timezone: 'Africa/Kampala',
        totalFloors: 2,
        totalParkingSlots: 0,
      },
    });
    assert.equal(res.status, 201, `Create ${label} failed: ${JSON.stringify(res.json)}`);
    if (label === 'Building A') buildingAId = res.json.data.id;
    if (label === 'Building B') buildingBId = res.json.data.id;
    if (label === 'Building C') buildingCId = res.json.data.id;
  }
});

after(async () => {
  if (app) await app.close();
  if (services?.accounts?.database) await services.accounts.database.close();
  await database.close();
});

test('1. Retired SaaS endpoints return 410 Gone', async () => {
  const checks = [
    ['POST', '/api/v1/auth/signup', { body: {} }],
    ['GET', '/api/v1/public/billing', {}],
    ['POST', '/api/v1/public/enquiries', { body: {} }],
    ['GET', '/api/v1/platform/accounts', { token: superAdminToken }],
    ['GET', '/api/v1/platform/billing', { token: superAdminToken }],
    ['GET', '/api/v1/platform/support-messages', { token: superAdminToken }],
    ['GET', `/api/v1/accounts/${accountId}/support-messages`, { token: superAdminToken }],
    ['GET', `/api/v1/accounts/${accountId}/subscription`, { token: superAdminToken }],
  ];
  for (const [method, path, opts] of checks) {
    const res = await api(method, path, opts);
    assert.equal(res.status, 410, `Expected 410 for ${method} ${path}, got ${res.status}`);
    assert.equal(res.json?.error?.code, 'ENDPOINT_RETIRED');
  }
});

test('2. /auth/me strips legacy platformPermissions and returns Ndaru context', async () => {
  const me = await api('GET', '/api/v1/auth/me', { token: superAdminToken });
  assert.equal(me.status, 200);
  assert.deepEqual(me.json.data.platformPermissions, []);
  assert.equal(me.json.data.activeContext.isSuperAdmin, true);
  assert.equal(me.json.data.user.email, superAdminEmail);
});

test('3. Invite -> accept -> dual-role building scope (Manager in A, Staff in B, denied in C)', async () => {
  const dualEmail = `dual-${randomUUID().slice(0, 8)}@ndaru.test`;
  const created = await api('POST', `/api/v1/accounts/${accountId}/ndaru-users`, {
    token: superAdminToken,
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      displayName: 'Dual Role User',
      email: dualEmail,
      isSuperAdmin: false,
      defaultPropertyId: buildingAId,
      assignments: [
        { propertyId: buildingAId, buildingRole: 'manager', isPrimary: true },
        { propertyId: buildingBId, buildingRole: 'staff', isPrimary: false },
      ],
    },
  });
  assert.equal(created.status, 201, `Create dual user failed: ${JSON.stringify(created.json)}`);
  assert.equal(created.json.data.deliveryState, 'queued');
  assert.ok(created.json.data.testToken, 'Expected local dev-spool testToken');
  const dualMembershipId = created.json.data.id;

  // Accept invitation & set password
  const accepted = await api('POST', '/api/v1/invitations/accept', {
    body: { token: created.json.data.testToken, password: 'DualUserPassword!2026' },
  });
  assert.equal(accepted.status, 200, `Accept invite failed: ${JSON.stringify(accepted.json)}`);

  // Single-use token cannot be accepted twice
  const replay = await api('POST', '/api/v1/invitations/accept', {
    body: { token: created.json.data.testToken, password: 'DualUserPassword!2026' },
  });
  assert.notEqual(replay.status, 200, 'Replayed invite token must be rejected');

  // Log in as dual-role user & verify buildingScope
  const dualAuth = await loginAndSelect(dualEmail, 'DualUserPassword!2026', accountId);
  const foundation = await api('GET', `/api/v1/accounts/${accountId}/foundation`, {
    token: dualAuth.token,
  });
  assert.equal(foundation.status, 200);
  const scope = foundation.json.data.buildingScope;
  assert.equal(scope.isSuperAdmin, false);
  assert.equal(scope.primaryPropertyId, buildingAId);
  assert.equal(scope.assignments.length, 2);

  // Building A (Manager): can view and create a room
  const getA = await api('GET', `/api/v1/accounts/${accountId}/properties/${buildingAId}`, {
    token: dualAuth.token,
  });
  assert.equal(getA.status, 200);
  const unitA = await api('POST', `/api/v1/accounts/${accountId}/properties/${buildingAId}/units`, {
    token: dualAuth.token,
    headers: { 'Idempotency-Key': randomUUID() },
    body: { name: 'Room A-101', floorWing: '1', baseRent: '500000', defaultDeposit: '500000' },
  });
  assert.equal(unitA.status, 201, `Manager should create unit in Building A: ${JSON.stringify(unitA.json)}`);

  // Building B (Staff): can view building, CANNOT manage/create rooms (403)
  const getB = await api('GET', `/api/v1/accounts/${accountId}/properties/${buildingBId}`, {
    token: dualAuth.token,
  });
  assert.equal(getB.status, 200);
  const unitB = await api('POST', `/api/v1/accounts/${accountId}/properties/${buildingBId}/units`, {
    token: dualAuth.token,
    headers: { 'Idempotency-Key': randomUUID() },
    body: { name: 'Room B-101', floorWing: '1', baseRent: '500000', defaultDeposit: '500000' },
  });
  assert.equal(unitB.status, 403, 'Staff must be denied creating a unit in Building B');

  // Unassigned Building C: direct API access is strictly denied (403)
  const getC = await api('GET', `/api/v1/accounts/${accountId}/properties/${buildingCId}`, {
    token: dualAuth.token,
  });
  assert.equal(getC.status, 403, 'Unassigned Building C must return 403');

  // Immediate enforcement after Super Admin changes access (remove Building A, keep only Building B as Staff)
  const usersList = await api('GET', `/api/v1/accounts/${accountId}/ndaru-users`, {
    token: superAdminToken,
  });
  assert.equal(usersList.status, 200);
  const dualRow = usersList.json.data.users.find((u) => u.id === dualMembershipId);
  assert.ok(dualRow);

  const updated = await api(
    'POST',
    `/api/v1/accounts/${accountId}/ndaru-users/${dualMembershipId}/access`,
    {
      token: superAdminToken,
      headers: { 'If-Match': String(dualRow.version), 'Idempotency-Key': randomUUID() },
      body: {
        isSuperAdmin: false,
        defaultPropertyId: buildingBId,
        assignments: [{ propertyId: buildingBId, buildingRole: 'staff', isPrimary: true }],
        reason: 'Reassigned exclusively to Building B',
        confirmed: true,
      },
    },
  );
  assert.equal(updated.status, 200, `Update access failed: ${JSON.stringify(updated.json)}`);

  // Old access token must be rejected immediately (401 because grant_version bumped)
  const staleCall = await api('GET', `/api/v1/accounts/${accountId}/properties/${buildingAId}`, {
    token: dualAuth.token,
  });
  assert.equal(staleCall.status, 401, 'Stale token after access update must be rejected immediately');

  // Freshly selected session is immediately denied Building A (403)
  const refreshed = await loginAndSelect(dualEmail, 'DualUserPassword!2026', accountId);
  const getAAfter = await api('GET', `/api/v1/accounts/${accountId}/properties/${buildingAId}`, {
    token: refreshed.token,
  });
  assert.equal(getAAfter.status, 403, 'Removed Building A must immediately return 403');
});

test('4. Last active Super Admin cannot be demoted or deactivated', async () => {
  const usersList = await api('GET', `/api/v1/accounts/${accountId}/ndaru-users`, {
    token: superAdminToken,
  });
  const saRow = usersList.json.data.users.find((u) => u.id === superAdminMembershipId);
  assert.ok(saRow);

  const demote = await api(
    'POST',
    `/api/v1/accounts/${accountId}/ndaru-users/${superAdminMembershipId}/access`,
    {
      token: superAdminToken,
      headers: { 'If-Match': String(saRow.version), 'Idempotency-Key': randomUUID() },
      body: {
        isSuperAdmin: false,
        defaultPropertyId: buildingAId,
        assignments: [{ propertyId: buildingAId, buildingRole: 'manager', isPrimary: true }],
        reason: 'Attempt to demote sole Super Admin',
        confirmed: true,
      },
    },
  );
  assert.equal(demote.status, 409, 'Demoting last active Super Admin must fail with 409');

  const deactivate = await api(
    'POST',
    `/api/v1/accounts/${accountId}/ndaru-users/${superAdminMembershipId}/deactivate`,
    {
      token: superAdminToken,
      headers: { 'If-Match': String(saRow.version), 'Idempotency-Key': randomUUID() },
      body: { reason: 'Attempt to deactivate sole Super Admin', confirmed: true },
    },
  );
  assert.equal(deactivate.status, 409, 'Deactivating last active Super Admin must fail with 409');
});

test('5. Self-service My Profile updates own name & password and revokes other sessions', async () => {
  // Open a second session for the Super Admin
  const secondSession = await loginAndSelect(superAdminEmail, 'NdaruSuperAdmin!2026', accountId);

  // Update display name
  const patched = await api('PATCH', '/api/v1/auth/profile', {
    token: superAdminToken,
    body: { displayName: 'Ndaru Primary Admin' },
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.data.displayName, 'Ndaru Primary Admin');

  // Wrong current password rejected
  const badPw = await api('POST', '/api/v1/auth/password', {
    token: superAdminToken,
    body: { currentPassword: 'WrongPassword!2026', newPassword: 'NdaruNewPassword!2026' },
  });
  assert.equal(badPw.status, 400);

  // Valid password change updates hash, returns fresh token, and invalidates second session
  const goodPw = await api('POST', '/api/v1/auth/password', {
    token: superAdminToken,
    body: { currentPassword: 'NdaruSuperAdmin!2026', newPassword: 'NdaruNewPassword!2026' },
  });
  assert.equal(goodPw.status, 200);
  assert.ok(goodPw.json.data.accessToken);
  superAdminToken = goodPw.json.data.accessToken;

  // Second session is now immediately unauthorized (401)
  const revokedCheck = await api('GET', '/api/v1/auth/me', { token: secondSession.token });
  assert.equal(revokedCheck.status, 401, 'Other session must be revoked after password change');

  // Fresh token works and shows updated display name
  const meAfter = await api('GET', '/api/v1/auth/me', { token: superAdminToken });
  assert.equal(meAfter.status, 200);
  assert.equal(meAfter.json.data.user.displayName, 'Ndaru Primary Admin');
});

test('PROP-001 LP-16: a shopping mall accepts one complete address and supports parking payments without a period', async () => {
  const root = `/api/v1/accounts/${accountId}`;
  const token = superAdminToken;
  const address = `Market Road, Kampala, ${'Address detail '.repeat(20).trim()}`;
  const building = await api('POST', `${root}/properties`, {
    token,
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      name: 'Synthetic Shopping Mall', propertyType: 'shopping_mall', addressLine1: address,
      countryCode: 'UG', currency: 'UGX', timezone: 'Africa/Kampala', totalParkingSlots: 2,
    },
  });
  assert.equal(building.status, 201, JSON.stringify(building.json));
  assert.equal(building.json.data.propertyType, 'shopping_mall');
  assert.equal(building.json.data.addressLine1, address);
  const tenant = await api('POST', `${root}/tenants`, {
    token,
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      fullName: 'Synthetic Parking User', email: `${randomUUID()}@example.test`,
      phone: '', preferredChannel: 'email', language: 'en',
    },
  });
  assert.equal(tenant.status, 201, JSON.stringify(tenant.json));
  const date = new Date().toISOString().slice(0, 10);
  const booking = await api('POST', `${root}/parking/bookings`, {
    token,
    body: { propertyId: building.json.data.id, tenantId: tenant.json.data.id, slotsBooked: 1, ratePerSlot: 5000, startDate: date },
  });
  assert.equal(booking.status, 201, JSON.stringify(booking.json));
  const body = { bookingId: booking.json.data.id, amount: 5000, paymentDate: date };
  const payment = await api('POST', `${root}/parking/payments`, { token, body });
  assert.equal(payment.status, 201, JSON.stringify(payment.json));
  const legacy = await api('POST', `${root}/parking/payments`, { token, body: { ...body, periodLabel: 'Previous month' } });
  assert.equal(legacy.status, 201, JSON.stringify(legacy.json));
  const parking = await api('GET', `${root}/parking`, { token });
  assert.equal(parking.status, 200, JSON.stringify(parking.json));
  assert.equal(parking.json.data.payments.find((row) => row.id === payment.json.data.id).periodLabel, '');
  assert.equal(parking.json.data.payments.find((row) => row.id === legacy.json.data.id).periodLabel, 'Previous month');
});

test('EXP-001 EXP-004 LP-36: a confirmed MariaDB expense saves and replays with its authorization time', async () => {
  const path = `/api/v1/accounts/${accountId}/expenses`;
  const options = {
    token: superAdminToken,
    headers: { 'Idempotency-Key': randomUUID() },
    body: {
      propertyId: buildingAId, amount: 5000, expenseDate: new Date().toISOString().slice(0, 10),
      category: 'cleaning', description: 'Synthetic cleaning expense', confirmed: true,
    },
  };
  const created = await api('POST', path, options);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.data.status, 'authorized');
  assert.equal(created.json.data.authorizedBy, superAdminId);
  assert.ok(created.json.data.authorizedAt);
  const replay = await api('POST', path, options);
  assert.equal(replay.status, 201, JSON.stringify(replay.json));
  assert.equal(replay.json.data.id, created.json.data.id);
  assert.equal(replay.json.data.authorizedAt, created.json.data.authorizedAt);
});
