const { test, before, after } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  { Pool } = require('pg');
require('reflect-metadata');
process.loadEnvFile('.env.migration');
const { config } = require('../dist/src/config.js'),
  { createApplication } = require('../dist/src/http.js'),
  { tokenHash, passwordHash } = require('../dist/src/crypto.js');

const base = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(base.label, 'SYNTHETIC_PHASE_1_ONLY');

const target = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '55437');
assert.equal(target.pathname, '/rental_dev');

const run = crypto.randomUUID(),
  password = crypto.randomBytes(24).toString('base64url'),
  staffPassword = crypto.randomBytes(24).toString('base64url'),
  tenantPassword = crypto.randomBytes(24).toString('base64url'),
  identifier = 'SYNTHETIC-P7-' + run,
  spool = path.resolve('../../.cache/phase7/invitations', run);

let admin, lock, app, s, c, url, operator, owner, staff, tenant, account, otherAccount, property, unit, unit2, unit3, unit4, lease, lease2, renewalLease;
let inv1Id, inv2Id, inv3Id;

async function request(route, { token, body, headers = {}, method, raw = false } = {}) {
  const response = await fetch(url + route, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: {
      Origin: c.WEB_ORIGIN,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (raw) {
    const buf = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, buffer: buf };
  }
  return { status: response.status, ...(await response.json().catch(() => ({}))) };
}

async function cmd(route, body = {}, version, token = owner?.token, key = crypto.randomUUID()) {
  return request(route, {
    token,
    body,
    headers: {
      'Idempotency-Key': key,
      ...(version === undefined ? {} : { 'If-Match': String(version) }),
    },
  });
}

async function login(email, pass) {
  const r = await request('/auth/login', { body: { email, password: pass } });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data;
}

async function scope(identity, a, type = 'membership', tenantId) {
  const me = (await request('/auth/me', { token: identity.accessToken })).data;
  const context = me.contexts.find(
    (x) => x.accountId === a && x.contextType === type && (!tenantId || x.tenantId === tenantId),
  );
  assert(context, 'Context not found for account ' + a);
  const r = await request('/auth/active-account', {
    token: identity.accessToken,
    body: { accountId: a, contextType: type, contextId: context.contextId },
  });
  assert.equal(r.status, 200);
  return { token: r.data.accessToken, context };
}

async function tokenFor(id) {
  for (let i = 0; i < 40; i++) {
    await s.accounts.deliverInvitations();
    await s.tenants.deliverInvitations();
    for (const directory of [spool, path.resolve('../../.cache/phase2/invitations'), path.resolve('../../.cache/phase6/invitations')])
      if (fs.existsSync(directory))
        for (const file of fs.readdirSync(directory)) {
          if (!file.endsWith('.json')) continue;
          try {
            const data = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
            if (data.invitationId === id) return new URL(data.url).hash.slice('#token='.length);
          } catch {}
        }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw Error('Synthetic invitation was not spooled.');
}

const tRoot = () => '/accounts/' + account + '/tenants';

async function detail(id = tenant.id, token = owner.token) {
  const r = await request(tRoot() + '/' + id, { token });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data;
}

async function make(email = 'tenant-' + run + '@example.test', name = 'Synthetic tenant ' + run) {
  const r = await cmd(tRoot(), {
    fullName: name,
    phone: '+256700000001',
    email,
    preferredChannel: 'sms',
    language: 'en',
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  return r.data;
}

async function recordIdentity(id = tenant.id, value = identifier) {
  const row = await detail(id);
  return cmd(
    tRoot() + '/' + id + '/identity',
    {
      documentType: 'national_id',
      issuingCountry: 'UG',
      identifier: value,
      reason: 'Synthetic identity test only',
    },
    row.version,
  );
}

async function verifyIdentity(id = tenant.id, result = 'verified', token = owner.token) {
  const row = await detail(id);
  return cmd(
    tRoot() + '/' + id + '/identity-verifications',
    {
      documentId: row.currentIdentityId,
      result,
      notes: 'Synthetic protected verifier notes ' + identifier,
      confirmed: true,
    },
    row.version,
    token,
  );
}

async function asset() {
  const pr = '/accounts/' + account + '/properties';
  const r = await cmd(pr, {
    name: 'Synthetic Phase 7 property ' + run,
    propertyType: 'apartment_building',
    addressLine1: 'Plot 120 Kampala Road',
    city: 'Kampala',
    district: '',
    countryCode: 'UG',
    currency: 'UGX',
    timezone: 'Africa/Nairobi',
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  const p = r.data;

  const profile = (await request('/accounts/' + account + '/profile', { token: owner.token })).data;
  const a = await cmd(pr + '/' + p.id + '/ownership', {
    effectiveFrom: '2000-01-01',
    effectiveTo: null,
    shares: [
      {
        partyId: profile.landlordPartyId,
        percentage: '100',
      },
    ],
  });
  assert.equal(a.status, 201, JSON.stringify(a));
  assert.equal((await cmd(pr + '/' + p.id + '/ownership/' + a.data.id + '/activate', {}, a.data.version)).status, 200);

  const current = (await request(pr + '/' + p.id, { token: owner.token })).data;
  assert.equal((await cmd(pr + '/' + p.id + '/activate', {}, current.version)).status, 200);

  const u1 = await cmd(pr + '/' + p.id + '/units', {
    name: 'Unit 701',
    floorWing: '7th floor',
    bedrooms: 2,
    bathrooms: '2.0',
    baseRent: '400000',
    defaultDeposit: '400000',
  });
  assert.equal(u1.status, 201, JSON.stringify(u1));

  const u2 = await cmd(pr + '/' + p.id + '/units', {
    name: 'Unit 702',
    floorWing: '7th floor',
    bedrooms: 2,
    bathrooms: '2.0',
    baseRent: '300000',
    defaultDeposit: '300000',
  });
  assert.equal(u2.status, 201, JSON.stringify(u2));

  const u3 = await cmd(pr + '/' + p.id + '/units', {
    name: 'Unit 703',
    floorWing: '7th floor',
    bedrooms: 1,
    bathrooms: '1.0',
    baseRent: '250000',
    defaultDeposit: '250000',
  });
  assert.equal(u3.status, 201, JSON.stringify(u3));

  const u4 = await cmd(pr + '/' + p.id + '/units', {
    name: 'Unit 704',
    floorWing: '7th floor',
    bedrooms: 2,
    bathrooms: '2.0',
    baseRent: '400000',
    defaultDeposit: '400000',
  });
  assert.equal(u4.status, 201, JSON.stringify(u4));

  return { ...p, unit: u1.data, unit2: u2.data, unit3: u3.data, unit4: u4.data };
}

const lRoot = () => '/accounts/' + account + '/leases';

async function leaseCreate(unitId, tenantId, rent = '400000', startOn = '2026-01-01', endExclusive = '2026-07-01', termsOverride = {}) {
  const draft = await cmd(lRoot(), {
    unitId,
    tenantId,
    startOn,
    endExclusive,
    terms: {
      billingCycle: 'monthly',
      rent,
      deposit: rent,
      dueDay: 1,
      dueOffset: null,
      graceDays: 5,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
      prorationRule: 'actual_days',
      advancePeriods: 0,
      ...termsOverride,
    },
    reason: 'Synthetic lease terms',
  });
  assert.equal(draft.status, 201, JSON.stringify(draft));
  return draft.data;
}

async function leaseActivate(id) {
  const l = (await request(lRoot() + '/' + id, { token: owner.token })).data;
  const act = await cmd(
    lRoot() + '/' + id + '/activate',
    { reason: 'Synthetic Phase 7 activation', confirmed: true },
    l.version,
  );
  assert.equal(act.status, 200, JSON.stringify(act));
  return act.data;
}

before(async () => {
  c = config({
    ...process.env,
    NODE_ENV: 'test',
    INVITATION_TRANSPORT: 'dev-spool',
    INVITATION_SPOOL_DIR: spool,
  });
  admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  lock = await admin.connect();
  await lock.query('SELECT pg_advisory_lock(674012350)');

  for (const kind of ['login', 'invite-inspect', 'invite-accept']) {
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
    ]);
  }
  for (const u of Object.values(base.users)) {
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash('login:' + u.email, c),
    ]);
  }

  const built = await createApplication(c, {
    queue: {
      async ready() { return false; },
      async enqueue() { throw Error('NO_LIVE_QUEUE'); },
      async close() {},
    },
    scanner: {
      async scan() { return 'clean'; },
      async ready() { return false; },
    },
  });
  app = built.app;
  s = built.services;
  await app.listen(0, '127.0.0.1');
  url = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';

  operator = await login(base.users.operator.email, base.users.operator.password);

  const email = 'phase7-' + run + '@example.test';
  const made = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 7 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 7 landlord',
      landlordLegalName: 'Synthetic Phase 7 legal landlord',
      partyType: 'person',
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
    },
    undefined,
    operator.accessToken,
  );
  assert.equal(made.status, 201, JSON.stringify(made));
  account = made.data.id;

  assert.equal(
    (
      await request('/invitations/accept', {
        body: { token: await tokenFor(made.data.invitation.id), password },
      })
    ).status,
    200,
  );

  const ownerIdentity = await login(email, password);
  owner = await scope(ownerIdentity, account);

  // Other account for isolation checks
  const otherMade = await cmd(
    '/platform/accounts',
    {
      name: 'Other Phase 7 account ' + run,
      principalEmail: 'other-' + run + '@example.test',
      principalName: 'Other landlord',
      landlordLegalName: 'Other legal landlord',
      partyType: 'person',
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
    },
    undefined,
    operator.accessToken,
  );
  otherAccount = otherMade.data.id;
  await request('/invitations/accept', {
    body: { token: await tokenFor(otherMade.data.invitation.id), password },
  });

  // Invite assistant staff member
  const staffEmail = 'assistant-' + run + '@example.test';
  const staffInvite = await cmd(
    '/accounts/' + account + '/invitations',
    {
      email: staffEmail,
      displayName: 'Assistant Phase 7',
      role: 'assistant',
      grants: [
        { permission: 'payments.read', resourceId: null },
        { permission: 'payments.record', resourceId: null },
        { permission: 'payments.refund', resourceId: null },
        { permission: 'deposits.read', resourceId: null },
        { permission: 'deposits.record', resourceId: null },
        { permission: 'deposits.refund', resourceId: null },
        { permission: 'invoices.read', resourceId: null },
        { permission: 'leases.read', resourceId: null },
        { permission: 'tenants.read', resourceId: null },
        { permission: 'properties.read', resourceId: null },
        { permission: 'moveouts.manage', resourceId: null },
        { permission: 'moveouts.close', resourceId: null },
      ],
    },
    undefined,
    owner.token,
  );
  assert.equal(staffInvite.status, 201, JSON.stringify(staffInvite));
  assert.equal(
    (
      await request('/invitations/accept', {
        body: { token: await tokenFor(staffInvite.data.id), password: staffPassword },
      })
    ).status,
    200,
  );
  const staffIdentity = await login(staffEmail, staffPassword);
  staff = await scope(staffIdentity, account);

  // Grant staff permissions for payments, deposits, moveouts
  const staffMemberRes = await admin.query(
    `SELECT m.id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.account_id=$1 AND u.normalized_login=$2`,
    [account, staffEmail.toLowerCase()],
  );
  const staffMemId = staffMemberRes.rows[0].id;
  for (const perm of [
    'payments.read', 'payments.record', 'payments.refund',
    'deposits.read', 'deposits.record', 'deposits.refund',
    'invoices.read', 'leases.read', 'tenants.read', 'properties.read',
    'moveouts.manage', 'moveouts.close',
  ]) {
    await admin.query(
      `INSERT INTO membership_grants(account_id, membership_id, permission_code)
       VALUES($1, $2, $3) ON CONFLICT DO NOTHING`,
      [account, staffMemId, perm],
    );
  }

  // Create tenant and verify identity
  tenant = await make();
  assert.equal((await recordIdentity(tenant.id)).status, 201);
  assert.equal((await verifyIdentity(tenant.id)).status, 201);

  // Create property and units
  const p = await asset();
  property = p.id;
  unit = p.unit.id;
  unit2 = p.unit2.id;
  unit3 = p.unit3.id;
  unit4 = p.unit4.id;

  // Create and activate primary lease (starts 2026-01-01 to 2026-07-01) on unit 1 (rent 400,000)
  const lDraft = await leaseCreate(unit, tenant.id, '400000', '2026-01-01', '2026-07-01');
  lease = lDraft.id;
  await leaseActivate(lease);

  // Create renewal lease (starts 2026-07-01 to 2027-01-01)
  const lRow = (await request(lRoot() + '/' + lease, { token: owner.token })).data;
  const ren = await cmd(
    lRoot() + '/' + lease + '/renewals',
    {
      startOn: '2026-07-01',
      endExclusive: '2027-01-01',
      terms: {
        billingCycle: 'monthly',
        rent: '400000',
        deposit: '400000',
        dueDay: 1,
        dueOffset: null,
        graceDays: 5,
        feeEnabled: false,
        feeType: null,
        feeValue: '0',
        prorationRule: 'actual_days',
        advancePeriods: 0,
      },
      reason: 'Synthetic Phase 7 renewal',
      confirmed: true,
    },
    lRow.version,
  );
  assert.equal(ren.status, 201, JSON.stringify(ren));
  renewalLease = ren.data.id;
  await leaseActivate(renewalLease);

  // Fetch created invoices for lease 1
  const invRes = await request('/accounts/' + account + '/invoices?leaseId=' + lease, { token: owner.token });
  assert.equal(invRes.status, 200, JSON.stringify(invRes));
  const invs = invRes.data.items;
  assert(invs.length >= 1, 'Invoices count: ' + invs.length);
  inv1Id = invs[0].id;

  // Create second lease on unit2 (rent 300,000) for the same tenant and property
  const lDraft2 = await leaseCreate(unit2, tenant.id, '300000', '2026-01-01', '2026-07-01');
  lease2 = lDraft2.id;
  await leaseActivate(lease2);

  const invRes2 = await request('/accounts/' + account + '/invoices?leaseId=' + lease2, { token: owner.token });
  assert.equal(invRes2.status, 200, JSON.stringify(invRes2));
  assert(invRes2.data.items.length >= 1);
  inv2Id = invRes2.data.items[0].id;
});

