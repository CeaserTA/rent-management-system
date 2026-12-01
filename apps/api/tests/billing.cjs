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
  { tokenHash } = require('../dist/src/crypto.js'),
  { identityOpen } = require('../dist/src/tenant-crypto.js');
const base = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(base.label, 'SYNTHETIC_PHASE_1_ONLY');
const target = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '55437');
assert.equal(target.pathname, '/rental_dev');
const run = crypto.randomUUID(),
  password = crypto.randomBytes(24).toString('base64url'),
  tenantPassword = crypto.randomBytes(24).toString('base64url'),
  identifier = 'SYNTHETIC-' + run,
  spool = path.resolve('../../.cache/phase6/invitations', run);
let admin,
  lock,
  app,
  s,
  c,
  url,
  owner,
  operator,
  account,
  other,
  tenant,
  second,
  doc,
  staff,
  staffIdentity,
  staffMember,
  portal,
  portalIdentity,
  invitationMade,
  copy,
  scan = 'clean',
  coowner;
const root = () => '/accounts/' + account + '/tenants';
const payload = (email = 'tenant-' + run + '@example.test', name = 'Synthetic tenant ' + run) => ({
  fullName: name,
  phone: '+999000000001',
  email,
  preferredChannel: 'sms',
  language: 'en',
});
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
  assert(context);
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
    for (const directory of [spool, path.resolve('../../.cache/phase2/invitations')])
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
async function detail(id = tenant.id, token = owner.token) {
  const r = await request(root() + '/' + id, { token });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data;
}
async function make(body = payload()) {
  const r = await cmd(root(), body);
  assert.equal(r.status, 201, JSON.stringify(r));
  return r.data;
}
async function record(id = tenant.id, value = identifier) {
  const row = await detail(id);
  return cmd(
    root() + '/' + id + '/identity',
    {
      documentType: 'national_id',
      issuingCountry: 'UG',
      identifier: value,
      reason: 'Synthetic identity test only',
    },
    row.version,
  );
}
async function verify(id = tenant.id, result = 'verified', token = owner.token) {
  const row = await detail(id);
  return cmd(
    root() + '/' + id + '/identity-verifications',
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
async function upload(parent, bytes, token = owner.token, sensitivity = 'identity') {
  const body = {
    parentId: parent,
    filename: 'synthetic-identity.pdf',
    contentType: 'application/pdf',
    byteSize: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    sensitivity,
  };
  const r = await cmd('/accounts/' + account + '/files/upload-intents', body, undefined, token);
  if (r.status !== 201) return r;
  const put = await fetch(new URL(r.data.upload.url, url), {
    method: 'PUT',
    headers: { Origin: c.WEB_ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: bytes,
  });
  assert.equal(put.status, 200);
  return cmd(
    '/accounts/' + account + '/files/' + r.data.id + '/complete',
    {},
    r.data.version,
    token,
  );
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
  await lock.query('SELECT pg_advisory_lock(674012349)');
  for (const kind of ['login', 'invite-inspect', 'invite-accept'])
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
    ]);
  for (const u of Object.values(base.users))
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash('login:' + u.email, c),
    ]);
  const built = await createApplication(c, {
    queue: {
      async ready() {
        return false;
      },
      async enqueue() {
        throw Error('NO_LIVE_QUEUE');
      },
      async close() {},
    },
    scanner: {
      async scan() {
        return scan;
      },
      async ready() {
        return false;
      },
    },
  });
  app = built.app;
  s = built.services;
  await app.listen(0, '127.0.0.1');
  url = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';
  operator = await login(base.users.operator.email, base.users.operator.password);
  const email = 'phase6-' + run + '@example.test';
  const made = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 6 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 6 landlord',
      landlordLegalName: 'Synthetic Phase 6 legal landlord',
      partyType: 'person',
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
    },
    undefined,
    operator.accessToken,
  );
  assert.equal(made.status, 201);
  account = made.data.id;
  assert.equal(
    (
      await request('/invitations/accept', {
        body: { token: await tokenFor(made.data.invitation.id), password },
      })
    ).status,
    200,
  );
  owner = await scope(await login(email, password), account);
  other = await scope(
    await login(base.users.landlord2.email, base.users.landlord2.password),
    base.accounts[1],
  );
  fs.mkdirSync('../../.cache/phase6', { recursive: true });
  fs.writeFileSync(
    '../../.cache/phase6/fixtures.json',
    JSON.stringify({
      label: 'SYNTHETIC_PHASE_6_ONLY',
      email,
      password,
      accountId: account,
      accountName: 'Synthetic Phase 6 account ' + run,
    }),
  );

  tenant = await make();
  assert.equal((await record()).status, 201);
  assert.equal((await verify()).status, 201);
  second = await make(
    payload('second-phase6-' + run + '@example.test', 'Synthetic second lease tenant'),
  );
  assert.equal((await record(second.id, 'SYNTHETIC-SECOND-' + run)).status, 201);
  assert.equal((await verify(second.id)).status, 201);
  property = await asset();
  units = property.units;
  const row = await detail();
  const invite = await cmd(
    root() + '/' + tenant.id + '/portal-invitations',
    { email: row.email },
    row.version,
  );
  assert.equal(invite.status, 201);
  assert.equal(
    (
      await request('/invitations/accept', {
        body: { token: await tokenFor(invite.data.id), password: tenantPassword },
      })
    ).status,
    200,
  );
  portalIdentity = await login(row.email, tenantPassword);
  portal = await scope(portalIdentity, account, 'tenant', tenant.id);
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase6/fixtures.json', 'utf8'));
  fixture.tenant = {
    email: row.email,
    password: tenantPassword,
    tenantId: tenant.id,
    contextId: portal.context.contextId,
  };
  fixture.propertyId = property.id;
  fixture.unitIds = units.map((u) => u.id);
  fixture.tenantId = tenant.id;
  fixture.otherTenantId = second.id;
  fs.writeFileSync('../../.cache/phase6/fixtures.json', JSON.stringify(fixture));
});

after(async () => {
  await app?.close();
  await s?.db.close();
  await s?.accounts.close();
  if (lock) {
    await lock.query('SELECT pg_advisory_unlock(674012349)');
    lock.release();
  }
  await admin?.end();
});

