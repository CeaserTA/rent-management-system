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
  spool = path.resolve('../../.cache/phase4/invitations', run);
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
  const email = 'phase4-' + run + '@example.test';
  const made = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 4 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 4 landlord',
      landlordLegalName: 'Synthetic Phase 4 legal landlord',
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
  fs.mkdirSync('../../.cache/phase4', { recursive: true });
  fs.writeFileSync(
    '../../.cache/phase4/fixtures.json',
    JSON.stringify({
      label: 'SYNTHETIC_PHASE_4_ONLY',
      email,
      password,
      accountId: account,
      accountName: 'Synthetic Phase 4 account ' + run,
    }),
  );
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

test('TEN-001 AUTH-004 ACC-002 LP-18: tenant operations require the actual account membership', async () => {
  assert.equal((await request(root())).status, 401);
  assert.equal((await cmd(root(), payload(), undefined, operator.accessToken)).status, 404);
  assert.equal((await cmd(root(), payload(), undefined, other.token)).status, 404);
  const legacy = await scope(
    await login(base.users.tenant1.email, base.users.tenant1.password),
    base.accounts[0],
    'tenant',
  );
  assert.equal(
    (
      await request('/accounts/' + base.accounts[0] + '/tenants/capabilities', {
        token: legacy.token,
      })
    ).status,
    403,
  );
});
test('TEN-002 TEN-003 TEN-005 TEN-006 TEN-007 LP-18: usable contacts and final R-10 strict allowlists', async () => {
  for (const body of [
    { ...payload(), phone: '', email: '' },
    { ...payload(), phone: 'wrong' },
    { ...payload(), email: 'invalid' },
    { ...payload(), preferredChannel: 'email', email: '' },
    { ...payload(), income: '100' },
    { ...payload(), birthDate: '2000-01-01' },
    { ...payload(), identity: 'RAW' },
  ])
    assert.equal((await cmd(root(), body)).status, 400);
  const r = await cmd(root(), {
    ...payload('email-only-' + run + '@example.test'),
    phone: '',
    preferredChannel: 'email',
  });
  assert.equal(r.status, 201);
});
test('TEN-001 TEN-008 AUD-001 LP-18: parallel idempotent tenant creation, profile edit and stale version', async () => {
  const key = crypto.randomUUID(),
    body = payload();
  const results = await Promise.all(
    Array.from({ length: 5 }, () => cmd(root(), body, undefined, owner.token, key)),
  );
  assert(
    results.every((r) => r.status === 201),
    JSON.stringify(results),
  );
  assert.equal(new Set(results.map((r) => r.data.id)).size, 1);
  tenant = results[0].data;
  assert.equal(
    (await cmd(root(), { ...body, fullName: 'Different' }, undefined, owner.token, key)).status,
    409,
  );
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id,
        { ...body, fullName: 'Synthetic updated tenant' },
        tenant.version + 1,
      )
    ).status,
    412,
  );
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id,
        { ...body, fullName: 'Synthetic updated tenant' },
        tenant.version,
      )
    ).status,
    200,
  );
  second = await make(payload('second-' + run + '@example.test', 'Synthetic second tenant'));
});
test('TEN-004 TEN-012 AUTH-008 LP-18: encrypted identifiers, keyed blind indexes and redacted ordinary DTOs', async () => {
  for (const value of ['---', '...', 'A--'])
    assert.equal((await record(tenant.id, value)).status, 400);
  const r = await record();
  assert.equal(r.status, 201, JSON.stringify(r));
  doc = r.data.id;
  const stored = (
    await admin.query(
      'SELECT identifier_ciphertext,blind_index FROM tenant_identity_documents WHERE account_id=$1 AND id=$2',
      [account, doc],
    )
  ).rows[0];
  assert(!stored.identifier_ciphertext.includes(identifier));
  assert(!stored.blind_index.includes(identifier));
  const normalized = identifier.toUpperCase().replace(/[\s-]/g, '');
  const revealed = await request(root() + '/' + tenant.id + '/identity/' + doc + '/reveal', {
    token: owner.token,
    body: {},
  });
  assert.equal(revealed.status, 200);
  assert.equal(revealed.data.identifier, normalized);
  const ordinary = await request(root(), { token: owner.token });
  assert(!JSON.stringify(ordinary).includes(normalized));
  assert(!JSON.stringify(await detail()).includes(normalized));
  await assert.rejects(
    admin.query(
      'UPDATE tenant_identity_documents SET key_version=1 WHERE account_id=$1 AND id=$2',
      [account, doc],
    ),
    (e) => e.code === '42501',
  );
});
test('TEN-004 TEN-012 ACC-002 LP-18: normalized duplicates reject locally while other accounts remain private', async () => {
  assert.equal((await record(second.id, identifier.toLowerCase())).status, 409);
  const b = await cmd(
    '/accounts/' + base.accounts[1] + '/tenants',
    payload('other-' + run + '@example.test'),
    undefined,
    other.token,
  );
  assert.equal(b.status, 201);
  const r = await cmd(
    '/accounts/' + base.accounts[1] + '/tenants/' + b.data.id + '/identity',
    {
      documentType: 'national_id',
      issuingCountry: 'UG',
      identifier,
      reason: 'Synthetic cross-account check',
    },
    b.data.version,
    other.token,
  );
  assert.equal(r.status, 201);
  const hashes = (
    await admin.query(
      'SELECT account_id,blind_index FROM tenant_identity_documents WHERE id=ANY($1::uuid[])',
      [[doc, r.data.id]],
    )
  ).rows;
  assert.equal(hashes.length, 2);
  assert.notEqual(hashes[0].blind_index, hashes[1].blind_index);
  assert.equal((await request(root() + '/' + tenant.id, { token: other.token })).status, 404);
});
test('CR-004 TEN-008 TEN-013 LP-18 LP-19: tenant activation no longer requires verification at HTTP or database boundaries', async () => {
  const row = await detail();
  const change = { state: 'active', reason: 'Synthetic direct activation', confirmed: true };
  assert.equal((await cmd(root() + '/' + tenant.id + '/state', change, row.version)).status, 200);
  await admin.query("UPDATE tenants SET state='notice_given' WHERE account_id=$1 AND id=$2", [account,tenant.id]);
  assert.equal((await detail()).activationReady, true);
});
test('TEN-013 TEN-011 LP-19: verifier/date/history and current-revision readiness are preserved', async () => {
  assert.equal((await verify()).status, 201);
  let row = await detail();
  assert.equal(row.verification.result, 'verified');
  assert(row.verification.verifiedAt && row.verification.verifiedBy);
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id + '/state',
        { state: 'active', reason: 'Synthetic verified activation', confirmed: true },
        row.version,
      )
    ).status,
    200,
  );
  const newer = await record(tenant.id, identifier + 'NEW');
  assert.equal(newer.status, 201);
  row = await detail();
  assert.equal(row.activationReady, true);
  assert.equal(row.verification.result, 'pending');
  const history = await request(root() + '/' + tenant.id + '/identity-history', {
    token: owner.token,
  });
  assert.equal(history.status, 200);
  assert.equal(history.data.documents.length, 2);
  assert(history.data.verifications.some((v) => v.result === 'verified'));
  await assert.rejects(
    admin.query("UPDATE identity_verifications SET result='verified' WHERE account_id=$1", [
      account,
    ]),
    (e) => e.code === '42501',
  );
  assert.equal((await verify()).status, 201);
});
test('TEN-013 TEN-008 AUTH-008 LP-19: landlord exception has protected reason, expiry and one-way revocation', async () => {
  let row = await detail(second.id);
  const reason = 'Synthetic landlord exception ' + identifier;
  let r = await cmd(
    root() + '/' + second.id + '/identity-exceptions',
    { reason, expiresAt: new Date(Date.now() + 60000).toISOString(), confirmed: true },
    row.version,
  );
  assert.equal(r.status, 201, JSON.stringify(r));
  const exception = r.data;
  const stored = (
    await admin.query(
      'SELECT reason_ciphertext,authorized_by,authorized_at FROM identity_exceptions WHERE account_id=$1 AND id=$2',
      [account, exception.id],
    )
  ).rows[0];
  assert(!stored.reason_ciphertext.includes(reason));
  assert(stored.authorized_by && stored.authorized_at);
  row = await detail(second.id);
  assert.equal(row.activationReady, true);
  assert.equal(
    (
      await cmd(
        root() + '/' + second.id + '/state',
        { state: 'active', reason: 'Synthetic excepted activation', confirmed: true },
        row.version,
      )
    ).status,
    200,
  );
  const hist = (
    await request(root() + '/' + second.id + '/identity-history', { token: owner.token })
  ).data;
  assert.equal(hist.exceptions[0].reason, reason);
  assert.equal(
    (
      await cmd(
        root() + '/' + second.id + '/identity-exceptions/' + exception.id + '/revoke',
        { reason: 'Synthetic exception reversal', confirmed: true },
        exception.version,
      )
    ).status,
    200,
  );
  assert.equal((await detail(second.id)).activationReady, true);
  assert.equal(
    (
      await cmd(
        root() + '/' + second.id + '/identity-exceptions/' + exception.id + '/revoke',
        { reason: 'Synthetic retry', confirmed: true },
        exception.version + 1,
      )
    ).status,
    409,
  );
  row = await detail(second.id);
  assert.equal(
    (
      await cmd(
        root() + '/' + second.id + '/identity-exceptions',
        {
          reason: 'Expired',
          expiresAt: new Date(Date.now() - 1000).toISOString(),
          confirmed: true,
        },
        row.version,
      )
    ).status,
    400,
  );
});
test('TEN-013 LP-19: CR-004 historical exception expiry does not gate tenant activation', async () => {
  const t = await make(payload('expiry-' + run + '@example.test'));
  const r = await cmd(
    root() + '/' + t.id + '/identity-exceptions',
    {
      reason: 'Synthetic short exception',
      expiresAt: new Date(Date.now() + 1700).toISOString(),
      confirmed: true,
    },
    t.version,
  );
  assert.equal(r.status, 201);
  assert.equal((await detail(t.id)).activationReady, true);
  await new Promise((r) => setTimeout(r, 1900));
  assert.equal((await detail(t.id)).activationReady, true);
  const history = (await request(root() + '/' + t.id + '/identity-history', { token: owner.token }))
    .data;
  assert.equal(history.exceptions[0].state, 'expired');
});
test('TEN-014 FILE-003 FILE-005 LP-18: protected clean copy attachment uses an explicit test scanner fixture', async () => {
  const bytes = Buffer.from('%PDF-1.7\nSYNTHETIC IDENTITY COPY ONLY\n');
  assert.equal((await upload(tenant.id, bytes, owner.token, 'standard')).status, 400);
  scan = 'clean';
  const uploaded = await upload(tenant.id, bytes);
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded));
  copy = uploaded.data;
  assert.equal(copy.scanState, 'clean');
  const row = await detail();
  const attached = await cmd(
    root() + '/' + tenant.id + '/identity-files',
    { documentId: row.currentIdentityId, fileId: copy.id },
    row.version,
  );
  assert.equal(attached.status, 201, JSON.stringify(attached));
  const wrong = await detail(second.id);
  assert.equal(
    (
      await cmd(
        root() + '/' + second.id + '/identity-files',
        { documentId: doc, fileId: copy.id },
        wrong.version,
      )
    ).status,
    409,
  );
  const ticket = await request('/accounts/' + account + '/files/' + copy.id + '/download', {
    token: owner.token,
  });
  assert.equal(ticket.status, 200);
});
test('TEN-014 FILE-001 FILE-003 LP-18: quarantined and infected copies cannot become usable identity attachments', async () => {
  for (const outcome of ['quarantine', 'infected']) {
    scan = outcome;
    const uploaded = await upload(tenant.id, Buffer.from('%PDF-1.7\nSYNTHETIC ' + outcome));
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.data.scanState, outcome);
    const row = await detail();
    assert.equal(
      (
        await cmd(
          root() + '/' + tenant.id + '/identity-files',
          { documentId: row.currentIdentityId, fileId: uploaded.data.id },
          row.version,
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await request('/accounts/' + account + '/files/' + uploaded.data.id + '/download', {
          token: owner.token,
        })
      ).status,
      409,
    );
  }
  scan = 'clean';
});
test('AUTH-004 TEN-001 TEN-012 LP-18: scoped staff contact access never implies sensitive evidence or verification', async () => {
  const invited = await cmd('/accounts/' + account + '/invitations', {
    email: base.users.staff.email,
    displayName: 'Synthetic tenant reader',
    role: 'assistant',
    grants: [{ permission: 'tenants.read', resourceId: tenant.id }],
  });
  assert.equal(invited.status, 201);
  staffIdentity = await login(base.users.staff.email, base.users.staff.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: staffIdentity.accessToken,
        body: { token: await tokenFor(invited.data.id) },
      })
    ).status,
    200,
  );
  staff = await scope(staffIdentity, account);
  const list = await request(root(), { token: staff.token });
  assert.equal(list.status, 200);
  assert.deepEqual(
    list.data.items.map((t) => t.id),
    [tenant.id],
  );
  assert.equal(
    (
      await request(root() + '/' + tenant.id + '/identity/' + doc + '/reveal', {
        token: staff.token,
        body: {},
      })
    ).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy.id, { token: staff.token })).status,
    403,
  );
  assert.equal((await verify(tenant.id, 'verified', staff.token)).status, 403);
  const members = (await request('/accounts/' + account + '/members', { token: owner.token })).data;
  staffMember = members.find((m) => m.email === base.users.staff.email);
});
test('AUTH-004 TEN-013 TEN-012 LP-19: verifier-only grant can attest current revision without reading identifiers', async () => {
  const r = await cmd(
    '/accounts/' + account + '/members/' + staffMember.id + '/access',
    {
      role: 'assistant',
      ownershipPartyId: null,
      grants: [{ permission: 'tenants.verify', resourceId: tenant.id }],
    },
    staffMember.version,
  );
  assert.equal(r.status, 200);
  assert.equal((await request(root(), { token: staff.token })).status, 401);
  staff = await scope(staffIdentity, account);
  assert.equal((await verify(tenant.id, 'verified', staff.token)).status, 201);
  const h = await request(root() + '/' + tenant.id + '/identity-history', { token: staff.token });
  assert.equal(h.status, 200);
  assert(h.data.verifications.every((v) => !('notes' in v)));
  assert.equal(
    (
      await request(root() + '/' + tenant.id + '/identity/' + doc + '/reveal', {
        token: staff.token,
        body: {},
      })
    ).status,
    403,
  );
  const row = await detail();
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id + '/identity-exceptions',
        { reason: 'Denied staff exception', expiresAt: null, confirmed: true },
        row.version,
        staff.token,
      )
    ).status,
    403,
  );
  let current = (
    await request('/accounts/' + account + '/members', { token: owner.token })
  ).data.find((m) => m.id === staffMember.id);
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/members/' + current.id + '/access',
        {
          role: 'assistant',
          ownershipPartyId: null,
          grants: [{ permission: 'tenants.identity', resourceId: tenant.id }],
        },
        current.version,
      )
    ).status,
    200,
  );
  staff = await scope(staffIdentity, account);
  assert.equal(
    (
      await request(root() + '/' + tenant.id + '/identity/' + doc + '/reveal', {
        token: staff.token,
        body: {},
      })
    ).status,
    200,
  );
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy.id, { token: staff.token })).status,
    200,
  );
  const before = await detail();
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id + '/identity',
        {
          documentType: 'passport',
          issuingCountry: 'UG',
          identifier: identifier + 'STAFF',
          reason: 'Synthetic delegated identity revision',
        },
        before.version,
        staff.token,
      )
    ).status,
    201,
  );
  assert.equal((await verify()).status, 201);
  current = (await request('/accounts/' + account + '/members', { token: owner.token })).data.find(
    (m) => m.id === staffMember.id,
  );
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/members/' + current.id + '/access',
        {
          role: 'assistant',
          ownershipPartyId: null,
          grants: [{ permission: 'tenants.verify', resourceId: tenant.id }],
        },
        current.version,
      )
    ).status,
    200,
  );
  staff = await scope(staffIdentity, account);
});
test('TEN-012 OWN-008 LP-18: co-owner role cannot acquire tenant/identity access even with a bad internal grant fixture', async () => {
  const cp = (
    await cmd('/accounts/' + account + '/ownership-parties', {
      partyType: 'person',
      legalName: 'Synthetic negative-test coowner',
    })
  ).data;
  const m = (
    await admin.query(
      "INSERT INTO memberships(account_id,user_id,role_code,state,ownership_party_id) VALUES($1,$2,'coowner','active',$3) RETURNING id",
      [account, base.users.unlinked.id, cp.id],
    )
  ).rows[0];
  await admin.query(
    "INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,'tenants.identity',$3)",
    [account, m.id, tenant.id],
  );
  coowner = await scope(
    await login(base.users.unlinked.email, base.users.unlinked.password),
    account,
  );
  assert.equal((await request(root(), { token: coowner.token })).status, 403);
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy.id, { token: coowner.token })).status,
    403,
  );
});
test('AUTH-006 TEN-010 LP-19: new tenant invitation binds intended profile without creating staff membership', async () => {
  const row = await detail();
  invitationMade = await cmd(
    root() + '/' + tenant.id + '/portal-invitations',
    { email: row.email },
    row.version,
  );
  assert.equal(invitationMade.status, 201, JSON.stringify(invitationMade));
  const raw = await tokenFor(invitationMade.data.id);
  assert(!JSON.stringify(invitationMade).includes(raw));
  const inspected = await request('/invitations/inspect', { body: { token: raw } });
  assert.equal(inspected.status, 200);
  assert.equal(inspected.data.role, 'tenant');
  assert.equal(inspected.data.requiresSignIn, false);
  assert.equal(
    (await request('/auth/login', { body: { email: row.email, password: tenantPassword } })).status,
    401,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: raw, password: tenantPassword } }))
      .status,
    200,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: raw, password: tenantPassword } }))
      .status,
    422,
  );
  portalIdentity = await login(row.email, tenantPassword);
  portal = await scope(portalIdentity, account, 'tenant', tenant.id);
  const uid = (await request('/auth/me', { token: portal.token })).data.user.id;
  assert.equal(
    (
      await admin.query('SELECT count(*) FROM memberships WHERE account_id=$1 AND user_id=$2', [
        account,
        uid,
      ])
    ).rows[0].count,
    '0',
  );
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase4/fixtures.json', 'utf8'));
  fixture.tenant = {
    email: row.email,
    password: tenantPassword,
    tenantId: tenant.id,
    contextId: portal.context.contextId,
  };
  fs.writeFileSync('../../.cache/phase4/fixtures.json', JSON.stringify(fixture));
});
test('TEN-010 TEN-012 AUTH-007 LP-20: portal sees only its profile and cannot browse private identity or other tenants', async () => {
  const own = await request('/accounts/' + account + '/tenant-portal', { token: portal.token });
  assert.equal(own.status, 200);
  assert.equal(own.data.id, tenant.id);
  assert(!('currentIdentityId' in own.data));
  assert(!('identifier' in own.data));
  assert.equal((await request(root(), { token: portal.token })).status, 403);
  assert.equal((await request(root() + '/' + second.id, { token: portal.token })).status, 403);
  assert.equal(
    (await request('/accounts/' + account + '/files/' + copy.id, { token: portal.token })).status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + account + '/tenant-portal', { token: owner.token })).status,
    403,
  );
});
test('TEN-002 TEN-003 TEN-010 LP-20: self edits are versioned contact/preferences only and do not move login identity', async () => {
  let row = (await request('/accounts/' + account + '/tenant-portal', { token: portal.token }))
    .data;
  const contact = {
    phone: '+999000000002',
    email: 'updated-contact-' + run + '@example.test',
    preferredChannel: 'sms',
    language: 'sw',
  };
  for (const extra of [
    { fullName: 'Denied' },
    { state: 'active' },
    { identity: 'Denied' },
    { income: '1' },
    { balance: '0' },
  ])
    assert.equal(
      (
        await cmd(
          '/accounts/' + account + '/tenant-portal',
          { ...contact, ...extra },
          row.version,
          portal.token,
        )
      ).status,
      400,
    );
  assert.equal(
    (await cmd('/accounts/' + account + '/tenant-portal', contact, row.version + 1, portal.token))
      .status,
    412,
  );
  assert.equal(
    (await cmd('/accounts/' + account + '/tenant-portal', contact, row.version, portal.token))
      .status,
    200,
  );
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase4/fixtures.json', 'utf8'));
  await login(fixture.tenant.email, tenantPassword);
  assert.equal((await detail()).email, contact.email);
});
test('AUTH-006 TEN-010 LP-19: existing identity must consent and invitation cannot reset its password', async () => {
  const t = await make(payload(base.users.landlord1.email, 'Synthetic existing-identity tenant'));
  const inv = await cmd(
    root() + '/' + t.id + '/portal-invitations',
    { email: base.users.landlord1.email },
    t.version,
  );
  assert.equal(inv.status, 201);
  const raw = await tokenFor(inv.data.id);
  assert.equal(
    (await request('/invitations/accept', { token: owner.token, body: { token: raw } })).status,
    401,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: raw, password: tenantPassword } }))
      .status,
    401,
  );
  const identity = await login(base.users.landlord1.email, base.users.landlord1.password);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: identity.accessToken,
        body: { token: raw, password: tenantPassword },
      })
    ).status,
    400,
  );
  assert.equal(
    (await request('/invitations/accept', { token: identity.accessToken, body: { token: raw } }))
      .status,
    200,
  );
  await login(base.users.landlord1.email, base.users.landlord1.password);
});
test('AUTH-006 TEN-012 LP-19: reissue/contact changes/expiry invalidate old pending tenant invitations', async () => {
  const t = await make(payload('pending-' + run + '@example.test'));
  let row = await detail(t.id),
    i1 = await cmd(root() + '/' + t.id + '/portal-invitations', { email: row.email }, row.version),
    raw1 = await tokenFor(i1.data.id);
  row = await detail(t.id);
  const i2 = await cmd(
    root() + '/' + t.id + '/portal-invitations',
    { email: row.email },
    row.version,
  );
  assert.equal(i2.status, 201);
  assert.equal((await request('/invitations/inspect', { body: { token: raw1 } })).status, 422);
  const raw2 = await tokenFor(i2.data.id);
  row = await detail(t.id);
  assert.equal(
    (
      await cmd(
        root() + '/' + t.id,
        { ...payload('changed-' + run + '@example.test'), fullName: row.fullName },
        row.version,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: raw2, password: tenantPassword } }))
      .status,
    422,
  );
  row = await detail(t.id);
  const i3 = await cmd(
      root() + '/' + t.id + '/portal-invitations',
      { email: row.email },
      row.version,
    ),
    raw3 = await tokenFor(i3.data.id);
  await admin.query(
    "UPDATE tenant_portal_invitations SET expires_at=now()-interval '1 second' WHERE account_id=$1 AND id=$2",
    [account, i3.data.id],
  );
  assert.equal((await request('/invitations/inspect', { body: { token: raw3 } })).status, 422);
});
test('TEN-012 ACC-005 TEN-013 LP-18 LP-19: forced RLS, typed references and verifier/exception authority hold independently', async () => {
  const runtime = new Pool({ connectionString: c.DATABASE_URL });
  try {
    assert.equal((await runtime.query('SELECT id FROM tenants')).rowCount, 0);
    await assert.rejects(runtime.query('SET ROLE rental_migrator'), (e) => e.code === '42501');
    await assert.rejects(
      admin.query('UPDATE tenants SET current_identity_id=$3 WHERE account_id=$1 AND id=$2', [
        account,
        second.id,
        doc,
      ]),
      (e) => e.code === '23503',
    );
    await assert.rejects(
      admin.query(
        "INSERT INTO identity_verifications(account_id,tenant_id,identity_document_id,result,verified_by,key_version) VALUES($1,$2,$3,'verified',$4,1)",
        [account, tenant.id, (await detail()).currentIdentityId, base.users.landlord2.id],
      ),
      (e) => e.code === '23514',
    );
    await assert.rejects(
      admin.query(
        "INSERT INTO identity_exceptions(account_id,tenant_id,reason_ciphertext,authorized_by,key_version) VALUES($1,$2,'synthetic-not-an-actual-encrypted-reason',$3,1)",
        [account, second.id, base.users.staff.id],
      ),
      (e) => e.code === '23514',
    );
  } finally {
    await runtime.end();
  }
});
test('TEN-001 TEN-012 LP-18: pagination searches contacts, never identifiers, and scopes before the page boundary', async () => {
  const ids = Array.from({ length: 105 }, () => crypto.randomUUID());
  await admin.query(
    "INSERT INTO protected_resources(id,account_id,parent_kind,display_name,access_class) SELECT x,$1,'tenant','Synthetic page tenant','staff' FROM unnest($2::uuid[]) x",
    [account, ids],
  );
  await admin.query(
    "INSERT INTO tenants(id,resource_id,account_id,full_name,phone,preferred_channel,language) SELECT x,x,$1,'Synthetic pagination tenant','+999000000003','sms','en' FROM unnest($2::uuid[]) x",
    [account, ids],
  );
  try {
    const seen = [];
    let cursor;
    do {
      const r = await request(root() + '?search=pagination' + (cursor ? '&after=' + cursor : ''), {
        token: owner.token,
      });
      assert.equal(r.status, 200);
      seen.push(...r.data.items.map((t) => t.id));
      cursor = r.data.nextAfter;
    } while (cursor);
    assert.equal(new Set(seen).size, 105);
    assert.equal(
      (await request(root() + '?search=' + encodeURIComponent(identifier), { token: owner.token }))
        .data.items.length,
      0,
    );
  } finally {
    await admin.query('DELETE FROM tenants WHERE account_id=$1 AND id=ANY($2::uuid[])', [
      account,
      ids,
    ]);
    await admin.query(
      'DELETE FROM protected_resources WHERE account_id=$1 AND id=ANY($2::uuid[])',
      [account, ids],
    );
  }
});
test('AUD-001 AUD-004 TEN-004 LP-18 LP-19: audit and idempotency artifacts never contain raw identity identifiers or private notes', async () => {
  const plain = identifier.toUpperCase().replace(/[\s-]/g, '');
  const audits = (
    await admin.query(
      'SELECT action_code,actor_user_id,request_id,safe_change FROM audit_events WHERE account_id=$1',
      [account],
    )
  ).rows;
  assert(audits.length > 10);
  assert(audits.every((a) => a.actor_user_id && a.request_id));
  assert(!JSON.stringify(audits).includes(plain));
  assert(!JSON.stringify(audits).includes(identifier));
  const commands = (
    await admin.query('SELECT protected_result FROM idempotency_requests WHERE account_id=$1', [
      account,
    ])
  ).rows;
  assert(!JSON.stringify(commands).includes(plain));
  assert(!JSON.stringify(commands).includes(identifier));
  const encrypted = (
    await admin.query(
      'SELECT identifier_ciphertext,id FROM tenant_identity_documents WHERE account_id=$1 AND tenant_id=$2',
      [account, tenant.id],
    )
  ).rows[0];
  assert.throws(() =>
    identityOpen(
      encrypted.identifier_ciphertext,
      c,
      'identifier:' + base.accounts[1] + ':' + tenant.id + ':' + encrypted.id,
    ),
  );
});
test('AUTH-006 TEN-011 TEN-012 LP-19 LP-20: one-account revocation leaves another explicit tenant context intact', async () => {
  const fixture = JSON.parse(fs.readFileSync('../../.cache/phase4/fixtures.json', 'utf8'));
  const b = await cmd(
    '/accounts/' + base.accounts[1] + '/tenants',
    payload(fixture.tenant.email, 'Synthetic second-account portal tenant'),
    undefined,
    other.token,
  );
  assert.equal(b.status, 201);
  const inv = await cmd(
    '/accounts/' + base.accounts[1] + '/tenants/' + b.data.id + '/portal-invitations',
    { email: fixture.tenant.email },
    b.data.version,
    other.token,
  );
  assert.equal(inv.status, 201);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: portalIdentity.accessToken,
        body: { token: await tokenFor(inv.data.id) },
      })
    ).status,
    200,
  );
  const bScope = await scope(portalIdentity, base.accounts[1], 'tenant', b.data.id);
  let row = await detail();
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id + '/portal-access/revoke',
        { reason: 'Synthetic one-account revoke', confirmed: true },
        row.version,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request('/accounts/' + account + '/tenant-portal', { token: portal.token })).status,
    401,
  );
  assert.equal(
    (await request('/accounts/' + base.accounts[1] + '/tenant-portal', { token: bScope.token }))
      .status,
    200,
  );
  // Keep a fresh active primary tenant for browser review without replacing the global login identity.
  row = await detail();
  const email = fixture.tenant.email;
  assert.equal(
    (
      await cmd(
        root() + '/' + tenant.id,
        { ...payload(email), fullName: row.fullName },
        row.version,
      )
    ).status,
    200,
  );
  row = await detail();
  const invitation = await cmd(
    root() + '/' + tenant.id + '/portal-invitations',
    { email },
    row.version,
  );
  assert.equal(invitation.status, 201);
  assert.equal(
    (
      await request('/invitations/accept', {
        token: portalIdentity.accessToken,
        body: { token: await tokenFor(invitation.data.id) },
      })
    ).status,
    200,
  );
  portal = await scope(portalIdentity, account, 'tenant', tenant.id);
  fixture.tenant.contextId = portal.context.contextId;
  fixture.tenantId = tenant.id;
  fixture.otherTenantId = second.id;
  fs.writeFileSync('../../.cache/phase4/fixtures.json', JSON.stringify(fixture));
});
test('TEN-008 TEN-011 TEN-012 LP-18 LP-19: archival keeps identity/history and invalidates pending or active portal access', async () => {
  const t = await make(payload('archive-' + run + '@example.test'));
  const inv = await cmd(root() + '/' + t.id + '/portal-invitations', { email: t.email }, t.version);
  assert.equal(inv.status, 201);
  const raw = await tokenFor(inv.data.id);
  const row = await detail(t.id);
  assert.equal(
    (
      await cmd(
        root() + '/' + t.id + '/archive',
        { reason: 'Synthetic archive', confirmed: true },
        row.version,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: raw, password: tenantPassword } }))
      .status,
    422,
  );
  assert((await detail(t.id)).archivedAt);
  assert.equal((await cmd(root() + '/' + t.id, payload(), row.version + 1)).status, 409);
  const list = await request(root() + '?includeArchived=true', { token: owner.token });
  assert(list.data.items.some((x) => x.id === t.id));
});