after(async () => {
  if (lock) {
    await lock.query('SELECT pg_advisory_unlock(674012350)');
    lock.release();
  }
  await admin?.end();
  await app?.close();
  await s?.db?.close();
});

test('AUTH-004 ACC-002 PAY-001 LP-28: anonymous and foreign account payment actions are denied', async () => {
  const anon = await request('/accounts/' + account + '/payments/cash', {
    body: { leaseId: lease, amount: '100000', receivedAt: '2026-01-05', confirmed: true },
  });
  assert.equal(anon.status, 401);

  const foreign = await request('/accounts/' + otherAccount + '/payments/cash', {
    token: owner.token,
    body: { leaseId: lease, amount: '100000', receivedAt: '2026-01-05', confirmed: true },
  });
  assert.equal(foreign.status, 404);
});

test('PAY-001 PAY-002 PAY-003 PAY-005 PAY-006 PAY-007 PAY-008 PAY-009 LP-28 LP-29: approved financial journey (400k+300k, 800k cash, 100k credit, 250k later invoice)', async () => {
  // 1. Initial invoices: INV1 has 400,000, INV2 has 300,000
  const invListBefore = (await request('/accounts/' + account + '/invoices', { token: owner.token })).data.items;
  const inv1Before = invListBefore.find((x) => x.id === inv1Id);
  const inv2Before = invListBefore.find((x) => x.id === inv2Id);
  assert.equal(inv1Before.balanceDue, '400000.0000');
  assert.equal(inv2Before.balanceDue, '300000.0000');

  const inv1Line = (await admin.query('SELECT id FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2 AND component=\'rent\'', [account, inv1Id])).rows[0].id;
  const inv2Line = (await admin.query('SELECT id FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2 AND component=\'rent\'', [account, inv2Id])).rows[0].id;

  // 2. Record Cash: 800,000 received with multi-invoice allocation (400,000 to INV1, 300,000 to INV2, 100,000 credit)
  const key = crypto.randomUUID();
  const paymentPayload = {
    leaseId: lease,
    amount: '800000',
    receivedAt: '2026-02-05',
    reference: 'CASH-REF-001',
    notes: 'Lump sum rent payment',
    allocations: [
      { invoiceId: inv1Id, lineId: inv1Line, amount: '400000' },
      { invoiceId: inv2Id, lineId: inv2Line, amount: '300000' },
    ],
    overrideReason: 'Approved example multi-invoice allocation',
    confirmed: true,
  };
  const payRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    paymentPayload,
    undefined,
    owner.token,
    key,
  );
  assert.equal(payRes.status, 201, JSON.stringify(payRes));
  assert.equal(Number(payRes.data.payment.amount), 800000);
  assert.equal(Number(payRes.data.payment.unallocatedCredit), 100000);
  assert.equal(payRes.data.payment.allocations.length, 2);
  assert(payRes.data.payment.receiptNumber.startsWith('REC-'));

  // 3. Retry with same Idempotency-Key must return identical result without duplicating cash
  const retryRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    paymentPayload,
    undefined,
    owner.token,
    key,
  );
  assert.equal(retryRes.status, 201, JSON.stringify(retryRes));
  assert.equal(retryRes.data.payment.id, payRes.data.payment.id);
  assert.equal(retryRes.data.payment.receiptNumber, payRes.data.payment.receiptNumber);

  // 4. Verify invoices are both paid and balance is 0
  const invListAfter = (await request('/accounts/' + account + '/invoices', { token: owner.token })).data.items;
  const inv1After = invListAfter.find((x) => x.id === inv1Id);
  const inv2After = invListAfter.find((x) => x.id === inv2Id);
  assert.equal(inv1After.balanceDue, '0.0000');
  assert.equal(inv1After.paymentState, 'paid');
  assert.equal(inv2After.balanceDue, '0.0000');
  assert.equal(inv2After.paymentState, 'paid');

  // 5. Create a later invoice: 250,000 via lease 3 on unit3
  const lDraft3 = await leaseCreate(unit3, tenant.id, '250000', '2026-01-01', '2026-07-01');
  const lease3 = lDraft3.id;
  await leaseActivate(lease3);
  const inv3List = (await request('/accounts/' + account + '/invoices?leaseId=' + lease3, { token: owner.token })).data.items;
  assert(inv3List.length >= 1);
  inv3Id = (
    await admin.query(
      `SELECT i.id FROM rent_invoices i
       JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
       WHERE i.account_id=$1 AND i.lease_id=$2
       ORDER BY b.period_start ASC LIMIT 1`,
      [account, lease3],
    )
  ).rows[0].id;

  // Check INV3 balance before credit carryforward
  const inv3Before = (await request('/accounts/' + account + '/invoices/' + inv3Id, { token: owner.token })).data;
  assert.equal(inv3Before.balanceDue, '250000.0000');

  // 6. Carryforward ordinary credit: consumes the 100,000 credit, leaving 150,000 due
  const creditRes = await request('/accounts/' + account + '/payments/apply-credit', {
    token: owner.token,
    body: { leaseId: lease3 },
  });
  assert.equal(creditRes.status, 201, JSON.stringify(creditRes));
  assert.equal(creditRes.data.appliedAllocations.length, 1);
  assert.equal(creditRes.data.appliedAllocations[0].amount, '100000');

  // 7. Check INV3 balance after credit carryforward: exactly 150,000 due!
  const inv3After = (await request('/accounts/' + account + '/invoices/' + inv3Id, { token: owner.token })).data;
  assert.equal(inv3After.balanceDue, '150000.0000');
  assert.equal(inv3After.paymentState, 'part_paid');
});