let property, units, mainLease, renewalLease, expiredLease, staffLeaseToken, staffLeaseMember;
const lr = () => '/accounts/' + account + '/leases';
const action = { reason: 'Synthetic Phase 6 review', confirmed: true };
const { addDays, addMonths } = require('../dist/src/lease-schedule.js');
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const terms = (changes = {}) => ({
  billingCycle: 'monthly',
  rent: '310000',
  deposit: '600000',
  dueDay: 5,
  dueOffset: null,
  graceDays: 3,
  feeEnabled: true,
  feeType: 'percentage',
  feeValue: '5',
  prorationRule: 'none',
  advancePeriods: 0,
  ...changes,
});
const draft = (unitId = units[0].id, changes = {}) => ({
  tenantId: tenant.id,
  unitId,
  startOn: today(),
  endExclusive: addMonths(today(), 2),
  terms: terms(),
  reason: 'Synthetic lease terms',
  ...changes,
});
async function lease(id, token = owner.token) {
  const r = await request(lr() + '/' + id, { token });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data;
}
async function createLease(input = draft()) {
  const r = await cmd(lr(), input);
  assert.equal(r.status, 201, JSON.stringify(r));
  return r.data;
}
async function activateLease(id, extra = {}) {
  const l = await lease(id);
  return cmd(lr() + '/' + id + '/activate', { ...action, ...extra }, l.version);
}
async function asset() {
  const pr = '/accounts/' + account + '/properties';
  const r = await cmd(pr, {
    name: 'Synthetic Phase 6 property ' + run,
    propertyType: 'other',
    addressLine1: 'Synthetic Road',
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
    shares: [
      {
        partyId: (await request('/accounts/' + account + '/profile', { token: owner.token })).data
          .landlordPartyId,
        percentage: '100',
      },
    ],
  });
  assert.equal(a.status, 201);
  assert.equal(
    (await cmd(pr + '/' + p.id + '/ownership/' + a.data.id + '/activate', {}, a.data.version))
      .status,
    200,
  );
  const current = (await request(pr + '/' + p.id, { token: owner.token })).data;
  assert.equal((await cmd(pr + '/' + p.id + '/activate', {}, current.version)).status, 200);
  const rows = [];
  for (let i = 0; i < 10; i++) {
    const u = await cmd(pr + '/' + p.id + '/units', {
      name: 'Synthetic Phase 6 unit ' + (i + 1),
      baseRent: '310000',
      defaultDeposit: '600000',
    });
    assert.equal(u.status, 201);
    rows.push(u.data);
  }
  return { ...p, units: rows };
}

const ir = () => '/accounts/' + account + '/invoices';
let mainInvoice,
  feeInvoice,
  graceInvoice,
  staffBilling,
  staffBillingIdentity,
  staffBillingMember,
  feeLease,
  bulkLease,
  reviewLease,
  otherInvoice,
  rollbackLease;
