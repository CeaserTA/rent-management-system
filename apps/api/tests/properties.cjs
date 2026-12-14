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
  { tokenHash } = require('../dist/src/crypto.js');
const base = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(base.label, 'SYNTHETIC_PHASE_1_ONLY');
const target = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '55437');
assert.equal(target.pathname, '/rental_dev');
const run = crypto.randomUUID(),
  password = crypto.randomBytes(24).toString('base64url'),
  spool = path.resolve('../../.cache/phase3/invitations', run);
let admin,
  api,
  services,
  server,
  db,
  operator,
  principal,
  account,
  party,
  coParty,
  primary,
  secondary,
  unit,
  sole,
  joint,
  staff,
  coowner,
  staffMember,
  c;
const when = (delta = 0) =>
  new Date(
    Date.UTC(
      ...(() => {
        const p = Object.fromEntries(
          new Intl.DateTimeFormat('en', {
            timeZone: 'Africa/Nairobi',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          })
            .formatToParts(new Date())
            .map((x) => [x.type, x.value]),
        );
        return [+p.year, +p.month - 1, +p.day + delta];
      })(),
    ),
  )
    .toISOString()
    .slice(0, 10);
async function request(route, { token, body, headers = {} } = {}) {
  const r = await fetch(server + route, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Origin: c.WEB_ORIGIN,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: r.status, ...(await r.json()) };
}
async function command(
  route,
  body = {},
  version,
  token = principal?.token,
  key = crypto.randomUUID(),
) {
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
async function scope(identity, accountId) {
  const me = await request('/auth/me', { token: identity.accessToken });
  const context = me.data.contexts.find((x) => x.accountId === accountId);
  assert(context, 'Expected scoped membership');
  const r = await request('/auth/active-account', {
    token: identity.accessToken,
    body: { accountId, contextId: context.contextId, contextType: context.contextType },
  });
  assert.equal(r.status, 200);
  return { token: r.data.accessToken, context };
}
async function invitation(id) {
  for (let attempt = 0; attempt < 40; attempt++) {
    await services.accounts.deliverInvitations();
    for (const folder of [spool, path.resolve('../../.cache/phase2/invitations')]) {
      if (!fs.existsSync(folder)) continue;
      for (const file of fs.readdirSync(folder)) {
        if (!file.endsWith('.json')) continue;
        try {
          const data = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
          if (data.invitationId === id) return new URL(data.url).hash.slice('#token='.length);
        } catch {}
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Synthetic invitation was not spooled');
}
const propertyInput = (name = 'Synthetic Phase 3 ' + run, currency = 'UGX') => ({
  name,
  propertyType: 'apartment_building',
  addressLine1: 'Synthetic Road 3',
  city: 'Kampala',
  district: 'Central',
  countryCode: 'UG',
  currency,
  timezone: 'Africa/Nairobi',
});
const unitInput = (name = 'A1') => ({
  name,
  floorWing: 'East',
  bedrooms: 2,
  bathrooms: '1.5',
  baseRent: '750000',
  defaultDeposit: '750000',
});
const prop = () => '/accounts/' + account + '/properties';
const own = (id) => prop() + '/' + id + '/ownership';
async function createProperty(name, currency) {
  const r = await command(prop(), propertyInput(name, currency));
  assert.equal(r.status, 201, JSON.stringify(r));
  return r.data;
}
async function draft(propertyId, shares, from = when(-20), to = null) {
  return command(own(propertyId), { effectiveFrom: from, effectiveTo: to, shares });
}
async function activate(propertyId, arrangement, body = {}) {
  return command(own(propertyId) + '/' + arrangement.id + '/activate', body, arrangement.version);
}
async function detail(id) {
  const r = await request(prop() + '/' + id, { token: principal.token });
  assert.equal(r.status, 200);
  return r.data;
}
async function commitSole(p) {
  const d = await draft(p.id, [{ partyId: party, percentage: '100' }]);
  assert.equal(d.status, 201);
  assert.equal((await activate(p.id, d.data)).status, 200);
  const latest = await detail(p.id);
  assert.equal((await command(prop() + '/' + p.id + '/activate', {}, latest.version)).status, 200);
}
before(async () => {
  c = config({
    ...process.env,
    NODE_ENV: 'test',
    INVITATION_TRANSPORT: 'dev-spool',
    INVITATION_SPOOL_DIR: spool,
  });
  admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  db = await admin.connect();
  await db.query('SELECT pg_advisory_lock(674012349)');
  for (const kind of ['login', 'invite-inspect', 'invite-accept'])
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
    ]);
  for (const u of Object.values(base.users))
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash('login:' + u.email, c),
    ]);
  const made = await createApplication(c, {
    queue: {
      async ready() {
        return false;
      },
      async enqueue() {
        throw Error('No live queue in local software checks');
      },
      async close() {},
    },
  });
  api = made.app;
  services = made.services;
  await api.listen(0, '127.0.0.1');
  server = 'http://127.0.0.1:' + api.getHttpServer().address().port + '/api/v1';
  operator = await login(base.users.operator.email, base.users.operator.password);
  const email = 'phase3-' + run + '@example.test';
  const provision = await command(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 3 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 3 landlord',
      landlordLegalName: 'Synthetic Phase 3 landlord legal',
      partyType: 'person',
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
    },
    undefined,
    operator.accessToken,
  );
  assert.equal(provision.status, 201);
  account = provision.data.id;
  const token = await invitation(provision.data.invitation.id);
  assert.equal((await request('/invitations/accept', { body: { token, password } })).status, 200);
  principal = await scope(await login(email, password), account);
  const profile = await request('/accounts/' + account + '/profile', { token: principal.token });
  party = profile.data.landlordPartyId;
  const co = await command('/accounts/' + account + '/ownership-parties', {
    partyType: 'person',
    legalName: 'Synthetic joint owner',
    email: 'joint-' + run + '@example.test',
  });
  assert.equal(co.status, 201);
  coParty = co.data.id;
  const parentId = crypto.randomUUID(),
    tenantContextId = crypto.randomUUID();
  const userId = (
    await admin.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [account])
  ).rows[0].principal_user_id;
  await admin.query(
    "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,owner_user_id,access_class) VALUES($1,$2,'foundation_fixture','Synthetic same-account tenant parent',$3,'tenant_read')",
    [account, parentId, userId],
  );
  await admin.query(
    "INSERT INTO tenant_links(id,account_id,user_id,resource_id,state) VALUES($1,$2,$3,$4,'active')",
    [tenantContextId, account, userId, parentId],
  );
  fs.mkdirSync('../../.cache/phase3', { recursive: true });
  fs.writeFileSync(
    '../../.cache/phase3/fixtures.json',
    JSON.stringify({
      label: 'SYNTHETIC_PHASE_3_ONLY',
      email,
      password,
      accountId: account,
      landlordPartyId: party,
      coPartyId: coParty,
      tenantContextId,
      tenantParentId: parentId,
    }),
  );
});
after(async () => {
  await api?.close();
  await services?.db.close();
  await services?.accounts.close();
  if (db) {
    await db.query('SELECT pg_advisory_unlock(674012349)');
    db.release();
  }
  await admin?.end();
});