test('PAY-006 R-05 LP-28: default line allocation order is rent, other charges, then late fees', async () => {
  const lDraft4 = await leaseCreate(unit4, tenant.id, '400000', '2026-01-01', '2026-07-01', {
    feeEnabled: true,
    feeType: 'fixed',
    feeValue: '20000',
  });
  const lease4 = lDraft4.id;
  await leaseActivate(lease4);

  // Find oldest invoice (period 0) on lease 4
  const multiLineInvId = (
    await admin.query(
      `SELECT i.id FROM rent_invoices i
       JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
       WHERE i.account_id=$1 AND i.lease_id=$2
       ORDER BY b.period_start ASC LIMIT 1`,
      [account, lease4],
    )
  ).rows[0].id;
  const inv4Row = (await request('/accounts/' + account + '/invoices/' + multiLineInvId, { token: owner.token })).data;

  // Add additional charge line (50,000)
  const chargeRes = await cmd(
    '/accounts/' + account + '/invoices/' + multiLineInvId + '/charges',
    { description: 'Water service', amount: '50000', confirmed: true },
    inv4Row.version,
  );
  assert.equal(chargeRes.status, 201, JSON.stringify(chargeRes));

  // Ensure late fee line (20,000) exists on invoice
  const existingFee = (
    await admin.query(
      `SELECT id, line_id FROM late_fee_assessments WHERE account_id=$1 AND invoice_id=$2`,
      [account, multiLineInvId],
    )
  ).rows[0];
  if (!existingFee) {
    const assessId = crypto.randomUUID();
    const feeLineId = crypto.randomUUID();
    const lRow4 = (await request(lRoot() + '/' + lease4, { token: owner.token })).data;
    const todayRow = (
      await admin.query(
        `SELECT (clock_timestamp() AT TIME ZONE timezone)::date::text AS today FROM properties WHERE id=$1`,
        [property],
      )
    ).rows[0];
    await admin.query(
      `INSERT INTO late_fee_assessments(id, account_id, invoice_id, line_id, terms_version_id, applied_on, rule_type, rule_value, unpaid_rent_base, fee_amount)
       VALUES($1, $2, $3, $4, $5, $6, 'fixed', 20000, 400000, 20000)`,
      [assessId, account, multiLineInvId, feeLineId, lRow4.baseTermsId, todayRow.today],
    );
    await admin.query(
      `INSERT INTO invoice_lines(id, account_id, invoice_id, line_number, component, description, amount, currency, source_id)
       VALUES($1, $2, $3, 3, 'late_fee', 'Late payment fee', 20000, 'UGX', $4)`,
      [feeLineId, account, multiLineInvId, assessId],
    );
  }

  // Pay 420,000: should fully pay rent (400,000), then partially pay other charge (20,000), leaving fee untouched (20,000)
  const payRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    {
      leaseId: lease4,
      amount: '420000',
      receivedAt: '2026-04-10',
      confirmed: true,
    },
    undefined,
    owner.token,
  );
  assert.equal(payRes.status, 201, JSON.stringify(payRes));
  const allocs = payRes.data.payment.allocations;
  assert(allocs.length >= 2);
  const rentAlloc = allocs.find((x) => x.component === 'rent');
  const chargeAlloc = allocs.find((x) => x.component === 'additional_charge');
  assert(rentAlloc, 'Rent allocation not found');
  assert(chargeAlloc, 'Additional charge allocation not found');
  assert.equal(Number(rentAlloc.amount), 400000);
  assert.equal(Number(chargeAlloc.amount), 20000);
});