async function invoices(leaseId, token = owner.token) {
  const r = await request(ir() + (leaseId ? '?leaseId=' + leaseId : ''), { token });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data.items;
}
async function invoice(id = mainInvoice, token = owner.token) {
  const r = await request(ir() + '/' + id, { token });
  assert.equal(r.status, 200, JSON.stringify(r));
  return r.data;
}
async function postLease(unit = units[0].id, changes = {}) {
  const l = await createLease(draft(unit, changes)),
    r = await activateLease(l.id);
  assert.equal(r.status, 200, JSON.stringify(r));
  return l.id;
}
async function runBilling(id = mainLease, token = owner.token, key = crypto.randomUUID()) {
  return cmd(lr() + '/' + id + '/billing', { confirmed: true }, undefined, token, key);
}
async function correct(id, kind, lineId = null, signedAmount = null, token = owner.token, version) {
  const d = await invoice(id);
  return cmd(
    ir() + '/' + id + '/correction-requests',
    { kind, lineId, signedAmount, reason: 'Synthetic controlled correction', confirmed: true },
    version ?? d.version,
    token,
  );
}
async function staffGrants(grants) {
  if (!staffBillingIdentity) {
    const made = await cmd('/accounts/' + account + '/invitations', {
      email: base.users.staff.email,
      displayName: 'Synthetic billing staff',
      role: 'assistant',
      ownershipPartyId: null,
      grants,
    });
    assert.equal(made.status, 201, JSON.stringify(made));
    staffBillingIdentity = await login(base.users.staff.email, base.users.staff.password);
    assert.equal(
      (
        await request('/invitations/accept', {
          token: staffBillingIdentity.accessToken,
          body: { token: await tokenFor(made.data.id) },
        })
      ).status,
      200,
    );
  } else {
    const member = (
      await request('/accounts/' + account + '/members', { token: owner.token })
    ).data.find((m) => m.id === staffBillingMember.id);
    assert.equal(
      (
        await cmd(
          '/accounts/' + account + '/members/' + member.id + '/access',
          { role: 'assistant', ownershipPartyId: null, grants },
          member.version,
        )
      ).status,
      200,
    );
  }
  staffBilling = await scope(staffBillingIdentity, account);
  staffBillingMember = (
    await request('/accounts/' + account + '/members', { token: owner.token })
  ).data.find((m) => m.id === staffBilling.context.contextId);
  return staffBilling;
}
test('BILL-001 BILL-010 AUTH-004 ACC-002 LP-26 LP-27: invoice routes reject anonymous, foreign, tenant generation and user-supplied posting dates', async () => {
  assert.equal((await request(ir())).status, 401);
  assert.equal((await request(ir(), { token: other.token })).status, 404);
  assert.equal(
    (await cmd('/accounts/' + account + '/billing/run', { confirmed: true, asOf: '2099-01-01' }))
      .status,
    400,
  );
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/billing/run',
        { confirmed: true },
        undefined,
        portal.token,
      )
    ).status,
    403,
  );
  assert.equal((await request(ir() + '?amountPaid=100', { token: owner.token })).status, 400);
});
test('BILL-001 BILL-003 BILL-004 BILL-005 BILL-006 LP-26: activation immediately posts one canonical invoice with actual issue date and immutable terms', async () => {
  mainLease = await postLease(units[0].id, {
    terms: terms({ rent: '1000000', dueDay: Number(today().slice(8)), graceDays: 3 }),
  });
  const rows = await invoices(mainLease);
  assert.equal(rows.length, 1);
  mainInvoice = rows[0].id;
  const i = await invoice();
  assert.equal(i.invoiceNumber, 'INV-000001');
  assert.equal(i.rentDue, '1000000.0000');
  assert.equal(i.amountPaid, '0.0000');
  assert.equal(i.balanceDue, '1000000.0000');
  assert.equal(i.issueOn, today());
  assert.equal(i.scheduledIssueOn, addDays(today(), -7));
  assert.equal(i.delinquency, 'due_today');
  assert.equal(i.paymentsImplemented, true);
  const calc = await request(ir() + '/' + i.id + '/calculation', { token: owner.token });
  assert.equal(calc.data.rentAmount, '1000000');
  assert.equal(calc.data.rounding, 'half_up');
  assert.equal(calc.data.timezone, 'Africa/Nairobi');
  assert.equal(i.lines[0].component, 'rent');
});
test('BILL-001 BILL-002 BILL-007 LP-26: seven-day lead includes its boundary and excludes an early future period', async () => {
  const early = await postLease(units[1].id, {
    startOn: addDays(today(), 8),
    endExclusive: addDays(today(), 15),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
    }),
  });
  assert.equal((await invoices(early)).length, 0);
  assert.equal((await runBilling(early)).data.results[0].created, 0);
  const eligible = await postLease(units[2].id, {
    startOn: addDays(today(), 7),
    endExclusive: addDays(today(), 14),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
    }),
  });
  const rows = await invoices(eligible);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].delinquency, 'upcoming');
});
test('BILL-002 BILL-005 BILL-007 LP-26: late activation catches up every eligible finite period without backdating actual issue', async () => {
  const start = addDays(today(), -28);
  const id = await postLease(units[3].id, {
    startOn: start,
    endExclusive: addDays(today(), 1),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
    }),
  });
  const rows = await invoices(id);
  assert.equal(rows.length, 5);
  assert(rows.every((i) => i.issueOn === today()));
  assert.equal(new Set(rows.map((i) => i.invoiceNumber)).size, 5);
  assert.equal(new Set(rows.map((i) => i.periodStart)).size, 5);
});
test('BILL-002 BILL-007 AUD-001 LP-26: concurrent manual retries have one canonical effect and current authorization before replay', async () => {
  const key = crypto.randomUUID(),
    before = (await invoices(mainLease)).length;
  const results = await Promise.all([
    runBilling(mainLease, owner.token, key),
    runBilling(mainLease, owner.token, key),
    runBilling(mainLease),
  ]);
  assert(results.every((r) => r.status === 200));
  assert.equal((await invoices(mainLease)).length, before);
  assert.equal(
    (
      await cmd(
        lr() + '/' + mainLease + '/billing',
        { confirmed: true, asOf: today() },
        undefined,
        owner.token,
        key,
      )
    ).status,
    400,
  );
  assert.equal((await runBilling(mainLease, portal.token, key)).status, 403);
});
test('BILL-006 BILL-012 LP-26 LP-27: additional charges append itemized exact amounts and reject stale versions or precision', async () => {
  let i = await invoice();
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic utility charge', amount: '1.5', confirmed: true },
        i.version,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic utility charge', amount: '100000', confirmed: true },
        i.version + 1,
      )
    ).status,
    412,
  );
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic utility charge', amount: '100000', confirmed: true },
        i.version,
      )
    ).status,
    201,
  );
  i = await invoice();
  assert.equal(i.additionalCharges, '100000.0000');
  assert.equal(i.netCharges, '1100000.0000');
  assert.equal(i.lines.length, 2);
  assert.equal(i.rentDue, '1000000.0000');
});
test('BILL-010 BILL-015 AUD-003 LP-27: principal line adjustment reduces collectible rent and preserves original calculation', async () => {
  const i = await invoice(),
    rent = i.lines.find((l) => l.component === 'rent');
  const changed = await correct(i.id, 'adjustment', rent.id, '-400000');
  assert.equal(changed.status, 201, JSON.stringify(changed));
  assert.equal(changed.data.state, 'applied');
  const current = await invoice();
  assert.equal(current.rentDue, '600000.0000');
  assert.equal(current.balanceDue, '700000.0000');
  assert.equal(current.amountPaid, '0.0000');
  assert.equal(current.adjustments[0].signedAmount, '-400000.0000');
  assert.equal(
    (await request(ir() + '/' + i.id + '/calculation', { token: owner.token })).data.rentAmount,
    '1000000',
  );
});
test('BILL-015 LP-27: invalid adjustment cannot overdraw a line or mutate an issued source', async () => {
  const i = await invoice(),
    rent = i.lines.find((l) => l.component === 'rent'),
    count = i.requests.length;
  assert.equal((await correct(i.id, 'adjustment', rent.id, '-600001')).status, 409);
  assert.equal((await invoice()).requests.length, count);
  assert.equal((await invoice()).version, i.version);
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/correction-requests',
        {
          kind: 'adjustment',
          lineId: rent.id,
          signedAmount: '-1',
          currency: 'USD',
          reason: 'Synthetic bad currency',
          confirmed: true,
        },
        i.version,
      )
    ).status,
    400,
  );
  await assert.rejects(
    admin.query("UPDATE rent_invoices SET calculation_snapshot='{}' WHERE id=$1", [i.id]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query('UPDATE invoice_lines SET amount=1 WHERE id=$1', [rent.id]),
    (e) => e.code === '23514',
  );
});
test('BILL-011 AUTH-004 LP-27: staff correction is pending and cannot self-approve while principal applies it once', async () => {
  await staffGrants([{ permission: 'invoices.correct', resourceId: mainLease }]);
  const i = await invoice(),
    requested = await correct(i.id, 'waive', null, null, staffBilling.token);
  assert.equal(requested.status, 201, JSON.stringify(requested));
  assert.equal(requested.data.state, 'pending');
  assert.equal((await invoice()).balanceDue, '700000.0000');
  const decision = { decision: 'apply', reason: 'Synthetic principal approval', confirmed: true };
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/correction-requests/' + requested.data.id + '/decision',
        decision,
        i.version,
        staffBilling.token,
      )
    ).status,
    403,
  );
  const key = crypto.randomUUID(),
    applied = await cmd(
      ir() + '/' + i.id + '/correction-requests/' + requested.data.id + '/decision',
      decision,
      i.version,
      owner.token,
      key,
    );
  assert.equal(applied.status, 200, JSON.stringify(applied));
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/correction-requests/' + requested.data.id + '/decision',
        decision,
        i.version,
        owner.token,
        key,
      )
    ).status,
    200,
  );
  const current = await invoice();
  assert.equal(current.documentState, 'waived');
  assert.equal(current.balanceDue, '0.0000');
  assert.equal(current.paymentState, 'settled');
  assert.equal(current.amountPaid, '0.0000');
  assert.equal(current.lines.length, 2);
});
test('BILL-007 BILL-011 LP-26 LP-27: a waived canonical period is never silently regenerated', async () => {
  const before = (await invoices(mainLease)).length;
  assert.equal((await runBilling()).status, 200);
  assert.equal((await invoices(mainLease)).length, before);
  assert.equal((await invoice()).documentState, 'waived');
  const i = await invoice();
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic forbidden terminal charge', amount: '1', confirmed: true },
        i.version,
      )
    ).status,
    409,
  );
});
test('BILL-013 BILL-014 LP-26: no fee is assessed on the property-local grace-end day', async () => {
  const id = await postLease(units[4].id, {
    startOn: addDays(today(), -3),
    endExclusive: addDays(today(), 4),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      graceDays: 3,
      rent: '1000000',
    }),
  });
  graceInvoice = (await invoices(id))[0].id;
  const i = await invoice(graceInvoice);
  assert.equal(i.graceEndOn, today());
  assert.equal(i.feeAssessment, null);
  assert.equal(i.delinquency, 'within_grace');
  assert.equal((await runBilling(id)).status, 200);
  assert.equal((await invoice(graceInvoice)).feeAssessment, null);
});
test('BILL-013 BILL-014 LP-26: percentage late fee is posted once after grace using the original rent base', async () => {
  feeLease = await postLease(units[5].id, {
    startOn: addDays(today(), -4),
    endExclusive: addDays(today(), 3),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      graceDays: 3,
      rent: '1000000',
    }),
  });
  feeInvoice = (await invoices(feeLease))[0].id;
  let i = await invoice(feeInvoice);
  assert.equal(i.lateFees, '50000.0000');
  assert.equal(i.feeAssessment.unpaidRentBase, '1000000.0000');
  assert.equal(i.feeAssessment.ruleType, 'percentage');
  assert.equal(i.delinquency, 'overdue');
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic non-rent charge', amount: '100000', confirmed: true },
        i.version,
      )
    ).status,
    201,
  );
  await Promise.all([runBilling(feeLease), runBilling(feeLease)]);
  i = await invoice(feeInvoice);
  assert.equal(i.lateFees, '50000.0000');
  assert.equal(i.balanceDue, '1150000.0000');
  assert.equal(i.lines.filter((l) => l.component === 'late_fee').length, 1);
});
test('BILL-011 BILL-013 LP-26 LP-27: fee waiver retains its permanent marker and cannot cause reassessment', async () => {
  const before = await invoice(feeInvoice),
    marker = before.feeAssessment.id;
  assert.equal((await correct(feeInvoice, 'fee_waiver')).status, 201);
  assert.equal((await runBilling(feeLease)).status, 200);
  const current = await invoice(feeInvoice);
  assert.equal(current.lateFees, '0.0000');
  assert.equal(current.feeAssessment.id, marker);
  assert.equal(current.lines.filter((l) => l.component === 'late_fee').length, 1);
  await assert.rejects(
    admin.query('DELETE FROM late_fee_assessments WHERE id=$1', [marker]),
    (e) => e.code === '23514',
  );
});
test('BILL-014 ACC-005 LP-26: database independently rejects a fee before grace ends', async () => {
  const i = await invoice(graceInvoice),
    p = (
      await admin.query(
        'SELECT terms_version_id FROM billing_periods WHERE id=(SELECT billing_period_id FROM rent_invoices WHERE id=$1)',
        [i.id],
      )
    ).rows[0];
  await assert.rejects(
    admin.query(
      "INSERT INTO late_fee_assessments(account_id,invoice_id,line_id,terms_version_id,applied_on,rule_type,rule_value,unpaid_rent_base,fee_amount) VALUES($1,$2,$3,$4,$5,'percentage',5,1000000,50000)",
      [account, i.id, crypto.randomUUID(), p.terms_version_id, today()],
    ),
    (e) => e.code === '23514',
  );
});
test('BILL-010 LEASE-016 LP-25 LP-26: posted snapshots reject amendments that would rewrite an already issued future period', async () => {
  const l = await lease(mainLease),
    effective = addMonths(l.startOn, 1);
  assert.equal(
    (
      await cmd(
        lr() + '/' + l.id + '/amendments',
        {
          effectiveFrom: effective,
          terms: terms({ rent: '350000', dueDay: Number(today().slice(8)), graceDays: 3 }),
          ...action,
        },
        l.version,
      )
    ).status,
    201,
  );
  assert.equal(
    (await request(ir() + '/' + mainInvoice + '/calculation', { token: owner.token })).data
      .originalRent,
    '1000000.0000',
  );
  const posted = await createLease(
    draft(units[6].id, {
      tenantId: second.id,
      startOn: today(),
      endExclusive: addDays(today(), 21),
      terms: terms({
        billingCycle: 'weekly',
        dueDay: null,
        dueOffset: 0,
        feeEnabled: false,
        feeType: null,
        feeValue: '0',
      }),
    }),
  );
  assert.equal((await activateLease(posted.id)).status, 200);
  otherInvoice = (await invoices(posted.id))[0].id;
  const row = await lease(posted.id);
  assert.equal(
    (
      await cmd(
        lr() + '/' + row.id + '/amendments',
        {
          effectiveFrom: addDays(row.startOn, 7),
          terms: terms({ billingCycle: 'weekly', dueDay: null, dueOffset: 0 }),
          ...action,
        },
        row.version,
      )
    ).status,
    409,
  );
});
test('BILL-010 TEN-009 TEN-012 LP-27: tenant reads only its invoices/calculations and cannot inspect another tenant or correction reasons', async () => {
  const own = await invoices(undefined, portal.token);
  assert(own.some((i) => i.id === mainInvoice));
  assert(own.every((i) => i.tenantId === tenant.id));
  const i = await invoice(mainInvoice, portal.token);
  assert.equal(i.permissions.correct, false);
  assert.equal(i.permissions.approve, false);
  assert.equal(i.requests.length, 0);
  assert(i.events.every((e) => e.reason === undefined));
  assert.equal((await request(ir() + '/' + otherInvoice, { token: portal.token })).status, 404);
  assert.equal(
    (await request(ir() + '/' + otherInvoice + '/calculation', { token: portal.token })).status,
    404,
  );
  assert.equal((await correct(mainInvoice, 'void', null, null, portal.token)).status, 403);
});
test('BILL-010 AUTH-004 LP-27: record-scoped invoice reader has no mutation rights or sibling lease visibility', async () => {
  const old = staffBilling.token;
  await staffGrants([{ permission: 'invoices.read', resourceId: feeLease }]);
  assert.equal((await request(ir(), { token: old })).status, 401);
  const items = await invoices(undefined, staffBilling.token);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, feeInvoice);
  assert.equal(
    (await request(ir() + '/' + mainInvoice, { token: staffBilling.token })).status,
    404,
  );
  const i = await invoice(feeInvoice);
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic unauthorized charge', amount: '1', confirmed: true },
        i.version,
        staffBilling.token,
      )
    ).status,
    403,
  );
});
test('BILL-011 LP-27: a stale correction payload cannot execute after the invoice changes', async () => {
  await staffGrants([{ permission: 'invoices.correct', resourceId: feeLease }]);
  const i = await invoice(feeInvoice),
    pending = await correct(i.id, 'void', null, null, staffBilling.token);
  assert.equal(pending.status, 201);
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic later invoice change', amount: '10', confirmed: true },
        i.version,
      )
    ).status,
    201,
  );
  const current = await invoice(i.id);
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/correction-requests/' + pending.data.id + '/decision',
        { decision: 'apply', reason: 'Synthetic stale approval', confirmed: true },
        current.version,
      )
    ).status,
    412,
  );
  assert.equal(
    (await invoice(i.id)).requests.find((r) => r.id === pending.data.id).state,
    'pending',
  );
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/correction-requests/' + pending.data.id + '/decision',
        { decision: 'reject', reason: 'Synthetic stale rejection', confirmed: true },
        current.version,
      )
    ).status,
    200,
  );
});
test('BILL-011 AUD-003 LP-27: principal void preserves original lines and auditable negative adjustments', async () => {
  const i = await invoice(feeInvoice),
    count = i.lines.length;
  assert.equal((await correct(i.id, 'void')).status, 201);
  const after = await invoice(i.id);
  assert.equal(after.documentState, 'void');
  assert.equal(after.balanceDue, '0.0000');
  assert.equal(after.lines.length, count);
  assert(after.adjustments.length >= count - 1);
  assert(after.events.some((e) => e.type === 'correction_applied'));
  assert.equal((await runBilling(feeLease)).status, 200);
  assert.equal((await invoice(i.id)).documentState, 'void');
});
test('BILL-002 BILL-007 LP-26 LP-27: durable native work survives a worker replacement without duplicate invoices', async () => {
  const { BillingService } = require('../dist/src/billing.js'),
    before = (await invoices(mainLease)).length;
  await admin.query(
    "UPDATE billing_work SET state='working',next_run_at='1970-01-01',leased_until=clock_timestamp()-interval '1 second',lease_owner=$3 WHERE account_id=$1 AND lease_id=$2",
    [account, mainLease, crypto.randomUUID()],
  );
  const newWorker = new BillingService(s.db, s.leases);
  assert((await newWorker.poll()).processed >= 1);
  const w = (
    await admin.query('SELECT * FROM billing_work WHERE account_id=$1 AND lease_id=$2', [
      account,
      mainLease,
    ])
  ).rows[0];
  assert.equal(w.state, 'idle');
  assert.equal(w.last_error_code, null);
  assert(w.attempts >= 1);
  assert.equal((await invoices(mainLease)).length, before);
});
test('BILL-002 BILL-007 ACC-005 LP-26: outbox source validation and duplicate consumption use the restricted worker role', async () => {
  process.loadEnvFile('.env.worker');
  const { Database } = require('../dist/src/database.js'),
    { BillingService } = require('../dist/src/billing.js'),
    { Outbox } = require('../dist/src/jobs.js');
  const db = new Database({ ...c, WORKER_DATABASE_URL: process.env.WORKER_DATABASE_URL }, true),
    b = new BillingService(db),
    transport = {
      async ready() {
        return false;
      },
      async enqueue() {},
      async close() {},
    };
  try {
    const e = (
      await admin.query(
        "SELECT event_id FROM outbox_events WHERE account_id=$1 AND aggregate_id=$2 AND event_type='billing.requested' ORDER BY occurred_at LIMIT 1",
        [account, mainLease],
      )
    ).rows[0];
    assert(e);
    const outbox = new Outbox(db, transport, (tx, a, l, w) => b.queued(tx, a, l, w));
    await assert.rejects(outbox.consume({ accountId: base.accounts[1], eventId: e.event_id }));
    const results = await Promise.all([
      outbox.consume({ accountId: account, eventId: e.event_id }),
      outbox.consume({ accountId: account, eventId: e.event_id }),
      outbox.consume({ accountId: account, eventId: e.event_id }),
    ]);
    assert.equal(results.filter((r) => r.duplicate).length, 2);
    assert.equal(
      Number(
        (
          await admin.query(
            "SELECT count(*) FROM processed_events WHERE account_id=$1 AND event_id=$2 AND consumer_code='billing.v1'",
            [account, e.event_id],
          )
        ).rows[0].count,
      ),
      1,
    );
  } finally {
    await db.close();
  }
});
test('BILL-002 BILL-007 LP-26: failure after queue billing rolls back deduplication and retries exactly once', async () => {
  rollbackLease = await postLease(units[7].id, {
    terms: terms({ feeEnabled: false, feeType: null, feeValue: '0' }),
  });
  const { Database } = require('../dist/src/database.js'),
    { BillingService } = require('../dist/src/billing.js'),
    { Outbox } = require('../dist/src/jobs.js'),
    db = new Database({ ...c, WORKER_DATABASE_URL: process.env.WORKER_DATABASE_URL }, true),
    b = new BillingService(db);
  const e = (
      await admin.query(
        "SELECT event_id FROM outbox_events WHERE account_id=$1 AND aggregate_id=$2 AND event_type='billing.requested' LIMIT 1",
        [account, rollbackLease],
      )
    ).rows[0],
    transport = {
      async ready() {
        return false;
      },
      async enqueue() {},
      async close() {},
    };
  try {
    const badConsumer = new Outbox(db, transport, async (tx, a, l, w) => {
      await b.queued(tx, a, l, w);
      throw Error('EXPLICIT_TEST_CRASH_AFTER_BILLING');
    });
    await assert.rejects(badConsumer.consume({ accountId: account, eventId: e.event_id }));
    assert.equal(
      Number(
        (
          await admin.query(
            "SELECT count(*) FROM processed_events WHERE event_id=$1 AND consumer_code='billing.v1'",
            [e.event_id],
          )
        ).rows[0].count,
      ),
      0,
    );
    const outbox = new Outbox(db, transport, (tx, a, l, w) => b.queued(tx, a, l, w));
    assert.equal(
      (await outbox.consume({ accountId: account, eventId: e.event_id })).duplicate,
      false,
    );
    assert.equal((await invoices(rollbackLease)).length, 1);
  } finally {
    await db.close();
  }
});
test('BILL-002 BILL-007 BILL-016 LP-26 LP-27: bounded catch-up resumes beyond 100 periods and invoice filters paginate fully', async () => {
  bulkLease = await postLease(units[8].id, {
    startOn: addDays(today(), -840),
    endExclusive: addDays(today(), 1),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
    }),
  });
  let after = null,
    initial = 0;
  do {
    const r = await request(ir() + '?leaseId=' + bulkLease + (after ? '&after=' + after : ''), {
      token: owner.token,
    });
    initial += r.data.items.length;
    after = r.data.nextAfter;
  } while (after);
  assert(initial>=100&&initial<=121);
  const batches=(await admin.query("SELECT count(*) AS n FROM audit_events WHERE account_id=$1 AND action_code=\'invoice.issued\' AND safe_change->>\'leaseId\'=$2 GROUP BY request_id",[account,bulkLease])).rows;
  assert(batches.some(x=>Number(x.n)===100));assert(batches.every(x=>Number(x.n)<=100));
  assert.equal((await runBilling(bulkLease)).status, 200);
  const ids = new Set();
  after = null;
  do {
    const r = await request(
      ir() +
        '?leaseId=' +
        bulkLease +
        '&documentState=issued&paymentState=unpaid' +
        (after ? '&after=' + after : ''),
      { token: owner.token },
    );
    assert.equal(r.status, 200);
    for (const i of r.data.items) {
      assert(!ids.has(i.id));
      ids.add(i.id);
    }
    after = r.data.nextAfter;
  } while (after);
  assert.equal(ids.size, 121);
  const overdue = await request(ir() + '?leaseId=' + bulkLease + '&delinquency=overdue', {
    token: owner.token,
  });
  assert(overdue.data.items.length > 0);
  assert(
    overdue.data.items.every((i) => i.delinquency === 'overdue' && i.paymentState === 'unpaid'),
  );
});
test('BILL-004 BILL-007 ACC-005 LP-26: forced RLS, typed canonical periods and immutable headers hold independently', async () => {
  const runtime = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    assert.equal((await runtime.query('SELECT * FROM rent_invoices')).rowCount, 0);
    assert.equal((await runtime.query('SELECT * FROM invoice_balance_projection')).rowCount, 0);
  } finally {
    await runtime.end();
  }
  const i = await invoice();
  await assert.rejects(
    admin.query("UPDATE rent_invoices SET document_state='issued',version=version+1 WHERE id=$1", [
      i.id,
    ]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query(
      'UPDATE billing_periods SET due_on=due_on+1 WHERE id=(SELECT billing_period_id FROM rent_invoices WHERE id=$1)',
      [i.id],
    ),
    (e) => e.code === '23514',
  );
  assert.equal(
    Number(
      (
        await admin.query(
          'SELECT count(*) FROM pg_class WHERE relname=ANY($1::text[]) AND relrowsecurity AND relforcerowsecurity',
          [
            [
              'invoice_counters',
              'billing_periods',
              'rent_invoices',
              'invoice_lines',
              'invoice_adjustments',
              'invoice_correction_requests',
              'late_fee_assessments',
              'invoice_events',
              'billing_work',
            ],
          ],
        )
      ).rows[0].count,
    ),
    9,
  );
});
test('BILL-006 BILL-009 BILL-015 LP-27: zero collectible invoices show settlement without asserting a cash receipt', async () => {
  const i = await invoice();
  assert.equal(i.paymentState, 'settled');
  assert.equal(i.amountPaid, '0.0000');
  assert.equal(i.paymentsImplemented, true);
  for (const t of ['payments', 'payment_allocations', 'deposit_entries'])
    assert.notEqual((await admin.query('SELECT to_regclass($1) AS t', [t])).rows[0].t, null);
  const allocCount = await admin.query('SELECT count(*)::int AS count FROM payment_allocations WHERE invoice_id = $1', [i.id]);
  assert.equal(allocCount.rows[0].count, 0);
  assert.equal(
    (
      await cmd(
        ir() + '/' + i.id + '/charges',
        { description: 'Synthetic paid injection', amount: '1', amountPaid: '1', confirmed: true },
        i.version,
      )
    ).status,
    400,
  );
});
test('BILL-010 OWN-008 TEN-012 LP-27: co-owner property access or injected invoice grant cannot expose tenant invoices', async () => {
  const party = await cmd('/accounts/' + account + '/ownership-parties', {
    partyType: 'person',
    legalName: 'Synthetic Phase 6 co-owner',
    operatingLandlord: false,
  });
  assert.equal(party.status, 201);
  const inv = await cmd('/accounts/' + account + '/invitations', {
    email: base.users.unlinked.email,
    displayName: 'Synthetic billing co-owner denial',
    role: 'coowner',
    ownershipPartyId: party.data.id,
    grants: [{ permission: 'properties.read', resourceId: property.id }],
  });
  assert.equal(inv.status, 201);
  const who = await login(base.users.unlinked.email, base.users.unlinked.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: who.accessToken,
        body: { token: await tokenFor(inv.data.id) },
      })
    ).status,
    200,
  );
  const co = await scope(who, account);
  await admin.query(
    "INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,'invoices.read',$3)",
    [account, co.context.contextId, property.id],
  );
  assert.equal((await request(ir(), { token: co.token })).status, 403);
  assert.equal(
    (await request(ir() + '/' + mainInvoice + '/calculation', { token: co.token })).status,
    403,
  );
  const m = (await request('/accounts/' + account + '/members', { token: owner.token })).data.find(
    (m) => m.id === co.context.contextId,
  );
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/members/' + m.id + '/access',
        {
          role: 'coowner',
          ownershipPartyId: party.data.id,
          grants: [{ permission: 'invoices.read', resourceId: property.id }],
        },
        m.version,
      )
    ).status,
    400,
  );
});
test('BILL-002 AUTH-004 ACC-002 LP-27: billing status and manual account batches stay inside current permissions', async () => {
  await staffGrants([{ permission: 'invoices.generate', resourceId: feeLease }]);
  const runs = await request('/accounts/' + account + '/billing/runs', {
    token: staffBilling.token,
  });
  assert.equal(runs.status, 200);
  assert(runs.data.every((x) => x.leaseId === feeLease));
  const run = await cmd(
    '/accounts/' + account + '/billing/run',
    { confirmed: true },
    undefined,
    staffBilling.token,
  );
  assert.equal(run.status, 200);
  assert(run.data.results.every((x) => x.leaseId === feeLease));
  assert.equal(
    (await request('/accounts/' + base.accounts[1] + '/billing/runs', { token: owner.token }))
      .status,
    404,
  );
  assert.equal(
    (await request('/accounts/' + account + '/billing/runs', { token: portal.token })).status,
    403,
  );
});
test('BILL-010 AUD-001 AUD-003 AUD-005 LP-26 LP-27: financial source and audit preserve actor/reason and contain no credentials or identity identifier', async () => {
  const records = (
    await admin.query(
      "SELECT action_code,safe_change FROM audit_events WHERE account_id=$1 AND target_type='invoice'",
      [account],
    )
  ).rows;
  assert(records.some((x) => x.action_code === 'invoice.issued'));
  assert(records.some((x) => x.action_code === 'invoice.correction_applied'));
  assert(records.some((x) => x.action_code === 'invoice.late_fee_assessed'));
  const serialized = JSON.stringify(records);
  assert(!serialized.includes(password));
  assert(!serialized.includes(tenantPassword));
  assert(!serialized.includes(identifier));
  await assert.rejects(
    admin.query(
      "UPDATE invoice_events SET reason='Synthetic history rewrite' WHERE invoice_id=$1",
      [mainInvoice],
    ),
    (e) => e.code === '23514',
  );
});

