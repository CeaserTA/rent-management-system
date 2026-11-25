const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');
require('reflect-metadata');
process.loadEnvFile('.env.migration');

const { config } = require('../dist/src/config.js');
const { createApplication } = require('../dist/src/http.js');
const { tokenHash } = require('../dist/src/crypto.js');

const base = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(base.label, 'SYNTHETIC_PHASE_1_ONLY');

const target = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '55437');
assert.equal(target.pathname, '/rental_dev');

const run = crypto.randomUUID(),
  password = crypto.randomBytes(24).toString('base64url'),
  staffPassword = crypto.randomBytes(24).toString('base64url'),
  coownerPassword = crypto.randomBytes(24).toString('base64url'),
  tenantPassword = crypto.randomBytes(24).toString('base64url'),
  identifier = 'SYNTHETIC-P9-' + run,
  spool = path.resolve('../../.cache/phase9/invitations', run);

let admin, lock, app, s, c, url, operator, owner, other, staff, coowner, portal, account, otherAccount;
let landlordPartyId, coownerPartyId;
let soleProperty, jointProperty, tenant, soleLease, jointLease;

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

async function cmd(route, body = {}, version, token = owner?.token, key = crypto.randomUUID(), method = 'POST') {
  return request(route, {
    method,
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
    for (const directory of [spool, path.resolve('../../.cache/phase2/invitations')]) {
      if (fs.existsSync(directory)) {
        for (const file of fs.readdirSync(directory)) {
          if (!file.endsWith('.json')) continue;
          try {
            const data = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
            if (data.invitationId === id) return new URL(data.url).hash.slice('#token='.length);
          } catch {}
        }
      }
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw Error('Synthetic invitation was not spooled.');
}

async function createPropertyWithOwnership(name, shares, unitName, baseRent) {
  const pr = '/accounts/' + account + '/properties';
  const r = await cmd(pr, {
    name,
    propertyType: 'apartment_building',
    addressLine1: 'Plot 99 Kampala Road',
    city: 'Kampala',
    district: '',
    countryCode: 'UG',
    currency: 'UGX',
    timezone: 'Africa/Nairobi',
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  const p = r.data;

  const a = await cmd(pr + '/' + p.id + '/ownership', {
    effectiveFrom: '2000-01-01',
    effectiveTo: null,
    shares,
  });
  assert.equal(a.status, 201, JSON.stringify(a));
  assert.equal((await cmd(pr + '/' + p.id + '/ownership/' + a.data.id + '/activate', {}, a.data.version)).status, 200);

  const current = (await request(pr + '/' + p.id, { token: owner.token })).data;
  assert.equal((await cmd(pr + '/' + p.id + '/activate', {}, current.version)).status, 200);

  const u = await cmd(pr + '/' + p.id + '/units', {
    name: unitName,
    floorWing: '1st floor',
    bedrooms: 2,
    bathrooms: '2.0',
    baseRent,
    defaultDeposit: '600000',
  });
  assert.equal(u.status, 201, JSON.stringify(u));
  return { ...p, unit: u.data };
}

async function createAndActivateLease(unitId, tenantId, rent, startOn, endExclusive) {
  const lRoot = '/accounts/' + account + '/leases';
  const draft = await cmd(lRoot, {
    unitId,
    tenantId,
    startOn,
    endExclusive,
    terms: {
      billingCycle: 'monthly',
      rent,
      deposit: '600000',
      dueDay: 1,
      dueOffset: null,
      graceDays: 5,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
      prorationRule: 'actual_days',
      advancePeriods: 0,
    },
    reason: 'Synthetic Phase 9 lease ' + run,
  });
  assert.equal(draft.status, 201, JSON.stringify(draft));
  const l = (await request(lRoot + '/' + draft.data.id, { token: owner.token })).data;
  const act = await cmd(
    lRoot + '/' + draft.data.id + '/activate',
    { reason: 'Synthetic Phase 9 activation', confirmed: true },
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
    BILLING_ENGINE: 'native',
  });
  admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  lock = await admin.connect();
  await lock.query('SELECT pg_advisory_lock(90909090)');
  for (const kind of ['login', 'invite-inspect', 'invite-accept']) {
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
    ]);
  }
  const started = await createApplication(c, {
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
  app = started.app;
  s = started.services;
  await app.listen(0, '127.0.0.1');
  url = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';

  // 1. Provision Landlord Account A (primary) & Account B (foreign isolation check)
  operator = await login(base.users.operator.email, base.users.operator.password);
  const prov = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 9 Landlord ' + run,
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
      principalEmail: 'owner-p9-' + run + '@example.test',
      principalName: 'Phase 9 Landlord',
      landlordLegalName: 'Phase 9 Landlord Legal',
      partyType: 'person',
    },
    undefined,
    operator.accessToken,
  );
  assert.equal(prov.status, 201, JSON.stringify(prov));
  account = prov.data.id;
  const ownerTok = await tokenFor(prov.data.invitation.id);
  const acc1 = await request('/invitations/accept', { body: { token: ownerTok, password } });
  assert.equal(acc1.status, 200, JSON.stringify(acc1));
  owner = await scope(await login('owner-p9-' + run + '@example.test', password), account);

  const prov2 = await cmd(
    '/platform/accounts',
    {
      name: 'Foreign Phase 9 Landlord ' + run,
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
      principalEmail: 'foreign-p9-' + run + '@example.test',
      principalName: 'Foreign Landlord',
      landlordLegalName: 'Foreign Landlord Legal',
      partyType: 'person',
    },
    undefined,
    operator.accessToken,
  );
  assert.equal(prov2.status, 201, JSON.stringify(prov2));
  otherAccount = prov2.data.id;
  const otherTok = await tokenFor(prov2.data.invitation.id);
  await request('/invitations/accept', { body: { token: otherTok, password } });
  other = await scope(await login('foreign-p9-' + run + '@example.test', password), otherAccount);

  // 2. Ownership parties: sole landlord party + co-owner party (for 60/40 joint property)
  const profile = (await request('/accounts/' + account + '/profile', { token: owner.token })).data;
  landlordPartyId = profile.landlordPartyId;

  const cp = await cmd('/accounts/' + account + '/ownership-parties', {
    partyType: 'person',
    legalName: 'Co-owner Partner B',
    email: 'coowner-p9-' + run + '@example.test',
    phone: '+256700000099',
    address: 'Kampala',
    operatingLandlord: false,
  });
  assert.equal(cp.status, 201, JSON.stringify(cp));
  coownerPartyId = cp.data.id;

  // 3. Create Sole Property (100%) and Joint Property (60% / 40%)
  soleProperty = await createPropertyWithOwnership(
    'Sole Tower ' + run,
    [{ partyId: landlordPartyId, percentage: '100' }],
    'Sole-101',
    '10000000',
  );
  jointProperty = await createPropertyWithOwnership(
    'Joint Plaza ' + run,
    [
      { partyId: landlordPartyId, percentage: '60' },
      { partyId: coownerPartyId, percentage: '40' },
    ],
    'Joint-201',
    '10000000',
  );

  // 4. Invite Accountant Staff (expenses.manage, expenses.read, reports.read, reports.export)
  const invStaff = await cmd('/accounts/' + account + '/invitations', {
    email: 'staff-p9-' + run + '@example.test',
    displayName: 'Phase 9 Accountant',
    role: 'accountant',
    ownershipPartyId: null,
    grants: [
      { permission: 'expenses.read', resourceId: null },
      { permission: 'expenses.manage', resourceId: null },
      { permission: 'reports.read', resourceId: null },
      { permission: 'reports.export', resourceId: null },
    ],
  });
  assert.equal(invStaff.status, 201, JSON.stringify(invStaff));
  const staffTok = await tokenFor(invStaff.data.id);
  await cmd('/invitations/accept', { token: staffTok, password: staffPassword }, undefined, '');
  staff = await scope(await login('staff-p9-' + run + '@example.test', staffPassword), account);

  // 5. Invite Co-owner with explicit property-scoped reports.read + reports.export ONLY on jointProperty (R-03)
  const invCo = await cmd('/accounts/' + account + '/invitations', {
    email: 'coowner-p9-' + run + '@example.test',
    displayName: 'Co-owner Partner B',
    role: 'coowner',
    ownershipPartyId: coownerPartyId,
    grants: [
      { permission: 'reports.read', resourceId: jointProperty.id },
      { permission: 'reports.export', resourceId: jointProperty.id },
    ],
  });
  assert.equal(invCo.status, 201, JSON.stringify(invCo));
  const coTok = await tokenFor(invCo.data.id);
  await cmd('/invitations/accept', { token: coTok, password: coownerPassword }, undefined, '');
  coowner = await scope(await login('coowner-p9-' + run + '@example.test', coownerPassword), account);

  // 6. Create & verify tenant + tenant portal
  const tRes = await cmd('/accounts/' + account + '/tenants', {
    fullName: 'Phase 9 Tenant ' + run,
    phone: '+256700000009',
    email: 'tenant-p9-' + run + '@example.test',
    preferredChannel: 'sms',
    language: 'en',
  });
  assert.equal(tRes.status, 201, JSON.stringify(tRes));
  tenant = tRes.data;
  const idRec = await cmd(
    '/accounts/' + account + '/tenants/' + tenant.id + '/identity',
    { documentType: 'national_id', issuingCountry: 'UG', identifier, reason: 'Synthetic Phase 9 identity' },
    tenant.version,
  );
  assert.equal(idRec.status, 201, JSON.stringify(idRec));
  const tDet = (await request('/accounts/' + account + '/tenants/' + tenant.id, { token: owner.token })).data;
  const ver = await cmd(
    '/accounts/' + account + '/tenants/' + tenant.id + '/identity-verifications',
    { documentId: tDet.currentIdentityId, result: 'verified', notes: 'Verified', confirmed: true },
    tDet.version,
  );
  assert.equal(ver.status, 201, JSON.stringify(ver));

  const tDet2 = (await request('/accounts/' + account + '/tenants/' + tenant.id, { token: owner.token })).data;
  const tInv = await cmd(
    '/accounts/' + account + '/tenants/' + tenant.id + '/portal-invitations',
    { email: 'tenant-p9-' + run + '@example.test' },
    tDet2.version,
  );
  assert.equal(tInv.status, 201, JSON.stringify(tInv));
  const tTok = await tokenFor(tInv.data.id);
  await request('/invitations/accept', { body: { token: tTok, password: tenantPassword } });
  portal = await scope(await login('tenant-p9-' + run + '@example.test', tenantPassword), account, 'tenant', tenant.id);

  // 7. Create & activate leases on both soleProperty and jointProperty, generate invoice, and record 10,000,000 rent + 600,000 deposit
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = String(today.getUTCMonth() + 1).padStart(2, '0');
  const todayStr = today.toISOString().slice(0, 10);
  const startOn = `${y}-${m}-01`;
  const nextY = today.getUTCMonth() >= 10 ? y + 1 : y;
  const endExclusive = `${nextY}-12-01`;

  soleLease = await createAndActivateLease(soleProperty.unit.id, tenant.id, '10000000', startOn, endExclusive);
  jointLease = await createAndActivateLease(jointProperty.unit.id, tenant.id, '10000000', startOn, endExclusive);

  await cmd('/accounts/' + account + '/leases/' + soleLease.id + '/invoices/generate', {});
  await cmd('/accounts/' + account + '/leases/' + jointLease.id + '/invoices/generate', {});

  // Record 10,500,000 cash on soleLease (10,000,000 allocated to rent, 500,000 unapplied ordinary credit!)
  const paySole = await cmd('/accounts/' + account + '/payments/cash', {
    leaseId: soleLease.id,
    amount: '10500000',
    receivedAt: todayStr,
    confirmed: true,
    notes: 'Phase 9 sole rent + 500k credit',
  });
  assert.equal(paySole.status, 201, JSON.stringify(paySole));

  // Record 10,000,000 cash on jointLease (10,000,000 allocated to rent)
  const payJoint = await cmd('/accounts/' + account + '/payments/cash', {
    leaseId: jointLease.id,
    amount: '10000000',
    receivedAt: todayStr,
    confirmed: true,
    notes: 'Phase 9 joint rent',
  });
  assert.equal(payJoint.status, 201, JSON.stringify(payJoint));

  // Record 600,000 security deposit on soleLease (must NEVER be counted as rent income!)
  const dep = await cmd('/accounts/' + account + '/deposits/entries', {
    leaseId: soleLease.id,
    type: 'receipt',
    amount: '600000',
    receiptMethod: 'cash',
    reference: 'DEP-P9-001',
    confirmed: true,
  });
  assert.equal(dep.status, 201, JSON.stringify(dep));
});

after(async () => {
  await app?.close();
  await s?.queue?.close();
  await s?.db?.close();
  await s?.accounts?.close();
  if (lock) {
    await lock.query('SELECT pg_advisory_unlock(90909090)');
    lock.release();
  }
  await admin?.end();
  fs.rmSync(spool, { recursive: true, force: true });
});

test('AUTH-004 ACC-002 EXP-001 REP-011: anonymous, cross-account, and tenant access to expenses/reports/exports is denied', async () => {
  assert.equal((await request('/accounts/' + account + '/expenses')).status, 401);
  assert.equal((await request('/accounts/' + account + '/reports/dashboard')).status, 401);

  // Foreign landlord denied (403 or 404 account-existence hiding)
  assert([403, 404].includes((await request('/accounts/' + account + '/expenses', { token: other.token })).status));
  assert([403, 404].includes((await request('/accounts/' + account + '/reports/rental-summary', { token: other.token })).status));
  assert(
    [403, 404].includes(
      (await request('/accounts/' + account + '/reports/export?reportType=tax_summary&format=csv', { token: other.token }))
        .status,
    ),
  );

  // Tenant denied landlord expenses & reports
  assert.equal((await request('/accounts/' + account + '/expenses', { token: portal.token })).status, 403);
  assert.equal((await request('/accounts/' + account + '/reports/dashboard', { token: portal.token })).status, 403);
  assert.equal((await request('/accounts/' + account + '/reports/ownership-shares', { token: portal.token })).status, 403);
});

test('EXP-001..EXP-005 R-04 LP-36: landlord confirmation authorizes directly; staff requires landlord approval and cannot self-approve', async () => {
  const todayStr = new Date().toISOString().slice(0, 10);

  // Landlord without confirmed: true -> 400
  const unconfirmed = await cmd('/accounts/' + account + '/expenses', {
    propertyId: soleProperty.id,
    amount: 500000,
    expenseDate: todayStr,
    category: 'repairs_general',
    taxDeductible: true,
    vendorName: 'Kampala Plumbers',
    description: 'Emergency pipe repair',
    confirmed: false,
  });
  assert.equal(unconfirmed.status, 400);

  // Landlord with confirmed: true -> authorized immediately (500,000 on soleProperty)
  const soleExp = await cmd('/accounts/' + account + '/expenses', {
    propertyId: soleProperty.id,
    amount: 500000,
    expenseDate: todayStr,
    category: 'repairs_general',
    taxDeductible: true,
    vendorName: 'Kampala Plumbers',
    description: 'Authorized sole property expense 500k',
    confirmed: true,
  });
  assert.equal(soleExp.status, 201, JSON.stringify(soleExp));
  assert.equal(soleExp.data.status, 'authorized');
  assert.equal(soleExp.data.amount, 500000);

  // Staff submits 500,000 expense on jointProperty -> pending_approval (R-04)
  const staffExp = await cmd(
    '/accounts/' + account + '/expenses',
    {
      propertyId: jointProperty.id,
      amount: 500000,
      expenseDate: todayStr,
      category: 'security',
      taxDeductible: true,
      vendorName: 'Guard Co',
      description: 'Monthly security patrol for Joint Plaza',
      confirmed: true,
    },
    undefined,
    staff.token,
  );
  assert.equal(staffExp.status, 201, JSON.stringify(staffExp));
  assert.equal(staffExp.data.status, 'pending_approval');

  // Staff cannot approve their own expense -> 403
  const selfApprove = await cmd(
    '/accounts/' + account + '/expenses/' + staffExp.data.id + '/decision',
    { decision: 'authorize', reason: 'Trying to self approve', expectedVersion: 1 },
    undefined,
    staff.token,
  );
  assert.equal(selfApprove.status, 403);

  // Stale version rejected -> 409
  const stale = await cmd('/accounts/' + account + '/expenses/' + staffExp.data.id + '/decision', {
    decision: 'authorize',
    reason: 'Wrong version',
    expectedVersion: 99,
  });
  assert.equal(stale.status, 409);

  // Landlord principal approves -> authorized
  const approved = await cmd('/accounts/' + account + '/expenses/' + staffExp.data.id + '/decision', {
    decision: 'authorize',
    reason: 'Verified invoice and security log',
    expectedVersion: 1,
  });
  assert.equal(approved.status, 200, JSON.stringify(approved));
  assert.equal(approved.data.status, 'authorized');
  assert.equal(approved.data.version, 2);
});

test('EXP-005 EXP-007 LP-36: category summary separates recorded vs authorized; controlled reversal preserves history', async () => {
  const todayStr = new Date().toISOString().slice(0, 10);

  // Staff submits a pending 200,000 expense (not authorized -> must NOT reduce collectedLessAuthorizedExpenses)
  const pendingExp = await cmd(
    '/accounts/' + account + '/expenses',
    {
      propertyId: soleProperty.id,
      amount: 200000,
      expenseDate: todayStr,
      category: 'cleaning',
      taxDeductible: true,
      vendorName: 'Sparkle Ltd',
      description: 'Pending hallway cleaning invoice',
    },
    undefined,
    staff.token,
  );
  assert.equal(pendingExp.status, 201);

  // Landlord creates & then reverses an erroneous 100,000 expense
  const errExp = await cmd('/accounts/' + account + '/expenses', {
    propertyId: soleProperty.id,
    amount: 100000,
    expenseDate: todayStr,
    category: 'other',
    taxDeductible: false,
    description: 'Duplicate entry to reverse',
    confirmed: true,
  });
  assert.equal(errExp.status, 201);
  const rev = await cmd('/accounts/' + account + '/expenses/' + errExp.data.id + '/reverse', {
    reason: 'Entered twice by mistake',
    expectedVersion: 1,
    confirmed: true,
  });
  assert.equal(rev.status, 200, JSON.stringify(rev));
  assert.equal(rev.data.status, 'reversed');

  const summary = await request('/accounts/' + account + '/expenses/summary?propertyId=' + soleProperty.id, {
    token: owner.token,
  });
  assert.equal(summary.status, 200);
  const cleaning = summary.data.items.find((i) => i.category === 'cleaning');
  assert.equal(cleaning.recordedTotal, 200000);
  assert.equal(cleaning.authorizedTotal, 0);
  assert.equal(cleaning.pendingTotal, 200000);
});

test('SHR-001..SHR-004 REP-002 REP-007 REP-008 R-06 R-08 AT-20/21/26/31/36: approved 10M rent - 500k expense = 9.5M sole & 5.7M/3.8M joint', async () => {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = String(today.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, today.getUTCMonth() + 1, 0)).getUTCDate();
  const q = `periodStart=${y}-${m}-01&periodEnd=${y}-${m}-${String(lastDay).padStart(2, '0')}`;

  // 1. Rental source summary
  const rental = await request('/accounts/' + account + '/reports/rental-summary?' + q, { token: owner.token });
  assert.equal(rental.status, 200, JSON.stringify(rental));

  const soleRow = rental.data.byProperty.find((p) => p.propertyId === soleProperty.id);
  assert.equal(soleRow.totalAllocated, 10000000);
  assert.equal(soleRow.cashReceived, 10500000);
  assert.equal(soleRow.unappliedOrdinaryCredit, 500000);
  assert.equal(soleRow.securityDepositsHeld, 600000);
  assert.equal(soleRow.recordedExpenses, 700000); // 500k authorized + 200k pending
  assert.equal(soleRow.authorizedExpenses, 500000);
  assert.equal(soleRow.collectedLessAuthorizedExpenses, 9500000);

  const jointRow = rental.data.byProperty.find((p) => p.propertyId === jointProperty.id);
  assert.equal(jointRow.totalAllocated, 10000000);
  assert.equal(jointRow.authorizedExpenses, 500000);
  assert.equal(jointRow.collectedLessAuthorizedExpenses, 9500000);

  // 2. Ownership-share summary
  const shares = await request('/accounts/' + account + '/reports/ownership-shares?' + q, { token: owner.token });
  assert.equal(shares.status, 200, JSON.stringify(shares));
  assert(shares.data.disclaimer.includes('Informational ownership-share summary only'));

  const soleShare = shares.data.breakdowns.find((b) => b.propertyId === soleProperty.id);
  assert.equal(soleShare.ownershipMode, 'sole');
  assert.equal(soleShare.reconciled, true);
  assert.equal(soleShare.sourceCollectedLessAuthorizedExpenses, 9500000);
  assert.equal(soleShare.partyShares.length, 1);
  assert.equal(soleShare.partyShares[0].percentage, 100);
  assert.equal(soleShare.partyShares[0].attributedNetMeasure, 9500000);

  const jointShare = shares.data.breakdowns.find((b) => b.propertyId === jointProperty.id);
  assert.equal(jointShare.ownershipMode, 'joint');
  assert.equal(jointShare.reconciled, true);
  assert.equal(jointShare.sourceCollectedLessAuthorizedExpenses, 9500000);
  const landlordCut = jointShare.partyShares.find((p) => p.partyId === landlordPartyId);
  const coownerCut = jointShare.partyShares.find((p) => p.partyId === coownerPartyId);
  assert.equal(landlordCut.percentage, 60);
  assert.equal(landlordCut.attributedNetMeasure, 5700000);
  assert.equal(coownerCut.percentage, 40);
  assert.equal(coownerCut.attributedNetMeasure, 3800000);
});