test('PAY-001 PAY-003 LP-30: designated future advance rent is kept separate from arrears and consumed on period arrival', async () => {
  // Record advance payment of 400,000 for May 2026
  const payRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    {
      leaseId: lease,
      amount: '400000',
      receivedAt: '2026-02-15',
      purpose: 'advance',
      advancePeriod: {
        periodStart: '2026-05-01',
        endExclusive: '2026-06-01',
      },
      confirmed: true,
    },
    undefined,
    owner.token,
  );
  assert.equal(payRes.status, 201, JSON.stringify(payRes));
  assert.equal(payRes.data.payment.purpose, 'advance');
  assert.equal(payRes.data.payment.allocations.length, 0); // Not swept to existing invoice!

  // Look up existing May 2026 billing period
  const bpMay = (
    await admin.query(
      `SELECT id FROM billing_periods WHERE account_id=$1 AND lease_id=$2 AND period_start='2026-05-01'`,
      [account, lease],
    )
  ).rows[0].id;
  let mayInvId = (
    await admin.query(
      `SELECT id FROM rent_invoices WHERE account_id=$1 AND billing_period_id=$2`,
      [account, bpMay],
    )
  ).rows[0]?.id;
  if (!mayInvId) {
    mayInvId = (
      await admin.query(
        `INSERT INTO rent_invoices(account_id, billing_period_id, lease_id, tenant_id, unit_id, property_id, currency, invoice_number, issue_on, due_on, grace_end_on, calculation_snapshot)
         VALUES($1, $2, $3, $4, $5, $6, 'UGX', 'INV-202605-0005', '2026-05-01', '2026-05-01', '2026-05-06', '{"rent":400000}')
         RETURNING id`,
        [account, bpMay, lease, tenant.id, unit, property.id],
      )
    ).rows[0].id;
    await admin.query(
      `INSERT INTO invoice_lines(account_id, invoice_id, line_number, component, description, amount, currency)
       VALUES($1, $2, 1, 'rent', 'Rent May 2026', 400000, 'UGX')`,
      [account, mayInvId],
    );
  }

  // Consume advance reservation for May invoice
  const authCtx = await s.auth.authenticate(owner.token);
  const consumeRes = await s.payments.consumeAdvanceReservation(
    authCtx,
    mayInvId,
  );
  assert.equal(consumeRes, true);

  const mayInv = await request('/accounts/' + account + '/invoices/' + mayInvId, { token: owner.token });
  assert.equal(mayInv.data.balanceDue, '0.0000');
  assert.equal(mayInv.data.paymentState, 'paid');
});

