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
  spool = path.resolve('../../.cache/phase5/invitations', run);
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
async function request(route, { token, body, headers = {} } = {}) {
  const response = await fetch(url + route, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Origin: c.WEB_ORIGIN,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, ...(await response.json()) };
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
  const email = 'phase5-' + run + '@example.test';
  const made = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 5 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 5 landlord',
      landlordLegalName: 'Synthetic Phase 5 legal landlord',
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
  fs.mkdirSync('../../.cache/phase5', { recursive: true });
  fs.writeFileSync(
    '../../.cache/phase5/fixtures.json',
    JSON.stringify({
      label: 'SYNTHETIC_PHASE_5_ONLY',
      email,
      password,
      accountId: account,
      accountName: 'Synthetic Phase 5 account ' + run,
    }),
  );

  tenant = await make();
  assert.equal((await record()).status, 201);
  assert.equal((await verify()).status, 201);
  second = await make(
    payload('second-phase5-' + run + '@example.test', 'Synthetic second lease tenant'),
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
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase5/fixtures.json', 'utf8'));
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
  fs.writeFileSync('../../.cache/phase5/fixtures.json', JSON.stringify(fixture));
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
const action = { reason: 'Synthetic Phase 5 review', confirmed: true };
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
    name: 'Synthetic Phase 5 property ' + run,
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
      name: 'Synthetic Phase 5 unit ' + (i + 1),
      baseRent: '310000',
      defaultDeposit: '600000',
    });
    assert.equal(u.status, 201);
    rows.push(u.data);
  }
  return { ...p, units: rows };
}
test('LEASE-001 LEASE-002 AUTH-004 ACC-002 LP-21: authorized lease commands reject anonymous, foreign and extra fields', async () => {
  assert.equal((await request(lr())).status, 401);
  assert.equal((await request(lr(), { token: other.token })).status, 404);
  assert.equal((await cmd(lr(), { ...draft(), state: 'active' })).status, 400);
  const bad = { ...draft(), terms: { ...terms() } };
  delete bad.terms.prorationRule;
  assert.equal((await cmd(lr(), bad)).status, 400);
  assert.equal((await cmd(lr(), { ...draft(), endExclusive: today() })).status, 400);
  assert.equal((await cmd(lr(), { ...draft(), startOn: '2028-02-30' })).status, 400);
  assert.equal((await cmd(lr(), { ...draft(), terms: terms({ dueDay: null }) })).status, 400);
  assert.equal((await cmd(lr(), { ...draft(), terms: terms({ feeType: 'daily' }) })).status, 400);
});
test('LEASE-001 LEASE-016 AUD-003 LP-21: idempotent draft editing retains immutable terms and rejects stale/binding edits', async () => {
  const input = draft(),
    key = crypto.randomUUID(),
    r = await Promise.all([
      cmd(lr(), input, undefined, owner.token, key),
      cmd(lr(), input, undefined, owner.token, key),
    ]);
  assert.equal(r[0].status, 201, JSON.stringify(r));
  assert.equal(r[1].data.id, r[0].data.id);
  mainLease = r[0].data.id;
  assert.equal(
    (
      await cmd(
        lr(),
        { ...input, reason: 'Different synthetic input' },
        undefined,
        owner.token,
        key,
      )
    ).status,
    409,
  );
  let l = await lease(mainLease);
  assert.equal(l.state, 'draft');
  const first = l.terms.id;
  const edit = {
    startOn: l.startOn,
    endExclusive: l.endExclusive,
    terms: terms({ rent: '320000' }),
    reason: 'Synthetic draft revision',
  };
  assert.equal(
    (await cmd(lr() + '/' + l.id, { ...edit, tenantId: second.id }, l.version)).status,
    400,
  );
  assert.equal((await cmd(lr() + '/' + l.id, edit, l.version + 1)).status, 412);
  assert.equal((await cmd(lr() + '/' + l.id, edit, l.version)).status, 200);
  l = await lease(l.id);
  assert.equal(l.termsVersions.length, 2);
  assert.equal(l.terms.rent, '320000.0000');
  assert.equal(
    (await admin.query('SELECT rent::text FROM lease_terms_versions WHERE id=$1', [first])).rows[0]
      .rent,
    '310000.0000',
  );
  await assert.rejects(
    admin.query('UPDATE lease_terms_versions SET rent=1 WHERE id=$1', [first]),
    (e) => e.code === '23514',
  );
});
test('LEASE-006 LEASE-007 LP-21: all five previews retain original anchors, weekly due offset and leap/short months', async () => {
  for (const [cycle, next] of Object.entries({
    weekly: '2028-02-07',
    monthly: '2028-02-29',
    quarterly: '2028-04-30',
    semi_annual: '2028-07-31',
    annual: '2029-01-31',
  })) {
    const l = await createLease(
      draft(units[1].id, {
        startOn: '2028-01-31',
        endExclusive: null,
        terms: terms({
          billingCycle: cycle,
          dueDay: cycle === 'weekly' ? null : 31,
          dueOffset: cycle === 'weekly' ? 0 : null,
        }),
      }),
    );
    const p = await request(lr() + '/' + l.id + '/schedule-preview', {
      token: owner.token,
      body: { count: 3 },
    });
    assert.equal(p.status, 200, JSON.stringify(p));
    assert.equal(p.data.items[0].endExclusive, next);
    assert.equal(p.data.items[0].issueOn, '2028-01-24');
    assert.equal(p.data.items[0].dueOn, '2028-01-31');
    if (cycle === 'monthly') {
      assert.equal(p.data.items[1].endExclusive, '2028-03-31');
      assert.equal(p.data.items[1].dueOn, '2028-02-29');
    }
    assert.equal(p.data.invoicesPosted, false);
  }
});
test('LEASE-006 LEASE-008 LP-21: explicit actual-days preview uses exact half-up decimal amounts and posts nothing', async () => {
  const invoiceCountBefore = Number(
    (await admin.query('SELECT count(*) FROM rent_invoices WHERE account_id=$1', [account])).rows[0]
      .count,
  );
  for (const [rule, amount] of [
    ['actual_days', '150000'],
    ['none', '310000'],
  ]) {
    const l = await createLease(
      draft(units[1].id, {
        startOn: '2028-01-01',
        endExclusive: '2028-01-16',
        terms: terms({ prorationRule: rule }),
      }),
    );
    const p = await request(lr() + '/' + l.id + '/schedule-preview', {
      token: owner.token,
      body: { count: 12 },
    });
    assert.equal(p.status, 200);
    assert.equal(p.data.items.length, 1);
    assert.equal(p.data.items[0].amount, amount);
    assert.equal(p.data.items[0].graceEndOn, '2028-01-08');
    assert.equal(p.data.previewOnly, true);
  }
  const half = await createLease(
    draft(units[1].id, {
      startOn: '2028-04-01',
      endExclusive: '2028-04-16',
      terms: terms({ rent: '1', prorationRule: 'actual_days' }),
    }),
  );
  const midpoint = await request(lr() + '/' + half.id + '/schedule-preview', {
    token: owner.token,
    body: { count: 1 },
  });
  assert.equal(midpoint.status, 200);
  assert.equal(
    midpoint.data.items[0].amount,
    '1',
    'A positive half unit rounds upward at configured precision.',
  );
  assert.equal(
    Number(
      (await admin.query('SELECT count(*) FROM rent_invoices WHERE account_id=$1', [account]))
        .rows[0].count,
    ),
    invoiceCountBefore,
  );
});
test('LEASE-006 LEASE-009 LEASE-010 LP-21: configured precision and strict fee/weekly/advance rules are enforced', async () => {
  assert.equal(
    (await cmd(lr(), draft(units[1].id, { terms: terms({ rent: '1.5' }) }))).status,
    400,
  );
  assert.equal(
    (await cmd(lr(), draft(units[1].id, { terms: terms({ feeValue: '101' }) }))).status,
    400,
  );
  assert.equal(
    (
      await cmd(
        lr(),
        draft(units[1].id, { terms: terms({ billingCycle: 'weekly', dueDay: 1, dueOffset: 0 }) }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await cmd(lr(), draft(units[1].id, { terms: terms({ advancePeriods: -1 }) }))).status,
    400,
  );
  const l = await createLease(
    draft(units[1].id, {
      terms: terms({ advancePeriods: 3, feeEnabled: false, feeType: null, feeValue: '0' }),
    }),
  );
  assert.equal((await lease(l.id)).terms.advancePeriods, 3);
});
test('TEN-013 LEASE-002 LP-22: fresh current-document identity gates activation even after draft creation', async () => {
  const t = await make(payload('unverified-phase5-' + run + '@example.test'));
  const l = await createLease(draft(units[2].id, { tenantId: t.id }));
  assert.equal((await activateLease(l.id)).status, 409);
  const row = await detail(t.id),
    exception = await cmd(
      root() + '/' + t.id + '/identity-exceptions',
      { ...action, expiresAt: null },
      row.version,
    );
  assert.equal(exception.status, 201);
  assert.equal((await activateLease(l.id)).status, 200);
  assert.equal((await lease(l.id)).activationReady, true);
});
test('TEN-013 AUTH-008 LEASE-001 LP-22: an exception expiring during the activation account-lock wait is rejected', async () => {
  const t = await make(payload('lock-phase5-' + run + '@example.test')),
    l = await createLease(draft(units[3].id, { tenantId: t.id }));
  const row = await detail(t.id);
  assert.equal(
    (
      await cmd(
        root() + '/' + t.id + '/identity-exceptions',
        { ...action, expiresAt: new Date(Date.now() + 1500).toISOString() },
        row.version,
      )
    ).status,
    201,
  );
  const held = await admin.connect();
  let pending;
  try {
    await held.query('BEGIN');
    await held.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE', [account]);
    pending = cmd(lr() + '/' + l.id + '/activate', action, l.version);
    let waiting = false;
    for (let i = 0; i < 40; i++) {
      waiting = Boolean(
        (
          await admin.query(
            "SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%landlord_accounts%FOR UPDATE%' LIMIT 1",
          )
        ).rowCount,
      );
      if (waiting) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert(waiting, 'Activation must be waiting on its account lock before exception expiry');
    await new Promise((r) => setTimeout(r, 1700));
    await held.query('COMMIT');
    assert.equal((await pending).status, 409);
  } finally {
    await held.query('ROLLBACK');
    held.release();
    if (pending) await pending;
  }
  assert.equal((await lease(l.id)).storedState, 'draft');
});
test('LEASE-001 PROP-009 DEP-001 LP-22 LP-24: explicit own reservation conversion atomically commits occupancy and expected deposit', async () => {
  const l = await lease(mainLease),
    res = await cmd(
      '/accounts/' +
        account +
        '/properties/' +
        property.id +
        '/units/' +
        l.unitId +
        '/reservations',
      {
        tenantId: tenant.id,
        startOn: l.startOn,
        endExclusive: l.endExclusive,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        reason: 'Synthetic lease hold',
      },
    );
  assert.equal(res.status, 201, JSON.stringify(res));
  assert.equal((await activateLease(l.id)).status, 409);
  const key = crypto.randomUUID(),
    input = { ...action, reservationId: res.data.id, reservationVersion: res.data.version };
  const a = await cmd(lr() + '/' + l.id + '/activate', input, l.version, owner.token, key);
  assert.equal(a.status, 200, JSON.stringify(a));
  assert.equal(
    (await cmd(lr() + '/' + l.id + '/activate', input, l.version, owner.token, key)).status,
    200,
  );
  const current = await lease(l.id);
  assert.equal(current.state, 'active');
  assert.equal(current.deposit.expectedAmount, '600000.0000');
  assert.equal(current.deposit.heldAmount, null);
  assert.equal(current.deposit.receiptsImplemented, false);
  const us = (
    await request('/accounts/' + account + '/properties/' + property.id + '/units', {
      token: owner.token,
    })
  ).data;
  assert.equal(us.find((u) => u.id === l.unitId).occupancy, 'occupied');
  assert.equal(
    (await admin.query('SELECT state FROM unit_reservations WHERE id=$1', [res.data.id])).rows[0]
      .state,
    'cancelled',
  );
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase5/fixtures.json'));
  fixture.leaseId = l.id;
  fs.writeFileSync('../../.cache/phase5/fixtures.json', JSON.stringify(fixture));
});
test('PROP-011 LEASE-004 LP-22: concurrent different leases cannot activate the same unit and rollback all partial effects', async () => {
  const a = await createLease(draft(units[4].id)),
    b = await createLease(draft(units[4].id, { tenantId: second.id }));
  const r = await Promise.all([activateLease(a.id), activateLease(b.id)]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  const ids = [a.id, b.id];
  assert.equal(
    Number(
      (
        await admin.query('SELECT count(*) FROM deposit_accounts WHERE lease_id=ANY($1::uuid[])', [
          ids,
        ])
      ).rows[0].count,
    ),
    1,
  );
  assert.equal(
    Number(
      (
        await admin.query(
          "SELECT count(*) FROM occupancy_blocks WHERE lease_id=ANY($1::uuid[]) AND block_state='committed'",
          [ids],
        )
      ).rows[0].count,
    ),
    1,
  );
});
test('LEASE-005 LEASE-012 PROP-009 MOVE-008 LP-22: contractual expiry preserves physical occupancy until controlled completion', async () => {
  const l = await createLease(
    draft(units[5].id, { startOn: addDays(today(), -60), endExclusive: addDays(today(), -10) }),
  );
  expiredLease = l.id;
  assert.equal((await activateLease(l.id)).status, 200);
  const row = await lease(l.id);
  assert.equal(row.state, 'expired');
  const all = (
    await request('/accounts/' + account + '/properties?occupancy=occupied', { token: owner.token })
  ).data.items;
  assert(all.some((p) => p.id === property.id && p.occupied >= 1));
  const future = await createLease(
    draft(units[5].id, { startOn: addDays(today(), 10), endExclusive: addDays(today(), 20) }),
  );
  assert.equal((await activateLease(future.id)).status, 409);
  const filter = await request(lr() + '?state=expired&expiryOnOrBefore=' + today(), {
    token: owner.token,
  });
  assert(filter.data.items.some((x) => x.id === l.id));
});
test('LEASE-005 LEASE-012 PROP-011 LP-22: scheduled and open-ended commitments preserve date and overlap rules', async () => {
  const l = await createLease(
    draft(units[6].id, { startOn: addDays(today(), 10), endExclusive: null }),
  );
  assert.equal((await activateLease(l.id)).status, 200);
  assert.equal((await lease(l.id)).state, 'scheduled');
  const other = await createLease(
    draft(units[6].id, { startOn: addDays(today(), 20), endExclusive: null }),
  );
  assert.equal((await activateLease(other.id)).status, 409);
});
test('LEASE-014 LEASE-016 REN-001 REN-002 REN-003 REN-004 LP-23: adjacent linked renewal preserves original terms and creates no deposit cash', async () => {
  const old = await lease(mainLease),
    input = {
      startOn: old.endExclusive,
      endExclusive: addMonths(old.endExclusive, 3),
      terms: terms({ rent: '350000', deposit: '700000' }),
      ...action,
    };
  const r = await cmd(lr() + '/' + old.id + '/renewals', input, old.version);
  assert.equal(r.status, 201, JSON.stringify(r));
  renewalLease = r.data.id;
  const before = await lease(renewalLease);
  assert.equal(before.previousLeaseId, old.id);
  assert.equal((await activateLease(renewalLease)).status, 200);
  const original = await lease(old.id);
  assert.equal(original.terms.rent, '320000.0000');
  assert.equal(original.endExclusive, old.endExclusive);
  const next = await lease(renewalLease);
  assert.equal(next.terms.rent, '350000.0000');
  assert.equal(next.deposit.initialExpectedAmount, '700000.0000');
  assert.equal(next.deposit.heldAmount, null);
  const bad = await cmd(
    lr() + '/' + original.id + '/renewals',
    { ...input, startOn: addDays(old.endExclusive, 1) },
    original.version,
  );
  assert.equal(bad.status, 409);
});
test('LEASE-014 REN-002 PROP-011 LP-23: duplicate successor activation fails without rewriting either lease', async () => {
  const old = await lease(mainLease);
  const made = await cmd(
    lr() + '/' + old.id + '/renewals',
    {
      startOn: old.endExclusive,
      endExclusive: addMonths(old.endExclusive, 2),
      terms: terms(),
      ...action,
    },
    old.version,
  );
  assert.equal(made.status, 201);
  assert.equal((await activateLease(made.data.id)).status, 409);
  assert.equal((await lease(made.data.id)).storedState, 'draft');
});
test('LEASE-016 LEASE-006 AUD-003 LP-23: prospective canonical amendments preserve past terms and forbid moving cycle or dates', async () => {
  let l = await lease(mainLease);
  const base = l.terms.id,
    effective = addMonths(l.startOn, 1),
    input = {
      effectiveFrom: effective,
      terms: terms({ rent: '400000', deposit: '650000' }),
      ...action,
    };
  assert.equal(
    (await cmd(lr() + '/' + l.id + '/amendments', { ...input, effectiveFrom: today() }, l.version))
      .status,
    409,
  );
  assert.equal(
    (
      await cmd(
        lr() + '/' + l.id + '/amendments',
        { ...input, effectiveFrom: addDays(effective, 1) },
        l.version,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await cmd(
        lr() + '/' + l.id + '/amendments',
        { ...input, terms: terms({ billingCycle: 'quarterly' }) },
        l.version,
      )
    ).status,
    409,
  );
  assert.equal((await cmd(lr() + '/' + l.id + '/amendments', input, l.version)).status, 201);
  l = await lease(l.id);
  assert.equal(l.terms.id, base);
  assert.equal(l.termsVersions.at(-1).rent, '400000.0000');
  assert.equal(l.deposit.expectedAmount, '600000.0000');
  const p = await request(lr() + '/' + l.id + '/schedule-preview', {
    token: owner.token,
    body: { count: 3 },
  });
  assert.deepEqual(
    p.data.items.map((x) => x.amount),
    ['320000', '400000'],
  );
  assert.equal(
    (
      await cmd(
        lr() + '/' + l.id,
        {
          startOn: l.startOn,
          endExclusive: l.endExclusive,
          terms: terms(),
          reason: 'Synthetic illegal rewrite',
        },
        l.version,
      )
    ).status,
    409,
  );
});
test('TEN-009 TEN-012 AUTH-006 LEASE-001 REN-005 LP-21 LP-23: own portal reads actual leases without drafts or another tenant', async () => {
  const own = await request(lr(), { token: portal.token });
  assert.equal(own.status, 200);
  assert(own.data.items.some((l) => l.id === mainLease));
  assert(own.data.items.every((l) => l.tenantId === tenant.id && l.storedState === 'active'));
  const data = await lease(mainLease, portal.token);
  assert.equal(data.terms.reason, undefined);
  assert(data.events.every((e) => e.reason === undefined));
  assert(
    data.termsVersions.every((t) => t.id === data.baseTermsId || t.sourceKind === 'amendment'),
  );
  const otherLease = (
    await admin.query(
      "SELECT id FROM leases WHERE account_id=$1 AND tenant_id=$2 AND state='active' LIMIT 1",
      [account, second.id],
    )
  ).rows[0];
  if (otherLease)
    assert.equal((await request(lr() + '/' + otherLease.id, { token: portal.token })).status, 404);
  const d = await createLease(draft(units[7].id));
  assert.equal((await request(lr() + '/' + d.id, { token: portal.token })).status, 404);
  assert.equal((await cmd(lr(), draft(), undefined, portal.token)).status, 403);
  assert.equal(
    (await request(lr() + '/' + mainLease + '/move-out', { token: portal.token })).status,
    403,
  );
});
test('LEASE-013 FILE-001 FILE-003 LP-23: clean private attachments are tenant-readable only after explicit attachment', async () => {
  const made = await upload(
    mainLease,
    Buffer.from('%PDF-1.4\nSynthetic Phase 5 lease copy'),
    owner.token,
    'standard',
  );
  assert.equal(made.status, 200, JSON.stringify(made));
  copy = made.data.id;
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy, { token: portal.token })).status,
    403,
  );
  const l = await lease(mainLease);
  const attached = await cmd(lr() + '/' + mainLease + '/documents', { fileId: copy }, l.version);
  assert.equal(attached.status, 201, JSON.stringify(attached));
  const files = await request(lr() + '/' + mainLease + '/documents', { token: portal.token });
  assert.equal(files.status, 200);
  assert(files.data.some((f) => f.id === copy));
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy, { token: portal.token })).status,
    200,
  );
  assert.equal(
    (
      await request('/accounts/' + account + '/files/' + copy + '/download', {
        token: portal.token,
      })
    ).status,
    200,
  );
  assert.equal(
    (await upload(mainLease, Buffer.from('%PDF-1.4\nWrong sensitivity'), owner.token, 'identity'))
      .status,
    403,
  );
});
test('LEASE-013 FILE-003 LP-23: quarantined, infected and foreign-parent files cannot be attached', async () => {
  for (const state of ['quarantine', 'infected']) {
    scan = state;
    const made = await upload(
      mainLease,
      Buffer.from('%PDF-1.4\nSynthetic ' + state + ' ' + run),
      owner.token,
      'standard',
    );
    assert.equal(made.status, 200);
    const l = await lease(mainLease);
    assert.equal(
      (await cmd(lr() + '/' + mainLease + '/documents', { fileId: made.data.id }, l.version))
        .status,
      409,
    );
  }
  scan = 'clean';
  const current = await lease(mainLease),
    r = await cmd(
      lr() + '/' + renewalLease + '/documents',
      { fileId: copy },
      (await lease(renewalLease)).version,
    );
  assert.equal(r.status, 409);
  assert.equal((await lease(mainLease)).version, current.version);
});
test('AUTH-004 AUTH-007 LEASE-001 LP-21 LP-22: explicit record-scoped read does not grant edit, activation, files or other leases', async () => {
  const grants = [{ permission: 'leases.read', resourceId: mainLease }];
  const invitation = await cmd('/accounts/' + account + '/invitations', {
    email: base.users.staff.email,
    displayName: 'Synthetic lease reader',
    role: 'assistant',
    ownershipPartyId: null,
    grants,
  });
  assert.equal(invitation.status, 201, JSON.stringify(invitation));
  staffIdentity = await login(base.users.staff.email, base.users.staff.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: staffIdentity.accessToken,
        body: { token: await tokenFor(invitation.data.id) },
      })
    ).status,
    200,
  );
  staff = await scope(staffIdentity, account);
  staffLeaseToken = staff.token;
  const members = (await request('/accounts/' + account + '/members', { token: owner.token })).data;
  staffLeaseMember = members.find((m) => m.email === base.users.staff.email);
  assert(staffLeaseMember);
  assert.equal((await request(lr(), { token: staff.token })).data.items.length, 1);
  const l = await lease(mainLease, staff.token);
  assert.equal(l.permissions.manage, false);
  assert.equal(l.permissions.activate, false);
  assert.equal(
    (await cmd(lr() + '/' + l.id + '/activate', action, l.version, staff.token)).status,
    403,
  );
  assert.equal((await request(lr() + '/' + renewalLease, { token: staff.token })).status, 403);
  assert.equal(
    (await request(lr() + '/' + l.id + '/documents', { token: staff.token })).status,
    403,
  );
});
test('AUTH-004 FILE-003 LEASE-013 LP-23: explicit lease document grant works and grant revision immediately invalidates stale tokens', async () => {
  let m = (await request('/accounts/' + account + '/members', { token: owner.token })).data.find(
    (m) => m.id === staffLeaseMember.id,
  );
  const grants = [{ permission: 'leases.documents', resourceId: mainLease }];
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/members/' + m.id + '/access',
        { role: 'assistant', ownershipPartyId: null, grants },
        m.version,
      )
    ).status,
    200,
  );
  assert.equal((await request(lr() + '/' + mainLease, { token: staffLeaseToken })).status, 401);
  staff = await scope(staffIdentity, account);
  assert.equal(
    (await request(lr() + '/' + mainLease + '/documents', { token: staff.token })).status,
    200,
  );
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy, { token: staff.token })).status,
    200,
  );
  assert.equal(
    (await request(lr() + '/' + renewalLease + '/documents', { token: staff.token })).status,
    403,
  );
});
test('ACC-005 LEASE-002 LEASE-016 PROP-011 LP-21 LP-22: restricted roles, forced RLS and immutable typed dependencies hold independently', async () => {
  const runtime = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    assert.equal((await runtime.query('SELECT * FROM leases')).rowCount, 0);
    const tx = await runtime.connect();
    try {
      await tx.query('BEGIN');
      await tx.query("SELECT set_config('app.account_id',$1,true)", [base.accounts[1]]);
      assert.equal((await tx.query('SELECT * FROM leases WHERE id=$1', [mainLease])).rowCount, 0);
      await tx.query('ROLLBACK');
    } finally {
      tx.release();
    }
  } finally {
    await runtime.end();
  }
  await assert.rejects(
    admin.query("UPDATE leases SET state='terminated',closed_at=now() WHERE id=$1", [mainLease]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query('UPDATE leases SET tenant_id=$2 WHERE id=$1', [mainLease, second.id]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query("UPDATE occupancy_blocks SET block_state='cancelled' WHERE lease_id=$1", [
      mainLease,
    ]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query("UPDATE lease_events SET reason='Synthetic rewrite' WHERE lease_id=$1", [
      mainLease,
    ]),
    (e) => e.code === '23514',
  );
  assert.equal(
    Number(
      (
        await admin.query(
          'SELECT count(*) FROM pg_class WHERE relname=ANY($1::text[]) AND relrowsecurity AND relforcerowsecurity',
          [
            [
              'leases',
              'lease_terms_versions',
              'lease_events',
              'lease_attachments',
              'deposit_accounts',
              'move_outs',
              'move_out_checks',
            ],
          ],
        )
      ).rows[0].count,
    ),
    7,
  );
});
test('PROP-001 PROP-005 TEN-011 LEASE-016 LP-22: active lease prevents property, unit and tenant archival', async () => {
  const p = (
    await request('/accounts/' + account + '/properties/' + property.id, { token: owner.token })
  ).data;
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/properties/' + p.id + '/archive',
        { reason: 'Synthetic guarded archive' },
        p.version,
      )
    ).status,
    409,
  );
  const us = (
      await request('/accounts/' + account + '/properties/' + p.id + '/units', {
        token: owner.token,
      })
    ).data,
    u = us.find((u) => u.id === units[0].id);
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/properties/' + p.id + '/units/' + u.id + '/archive',
        { reason: 'Synthetic guarded archive' },
        u.version,
      )
    ).status,
    409,
  );
  const t = await detail();
  assert.equal((await cmd(root() + '/' + t.id + '/archive', action, t.version)).status, 409);
  assert.equal((await request(lr(), { token: portal.token })).status, 200);
});
test('MOVE-001 MOVE-002 MOVE-006 MOVE-008 MOVE-009 LP-24: operational review records actual vacating/inspection without releasing occupancy', async () => {
  let l = await lease(mainLease),
    input = {
      noticeOn: today(),
      intendedVacatingOn: today(),
      actualVacatingOn: today(),
      inspectionState: 'ready',
      keysReturned: true,
      notes: 'Synthetic operational review only',
      confirmed: true,
    };
  assert.equal(
    (
      await cmd(
        lr() + '/' + l.id + '/move-out',
        { ...input, actualVacatingOn: addDays(today(), 1) },
        l.version,
      )
    ).status,
    409,
  );
  assert.equal((await cmd(lr() + '/' + l.id + '/move-out', input, l.version)).status, 200);
  const m = (await request(lr() + '/' + l.id + '/move-out', { token: owner.token })).data;
  assert.equal(m.completionAvailable, false);
  assert.equal(m.checks.filter((c) => c.state === 'blocked').length, 6);
  assert.equal(m.checks.find((c) => c.code === 'availability').state, 'reviewed');
  l = await lease(l.id);
  assert.equal(
    (await cmd(lr() + '/' + l.id + '/move-out/complete', action, l.version)).status,
    409,
  );
  await assert.rejects(
    admin.query("UPDATE move_outs SET state='completed',completed_at=now() WHERE id=$1", [m.id]),
    (e) => e.code === '23514',
  );
  const us = (
    await request('/accounts/' + account + '/properties/' + property.id + '/units', {
      token: owner.token,
    })
  ).data;
  assert.equal(us.find((u) => u.id === l.unitId).occupancy, 'occupied');
});
test('DEP-001 DEP-006 DEP-008 MOVE-003 MOVE-004 MOVE-005 MOVE-007 LP-24: expected deposits and blocked financial review never fabricate receipts or closure', async () => {
  const d = await lease(mainLease);
  assert(d.deposit.accountId);
  assert.equal(d.deposit.heldAmount, null);
  assert.equal(d.deposit.outstandingAmount, null);
  const m = (await request(lr() + '/' + mainLease + '/move-out', { token: owner.token })).data;
  for (const code of [
    'final_rent',
    'credit',
    'advance',
    'deposit',
    'authorization',
    'remaining_debt',
  ])
    assert.equal(m.checks.find((c) => c.code === code).state, 'blocked');
  const depEntries = await admin.query(
    'SELECT count(*)::int AS count FROM deposit_entries WHERE account_id = $1 AND deposit_account_id = $2',
    [account, d.deposit.accountId],
  );
  assert.equal(depEntries.rows[0].count, 0);
  const pCount = await admin.query(
    'SELECT count(*)::int AS count FROM payments WHERE account_id = $1 AND lease_id = $2',
    [account, mainLease],
  );
  assert.equal(pCount.rows[0].count, 0);
});
test('LEASE-001 LEASE-016 LP-21: draft cancellation is versioned and cannot cancel a committed lease', async () => {
  const d = await createLease(draft(units[8].id));
  assert.equal((await cmd(lr() + '/' + d.id + '/cancel', action, 99)).status, 412);
  assert.equal((await cmd(lr() + '/' + d.id + '/cancel', action, d.version)).status, 200);
  assert.equal((await lease(d.id)).state, 'cancelled');
  assert.equal((await activateLease(d.id)).status, 409);
  const l = await lease(mainLease);
  assert.equal((await cmd(lr() + '/' + l.id + '/cancel', action, l.version)).status, 409);
});
test('LEASE-001 TEN-009 AUTH-004 LP-21: list pagination covers beyond 100 authorized records without foreign-account results', async () => {
  for (let i = 0; i < 101; i++)
    await createLease(draft(units[9].id, { reason: 'Synthetic pagination ' + i }));
  const ids = new Set();
  let after = null;
  do {
    const p = await request(lr() + (after ? '?after=' + after : ''), { token: owner.token });
    assert.equal(p.status, 200);
    for (const l of p.data.items) {
      assert(!ids.has(l.id));
      ids.add(l.id);
    }
    after = p.data.nextAfter;
  } while (after);
  assert(ids.size > 100);
  const scoped = (await request(lr(), { token: staff.token })).data.items;
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].id, mainLease);
});
test('AUD-001 AUD-003 AUD-005 LEASE-016 LP-21 LP-23: append-only events/audit trace terms and activation without secret material', async () => {
  const rows = (
    await admin.query(
      "SELECT action_code,safe_change FROM audit_events WHERE account_id=$1 AND target_type='lease'",
      [account],
    )
  ).rows;
  assert(rows.some((r) => r.action_code === 'lease.activated'));
  assert(rows.some((r) => r.action_code === 'lease.amended'));
  const text = JSON.stringify(rows);
  assert(!text.includes(password));
  assert(!text.includes(tenantPassword));
  assert(!text.includes(identifier));
  const histories = (
    await admin.query('SELECT snapshot FROM lease_events WHERE account_id=$1 AND lease_id=$2', [
      account,
      mainLease,
    ])
  ).rows;
  assert(histories.length >= 5);
});