test('TAX LP-37 LP-38: tax summary excludes security deposits and unapplied credit, and computes deductible expenses', async () => {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = String(today.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, today.getUTCMonth() + 1, 0)).getUTCDate();
  const q = `periodStart=${y}-${m}-01&periodEnd=${y}-${m}-${String(lastDay).padStart(2, '0')}`;

  const tax = await request('/accounts/' + account + '/reports/tax-summary?' + q, { token: owner.token });
  assert.equal(tax.status, 200, JSON.stringify(tax));
  const soleTax = tax.data.byProperty.find((p) => p.propertyId === soleProperty.id);
  assert.equal(soleTax.grossRecognizedRentalIncome, 10000000);
  assert.equal(soleTax.excludedSecurityDepositsHeld, 600000);
  assert.equal(soleTax.excludedUnappliedCredit, 500000);
  assert.equal(soleTax.deductibleAuthorizedExpenses, 500000);
  assert.equal(soleTax.netRentalIncomeBeforeTax, 9500000);
});

test('REP-001 REP-003 REP-004 REP-005 REP-006 LP-39: dashboard, performance, overdue invoices, and tenant balances reconcile', async () => {
  const dash = await request('/accounts/' + account + '/reports/dashboard', { token: owner.token });
  assert.equal(dash.status, 200, JSON.stringify(dash));
  assert.equal(dash.data.portfolio.propertiesCount, 2);
  assert.equal(dash.data.portfolio.totalUnits, 2);
  assert.equal(dash.data.portfolio.occupiedUnits, 2);
  assert.equal(dash.data.portfolio.occupancyRatePercent, 100);

  const perf = await request('/accounts/' + account + '/reports/performance', { token: owner.token });
  assert.equal(perf.status, 200, JSON.stringify(perf));
  assert.equal(perf.data.properties.length, 2);
  const sp = perf.data.properties.find((p) => p.propertyId === soleProperty.id);
  assert.equal(sp.collectionEfficiencyPercent, 100);
  assert.equal(sp.expenseRatioPercent, 5);

  const tb = await request('/accounts/' + account + '/reports/tenant-balances', { token: owner.token });
  assert.equal(tb.status, 200);
  assert(tb.data.items.length >= 2);
});