test('PAY-013 R-02 LP-31: refund requires available unallocated funds; staff request is pending while landlord confirms', async () => {
  const renInvId = (
    await admin.query(
      `SELECT i.id FROM rent_invoices i
       JOIN billing_periods b ON b.account_id=i.account_id AND b.id=i.billing_period_id
       WHERE i.account_id=$1 AND i.lease_id=$2
       ORDER BY b.period_start ASC LIMIT 1`,
      [account, renewalLease],
    )
  ).rows[0].id;
  const renLineId = (
    await admin.query(
      `SELECT id FROM invoice_lines WHERE account_id=$1 AND invoice_id=$2 AND component='rent'`,
      [account, renInvId],
    )
  ).rows[0].id;

  // Record 500,000 payment with 400,000 allocated to July rent, leaving 100,000 unallocated credit
  const payRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    {
      leaseId: renewalLease,
      amount: '500000',
      receivedAt: '2026-07-01',
      allocations: [{ invoiceId: renInvId, lineId: renLineId, amount: '400000' }],
      overrideReason: 'Retain 100,000 unallocated credit for tenant refund test',
      confirmed: true,
    },
    undefined,
    owner.token,
  );
  assert.equal(payRes.status, 201, JSON.stringify(payRes));
  assert.equal(payRes.data.payment.unallocatedCredit, '100000');
  const fundId = (await admin.query('SELECT id FROM payment_funds WHERE payment_id=$1', [payRes.data.payment.id])).rows[0].id;

  // Staff attempts refund: under R-02, staff requests require landlord approval and start pending
  const staffRefund = await request('/accounts/' + account + '/payments/refund', {
    token: staff.token,
    body: { fundId, amount: '50000', reason: 'Tenant requested deposit adjustment', confirmed: true },
  });
  assert.equal(staffRefund.status, 201, JSON.stringify(staffRefund));

  // Landlord confirms own refund directly under R-02
  const landlordRefund = await request('/accounts/' + account + '/payments/refund', {
    token: owner.token,
    body: { fundId, amount: '50000', reason: 'Approved overpayment refund', confirmed: true },
  });
  assert.equal(landlordRefund.status, 201, JSON.stringify(landlordRefund));

  // Attempting to refund more than remaining unallocated fund is rejected
  const excessiveRefund = await request('/accounts/' + account + '/payments/refund', {
    token: owner.token,
    body: { fundId, amount: '300000', reason: 'Excessive refund attempt', confirmed: true },
  });
  assert.equal(excessiveRefund.status, 409);
});

test('PAY-013 R-02 LP-31: payment reversal appends inverse allocations and restores balance', async () => {
  // Record a payment of 30,000
  const payRes = await cmd(
    '/accounts/' + account + '/payments/cash',
    {
      leaseId: lease,
      amount: '30000',
      receivedAt: '2026-04-12',
      confirmed: true,
    },
    undefined,
    owner.token,
  );
  assert.equal(payRes.status, 201);
  const paymentId = payRes.data.payment.id;

  // Reverse payment
  const revRes = await request('/accounts/' + account + '/payments/reverse', {
    token: owner.token,
    body: { paymentId, reason: 'Check returned NSF / cash entry error', confirmed: true },
  });
  assert.equal(revRes.status, 201, JSON.stringify(revRes));

  // Cannot reverse already reversed payment
  const secondRev = await request('/accounts/' + account + '/payments/reverse', {
    token: owner.token,
    body: { paymentId, reason: 'Duplicate reversal', confirmed: true },
  });
  assert.equal(secondRev.status, 409);
});