test('ACC-002 AUTH-004 PROP-001 LP-16: anonymous, tenant and platform-only identities cannot operate a portfolio', async () => {
  assert.equal((await request(prop())).status, 401);
  assert.equal(
    (await command(prop(), propertyInput(), undefined, operator.accessToken)).status,
    404,
  );
  const tenant = await scope(
    await login(base.users.tenant1.email, base.users.tenant1.password),
    base.accounts[0],
  );
  assert.equal(
    (
      await request('/accounts/' + base.accounts[0] + '/properties/capabilities', {
        token: tenant.token,
      })
    ).status,
    403,
  );
  assert.equal((await request(prop() + '?unexpected=1', { token: principal.token })).status, 400);
});
test('PROP-001 PROP-002 PROP-003 PROP-004 ACC-007 LP-16: parallel idempotent property creation and strict fields', async () => {
  const key = crypto.randomUUID(),
    body = propertyInput();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => command(prop(), body, undefined, principal.token, key)),
  );
  assert(
    results.every((r) => r.status === 201),
    JSON.stringify(results),
  );
  assert.equal(new Set(results.map((r) => r.data.id)).size, 1);
  primary = results[0].data;
  assert.equal((await command(prop(), { ...body, state: 'active' })).status, 400);
  assert.equal((await command(prop(), { ...body, timezone: 'Invalid/Zone' })).status, 400);
  assert.equal((await command(prop(), { ...body, currency: 'ZZZ' })).status, 400);
  assert.equal(
    (await command(prop(), { ...body, name: 'Changed' }, undefined, principal.token, key)).status,
    409,
  );
  const count = await admin.query('SELECT count(*) FROM properties WHERE account_id=$1 AND id=$2', [
    account,
    primary.id,
  ]);
  assert.equal(count.rows[0].count, '1');
});
test('PROP-005 PROP-006 PROP-007 PROP-008 LP-16: unit defaults, exact currency precision and normalized unique names', async () => {
  let r = await command(prop() + '/' + primary.id + '/units', unitInput());
  assert.equal(r.status, 201, JSON.stringify(r));
  unit = r.data;
  assert.equal(unit.bathrooms, '1.5');
  assert.equal(unit.currency, 'UGX');
  assert.equal(
    (await command(prop() + '/' + primary.id + '/units', unitInput(' a1 '))).status,
    409,
  );
  assert.equal(
    (
      await command(prop() + '/' + primary.id + '/units', {
        ...unitInput('Bad precision'),
        baseRent: '1.01',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await command(prop() + '/' + primary.id + '/units', {
        ...unitInput('Vacancy override'),
        occupancy: 'occupied',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await command(prop() + '/' + primary.id + '/units', {
        ...unitInput('Overflow'),
        baseRent: '10000000000000000',
      })
    ).status,
    400,
  );
  secondary = await createProperty('Synthetic second property ' + run);
  assert.equal((await command(prop() + '/' + secondary.id + '/units', unitInput())).status, 201);
});
test('OWN-009 ACC-011 LP-17: reject zero, duplicate, foreign, overprecision and missing-landlord shares', async () => {
  for (const shares of [
    [{ partyId: party, percentage: '0' }],
    [{ partyId: party, percentage: '-1' }],
    [{ partyId: party, percentage: '100.0000001' }],
    [
      { partyId: party, percentage: '50' },
      { partyId: party.toUpperCase(), percentage: '50' },
    ],
    [{ partyId: crypto.randomUUID(), percentage: '100' }],
  ]) {
    assert.equal((await draft(primary.id, shares)).status, 400);
  }
  let d = await draft(primary.id, [{ partyId: party, percentage: '90' }]);
  assert.equal(d.status, 201);
  assert.equal((await activate(primary.id, d.data)).status, 400);
  d = await draft(primary.id, [{ partyId: coParty, percentage: '100' }]);
  assert.equal(d.status, 201);
  assert.equal((await activate(primary.id, d.data)).status, 400);
  assert.equal(
    (await draft(primary.id, [{ partyId: party, percentage: '100' }], '2026-02-30')).status,
    400,
  );
});
test('OWN-003 OWN-009 ACC-007 ACC-008 ACC-011 LP-17: sole 100 percent activation and real typed file parent', async () => {
  const count = (
    await admin.query('SELECT count(*) FROM memberships WHERE account_id=$1', [account])
  ).rows[0].count;
  const d = await draft(primary.id, [{ partyId: party, percentage: '100' }]);
  assert.equal(d.status, 201);
  sole = d.data;
  assert.equal((await activate(primary.id, sole)).status, 200);
  const p = await detail(primary.id);
  assert.equal((await command(prop() + '/' + primary.id + '/activate', {}, p.version)).status, 200);
  assert.equal(
    (await admin.query('SELECT count(*) FROM memberships WHERE account_id=$1', [account])).rows[0]
      .count,
    count,
  );
  const registry = await request('/accounts/' + account + '/foundation/resources', {
    token: principal.token,
  });
  assert.equal(registry.status, 200);
  assert(registry.data.some((r) => r.id === primary.id && r.kind === 'property'));
});
test('OWN-009 AUD-003 LP-17: joint six-decimal totals and concurrent overlap exclusion', async () => {
  const d1 = await draft(secondary.id, [
    { partyId: party, percentage: '33.333333' },
    { partyId: coParty, percentage: '66.666667' },
  ]);
  const d2 = await draft(secondary.id, [
    { partyId: party, percentage: '60' },
    { partyId: coParty, percentage: '40' },
  ]);
  assert.equal(d1.status, 201);
  assert.equal(d2.status, 201);
  const results = await Promise.all([
    activate(secondary.id, d1.data),
    activate(secondary.id, d2.data),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  joint = results[0].status === 200 ? d1.data : d2.data;
  const rows = (await request(own(secondary.id), { token: principal.token })).data;
  assert.equal(rows.filter((r) => r.state === 'active').length, 1);
});
test('OWN-009 ACC-009 AUD-003 LP-17: linked prospective successor preserves prior shares and history', async () => {
  const current = (await request(own(primary.id), { token: principal.token })).data.find(
    (r) => r.id === sole.id,
  );
  const next = await draft(
    primary.id,
    [
      { partyId: party, percentage: '70' },
      { partyId: coParty, percentage: '30' },
    ],
    when(10),
  );
  assert.equal(next.status, 201);
  assert.equal(
    (
      await activate(primary.id, next.data, {
        previousId: sole.id,
        previousVersion: current.version + 1,
      })
    ).status,
    412,
  );
  assert.equal(
    (
      await activate(primary.id, next.data, {
        previousId: sole.id,
        previousVersion: current.version,
      })
    ).status,
    200,
  );
  const rows = (await request(own(primary.id), { token: principal.token })).data;
  const old = rows.find((r) => r.id === sole.id);
  assert.equal(old.state, 'retired');
  assert.equal(old.effectiveTo, when(10));
  assert.equal(old.shares[0].percentage, '100.000000');
  assert.equal(
    (
      await command(
        own(primary.id) + '/' + sole.id,
        {
          effectiveFrom: when(-20),
          effectiveTo: when(10),
          shares: [{ partyId: party, percentage: '100' }],
        },
        old.version,
      )
    ).status,
    409,
  );
});
test('OWN-009 ACC-011 PROP-004 AUD-005 LP-16/17: database history, party and currency guards survive API bypass', async () => {
  await assert.rejects(
    admin.query(
      'UPDATE ownership_shares SET percentage=99 WHERE account_id=$1 AND arrangement_id=$2',
      [account, sole.id],
    ),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query('DELETE FROM ownership_arrangements WHERE account_id=$1 AND id=$2', [
      account,
      sole.id,
    ]),
    (e) => e.code === '23514',
  );
  await assert.rejects(
    admin.query("UPDATE ownership_parties SET state='archived' WHERE account_id=$1 AND id=$2", [
      account,
      coParty,
    ]),
    (e) => e.code === '23514',
  );
  const p = await detail(primary.id);
  assert.equal(
    (await command(prop() + '/' + p.id, { ...propertyInput(p.name), currency: 'USD' }, p.version))
      .status,
    409,
  );
  const cp = (
    await request('/accounts/' + account + '/ownership-parties', { token: principal.token })
  ).data.find((r) => r.id === coParty);
  assert.equal(
    (
      await command(
        '/accounts/' + account + '/ownership-parties/' + coParty,
        { partyType: 'person', legalName: 'Synthetic joint owner', state: 'archived' },
        cp.version,
      )
    ).status,
    409,
  );
});
test('PROP-001 PROP-005 AUTH-008 LP-16: edits enforce version and cannot move a unit or set occupancy', async () => {
  const p = await detail(primary.id);
  assert.equal(
    (
      await command(
        prop() + '/' + p.id,
        { ...propertyInput(p.name), city: 'Entebbe' },
        p.version + 1,
      )
    ).status,
    412,
  );
  assert.equal(
    (await command(prop() + '/' + p.id, { ...propertyInput(p.name), city: 'Entebbe' }, p.version))
      .status,
    200,
  );
  assert.equal(
    (
      await command(
        prop() + '/' + p.id + '/units/' + unit.id,
        { ...unitInput(), baseRent: '800000' },
        unit.version,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await command(
        prop() + '/' + p.id + '/units/' + unit.id,
        { ...unitInput(), propertyId: secondary.id },
        unit.version + 1,
      )
    ).status,
    400,
  );
});
test('PROP-012 REP-001 REP-009 REP-011 LP-17: owner/location/date/occupancy filters stay within account', async () => {
  let r = await request(prop() + '?ownerId=' + party + '&location=Entebbe', {
    token: principal.token,
  });
  assert.equal(r.status, 200);
  assert(r.data.items.some((p) => p.id === primary.id));
  r = await request(prop() + '?ownerId=' + coParty + '&asOf=' + when(11), {
    token: principal.token,
  });
  assert(r.data.items.some((p) => p.id === primary.id));
  r = await request(prop() + '?ownerId=' + coParty + '&asOf=' + when(), { token: principal.token });
  assert(!r.data.items.some((p) => p.id === primary.id));
  r = await request(prop() + '?occupancy=vacant', { token: principal.token });
  assert(r.data.items.some((p) => p.id === primary.id));
  const other = await scope(
    await login(base.users.landlord2.email, base.users.landlord2.password),
    base.accounts[1],
  );
  assert.equal((await request(prop() + '/' + primary.id, { token: other.token })).status, 404);
});
test('AUTH-003 AUTH-004 ACC-004 PROP-001 LP-16: staff record grants, upgrade and stale-token invalidation', async () => {
  const invited = await command('/accounts/' + account + '/invitations', {
    email: base.users.staff.email,
    displayName: 'Synthetic asset reader',
    role: 'assistant',
    grants: [{ permission: 'properties.read', resourceId: primary.id }],
  });
  assert.equal(invited.status, 201, JSON.stringify(invited));
  const identity = await login(base.users.staff.email, base.users.staff.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: identity.accessToken,
        body: { token: await invitation(invited.data.id) },
      })
    ).status,
    200,
  );
  staff = await scope(identity, account);
  let r = await request(prop(), { token: staff.token });
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.data.items.map((p) => p.id),
    [primary.id],
  );
  assert.equal(
    (
      await command(
        prop() + '/' + primary.id + '/units',
        unitInput('Denied'),
        undefined,
        staff.token,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/ownership-parties', { token: staff.token })).status,
    403,
  );
  const members = (await request('/accounts/' + account + '/members', { token: principal.token }))
    .data;
  staffMember = members.find((m) => m.email === base.users.staff.email);
  assert.equal(
    (
      await command(
        '/accounts/' + account + '/members/' + staffMember.id + '/access',
        {
          role: 'assistant',
          ownershipPartyId: null,
          grants: [{ permission: 'properties.manage', resourceId: primary.id }],
        },
        staffMember.version,
      )
    ).status,
    200,
  );
  assert.equal((await request(prop(), { token: staff.token })).status, 401);
  staff = await scope(identity, account);
  assert.equal(
    (
      await command(
        prop() + '/' + primary.id + '/units',
        unitInput('Delegated unit'),
        undefined,
        staff.token,
      )
    ).status,
    201,
  );
  assert.equal(
    (await command(prop(), propertyInput('Denied global create'), undefined, staff.token)).status,
    403,
  );
  assert.equal((await draftAsStaff()).status, 403);
  async function draftAsStaff() {
    return command(
      own(primary.id),
      { effectiveFrom: when(), effectiveTo: null, shares: [{ partyId: party, percentage: '100' }] },
      undefined,
      staff.token,
    );
  }
});
test('OWN-008 ACC-008 FILE-003 PROP-012 LP-16/17: explicit co-owner property reading never grants write or identity access', async () => {
  const invited = await command('/accounts/' + account + '/invitations', {
    email: base.users.unlinked.email,
    displayName: 'Synthetic co-owner reader',
    role: 'coowner',
    ownershipPartyId: coParty,
    grants: [
      { permission: 'properties.read', resourceId: primary.id },
      { permission: 'files.read', resourceId: primary.id },
    ],
  });
  assert.equal(invited.status, 201, JSON.stringify(invited));
  const identity = await login(base.users.unlinked.email, base.users.unlinked.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: identity.accessToken,
        body: { token: await invitation(invited.data.id) },
      })
    ).status,
    200,
  );
  coowner = await scope(identity, account);
  assert.equal(
    (await request(prop() + '/' + primary.id + '/units', { token: coowner.token })).status,
    200,
  );
  assert.equal((await request(own(primary.id), { token: coowner.token })).status, 200);
  assert.equal(
    (await request(prop() + '/' + primary.id + '/ownership-options', { token: coowner.token }))
      .status,
    403,
  );
  assert.equal(
    (
      await command(
        prop() + '/' + primary.id + '/units',
        unitInput('Denied co-owner'),
        undefined,
        coowner.token,
      )
    ).status,
    403,
  );
  assert.equal((await request(prop(), { token: coowner.token })).data.items.length, 1);
});
const reservationTenantId = crypto.randomUUID();
test('PROP-009 PROP-011 LP-16/17: concurrent reservations cannot overlap; derived vacancy cannot be overridden', async () => {
  await admin.query(
    "INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class) VALUES($1,$2,'tenant','Reservation tenant','staff')",
    [reservationTenantId, account],
  );
  await admin.query(
    "INSERT INTO tenants(id,account_id,resource_id,full_name,email,preferred_channel,language) VALUES($1,$2,$1,'Reservation tenant','hold@example.invalid','email','en')",
    [reservationTenantId, account],
  );
  const body = {
    startOn: when(),
    endExclusive: when(5),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    reason: 'Synthetic occupancy hold',
    tenantId: reservationTenantId,
  };
  const results = await Promise.all([
    command(prop() + '/' + primary.id + '/units/' + unit.id + '/reservations', body),
    command(prop() + '/' + primary.id + '/units/' + unit.id + '/reservations', body),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const units = (await request(prop() + '/' + primary.id + '/units', { token: principal.token }))
    .data;
  assert.equal(units.find((u) => u.id === unit.id).occupancy, 'reserved');
  const p = await detail(primary.id);
  assert.equal(
    (
      await command(
        prop() + '/' + p.id + '/archive',
        { reason: 'Synthetic archive check' },
        p.version,
      )
    ).status,
    410,
  );
  const u = units.find((u) => u.id === unit.id);
  assert.equal(
    (
      await command(
        prop() + '/' + p.id + '/units/' + u.id + '/archive',
        { reason: 'Synthetic archive check' },
        u.version,
      )
    ).status,
    410,
  );
  const r = await request(prop() + '?occupancy=reserved', { token: principal.token });
  assert(r.data.items.some((p) => p.id === primary.id));
});
test('PROP-009 AUD-001 LP-17: reservation cancellation releases occupancy and preserves source history', async () => {
  const path = prop() + '/' + primary.id + '/units/' + unit.id + '/reservations';
  const rows = (await request(path, { token: principal.token })).data;
  const active = rows.find((r) => r.state === 'active');
  assert(active);
  assert.equal(
    (await command(path + '/' + active.id + '/cancel', { reason: 'x' }, active.version)).status,
    400,
  );
  assert.equal(
    (
      await command(
        path + '/' + active.id + '/cancel',
        { reason: 'Synthetic cancelled hold' },
        active.version + 1,
      )
    ).status,
    412,
  );
  assert.equal(
    (
      await command(
        path + '/' + active.id + '/cancel',
        { reason: 'Synthetic cancelled hold' },
        active.version,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request(prop() + '/' + primary.id + '/units', { token: principal.token })).data.find(
      (u) => u.id === unit.id,
    ).occupancy,
    'vacant',
  );
  assert.equal(
    (
      await admin.query(
        'SELECT block_state FROM occupancy_blocks WHERE account_id=$1 AND reservation_id=$2',
        [account, active.id],
      )
    ).rows[0].block_state,
    'cancelled',
  );
});
test('PROP-009 PROP-011 AUD-004 LP-17: real expiry projects vacancy and is swept atomically before the next hold', async () => {
  const path = prop() + '/' + primary.id + '/units/' + unit.id + '/reservations';
  const body = {
    startOn: when(),
    endExclusive: when(2),
    expiresAt: new Date(Date.now() + 1800).toISOString(),
    reason: 'Synthetic short hold',
    tenantId: reservationTenantId,
  };
  const made = await command(path, body);
  assert.equal(made.status, 201, JSON.stringify(made));
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal(
    (await request(prop() + '/' + primary.id + '/units', { token: principal.token })).data.find(
      (u) => u.id === unit.id,
    ).occupancy,
    'vacant',
  );
  assert.equal(
    (await request(path, { token: principal.token })).data.find((r) => r.id === made.data.id).state,
    'expired',
  );
  const key = crypto.randomUUID(),
    next = { ...body, expiresAt: new Date(Date.now() + 3600000).toISOString() };
  const r = await command(path, next, undefined, principal.token, key);
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal((await command(path, next, undefined, principal.token, key)).data.id, r.data.id);
  assert.equal(
    (
      await admin.query('SELECT state FROM unit_reservations WHERE account_id=$1 AND id=$2', [
        account,
        made.data.id,
      ])
    ).rows[0].state,
    'expired',
  );
  assert.equal(
    (
      await admin.query(
        "SELECT count(*) FROM audit_events WHERE account_id=$1 AND target_id=$2 AND action_code='reservation.expired'",
        [account, made.data.id],
      )
    ).rows[0].count,
    '1',
  );
});
test('PROP-004 PROP-008 LP-16: USD amounts and archived asset restrictions preserve currency meaning', async () => {
  const p = await createProperty('Synthetic USD property ' + run, 'USD');
  let r = await command(prop() + '/' + p.id + '/units', {
    ...unitInput('USD1'),
    baseRent: '12.34',
    defaultDeposit: '0.01',
  });
  assert.equal(r.status, 201);
  assert.equal(
    (await command(prop() + '/' + p.id + '/units', { ...unitInput('USD2'), baseRent: '0.001' }))
      .status,
    400,
  );
  const latest = await detail(p.id);
  assert.equal(
    (
      await command(
        prop() + '/' + p.id + '/archive',
        { reason: 'Synthetic archive for review' },
        latest.version,
      )
    ).status,
    410,
  );
  assert.equal((await detail(p.id)).state, latest.state);
  // Simulate a historical archive left by an earlier application version.
  await admin.query("UPDATE properties SET state='archived' WHERE account_id=$1 AND id=$2", [
    account, p.id,
  ]);
  await admin.query("UPDATE protected_resources SET state='archived' WHERE account_id=$1 AND id=$2", [
    account, p.id,
  ]);
  assert.equal(
    (await request(prop() + '?includeArchived=true', { token: principal.token })).data.items.find(
      (x) => x.id === p.id,
    ).state,
    'archived',
  );
  assert(
    !(await request(prop(), { token: principal.token })).data.items.some((x) => x.id === p.id),
  );
  assert.equal(
    (await command(prop() + '/' + p.id + '/units', unitInput('Archived write'))).status,
    409,
  );
  assert.equal(
    (await request(prop() + '/' + p.id + '/units', { token: principal.token })).status,
    200,
  );
});
test('ACC-002 ACC-005 PROP-006 OWN-009 LP-16/17: forced RLS, typed same-account FKs and aggregate constraints independently hold', async () => {
  const runtime = new Pool({ connectionString: c.DATABASE_URL });
  try {
    assert.equal((await runtime.query('SELECT id FROM properties')).rowCount, 0);
    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.account_id',$1,true)", [base.accounts[1]]);
      assert.equal(
        (await client.query('SELECT id FROM properties WHERE id=$1', [primary.id])).rowCount,
        0,
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    await assert.rejects(runtime.query('SET ROLE rental_migrator'), (e) => e.code === '42501');
    await assert.rejects(
      admin.query(
        "INSERT INTO units(account_id,property_id,name,base_rent,default_deposit,currency) VALUES($1,$2,$3,0,0,'UGX')",
        [base.accounts[1], primary.id, 'Cross-account fixture'],
      ),
      (e) => e.code === '23503',
    );
    await assert.rejects(
      admin.query('UPDATE units SET base_rent=1.01 WHERE account_id=$1 AND id=$2', [
        account,
        unit.id,
      ]),
      (e) => e.code === '23514',
    );
    const cx = await admin.connect();
    try {
      await cx.query('BEGIN');
      const p = await createProperty('Synthetic aggregate guard ' + run);
      const d = (
        await cx.query(
          "INSERT INTO ownership_arrangements(account_id,property_id,effective_from,state,activated_by,activated_at) VALUES($1,$2,$3,'draft',$4,now()) RETURNING id",
          [
            account,
            p.id,
            when(),
            principal.context.userId ??
              (
                await admin.query('SELECT principal_user_id FROM landlord_accounts WHERE id=$1', [
                  account,
                ])
              ).rows[0].principal_user_id,
          ],
        )
      ).rows[0];
      await cx.query(
        'INSERT INTO ownership_shares(account_id,arrangement_id,party_id,percentage) VALUES($1,$2,$3,90)',
        [account, d.id, party],
      );
      await cx.query(
        "UPDATE ownership_arrangements SET state='active' WHERE account_id=$1 AND id=$2",
        [account, d.id],
      );
      await assert.rejects(cx.query('COMMIT'), (e) => e.code === '23514');
    } finally {
      await cx.query('ROLLBACK');
      cx.release();
    }
  } finally {
    await runtime.end();
  }
});
test('PROP-012 ACC-002 LP-16: cursor traversal includes beyond 100 rows even when filters reduce each page', async () => {
  const ids = Array.from({ length: 105 }, () => crypto.randomUUID());
  await admin.query(
    "INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class) SELECT x,$1,'property','Synthetic pagination fixture','staff' FROM unnest($2::uuid[]) x",
    [account, ids],
  );
  await admin.query(
    "INSERT INTO properties(id,account_id,name,property_type,address_line1,city,country_code,currency,timezone) SELECT x,$1,'Synthetic page fixture','other','Synthetic Road','Pagination','UG','UGX','Africa/Nairobi' FROM unnest($2::uuid[]) x",
    [account, ids],
  );
  try {
    let after;
    const seen = [];
    do {
      const r = await request(prop() + '?location=Pagination' + (after ? '&after=' + after : ''), {
        token: principal.token,
      });
      assert.equal(r.status, 200);
      seen.push(...r.data.items.map((p) => p.id));
      after = r.data.nextAfter;
    } while (after);
    const parentIds = [];
    let cursor;
    do {
      const response = await request(
        '/accounts/' + account + '/foundation/resources' + (cursor ? '?after=' + cursor : ''),
        { token: principal.token },
      );
      assert.equal(response.status, 200);
      assert(
        response.data.filter((r) => ids.includes(r.id)).every((r) => r.propertyRecord === true),
      );
      parentIds.push(...response.data.map((r) => r.id));
      cursor = response.data.length === 100 ? response.data.at(-1).id : null;
    } while (cursor);
    for (const id of ids) assert(parentIds.includes(id));
    assert.equal(new Set(seen).size, 105);
    for (const id of ids) assert(seen.includes(id));
  } finally {
    await admin.query('DELETE FROM properties WHERE account_id=$1 AND id=ANY($2::uuid[])', [
      account,
      ids,
    ]);
    await admin.query(
      'DELETE FROM protected_resources WHERE account_id=$1 AND id=ANY($2::uuid[])',
      [account, ids],
    );
  }
});
test('AUD-001 AUD-003 AUD-004 AUD-005 LP-16/17: immutable audit retains exact effective shares and reasons', async () => {
  const rows = (
    await admin.query(
      'SELECT actor_user_id,process_identity,request_id,safe_change,action_code FROM audit_events WHERE account_id=$1',
      [account],
    )
  ).rows;
  assert(rows.length > 10);
  assert(rows.every((r) => r.request_id && (r.actor_user_id || r.process_identity)));
  const activated = rows.filter((r) => r.action_code === 'ownership.activated');
  assert(activated.length >= 3);
  assert(activated.every((r) => r.safe_change.shares?.length > 0));
  assert(rows.some((r) => r.action_code === 'reservation.cancelled' && r.safe_change.reason));
  await assert.rejects(
    admin.query("UPDATE audit_events SET safe_change='{}' WHERE account_id=$1", [account]),
    (e) => e.code === '42501',
  );
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase3/fixtures.json', 'utf8'));
  fixture.primaryPropertyId = primary.id;
  fixture.unitId = unit.id;
  fs.writeFileSync('../../.cache/phase3/fixtures.json', JSON.stringify(fixture));
});

test('AUTH-006 AUTH-007 ACC-006 LP-16: same-account synthetic tenant context cannot inherit landlord property access', async () => {
  const identity = await login(
    JSON.parse(fs.readFileSync('../../.cache/phase3/fixtures.json', 'utf8')).email,
    password,
  );
  const me = (await request('/auth/me', { token: identity.accessToken })).data;
  const tenant = me.contexts.find((x) => x.accountId === account && x.contextType === 'tenant');
  assert(tenant);
  const chosen = await request('/auth/active-account', {
    token: identity.accessToken,
    body: { accountId: account, contextId: tenant.contextId, contextType: 'tenant' },
  });
  assert.equal(chosen.status, 200);
  assert.equal(
    (await request(prop() + '/capabilities', { token: chosen.data.accessToken })).status,
    403,
  );
  const parents = await request('/accounts/' + account + '/foundation/resources', {
    token: chosen.data.accessToken,
  });
  assert.equal(parents.status, 200);
  assert.equal(parents.data.length, 1);
  assert.equal(parents.data[0].name, 'Synthetic same-account tenant parent');
});

test('PROP-004 OWN-009 LP-16/17: activation uses the property calendar rather than UTC or the account calendar', async () => {
  const dateIn = (zone) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(new Date())
        .map((p) => [p.type, p.value]),
    );
    return parts.year + '-' + parts.month + '-' + parts.day;
  };
  const local = dateIn('Etc/GMT+12'),
    future = dateIn('Pacific/Kiritimati');
  assert(future > local);
  const input = { ...propertyInput('Synthetic timezone boundary ' + run), timezone: 'Etc/GMT+12' };
  const made = await command(prop(), input);
  assert.equal(made.status, 201);
  const p = made.data;
  const later = await draft(p.id, [{ partyId: party, percentage: '100' }], future);
  assert.equal((await activate(p.id, later.data)).status, 200);
  let current = await detail(p.id);
  assert.equal(current.today, local);
  assert.equal((await command(prop() + '/' + p.id + '/activate', {}, current.version)).status, 409);
  const covering = await draft(p.id, [{ partyId: party, percentage: '100' }], local, future);
  assert.equal((await activate(p.id, covering.data)).status, 200);
  current = await detail(p.id);
  assert.equal((await command(prop() + '/' + p.id + '/activate', {}, current.version)).status, 200);
});

test('PROP-001 PROP-005 LP-16: unused unit and unused property can be deleted safely; property with units is blocked', async () => {
  const made = await command(prop(), propertyInput('Synthetic deletable property ' + run));
  assert.equal(made.status, 201, JSON.stringify(made));
  const p = made.data;
  const arr = await draft(p.id, [{ partyId: party, percentage: '100' }], '2000-01-01');
  assert.equal((await activate(p.id, arr.data)).status, 200);
  const current = await detail(p.id);
  assert.equal((await command(prop() + '/' + p.id + '/activate', {}, current.version)).status, 200);

  const u = await command(prop() + '/' + p.id + '/units', {
    name: 'Deletable Unit 1',
    floorWing: 'Ground',
    bedrooms: 1,
    bathrooms: '1.0',
    baseRent: '300000',
    defaultDeposit: '300000',
  });
  assert.equal(u.status, 201, JSON.stringify(u));

  // Property cannot be deleted while it still has a unit -> 409
  const activeProp = await detail(p.id);
  const blocked = await command(
    prop() + '/' + p.id + '/delete',
    { reason: 'Attempt delete with unit' },
    activeProp.version,
  );
  assert.equal(blocked.status, 409, JSON.stringify(blocked));

  // Delete unused unit -> 200
  const delUnit = await command(
    prop() + '/' + p.id + '/units/' + u.data.id + '/delete',
    { reason: 'Unit created by mistake' },
    u.data.version,
  );
  assert.equal(delUnit.status, 200, JSON.stringify(delUnit));
  assert.equal(delUnit.data.deleted, true);

  // Now delete unused property -> 200
  const delProp = await command(
    prop() + '/' + p.id + '/delete',
    { reason: 'Property created by mistake' },
    activeProp.version,
  );
  assert.equal(delProp.status, 200, JSON.stringify(delProp));
  assert.equal(delProp.data.deleted, true);
});

test('CR-004 PROP-001 PROP-002 ACC-002 LP-16: building floors and parking persist, edit and validate', async () => {
  const body = {...propertyInput('Synthetic capacity '+run),totalFloors:6,totalParkingSlots:0};
  const made = await command(prop(),body);
  assert.equal(made.status,201,JSON.stringify(made));
  assert.equal(made.data.totalFloors,6);assert.equal(made.data.totalParkingSlots,0);
  const updated = await command(prop()+'/'+made.data.id,{...body,totalFloors:8,totalParkingSlots:24},made.data.version);
  assert.equal(updated.status,200,JSON.stringify(updated));
  const loaded = await detail(made.data.id);
  assert.equal(loaded.totalFloors,8);assert.equal(loaded.totalParkingSlots,24);
  const list = await request(prop(),{token:principal.token});
  assert.equal(list.data.items.find(p=>p.id===loaded.id).totalParkingSlots,24);
  for (const invalid of [{totalFloors:0},{totalFloors:1.5},{totalFloors:2147483648},{totalParkingSlots:-1},{totalParkingSlots:0.5}])
    assert.equal((await command(prop(),{...body,...invalid})).status,400);
  const oldClient = await command(prop()+'/'+loaded.id,propertyInput('Contacts edit '+run),loaded.version);
  assert.equal(oldClient.status,200);assert.equal(oldClient.data.totalFloors,8);assert.equal(oldClient.data.totalParkingSlots,24);
});