test('TEN-010 AUTH-007 LP-20: explicit self-profile target rejects a stale or foreign context target', async () => {
  const own = (await request('/accounts/' + account + '/tenant-portal', { token: portal.token }))
    .data;
  const contact = {
    phone: own.phone,
    email: own.email,
    preferredChannel: own.preferredChannel,
    language: own.language,
  };
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/tenant-portal/' + second.id,
        contact,
        own.version,
        portal.token,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await cmd(
        '/accounts/' + account + '/tenant-portal/' + own.id,
        contact,
        own.version,
        portal.token,
      )
    ).status,
    200,
  );
});
test('TEN-001 PROP-009 ACC-002 LP-18: reservation tenant binding uses real same-account profiles and is immutable', async () => {
  const assets = '/accounts/' + account + '/properties';
  const property = (
    await cmd(assets, {
      name: 'Synthetic tenant reservation property ' + run,
      propertyType: 'other',
      addressLine1: 'Synthetic Road',
      city: 'Kampala',
      district: '',
      countryCode: 'UG',
      currency: 'UGX',
      timezone: 'Africa/Nairobi',
    })
  ).data;
  assert(property.id);
  const landlordParty = (await request('/accounts/' + account + '/profile', { token: owner.token }))
    .data.landlordPartyId;
  const today = new Date().toISOString().slice(0, 10);
  const draft = await cmd(assets + '/' + property.id + '/ownership', {
    effectiveFrom: today,
    effectiveTo: null,
    shares: [{ partyId: landlordParty, percentage: '100' }],
  });
  assert.equal(draft.status, 201);
  assert.equal(
    (
      await cmd(
        assets + '/' + property.id + '/ownership/' + draft.data.id + '/activate',
        {},
        draft.data.version,
      )
    ).status,
    200,
  );
  const current = (await request(assets + '/' + property.id, { token: owner.token })).data;
  assert.equal(
    (await cmd(assets + '/' + property.id + '/activate', {}, current.version)).status,
    200,
  );
  const u = await cmd(assets + '/' + property.id + '/units', {
    name: 'Synthetic reserved unit',
    baseRent: '0',
    defaultDeposit: '0',
  });
  assert.equal(u.status, 201);
  const end = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const r = await cmd(assets + '/' + property.id + '/units/' + u.data.id + '/reservations', {
    startOn: today,
    endExclusive: end,
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    reason: 'Synthetic tenant binding',
    tenantId: tenant.id,
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(
    (await admin.query('SELECT tenant_id FROM unit_reservations WHERE id=$1', [r.data.id])).rows[0]
      .tenant_id,
    tenant.id,
  );
  await assert.rejects(
    admin.query('UPDATE unit_reservations SET tenant_id=$2 WHERE id=$1', [r.data.id, second.id]),
    (e) => e.code === '23514',
  );
});

test('TEN-013 AUTH-008 LP-19: CR-004 tenant activation after lock wait does not depend on historical exceptions', async () => {
  const t = await make(payload('contention-' + run + '@example.test'));
  const exception = await cmd(
    root() + '/' + t.id + '/identity-exceptions',
    {
      reason: 'Synthetic contention expiry',
      expiresAt: new Date(Date.now() + 1500).toISOString(),
      confirmed: true,
    },
    t.version,
  );
  assert.equal(exception.status, 201);
  const row = await detail(t.id),
    held = await admin.connect();
  let action;
  try {
    await held.query('BEGIN');
    await held.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE', [account]);
    action = cmd(
      root() + '/' + t.id + '/state',
      { state: 'active', reason: 'Synthetic delayed activation', confirmed: true },
      row.version,
    );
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
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert(waiting, 'Activation must reach the blocked account lock before expiry');
    await new Promise((resolve) => setTimeout(resolve, 1700));
    await held.query('COMMIT');
    assert.equal((await action).status, 200);
  } finally {
    await held.query('ROLLBACK');
    held.release();
    if (action) await action;
  }
  assert.equal((await detail(t.id)).state, 'active');
});

test('CR-004 TEN-001 TEN-004 TEN-012 AUD-004 LP-18 LP-19: inline TIN/NIN are encrypted, versioned, private and safe to replay', async () => {
  const nin = 'SYNTHETIC-NIN-' + run, tin = 'SYNTHETIC-TIN-' + run;
  const body = {...payload('inline-' + run + '@example.test'), nin, tin};
  const key = crypto.randomUUID();
  const first = await cmd(root(), body, undefined, owner.token, key);
  assert.equal(first.status, 201, JSON.stringify(first));
  const t = first.data;
  const reveal = (token = owner.token) => request(root() + '/' + t.id + '/identifiers/reveal', { token, body: {} });
  assert.deepEqual((await reveal()).data, {nin,tin});
  assert.equal((await cmd(root(), body, undefined, owner.token, key)).data.id,t.id);
  assert.equal((await cmd(root(), {...body, tin: tin + 'NEW'}, undefined, owner.token, key)).status,409);
  assert(!JSON.stringify(t).includes(nin));
  assert(!JSON.stringify(await detail(t.id)).includes(tin));
  assert.equal((await reveal(staff.token)).status,403);
  assert.equal((await reveal(other.token)).status,404);
  const row = (await admin.query('SELECT * FROM tenant_identifier_revisions WHERE account_id=$1 AND tenant_id=$2',[account,t.id])).rows;
  assert.equal(row.length,1);
  assert(!row[0].nin_ciphertext.includes(nin));
  assert(!row[0].tin_ciphertext.includes(tin));
  const output = await admin.query('SELECT safe_change FROM audit_events WHERE account_id=$1 UNION ALL SELECT protected_result FROM idempotency_requests WHERE account_id=$1',[account]);
  assert(!JSON.stringify(output.rows).includes(nin));assert(!JSON.stringify(output.rows).includes(tin));
  const updated = await cmd(root() + '/' + t.id, {...payload(body.email), tin: tin + '2'},t.version);
  assert.equal(updated.status,200,JSON.stringify(updated));
  assert.deepEqual((await reveal()).data,{nin,tin:tin+'2'});
  assert.equal((await cmd(root() + '/' + t.id,body,t.version)).status,412);
  const contactsOnly = await cmd(root() + '/' + t.id,payload(body.email),updated.data.version);
  assert.equal(contactsOnly.status,200);
  assert.deepEqual((await reveal()).data,{nin,tin:tin+'2'});
  await assert.rejects(admin.query("UPDATE tenant_identifier_revisions SET tin_ciphertext='tampered' WHERE tenant_id=$1",[t.id]),e=>e.code==='42501');
  const client = await admin.connect();
  try {await client.query('BEGIN');await client.query('SET LOCAL ROLE rental_api');await client.query("SELECT set_config('app.account_id',$1,true)",[other.context.accountId]);
    assert.equal((await client.query('SELECT * FROM tenant_identifier_revisions WHERE tenant_id=$1',[t.id])).rowCount,0);
  } finally {await client.query('ROLLBACK');client.release();}
});
test('CR-004 TEN-001 TEN-004 TEN-012 LP-18: optional identifiers do not block onboarding and legacy NIN remains readable', async () => {
  const t = await make(payload('optional-' + run + '@example.test'));
  assert.equal((await detail(t.id)).activationReady,true);
  assert.deepEqual((await request(root()+'/'+t.id+'/identifiers/reveal',{token:owner.token,body:{}})).data,{nin:'',tin:''});
  const legacy = 'SYNTHETIC-LEGACY-' + run;
  assert.equal((await record(t.id,legacy)).status,201);
  assert.deepEqual((await request(root()+'/'+t.id+'/identifiers/reveal',{token:owner.token,body:{}})).data,{nin:legacy.replace(/[^A-Za-z0-9]/g,'').toUpperCase(),tin:''});
  assert.equal((await cmd(root(),{...payload(),nin:'<invalid>'})).status,400);
  assert.equal((await cmd(root(),{...payload(),tin:'x'.repeat(101)})).status,400);
});