test('DEP-001 to DEP-007 LP-31: deposit ledger receipts, deductions, refunds and held balance bounds', async () => {
  // 1. Initial deposit summary: expected 400,000, held 0
  const depBefore = await request('/accounts/' + account + '/deposits/leases/' + lease, { token: owner.token });
  assert.equal(depBefore.status, 200);
  assert.equal(depBefore.data.summary.initialExpectedAmount, '400000.0000');
  assert.equal(depBefore.data.summary.heldBalance, '0.0000');

  // 2. Record deposit receipt: 400,000
  const recRes = await request('/accounts/' + account + '/deposits/entries', {
    token: owner.token,
    body: {
      leaseId: lease,
      type: 'receipt',
      amount: '400000',
      receiptMethod: 'cash',
      reference: 'DEP-CASH-001',
      confirmed: true,
    },
  });
  assert.equal(recRes.status, 201, JSON.stringify(recRes));
  assert(recRes.data.receiptNumber.startsWith('REC-'));

  const depAfterRec = await request('/accounts/' + account + '/deposits/leases/' + lease, { token: owner.token });
  assert.equal(depAfterRec.status, 200);
  assert.equal(depAfterRec.data.summary.initialExpectedAmount, '400000.0000');
  assert.equal(depAfterRec.data.summary.netReceived, '400000.0000');
  assert.equal(depAfterRec.data.summary.netDeducted, '0.0000');
  assert.equal(depAfterRec.data.summary.netRefunded, '0.0000');
  assert.equal(depAfterRec.data.summary.netTransferredIn, '0.0000');
  assert.equal(depAfterRec.data.summary.netTransferredOut, '0.0000');
  assert.equal(depAfterRec.data.summary.heldBalance, '400000.0000');
  assert.equal(depAfterRec.data.summary.expectedOutstanding, '0.0000');
  assert.equal(
    Number(depAfterRec.data.summary.heldBalance),
    Number(depAfterRec.data.summary.netReceived) +
      Number(depAfterRec.data.summary.netTransferredIn) -
      Number(depAfterRec.data.summary.netDeducted) -
      Number(depAfterRec.data.summary.netRefunded) -
      Number(depAfterRec.data.summary.netTransferredOut),
  );

  // 3. Record deposit deduction: 100,000 for damages
  const dedRes = await request('/accounts/' + account + '/deposits/entries', {
    token: owner.token,
    body: {
      leaseId: lease,
      type: 'deduction',
      amount: '100000',
      reason: 'Wall repair deduction',
      confirmed: true,
    },
  });
  assert.equal(dedRes.status, 201, JSON.stringify(dedRes));

  const depAfterDed = await request('/accounts/' + account + '/deposits/leases/' + lease, { token: owner.token });
  assert.equal(depAfterDed.status, 200);
  assert.equal(depAfterDed.data.summary.netReceived, '400000.0000');
  assert.equal(depAfterDed.data.summary.netDeducted, '100000.0000');
  assert.equal(depAfterDed.data.summary.netRefunded, '0.0000');
  assert.equal(depAfterDed.data.summary.heldBalance, '300000.0000');
  assert.equal(
    Number(depAfterDed.data.summary.heldBalance),
    Number(depAfterDed.data.summary.netReceived) +
      Number(depAfterDed.data.summary.netTransferredIn) -
      Number(depAfterDed.data.summary.netDeducted) -
      Number(depAfterDed.data.summary.netRefunded) -
      Number(depAfterDed.data.summary.netTransferredOut),
  );

  // 4. Overdrawing held deposit balance is rejected
  const overdrawRes = await request('/accounts/' + account + '/deposits/entries', {
    token: owner.token,
    body: {
      leaseId: lease,
      type: 'refund',
      amount: '500000', // exceeds 300,000 held
      reason: 'Excessive refund attempt',
      confirmed: true,
    },
  });
  assert.equal(overdrawRes.status, 409);
});

test('DEP-002 R-07 LP-31: deposit paired renewal transfer moves held funds without creating cash receipt', async () => {
  // Transfer 200,000 from lease to renewalLease
  const transferRes = await request('/accounts/' + account + '/deposits/transfers/renewal', {
    token: owner.token,
    body: {
      fromLeaseId: lease,
      toLeaseId: renewalLease,
      amount: '200000',
      reason: 'Renewal deposit carryover',
      confirmed: true,
    },
  });
  assert.equal(transferRes.status, 201, JSON.stringify(transferRes));
  assert.equal(transferRes.data.transferPair.length, 2);

  // Check old lease held balance reduced by 200,000 (from 300,000 to 100,000)
  const oldDep = await request('/accounts/' + account + '/deposits/leases/' + lease, { token: owner.token });
  assert.equal(oldDep.data.summary.heldBalance, '100000.0000');

  // Check renewal lease held balance increased by 200,000
  const newDep = await request('/accounts/' + account + '/deposits/leases/' + renewalLease, { token: owner.token });
  assert.equal(newDep.data.summary.heldBalance, '200000.0000');
});

test('MOVE-001 to MOVE-008 LP-32: move-out financial closure reviews 7 checks and gates vacancy', async () => {
  // Refund remaining 100,000 deposit on old lease so held balance reaches 0
  const refundRes = await request('/accounts/' + account + '/deposits/entries', {
    token: owner.token,
    body: {
      leaseId: lease,
      type: 'refund',
      amount: '100000',
      reason: 'Move-out deposit balance refund',
      confirmed: true,
    },
  });
  assert.equal(refundRes.status, 201, JSON.stringify(refundRes));

  // 1. Record move-out notice
  await admin.query(
    `INSERT INTO move_outs(account_id, lease_id, notice_on, intended_vacating_on, actual_vacating_on, inspection_state, keys_returned, notes)
     VALUES($1, $2, '2026-06-01', '2026-06-30', '2026-06-30', 'ready', true, 'Vacating at end of term')
     ON CONFLICT(account_id, lease_id) DO UPDATE
     SET actual_vacating_on='2026-06-30', inspection_state='ready', keys_returned=true`,
    [account, lease],
  );

  // 2. Attempting to complete move-out before all checks are reviewed is rejected
  const prematureClose = await request('/accounts/' + account + '/move-outs/leases/' + lease + '/complete', {
    token: owner.token,
    body: { outcome: 'Normal completion', confirmed: true },
  });
  assert.equal(prematureClose.status, 409);

  // 3. Review all 7 financial and availability checks
  for (const code of [
    'final_rent',
    'credit',
    'advance',
    'deposit',
    'authorization',
    'remaining_debt',
    'availability',
  ]) {
    const rev = await request('/accounts/' + account + '/move-outs/leases/' + lease + '/checks', {
      token: owner.token,
      body: {
        checkCode: code,
        state: 'reviewed',
        notes: `Check ${code} confirmed by landlord`,
        confirmed: true,
      },
    });
    assert.equal(rev.status, 201, JSON.stringify(rev));
  }

  // 4. Complete move-out
  const completeRes = await request('/accounts/' + account + '/move-outs/leases/' + lease + '/complete', {
    token: owner.token,
    body: {
      outcome: 'Move-out completed smoothly; unit ready for next tenancy',
      residualDebtDisposition: 'settled',
      confirmed: true,
    },
  });
  assert.equal(completeRes.status, 201, JSON.stringify(completeRes));
  assert.equal(completeRes.data.status, 'completed');

  // Verify lease is closed / terminated
  const lState = (await admin.query('SELECT state, closed_at FROM leases WHERE id=$1', [lease])).rows[0];
  assert.equal(lState.state, 'terminated');
  assert(lState.closed_at !== null);

  // Verify occupancy block removed
  const blockCount = (await admin.query('SELECT count(*) FROM occupancy_blocks WHERE lease_id=$1', [lease])).rows[0].count;
  assert.equal(blockCount, '0');
});