test('TEN-013 LEASE-001 LP-22: replacing a verified document after draft creation blocks activation until current revision is verified', async () => {
  const t = await make(payload('revision-phase5-' + run + '@example.test'));
  assert.equal((await record(t.id, 'SYNTHETIC-REVISION-A-' + run)).status, 201);
  assert.equal((await verify(t.id)).status, 201);
  const l = await createLease(draft(units[7].id, { tenantId: t.id }));
  assert.equal((await record(t.id, 'SYNTHETIC-REVISION-B-' + run)).status, 201);
  assert.equal((await activateLease(l.id)).status, 409);
  assert.equal((await verify(t.id)).status, 201);
  assert.equal((await activateLease(l.id)).status, 200);
});
test('LEASE-001 LEASE-013 OWN-008 TEN-012 LP-21 LP-23: co-owner percentage/property read never grants leases or private lease documents', async () => {
  const party = await cmd('/accounts/' + account + '/ownership-parties', {
    partyType: 'person',
    legalName: 'Synthetic Phase 5 co-owner',
    operatingLandlord: false,
  });
  assert.equal(party.status, 201);
  const invitation = await cmd('/accounts/' + account + '/invitations', {
    email: base.users.unlinked.email,
    displayName: 'Synthetic co-owner lease denial',
    role: 'coowner',
    ownershipPartyId: party.data.id,
    grants: [{ permission: 'properties.read', resourceId: property.id }],
  });
  assert.equal(invitation.status, 201);
  const who = await login(base.users.unlinked.email, base.users.unlinked.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: who.accessToken,
        body: { token: await tokenFor(invitation.data.id) },
      })
    ).status,
    200,
  );
  const context = await scope(who, account);
  await admin.query(
    "INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,'leases.read',$3)",
    [account, context.context.contextId, mainLease],
  );
  assert.equal((await request(lr(), { token: context.token })).status, 403);
  assert.equal((await request(lr() + '/' + mainLease, { token: context.token })).status, 403);
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy, { token: context.token })).status,
    403,
  );
  const members = (await request('/accounts/' + account + '/members', { token: owner.token })).data,
    m = members.find((x) => x.id === context.context.contextId);
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/members/' + m.id + '/access',
        {
          role: 'coowner',
          ownershipPartyId: party.data.id,
          grants: [{ permission: 'leases.read', resourceId: mainLease }],
        },
        m.version,
      )
    ).status,
    400,
  );
});
test('AUTH-007 FILE-003 LEASE-013 LP-23: a previously issued tenant download ticket is invalid immediately after its context version changes', async () => {
  const issued = await request('/accounts/' + account + '/files/' + copy + '/download', {
    token: portal.token,
  });
  assert.equal(issued.status, 200);
  await admin.query(
    'UPDATE tenant_links SET grant_version=grant_version+1 WHERE account_id=$1 AND id=$2',
    [account, portal.context.contextId],
  );
  const response = await fetch(new URL(issued.data.url, url), {
    headers: { Origin: c.WEB_ORIGIN },
  });
  assert.equal(response.status, 401);
  portal = await scope(portalIdentity, account, 'tenant', tenant.id);
  assert.equal(
    (
      await request('/accounts/' + account + '/files/' + copy + '/download', {
        token: portal.token,
      })
    ).status,
    200,
  );
});
test('ACC-002 LEASE-002 LP-21: unrelated account tenant cannot be bound to a lease even when a real unit is known', async () => {
  const foreign = (
    await admin.query(
      'SELECT id FROM tenants WHERE account_id<>$1 AND archived_at IS NULL LIMIT 1',
      [account],
    )
  ).rows[0];
  assert(foreign);
  assert.equal((await cmd(lr(), draft(units[9].id, { tenantId: foreign.id }))).status, 404);
});