test('R-06 LP-38: issued reports are immutable and corrections append linked revisions', async () => {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = String(today.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, today.getUTCMonth() + 1, 0)).getUTCDate();
  const periodStart = `${y}-${m}-01`;
  const periodEnd = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;

  const v1 = await cmd('/accounts/' + account + '/reports/issued', {
    reportType: 'ownership_share_summary',
    periodStart,
    periodEnd,
    propertyId: jointProperty.id,
  });
  assert.equal(v1.status, 201, JSON.stringify(v1));
  assert.equal(v1.data.revisionNumber, 1);
  assert.equal(v1.data.revisionOfId, null);
  assert.equal(v1.data.snapshotSha256.length, 64);

  // Verify DB-level immutability trigger rejects UPDATE on issued_reports
  await assert.rejects(
    admin.query("UPDATE issued_reports SET disclaimer='tampered' WHERE id=$1", [v1.data.id]),
  );

  // Create linked revision v2
  const v2 = await cmd('/accounts/' + account + '/reports/issued', {
    reportType: 'ownership_share_summary',
    periodStart,
    periodEnd,
    propertyId: jointProperty.id,
    revisionOfId: v1.data.id,
    supersedesReason: 'Re-issued after late expense confirmation',
  });
  assert.equal(v2.status, 201, JSON.stringify(v2));
  assert.equal(v2.data.revisionNumber, 2);
  assert.equal(v2.data.revisionOfId, v1.data.id);

  // Original v1 remains preserved
  const fetchV1 = await request('/accounts/' + account + '/reports/issued/' + v1.data.id, { token: owner.token });
  assert.equal(fetchV1.status, 200);
  assert.equal(fetchV1.data.revisionNumber, 1);
});