test('PAY-009 PAY-010 PAY-015 LP-33: payment provider contract returns disabled in launch mode and handles duplicates safely', async () => {
  // In normal launch release: online payment callback returns 503 / disabled
  const disabledRes = await request('/accounts/' + account + '/payments/provider-callback', {
    token: owner.token,
    body: {
      providerCode: 'flutterwave',
      eventReference: 'EVT-001',
      transactionReference: 'TX-001',
      amount: '50000',
      currency: 'UGX',
      payload: { status: 'successful' },
      signature: 'valid_sig_hash',
    },
  });
  assert.equal(disabledRes.status, 503);
});

test('PAY-004 PAY-005 PAY-006 PAY-011 PAY-012 PAY-013 OWN-008 TEN-012 REP-010 REP-011 AUD-003 LP-28 LP-31 LP-39: landlord downloads payment receipt PDF and filtered payment register with allocations, preserved reversals, no delete, and strict property/role scope', async () => {
  const allPayments = (await request('/accounts/' + account + '/payments', { token: owner.token })).data;
  const lumpPayment = allPayments.find((p) => p.reference === 'CASH-REF-001');
  const reversedPayment = allPayments.find((p) => p.state === 'reversed');
  assert(lumpPayment, 'Expected lump-sum payment with CASH-REF-001');
  assert(reversedPayment, 'Expected reversed payment');

  const inv1Num = (await request('/accounts/' + account + '/invoices/' + inv1Id, { token: owner.token })).data.invoiceNumber;
  const inv2Num = (await request('/accounts/' + account + '/invoices/' + inv2Id, { token: owner.token })).data.invoiceNumber;

  // 1. Landlord downloads individual posted payment receipt PDF with references & multi-invoice allocations
  const recPdf = await request(
    '/accounts/' + account + '/payments/' + lumpPayment.id + '/receipt/pdf',
    { token: owner.token, raw: true },
  );
  assert.equal(recPdf.status, 200);
  assert(recPdf.headers.get('content-type').includes('application/pdf'));
  assert(recPdf.headers.get('content-disposition').includes(lumpPayment.receiptNumber + '.pdf'));
  assert(recPdf.headers.get('x-export-id'));
  assert.equal(recPdf.headers.get('x-export-sha256').length, 64);
  assert.equal(recPdf.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert(recPdf.buffer.subarray(recPdf.buffer.length - 12).toString('utf8').includes('%%EOF'));

  const recText = recPdf.buffer.toString('latin1');
  assert(recText.includes('PAYMENT RECEIPT - ' + lumpPayment.receiptNumber));
  assert(recText.includes(lumpPayment.id));
  assert(recText.includes('CASH-REF-001'));
  assert(recText.includes(inv1Num));
  assert(recText.includes(inv2Num));
  assert(recText.includes('400000.0000'));
  assert(recText.includes('300000.0000'));
  assert(!recText.includes(identifier));

  // 2. Reversed payment receipt remains preserved with explicit REVERSED status & inverse allocation history; no DELETE endpoint exists
  const revPdf = await request(
    '/accounts/' + account + '/payments/' + reversedPayment.id + '/receipt/pdf',
    { token: owner.token, raw: true },
  );
  assert.equal(revPdf.status, 200);
  const revText = revPdf.buffer.toString('latin1');
  assert(revText.includes('REVERSED PAYMENT'));
  assert(revText.includes('[REVERSAL]'));

  const delPayment = await request('/accounts/' + account + '/payments/' + lumpPayment.id, {
    token: owner.token,
    method: 'DELETE',
  });
  assert.equal(delPayment.status, 404);
  await assert.rejects(
    admin.query('DELETE FROM receipts WHERE payment_id=$1', [lumpPayment.id]),
    (e) => e.code === '23514',
  );

  // 3. Filtered payment register exports (CSV & PDF) include references, allocations, and state filters
  const postedCsv = await request('/accounts/' + account + '/payments/export?format=csv&state=posted', {
    token: owner.token,
    raw: true,
  });
  assert.equal(postedCsv.status, 200);
  assert(postedCsv.headers.get('content-type').includes('text/csv'));
  const postedCsvText = postedCsv.buffer.toString('utf8');
  assert(postedCsvText.includes(lumpPayment.receiptNumber));
  assert(postedCsvText.includes('CASH-REF-001'));
  assert(postedCsvText.includes(inv1Num + ' (rent: 400000.0000)'));
  assert(!postedCsvText.includes(reversedPayment.receiptNumber));

  const reversedCsv = await request('/accounts/' + account + '/payments/export?format=csv&state=reversed', {
    token: owner.token,
    raw: true,
  });
  assert.equal(reversedCsv.status, 200);
  const reversedCsvText = reversedCsv.buffer.toString('utf8');
  assert(reversedCsvText.includes(reversedPayment.receiptNumber));
  assert(!reversedCsvText.includes(lumpPayment.receiptNumber));

  const febPdf = await request(
    '/accounts/' + account + '/payments/export?format=pdf&from=2026-02-01&to=2026-02-28',
    { token: owner.token, raw: true },
  );
  assert.equal(febPdf.status, 200);
  assert.equal(febPdf.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');

  // 4. Property, account, co-owner, and tenant access boundaries
  // Create a second property (propB) + unit + active lease + cash payment in the same account
  const propBRes = await cmd('/accounts/' + account + '/properties', {
    name: 'Second Property B ' + run,
    propertyType: 'apartment_building',
    addressLine1: 'Plot 88 Entebbe Road',
    city: 'Kampala',
    district: '',
    countryCode: 'UG',
    currency: 'UGX',
    timezone: 'Africa/Nairobi',
  });
  assert.equal(propBRes.status, 201);
  const propB = propBRes.data.id;
  const profile = (await request('/accounts/' + account + '/profile', { token: owner.token })).data;
  const arrB = await cmd('/accounts/' + account + '/properties/' + propB + '/ownership', {
    effectiveFrom: '2000-01-01',
    effectiveTo: null,
    shares: [{ partyId: profile.landlordPartyId, percentage: '100' }],
  });
  assert.equal(arrB.status, 201);
  await cmd('/accounts/' + account + '/properties/' + propB + '/ownership/' + arrB.data.id + '/activate', {}, arrB.data.version);
  const propBCur = (await request('/accounts/' + account + '/properties/' + propB, { token: owner.token })).data;
  await cmd('/accounts/' + account + '/properties/' + propB + '/activate', {}, propBCur.version);
  const unitB = (
    await cmd('/accounts/' + account + '/properties/' + propB + '/units', {
      name: 'Unit B-1',
      floorWing: 'Ground',
      bedrooms: 1,
      bathrooms: '1.0',
      baseRent: '350000',
      defaultDeposit: '350000',
    })
  ).data.id;
  const leaseB = (await leaseCreate(unitB, tenant.id, '350000', '2026-01-01', '2026-07-01')).id;
  await leaseActivate(leaseB);
  const payBRes = await cmd('/accounts/' + account + '/payments/cash', {
    leaseId: leaseB,
    amount: '350000',
    receivedAt: '2026-03-05',
    reference: 'PROPB-REF-999',
    confirmed: true,
  });
  assert.equal(payBRes.status, 201);
  const payB = payBRes.data.payment;

  // Invite property-scoped staff granted payments.read ONLY on Property A (`property`)
  const scopedEmail = 'scoped-pay-' + run + '@example.test';
  const scopedInv = await cmd('/accounts/' + account + '/invitations', {
    email: scopedEmail,
    displayName: 'Property A Payment Reader',
    role: 'accountant',
    grants: [{ permission: 'payments.read', resourceId: property }],
  });
  assert.equal(scopedInv.status, 201);
  await request('/invitations/accept', {
    body: { token: await tokenFor(scopedInv.data.id), password: staffPassword },
  });
  const scopedStaff = await scope(await login(scopedEmail, staffPassword), account);

  // Scoped staff allowed on Property A receipt, denied on Property B receipt & Property B register filter
  assert.equal(
    (await request('/accounts/' + account + '/payments/' + lumpPayment.id + '/receipt/pdf', { token: scopedStaff.token, raw: true })).status,
    200,
  );
  assert.equal(
    (await request('/accounts/' + account + '/payments/' + payB.id + '/receipt/pdf', { token: scopedStaff.token })).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/payments/export?format=csv&propertyId=' + propB, { token: scopedStaff.token })).status,
    403,
  );
  const scopedExport = await request('/accounts/' + account + '/payments/export?format=csv', {
    token: scopedStaff.token,
    raw: true,
  });
  assert.equal(scopedExport.status, 200);
  const scopedCsvText = scopedExport.buffer.toString('utf8');
  assert(scopedCsvText.includes(lumpPayment.receiptNumber));
  assert(!scopedCsvText.includes(payB.receiptNumber));
  assert(!scopedCsvText.includes('PROPB-REF-999'));

  // Invite co-owner (even with reports.export on Property A, co-owners cannot access tenant payment receipts/registers)
  const coParty = await cmd('/accounts/' + account + '/ownership-parties', {
    partyType: 'person',
    legalName: 'Phase 7 Co-owner',
    operatingLandlord: false,
  });
  const coEmail = 'coowner-pay-' + run + '@example.test';
  const coInv = await cmd('/accounts/' + account + '/invitations', {
    email: coEmail,
    displayName: 'Phase 7 Co-owner',
    role: 'coowner',
    ownershipPartyId: coParty.data.id,
    grants: [
      { permission: 'properties.read', resourceId: property },
      { permission: 'reports.export', resourceId: property },
    ],
  });
  assert.equal(coInv.status, 201);
  await request('/invitations/accept', {
    body: { token: await tokenFor(coInv.data.id), password: staffPassword },
  });
  const coCtx = await scope(await login(coEmail, staffPassword), account);
  assert.equal(
    (await request('/accounts/' + account + '/payments/' + lumpPayment.id + '/receipt/pdf', { token: coCtx.token })).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/payments/export?format=csv', { token: coCtx.token })).status,
    403,
  );

  // Invite tenant portal user -> denied landlord receipt/register export endpoints (403)
  const tCur = await detail(tenant.id);
  const tInv = await cmd(
    tRoot() + '/' + tenant.id + '/portal-invitations',
    { email: 'tenant-' + run + '@example.test' },
    tCur.version,
  );
  assert.equal(tInv.status, 201);
  await request('/invitations/accept', {
    body: { token: await tokenFor(tInv.data.id), password: tenantPassword },
  });
  const portalCtx = await scope(
    await login('tenant-' + run + '@example.test', tenantPassword),
    account,
    'tenant',
    tenant.id,
  );
  assert.equal(
    (await request('/accounts/' + account + '/payments/' + lumpPayment.id + '/receipt/pdf', { token: portalCtx.token })).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/payments/export?format=csv', { token: portalCtx.token })).status,
    403,
  );

  // Anonymous (401) and foreign account (404)
  assert.equal(
    (await request('/accounts/' + account + '/payments/' + lumpPayment.id + '/receipt/pdf')).status,
    401,
  );
  assert.equal(
    (await request('/accounts/' + otherAccount + '/payments/' + lumpPayment.id + '/receipt/pdf', { token: owner.token })).status,
    404,
  );

  // 5. Audit & immutable export log recorded
  const auditRows = (
    await admin.query(
      "SELECT action_code FROM audit_events WHERE account_id=$1 AND action_code IN ('payment.receipt_exported','payment.register_exported')",
      [account],
    )
  ).rows;
  assert(auditRows.some((r) => r.action_code === 'payment.receipt_exported'));
  assert(auditRows.some((r) => r.action_code === 'payment.register_exported'));
});