test('BILL-002 BILL-016 LP-26 LP-27: account billing cursor can advance beyond the first twenty eligible leases', async () => {
  for (let n = 0; n < 12; n++) {
    const u = await cmd('/accounts/' + account + '/properties/' + property.id + '/units', {
      name: 'Synthetic extra billing unit ' + n + ' ' + run,
      baseRent: '1',
      defaultDeposit: '0',
    });
    assert.equal(u.status, 201);
    await postLease(u.data.id, {
      startOn: addDays(today(), 8),
      endExclusive: addDays(today(), 15),
      terms: terms({
        billingCycle: 'weekly',
        dueDay: null,
        dueOffset: 0,
        rent: '1',
        feeEnabled: false,
        feeType: null,
        feeValue: '0',
      }),
    });
  }
  const ids = new Set();
  let afterLease;
  do {
    const r = await cmd('/accounts/' + account + '/billing/run', {
      confirmed: true,
      ...(afterLease ? { afterLease } : {}),
    });
    assert.equal(r.status, 200, JSON.stringify(r));
    for (const result of r.data.results) {
      assert(!ids.has(result.leaseId));
      ids.add(result.leaseId);
    }
    afterLease = r.data.nextAfter;
  } while (afterLease);
  assert(ids.size > 20);
});

test('BILL-013 LP-26: fixed one-time fee is a configured amount rather than a percentage of total debt', async () => {
  const u = await cmd('/accounts/' + account + '/properties/' + property.id + '/units', {
    name: 'Synthetic fixed fee unit ' + run,
    baseRent: '2000000',
    defaultDeposit: '0',
  });
  assert.equal(u.status, 201);
  const id = await postLease(u.data.id, {
    startOn: addDays(today(), -4),
    endExclusive: addDays(today(), 3),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      graceDays: 3,
      rent: '2000000',
      feeType: 'fixed',
      feeValue: '25000',
    }),
  });
  const i = await invoice((await invoices(id))[0].id);
  assert.equal(i.feeAssessment.ruleType, 'fixed');
  assert.equal(i.lateFees, '25000.0000');
  assert.equal(i.balanceDue, '2025000.0000');
});
test('BILL-006 BILL-013 LP-25 LP-26: actual USD proration and a zero-rounded fee preserve configured precision and permanent history', async () => {
  const root = '/accounts/' + account + '/properties';
  const p = await cmd(root, {
    name: 'Synthetic USD billing property ' + run,
    propertyType: 'other',
    addressLine1: 'Synthetic Road',
    city: 'New York',
    district: '',
    countryCode: 'US',
    currency: 'USD',
    timezone: 'America/New_York',
  });
  assert.equal(p.status, 201);
  const party = (await request('/accounts/' + account + '/profile', { token: owner.token })).data
    .landlordPartyId;
  const a = await cmd(root + '/' + p.data.id + '/ownership', {
    effectiveFrom: '2000-01-01',
    effectiveTo: null,
    shares: [{ partyId: party, percentage: '100' }],
  });
  assert.equal(a.status, 201);
  assert.equal(
    (
      await cmd(
        root + '/' + p.data.id + '/ownership/' + a.data.id + '/activate',
        {},
        a.data.version,
      )
    ).status,
    200,
  );
  let detail = (await request(root + '/' + p.data.id, { token: owner.token })).data;
  assert.equal((await cmd(root + '/' + p.data.id + '/activate', {}, detail.version)).status, 200);
  detail = (await request(root + '/' + p.data.id, { token: owner.token })).data;
  const u = await cmd(root + '/' + p.data.id + '/units', {
    name: 'Synthetic USD unit',
    baseRent: '0.10',
    defaultDeposit: '0',
  });
  assert.equal(u.status, 201);
  const local = detail.today;
  const id = await postLease(u.data.id, {
    startOn: addDays(local, -4),
    endExclusive: addDays(local, -3),
    terms: terms({
      billingCycle: 'weekly',
      dueDay: null,
      dueOffset: 0,
      graceDays: 0,
      rent: '0.10',
      deposit: '0',
      prorationRule: 'actual_days',
    }),
  });
  let i = await invoice((await invoices(id))[0].id);
  assert.equal(i.currency, 'USD');
  assert.equal(i.rentDue, '0.0100');
  assert.equal(i.feeAssessment.feeAmount, '0.0000');
  const marker = i.feeAssessment.id;
  await runBilling(id);
  i = await invoice(i.id);
  assert.equal(i.feeAssessment.id, marker);
  assert.equal(i.lines.filter((l) => l.component === 'late_fee').length, 1);
});
test('BILL-010 BILL-012 LP-27: leave a real issued review invoice and a scoped staff request workflow for browser review', async () => {
  reviewLease = await postLease(units[9].id, {
    terms: terms({
      dueDay: Number(today().slice(8)),
      graceDays: 3,
      rent: '500000',
      feeEnabled: false,
      feeType: null,
      feeValue: '0',
    }),
  });
  const rows = await invoices(reviewLease),
    review = rows[0];
  assert(review);
  await staffGrants([
    { permission: 'invoices.read', resourceId: reviewLease },
    { permission: 'invoices.manage', resourceId: reviewLease },
    { permission: 'invoices.correct', resourceId: reviewLease },
  ]);
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase6/fixtures.json', 'utf8'));
  Object.assign(fixture, {
    leaseId: reviewLease,
    invoiceId: review.id,
    invoiceNumber: review.invoiceNumber,
    mainInvoiceId: mainInvoice,
    feeInvoiceId: feeInvoice,
    bulkLeaseId: bulkLease,
    staffMemberId: staffBillingMember.id,
  });
  fs.writeFileSync('../../.cache/phase6/fixtures.json', JSON.stringify(fixture));
});