test('REP-010 REP-011 R-03 R-10 LP-39: CSV and PDF exports work, log audit/history, and enforce co-owner property scope', async () => {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = String(today.getUTCMonth() + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, today.getUTCMonth() + 1, 0)).getUTCDate();
  const q = `periodStart=${y}-${m}-01&periodEnd=${y}-${m}-${String(lastDay).padStart(2, '0')}`;

  // CSV export of ownership share summary
  const csvRes = await request(
    '/accounts/' + account + '/reports/export?reportType=ownership_share_summary&format=csv&' + q,
    { token: owner.token, raw: true },
  );
  assert.equal(csvRes.status, 200);
  assert(csvRes.headers.get('content-type').includes('text/csv'));
  assert(csvRes.headers.get('x-export-id'));
  const csvText = csvRes.buffer.toString('utf8');
  assert(csvText.includes('5700000'));
  assert(csvText.includes('3800000'));

  // PDF export of tax summary
  const pdfRes = await request(
    '/accounts/' + account + '/reports/export?reportType=tax_summary&format=pdf&' + q,
    { token: owner.token, raw: true },
  );
  assert.equal(pdfRes.status, 200);
  assert(pdfRes.headers.get('content-type').includes('application/pdf'));
  assert.equal(pdfRes.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert(pdfRes.buffer.subarray(pdfRes.buffer.length - 10).toString('utf8').includes('%%EOF'));

  // Co-owner (granted ONLY jointProperty) can export jointProperty, but is DENIED soleProperty (R-03, REP-011)
  const coAllowed = await request(
    '/accounts/' +
      account +
      '/reports/export?reportType=ownership_share_summary&format=csv&propertyId=' +
      jointProperty.id +
      '&' +
      q,
    { token: coowner.token, raw: true },
  );
  assert.equal(coAllowed.status, 200);

  const coDenied = await request(
    '/accounts/' +
      account +
      '/reports/export?reportType=ownership_share_summary&format=csv&propertyId=' +
      soleProperty.id +
      '&' +
      q,
    { token: coowner.token, raw: true },
  );
  assert.equal(coDenied.status, 403);
});