test('BILL-003..BILL-006 BILL-010 BILL-011 TEN-012 OWN-008 REP-010 REP-011 AUD-003 LP-26 LP-27 LP-39: landlord downloads issued invoice PDF from saved snapshot without tenant ID leak, blocks void/waived PDF, and enforces scope', async () => {
  const detailBefore = await invoice(graceInvoice);
  assert.equal(detailBefore.documentState, 'issued');
  const calcSnap = (await request(ir() + '/' + graceInvoice + '/calculation', { token: owner.token })).data;

  // 1. Authorized landlord downloads issued invoice PDF
  const pdfRes = await request(ir() + '/' + graceInvoice + '/pdf', { token: owner.token, raw: true });
  assert.equal(pdfRes.status, 200);
  assert(pdfRes.headers.get('content-type').includes('application/pdf'));
  assert(pdfRes.headers.get('content-disposition').includes(detailBefore.invoiceNumber + '.pdf'));
  assert(pdfRes.headers.get('x-export-id'));
  assert.equal(pdfRes.headers.get('x-export-sha256').length, 64);
  assert.equal(pdfRes.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert(pdfRes.buffer.subarray(pdfRes.buffer.length - 12).toString('utf8').includes('%%EOF'));

  const pdfText = pdfRes.buffer.toString('latin1');
  assert(pdfText.includes('RENT INVOICE - ' + detailBefore.invoiceNumber));
  assert(pdfText.includes(detailBefore.tenantName));
  assert(pdfText.includes(detailBefore.propertyName));
  assert(pdfText.includes(calcSnap.originalAnchor));
  assert(pdfText.includes(calcSnap.originalRent));
  assert(pdfText.includes(calcSnap.termsVersionId));
  // Privacy check: never expose sensitive tenant identity number or credentials
  assert(!pdfText.includes(identifier));
  assert(!pdfText.includes(password));
  assert(!pdfText.includes(tenantPassword));

  // Downloading PDF must never mutate invoice version
  const detailAfter = await invoice(graceInvoice);
  assert.equal(detailAfter.version, detailBefore.version);

  // 2. Voided and waived invoices cannot be downloaded as active issued invoice PDFs, and no DELETE endpoint exists
  const voidPdf = await request(ir() + '/' + feeInvoice + '/pdf', { token: owner.token });
  assert.equal(voidPdf.status, 409);
  const waivedPdf = await request(ir() + '/' + mainInvoice + '/pdf', { token: owner.token });
  assert.equal(waivedPdf.status, 409);
  const delAttempt = await request(ir() + '/' + graceInvoice, { token: owner.token, method: 'DELETE' });
  assert.equal(delAttempt.status, 404);

  // 3. Access boundaries: anonymous (401), foreign account (404), tenant (403), co-owner (403), scoped staff
  assert.equal((await request(ir() + '/' + graceInvoice + '/pdf')).status, 401);
  assert.equal(
    (await request('/accounts/' + base.accounts[1] + '/invoices/' + graceInvoice + '/pdf', { token: owner.token })).status,
    404,
  );
  assert.equal((await request(ir() + '/' + graceInvoice + '/pdf', { token: portal.token })).status, 403);

  const whoCo = await login(base.users.unlinked.email, base.users.unlinked.password);
  const coCtx = await scope(whoCo, account);
  assert.equal((await request(ir() + '/' + graceInvoice + '/pdf', { token: coCtx.token })).status, 403);

  // staffBilling is currently scoped to reviewLease ONLY: allowed on reviewLease invoice, denied on graceInvoice
  const reviewInvId = (await invoices(reviewLease))[0].id;
  const staffAllowedPdf = await request(ir() + '/' + reviewInvId + '/pdf', {
    token: staffBilling.token,
    raw: true,
  });
  assert.equal(staffAllowedPdf.status, 200);
  const staffDeniedPdf = await request(ir() + '/' + graceInvoice + '/pdf', {
    token: staffBilling.token,
  });
  assert.equal(staffDeniedPdf.status, 403);

  // 4. Audit & immutable export log recorded
  const expRow = (
    await admin.query(
      "SELECT report_type, format, content_sha256 FROM report_exports WHERE account_id=$1 AND id=$2",
      [account, pdfRes.headers.get('x-export-id')],
    )
  ).rows[0];
  assert.equal(expRow.report_type, 'invoice_pdf');
  assert.equal(expRow.format, 'pdf');
  assert.equal(expRow.content_sha256, pdfRes.headers.get('x-export-sha256'));
});

test('BILL-016 REP-009 REP-010 REP-011 R-10 LP-27 LP-39: filtered invoice-register CSV and PDF exports preserve void/waived history and enforce scope', async () => {
  const voidInv = await invoice(feeInvoice);
  const waivedInv = await invoice(mainInvoice);
  const issuedInv = await invoice(graceInvoice);
  const reviewInv = (await invoices(reviewLease))[0];

  // 1. Filtered CSV register for void invoices preserves voided invoice record
  const voidCsv = await request(ir() + '/export?format=csv&documentState=void', {
    token: owner.token,
    raw: true,
  });
  assert.equal(voidCsv.status, 200);
  assert(voidCsv.headers.get('content-type').includes('text/csv'));
  const voidCsvText = voidCsv.buffer.toString('utf8');
  assert(voidCsvText.includes(voidInv.invoiceNumber));
  assert(voidCsvText.includes(',void,'));
  assert(!voidCsvText.includes(issuedInv.invoiceNumber));

  // Waived invoices also preserved when filtered by waived
  const waivedCsv = await request(ir() + '/export?format=csv&documentState=waived', {
    token: owner.token,
    raw: true,
  });
  assert.equal(waivedCsv.status, 200);
  assert(waivedCsv.buffer.toString('utf8').includes(waivedInv.invoiceNumber));

  // 2. Filtered PDF register for issued unpaid invoices
  const issuedPdf = await request(
    ir() + '/export?format=pdf&documentState=issued&paymentState=unpaid',
    { token: owner.token, raw: true },
  );
  assert.equal(issuedPdf.status, 200);
  assert(issuedPdf.headers.get('content-type').includes('application/pdf'));
  assert.equal(issuedPdf.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');

  // 3. Lease-scoped staff sees ONLY reviewLease invoices in unfiltered export and is denied mainLease filter
  const staffCsv = await request(ir() + '/export?format=csv', {
    token: staffBilling.token,
    raw: true,
  });
  assert.equal(staffCsv.status, 200);
  const staffCsvText = staffCsv.buffer.toString('utf8');
  assert(staffCsvText.includes(reviewInv.invoiceNumber));
  assert(!staffCsvText.includes(issuedInv.invoiceNumber));

  const staffForeignLease = await request(ir() + '/export?format=csv&leaseId=' + mainLease, {
    token: staffBilling.token,
  });
  assert.equal(staffForeignLease.status, 403);

  // 4. Tenant and co-owner denied register export
  assert.equal((await request(ir() + '/export?format=csv', { token: portal.token })).status, 403);
  const whoCo = await login(base.users.unlinked.email, base.users.unlinked.password);
  const coCtx = await scope(whoCo, account);
  assert.equal((await request(ir() + '/export?format=csv', { token: coCtx.token })).status, 403);
});
