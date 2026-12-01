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
const fixtures = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(fixtures.label, 'SYNTHETIC_PHASE_1_ONLY');
const dbUrl = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(dbUrl.hostname, '127.0.0.1');
assert.equal(dbUrl.port, '55437');
assert.equal(dbUrl.pathname, '/rental_dev');
const run = crypto.randomUUID(),
  password = crypto.randomBytes(24).toString('base64url'),
  spool = path.resolve('../../.cache/phase2/tests', run),
  sessions = {};
let testLock;
let c, app, s, admin, base, created, owner, staff, member, party, property, coowner, coMember;
before(async () => {
  c = config({
    ...process.env,
    NODE_ENV: 'test',
    INVITATION_SPOOL_DIR: spool,
    INVITATION_TRANSPORT: 'dev-spool',
  });
  admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  testLock = await admin.connect();
  await testLock.query('SELECT pg_advisory_lock(674012349)');
  for (const kind of ['login', 'recovery', 'invite-inspect', 'invite-accept'])
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
    ]);
  for (const u of Object.values(fixtures.users))
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash('login:' + u.email, c),
    ]);
  const made = await createApplication(c, {
    queue: {
      async ready() {
        return false;
      },
      async enqueue() {
        throw new Error('No live provider required in Phase 2 software tests.');
      },
      async close() {},
    },
  });
  app = made.app;
  s = made.services;
  await app.listen(0, '127.0.0.1');
  base = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';
  for (const name of ['operator', 'landlord1', 'landlord2', 'staff', 'tenant1', 'unlinked'])
    sessions[name] = await login(fixtures.users[name].email, fixtures.users[name].password);
});
after(async () => {
  await app?.close();
  await s?.accounts.close();
  await s?.db.close();
  if (testLock) {
    await testLock.query('SELECT pg_advisory_unlock(674012349)');
    testLock.release();
  }
  await admin?.end();
});
async function request(
  route,
  { token, body, method = body === undefined ? 'GET' : 'POST', headers = {} } = {},
) {
  const response = await fetch(base + route, {
    method,
    headers: {
      Origin: c.WEB_ORIGIN,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const envelope = await response.json();
  return { status: response.status, data: envelope.data, error: envelope.error };
}
async function login(email, pass) {
  const r = await request('/auth/login', { body: { email, password: pass } });
  assert.equal(r.status, 200, 'Synthetic sign-in failed');
  return { token: r.data.accessToken, contexts: r.data.contexts, email };
}
async function scope(session, account) {
  const context = session.contexts.find((x) => x.accountId === account);
  assert(context, 'Expected account context');
  const r = await request('/auth/active-account', {
    token: session.token,
    body: {
      accountId: context.accountId,
      contextId: context.contextId,
      contextType: context.contextType,
    },
  });
  assert.equal(r.status, 200);
  return { ...session, baseToken: session.token, token: r.data.accessToken, accountId: account };
}
async function fresh(session, account) {
  const me = await request('/auth/me', { token: session.baseToken ?? session.token });
  assert.equal(me.status, 200);
  return scope(
    { ...session, token: session.baseToken ?? session.token, contexts: me.data.contexts },
    account,
  );
}
function payload(email = 'principal-' + run + '@example.test') {
  return {
    name: 'Synthetic Phase 2 ' + run,
    principalEmail: email,
    principalName: 'Synthetic Principal',
    landlordLegalName: 'Synthetic Principal Legal',
    partyType: 'person',
    defaultCurrency: 'UGX',
    timezone: 'Africa/Nairobi',
    locale: 'en-UG',
  };
}
async function provision(input = payload()) {
  const r = await request('/platform/accounts', {
    token: sessions.operator.token,
    body: input,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });
  assert.equal(r.status, 201, 'Provisioning failed');
  return r.data;
}
async function invitation(id) {
  for (let attempt = 0; attempt < 50; attempt++) {
    await s.accounts.deliverInvitations();
    for (const folder of [spool, path.resolve('../../.cache/phase2/invitations')]) {
      if (!fs.existsSync(folder)) continue;
      for (const name of fs.readdirSync(folder)) {
        let item;
        try {
          item = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
        } catch {
          continue;
        }
        if (item.invitationId === id) {
          assert.equal(item.kind, 'LOCAL_DEVELOPMENT_INVITATION_NOT_SENT');
          return { token: new URLSearchParams(new URL(item.url).hash.slice(1)).get('token'), item };
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Expected invitation in local development inbox.');
}
const key = () => ({ 'Idempotency-Key': crypto.randomUUID() });
const versioned = (n) => ({ ...key(), 'If-Match': String(n) });
const at = (path) => '/accounts/' + created.id + path;

test('ACC-010 AUTH-004 LP-13: only an explicit operator can provision; no public signup', async () => {
  for (const who of ['landlord1', 'staff', 'tenant1'])
    assert.equal(
      (
        await request('/platform/accounts', {
          token: sessions[who].token,
          body: payload(),
          headers: key(),
        })
      ).status,
      403,
    );
  assert.equal(
    (await request('/platform/accounts', { body: payload(), headers: key() })).status,
    401,
  );
  assert.equal((await request('/auth/signup', { body: {} })).status, 404);
  assert.equal((await request('/accounts', { token: sessions.operator.token })).data.length, 0);
});
test('ACC-001 ACC-003 ACC-010 LP-13: parallel provisioning replays one draft, principal and invitation', async () => {
  const input = payload(),
    headers = key(),
    results = await Promise.all(
      Array.from({ length: 6 }, () =>
        request('/platform/accounts', { token: sessions.operator.token, body: input, headers }),
      ),
    );
  assert(results.every((r) => r.status === 201));
  assert.equal(new Set(results.map((r) => r.data.id)).size, 1);
  created = results[0].data;
  assert.equal(created.state, 'draft');
  assert.equal(new URL(created.invitation.setupUrl).pathname, '/invitation');
  assert(new URL(created.invitation.setupUrl).hash.startsWith('#token='));
  assert.equal(new Set(results.map((r) => r.data.invitation.setupUrl)).size, 1);
  assert.equal(
    (
      await request('/platform/accounts', {
        token: sessions.operator.token,
        body: { ...input, name: 'changed' },
        headers,
      })
    ).status,
    409,
  );
  assert.equal(
    Number(
      (
        await admin.query('SELECT count(*) FROM account_invitations WHERE account_id=$1', [
          created.id,
        ])
      ).rows[0].count,
    ),
    1,
  );
  assert.equal(
    (await request('/auth/login', { body: { email: input.principalEmail, password } })).status,
    401,
  );
});
test('AUTH-001 AUTH-005 ACC-010 LP-13: intended new principal accepts before an account becomes active', async () => {
  const i = await invitation(created.invitation.id),
    inspection = await request('/invitations/inspect', { body: { token: i.token } });
  assert.equal(inspection.status, 200);
  assert.equal(inspection.data.requiresSignIn, false);
  assert(!JSON.stringify(inspection.data).includes(payload().principalEmail));
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.landlord1.token,
        body: { token: i.token, password },
      })
    ).status,
    403,
  );
  const accepted = await request('/invitations/accept', { body: { token: i.token, password } });
  assert.equal(accepted.status, 200);
  assert.equal(
    (await request('/invitations/accept', { body: { token: i.token, password } })).status,
    422,
  );
  const logged = await login(payload().principalEmail, password);
  owner = await scope(logged, created.id);
  const profile = await request(at('/profile'), { token: owner.token });
  assert.equal(profile.data.state, 'active');
  assert(profile.data.landlordPartyId);
  const policies = (
    await admin.query('SELECT policy_key,value FROM account_policy_versions WHERE account_id=$1', [
      created.id,
    ])
  ).rows;
  assert.equal(policies.length, 2);
  assert(policies.some((p) => p.policy_key === 'R-04' && p.value.delegationEnabled === false));
  fs.mkdirSync('../../.cache/phase2', { recursive: true });
  fs.writeFileSync(
    '../../.cache/phase2/fixtures.json',
    JSON.stringify(
      {
        label: 'SYNTHETIC_PHASE_2_ONLY',
        accountId: created.id,
        email: payload().principalEmail,
        password,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
});
test('AUTH-005 ACC-010 LP-13: an existing principal must sign in; invitation cannot reset their password', async () => {
  const account = await provision(payload(fixtures.users.unlinked.email)),
    i = await invitation(account.invitation.id);
  assert.equal(
    (await request('/invitations/inspect', { body: { token: i.token } })).data.requiresSignIn,
    true,
  );
  assert.equal(
    (await request('/invitations/accept', { body: { token: i.token, password } })).status,
    401,
  );
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.landlord1.token,
        body: { token: i.token },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.unlinked.token,
        body: { token: i.token, password },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.unlinked.token,
        body: { token: i.token },
      })
    ).status,
    200,
  );
  await login(fixtures.users.unlinked.email, fixtures.users.unlinked.password);
});
test('ACC-010 LP-13: operator can reissue a draft principal invitation; old link and stale version fail', async () => {
  const account = await provision(payload('reissue-' + run + '@example.test')),
    old = await invitation(account.invitation.id);
  const r = await request('/platform/accounts/' + account.id + '/invitation', {
    token: sessions.operator.token,
    body: {},
    headers: versioned(account.version),
  });
  assert.equal(r.status, 201);
  assert.equal((await request('/invitations/inspect', { body: { token: old.token } })).status, 422);
  assert.equal(
    (
      await request('/platform/accounts/' + account.id + '/invitation', {
        token: sessions.operator.token,
        body: {},
        headers: versioned(account.version),
      })
    ).status,
    412,
  );
  assert.equal(
    (
      await request('/invitations/inspect', {
        body: { token: (await invitation(r.data.invitation.id)).token },
      })
    ).status,
    200,
  );
});
test('ACC-002 AUTH-008 LP-13: profile updates enforce role, account, strict fields and version checks', async () => {
  const original = owner.contexts.find((x) => x.accountId === created.id);
  const canonical = await request('/auth/active-account', {
    token: owner.baseToken,
    body: {
      accountId: original.accountId.toUpperCase(),
      contextId: original.contextId.toUpperCase(),
      contextType: original.contextType,
    },
  });
  assert.equal(canonical.status, 200);
  assert.equal(canonical.data.activeContext.accountId, created.id);
  assert.equal(canonical.data.activeContext.contextId, original.contextId);

  const input = {
      name: 'Synthetic updated account',
      defaultCurrency: 'UGX',
      timezone: 'Africa/Nairobi',
      locale: 'en-UG',
    },
    profile = (await request(at('/profile'), { token: owner.token })).data,
    headers = versioned(profile.version);
  assert.equal(
    (
      await request(at('/profile'), {
        token: owner.token,
        body: { ...input, principalUserId: fixtures.users.landlord2.id },
        headers,
      })
    ).status,
    400,
  );
  const one = await request(at('/profile'), { token: owner.token, body: input, headers });
  assert.equal(one.status, 200);
  assert.equal(
    (await request(at('/profile'), { token: owner.token, body: input, headers })).data.version,
    one.data.version,
  );
  assert.equal(
    (
      await request(at('/profile'), {
        token: owner.token,
        body: input,
        headers: versioned(profile.version),
      })
    ).status,
    412,
  );
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[0] + '/profile', { token: owner.token }))
      .status,
    404,
  );
});
test('AUTH-003 ACC-004 LP-14: optional staff invitation is scoped, cannot self-accept or self-administer', async () => {
  const input = {
    email: fixtures.users.staff.email,
    displayName: 'Optional staff',
    role: 'assistant',
    grants: [{ permission: 'ownership.read', resourceId: null }],
  };
  const r = await request(at('/invitations'), { token: owner.token, body: input, headers: key() });
  assert.equal(r.status, 201);
  member = r.data;
  const i = await invitation(r.data.id);
  assert.equal(
    (await request('/invitations/accept', { token: owner.token, body: { token: i.token } })).status,
    401,
  );
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.staff.token,
        body: { token: i.token },
      })
    ).status,
    200,
  );
  staff = await fresh(sessions.staff, created.id);
  assert.equal((await request(at('/members'), { token: staff.token })).status, 403);
  assert.equal(
    (
      await request(at('/invitations'), {
        token: staff.token,
        body: { ...input, email: 'other-' + run + '@example.test' },
        headers: key(),
      })
    ).status,
    403,
  );
  assert.equal((await request(at('/ownership-parties'), { token: staff.token })).status, 200);
});
test('OWN-001 OWN-002 AUTH-004 LP-15: party profiles require explicit write permission', async () => {
  const input = {
    partyType: 'person',
    legalName: 'Synthetic co-owner',
    email: fixtures.users.unlinked.email,
    phone: '000-example',
    address: 'Synthetic address',
    operatingLandlord: false,
  };
  assert.equal(
    (await request(at('/ownership-parties'), { token: staff.token, body: input, headers: key() }))
      .status,
    403,
  );
  const createdParty = await request(at('/ownership-parties'), {
    token: owner.token,
    body: input,
    headers: key(),
  });
  assert.equal(createdParty.status, 201);
  party = createdParty.data;
  assert.equal(
    (
      await request('/auth/active-account', {
        token: sessions.unlinked.token,
        body: { accountId: created.id, contextId: crypto.randomUUID(), contextType: 'membership' },
      })
    ).status,
    404,
  );
});
test('AUTH-004 AUTH-008 ACC-004 LP-14: grant changes invalidate old tokens and retain exact safe grant history', async () => {
  const row = (await request(at('/members'), { token: owner.token })).data.find(
    (x) => x.id === member.membershipId,
  );
  const accessHeaders = versioned(row.version);
  const changed = await request(at('/members/' + row.id + '/access'), {
    token: owner.token,
    body: {
      role: 'accountant',
      grants: [{ permission: 'ownership.manage', resourceId: null }],
    },
    headers: accessHeaders,
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (
      await request(at('/members/' + row.id + '/access'), {
        token: owner.token,
        body: {
          role: 'accountant',
          ownershipPartyId: null,
          grants: [{ permission: 'ownership.manage', resourceId: null }],
        },
        headers: accessHeaders,
      })
    ).status,
    409,
  );
  assert.equal((await request(at('/ownership-parties'), { token: staff.token })).status, 401);
  staff = await fresh(sessions.staff, created.id);
  assert.equal(
    (
      await request(at('/ownership-parties'), {
        token: staff.token,
        body: {
          partyType: 'organization',
          legalName: 'Synthetic shared party',
          email: '',
          phone: '',
          address: '',
          operatingLandlord: false,
        },
        headers: key(),
      })
    ).status,
    201,
  );
  const audit = (
    await admin.query(
      "SELECT safe_change FROM audit_events WHERE account_id=$1 AND target_id=$2 AND action_code='membership.access_changed'",
      [created.id, row.id],
    )
  ).rows[0];
  assert.equal(audit.safe_change.previousGrants[0].permission, 'ownership.read');
  assert.equal(audit.safe_change.grants[0].permission, 'ownership.manage');
});
test('ACC-002 ACC-008 OWN-008 FILE-003 LP-14/15: co-owner access needs a same-account party and explicit property scope', async () => {
  property = crypto.randomUUID();
  await admin.query(
    "INSERT INTO protected_resources(account_id,id,parent_kind,display_name,access_class) VALUES($1,$2,'property','Synthetic property permission parent','staff')",
    [created.id, property],
  );
  const baseInput = {
    email: fixtures.users.unlinked.email,
    displayName: 'Explicit co-owner',
    role: 'coowner',
    ownershipPartyId: party.id,
    grants: [],
  };
  assert.equal(
    (await request(at('/invitations'), { token: owner.token, body: baseInput, headers: key() }))
      .status,
    400,
  );
  assert.equal(
    (
      await request(at('/invitations'), {
        token: owner.token,
        body: { ...baseInput, grants: [{ permission: 'files.read', resourceId: null }] },
        headers: key(),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(at('/invitations'), {
        token: owner.token,
        body: {
          ...baseInput,
          grants: [{ permission: 'files.read', resourceId: fixtures.resources[2] }],
        },
        headers: key(),
      })
    ).status,
    404,
  );
  const r = await request(at('/invitations'), {
    token: owner.token,
    body: { ...baseInput, grants: [{ permission: 'files.read', resourceId: property }] },
    headers: key(),
  });
  assert.equal(r.status, 201);
  coMember = r.data;
  assert.equal(
    (
      await request('/invitations/accept', {
        token: sessions.unlinked.token,
        body: { token: (await invitation(r.data.id)).token },
      })
    ).status,
    200,
  );
  coowner = await fresh(sessions.unlinked, created.id);
  const fileInput = {
    parentId: property,
    filename: 'coowner-scope.pdf',
    contentType: 'application/pdf',
    byteSize: 10,
    sha256: 'a'.repeat(64),
    sensitivity: 'standard',
  };
  const file = await request(at('/files/upload-intents'), {
    token: owner.token,
    body: fileInput,
    headers: key(),
  });
  assert.equal(file.status, 201);
  assert.equal((await request(at('/files/' + file.data.id), { token: coowner.token })).status, 200);
  assert.equal(
    (
      await request(at('/files/upload-intents'), {
        token: coowner.token,
        body: fileInput,
        headers: key(),
      })
    ).status,
    403,
  );
  const sensitive = await request(at('/files/upload-intents'), {
    token: owner.token,
    body: { ...fileInput, sensitivity: 'identity' },
    headers: key(),
  });
  assert.equal(sensitive.status, 201);
  assert.equal(
    (await request(at('/files/' + sensitive.data.id), { token: coowner.token })).status,
    403,
  );

  assert.equal((await request(at('/members'), { token: coowner.token })).status, 403);
  assert.equal((await request(at('/ownership-parties'), { token: coowner.token })).status, 403);
  assert.equal(
    (await request(at('/foundation/resources'), { token: coowner.token })).data.length,
    1,
  );
});
test('AUTH-003 ACC-004 ACC-009 LP-14: revocation is immediate and cannot remove the principal', async () => {
  const rows = (await request(at('/members'), { token: owner.token })).data,
    principal = rows.find((x) => x.role === 'landlord'),
    target = rows.find((x) => x.id === member.membershipId);
  assert.equal(
    (
      await request(at('/members/' + principal.id + '/revoke'), {
        token: owner.token,
        body: { reason: 'Synthetic test' },
        headers: versioned(principal.version),
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(at('/members/' + target.id + '/revoke'), {
        token: owner.token,
        body: { reason: 'End synthetic delegation' },
        headers: versioned(target.version),
      })
    ).status,
    200,
  );
  assert.equal((await request(at('/ownership-parties'), { token: staff.token })).status, 401);
  assert.equal((await request(at('/profile'), { token: owner.token })).data.state, 'active');
});
test('AUTH-003 LP-14: expired, revoked and reissued staff invitations fail closed', async () => {
  const input = {
      email: 'expired-' + run + '@example.test',
      displayName: 'Synthetic pending person',
      role: 'assistant',
      grants: [],
    },
    r = await request(at('/invitations'), { token: owner.token, body: input, headers: key() });
  assert.equal(r.status, 201);
  const old = await invitation(r.data.id);
  await admin.query(
    "UPDATE account_invitations SET expires_at=now()-interval '1 second' WHERE id=$1",
    [r.data.id],
  );
  assert.equal((await request('/invitations/inspect', { body: { token: old.token } })).status, 422);
  const resend = await request(at('/invitations/' + r.data.id + '/resend'), {
    token: owner.token,
    body: {},
    headers: versioned(1),
  });
  assert.equal(resend.status, 201);
  assert.equal(
    (await request('/invitations/accept', { body: { token: old.token, password } })).status,
    422,
  );
  const m = (await request(at('/members'), { token: owner.token })).data.find(
    (x) => x.id === r.data.membershipId,
  );
  assert.equal(
    (
      await request(at('/members/' + m.id + '/revoke'), {
        token: owner.token,
        body: { reason: 'Cancel synthetic invite' },
        headers: versioned(m.version),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request('/invitations/accept', {
        body: { token: (await invitation(resend.data.id)).token, password },
      })
    ).status,
    422,
  );
});
test('OWN-001 OWN-002 ACC-011 LP-15: party editing is versioned; operating landlord and linked parties cannot be archived', async () => {
  const rows = (await request(at('/ownership-parties'), { token: owner.token })).data,
    profile = (await request(at('/profile'), { token: owner.token })).data,
    principal = rows.find((x) => x.id === profile.landlordPartyId),
    other = rows.find((x) => x.id === party.id);
  const body = (row) => ({
    partyType: row.partyType,
    legalName: row.legalName,
    email: row.email ?? '',
    phone: row.phone ?? '',
    address: row.address ?? '',
    operatingLandlord: false,
    state: 'archived',
  });
  assert.equal(
    (
      await request(at('/ownership-parties/' + principal.id), {
        token: owner.token,
        body: body(principal),
        headers: versioned(principal.version),
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(at('/ownership-parties/' + other.id), {
        token: owner.token,
        body: body(other),
        headers: versioned(other.version),
      })
    ).status,
    409,
  );
  const co = (await request(at('/members'), { token: owner.token })).data.find(
    (x) => x.id === coMember.membershipId,
  );
  assert.equal(
    (
      await request(at('/members/' + co.id + '/revoke'), {
        token: owner.token,
        body: { reason: 'End co-owner access' },
        headers: versioned(co.version),
      })
    ).status,
    200,
  );
  const archived = await request(at('/ownership-parties/' + other.id), {
    token: owner.token,
    body: body(other),
    headers: versioned(other.version),
  });
  assert.equal(archived.status, 200);
  assert.equal(
    (
      await request(at('/ownership-parties/' + other.id), {
        token: owner.token,
        body: body(other),
        headers: versioned(other.version),
      })
    ).status,
    412,
  );
});
test('ACC-002 ACC-005 AUD-005 LP-13/15: account role RLS/FKs and runtime privilege boundaries are independent defenses', async () => {
  await assert.rejects(
    () =>
      admin.query(
        "INSERT INTO memberships(account_id,user_id,role_code,state) VALUES($1,$2,'landlord','active')",
        [created.id, fixtures.users.tenant1.id],
      ),
    (e) => e.code === '23514',
  );
  const partyRow = (
    await admin.query('SELECT id FROM ownership_parties WHERE account_id=$1 LIMIT 1', [created.id])
  ).rows[0];
  assert(partyRow);
  await assert.rejects(
    () => s.db.query("UPDATE memberships SET state='revoked' WHERE id=$1", [member.membershipId]),
    (e) => e.code === '42501',
  );
  await assert.rejects(
    () => s.db.query('SET ROLE rental_accounts'),
    (e) => e.code === '42501',
  );
  await assert.rejects(
    () =>
      s.accounts.database.tx(
        (tx) =>
          tx.query("UPDATE audit_events SET reason='tampered' WHERE account_id=$1", [created.id]),
        created.id,
      ),
    (e) => e.code === '42501',
  );
  assert.equal(
    Number(
      (await s.accounts.database.query('SELECT count(*) FROM ownership_parties')).rows[0].count,
    ),
    0,
  );
  await assert.rejects(
    () =>
      admin.query('UPDATE landlord_accounts SET landlord_party_id=$2 WHERE id=$1', [
        fixtures.accounts[1],
        partyRow.id,
      ]),
    (e) => e.code === '23503',
  );
});
test('AUTH-008 ACC-009 LP-13/14/15: local invitations have hashed tokens/encrypted delivery and immutable audit', async () => {
  const row = (
      await admin.query('SELECT token_hash FROM account_invitations WHERE id=$1', [
        created.invitation.id,
      ])
    ).rows[0],
    i = await invitation(created.invitation.id);
  assert.notEqual(row.token_hash, i.token);
  const delivery = (
    await admin.query(
      'SELECT encrypted_payload FROM invitation_deliveries WHERE invitation_id=$1',
      [created.invitation.id],
    )
  ).rows[0];
  assert(!delivery.encrypted_payload.includes(i.token));
  assert.equal(
    (await request('/platform/accounts', { token: sessions.operator.token })).status,
    200,
  );
  assert.equal((await request('/accounts', { token: sessions.operator.token })).data.length, 0);
  const audit = (
    await admin.query(
      'SELECT action_code,actor_user_id,request_id,occurred_at,safe_change FROM audit_events WHERE account_id=$1',
      [created.id],
    )
  ).rows;
  assert(audit.length >= 10);
  assert(audit.every((x) => x.actor_user_id && x.request_id && x.occurred_at));
  assert(!JSON.stringify(audit).includes(password));
  assert(!JSON.stringify(audit).includes(i.token));
});

test('ACC-010 AUTH-004 AUTH-008 LP-13: principal setup links are operator-only, rotated and never persisted in plaintext', async () => {
  const made = await provision(payload('share-link-' + run + '@example.test'));
  const originalToken = new URLSearchParams(new URL(made.invitation.setupUrl).hash.slice(1)).get('token');
  for (const who of ['landlord1', 'staff', 'tenant1']) {
    const denied = await request('/platform/accounts/' + made.id + '/invitation', {
      token: sessions[who].token, body: {}, headers: versioned(made.version),
    });
    assert.equal(denied.status, 403);
    assert(!JSON.stringify(denied).includes(originalToken));
  }
  const headers = versioned(made.version);
  const resend = () => request('/platform/accounts/' + made.id + '/invitation', {
    token: sessions.operator.token, body: {}, headers,
  });
  const next = await resend();
  assert.equal(next.status, 201);
  assert.notEqual(next.data.invitation.setupUrl, made.invitation.setupUrl);
  assert.equal((await resend()).data.invitation.setupUrl, next.data.invitation.setupUrl);
  assert.equal((await request('/invitations/inspect', { body: { token: originalToken } })).status, 422);
  const token = new URLSearchParams(new URL(next.data.invitation.setupUrl).hash.slice(1)).get('token');
  assert.equal((await request('/invitations/inspect', { body: { token } })).status, 200);
  const list = await request('/platform/accounts', { token: sessions.operator.token });
  assert(!JSON.stringify(list.data).includes(token));
  const stored = (await admin.query('SELECT protected_result FROM provisioning_requests WHERE actor_user_id=$1', [fixtures.users.operator.id])).rows;
  assert(!JSON.stringify(stored).includes(token));
  assert(!JSON.stringify(stored).includes(originalToken));
  await admin.query("UPDATE account_invitations SET expires_at=now()-interval '1 second' WHERE id=$1", [next.data.invitation.id]);
  assert.equal((await request('/invitations/inspect', { body: { token } })).status, 422);
  assert.equal((await resend()).data.invitation.setupUrl, null);
});

test('ACC-010 AUD-003 LP-13: maximum-length client keys remain bounded and separated by global route', async () => {
  const input = payload('longkey-' + run + '@example.test'),
    headers = { 'Idempotency-Key': (run.replace(/-/g, '') + 'k'.repeat(128)).slice(0, 128) };
  const made = await request('/platform/accounts', {
    token: sessions.operator.token,
    body: input,
    headers,
  });
  assert.equal(made.status, 201);
  const resent = await request('/platform/accounts/' + made.data.id + '/invitation', {
    token: sessions.operator.token,
    body: {},
    headers: { ...headers, 'If-Match': String(made.data.version) },
  });
  assert.equal(resent.status, 201);
  assert.equal(
    (await request('/platform/accounts', { token: sessions.operator.token, body: input, headers }))
      .data.id,
    made.data.id,
  );
});

test('AUTH-006 AUTH-007 ACC-005 LP-13/14: tenant profile/capability reads work without administrative privileges', async () => {
  const tenant = await scope(sessions.tenant1, fixtures.accounts[0]);
  const profile = await request('/accounts/' + tenant.accountId + '/profile', {
    token: tenant.token,
  });
  assert.equal(profile.status, 200);
  const caps = await request('/accounts/' + tenant.accountId + '/capabilities', {
    token: tenant.token,
  });
  assert.equal(caps.status, 200);
  assert.equal(caps.data.manageMembers, false);
  assert.equal(caps.data.manageParties, false);
  assert.equal(caps.data.readParties, false);
  assert.equal(
    (await request('/accounts/' + tenant.accountId + '/members', { token: tenant.token })).status,
    403,
  );
});

test('ACC-001 ACC-002 OWN-001 LP-13/15: bounded UUID pages traverse all records without account leakage', async () => {
  const inserted = (
    await admin.query(
      "INSERT INTO ownership_parties(account_id,party_type,legal_name) SELECT $1,'person','Pagination fixture '||$2||' '||n FROM generate_series(1,105) n RETURNING id",
      [created.id, run],
    )
  ).rows.map((row) => row.id);
  try {
    const prefix = '/accounts/' + created.id + '/ownership-parties';
    const seen = [];
    let after;
    for (;;) {
      const response = await request(prefix + (after ? '?after=' + after : ''), {
        token: owner.token,
      });
      assert.equal(response.status, 200);
      assert(response.data.length <= 100);
      assert(response.data.every((row) => !after || row.id > after));
      seen.push(...response.data.map((row) => row.id));
      if (response.data.length < 100) break;
      after = response.data.at(-1).id;
    }
    assert.equal(new Set(seen).size, seen.length);
    for (const id of inserted) assert(seen.includes(id));
    assert(seen.length > 100);
    assert.equal((await request(prefix + '?after=invalid', { token: owner.token })).status, 400);
    assert.equal((await request(prefix + '?unexpected=value', { token: owner.token })).status, 400);
    assert.equal((await request(prefix, { token: sessions.landlord2.token })).status, 404);
    for (const [path, token] of [
      ['/platform/accounts', sessions.operator.token],
      ['/accounts/' + created.id + '/members', owner.token],
      ['/accounts/' + created.id + '/invitations', owner.token],
    ]) {
      const first = await request(path, { token });
      assert.equal(first.status, 200);
      const pivot = first.data[0].id;
      const next = await request(path + '?after=' + pivot, { token });
      assert.equal(next.status, 200);
      assert(next.data.every((row) => row.id > pivot));
      assert.equal((await request(path + '?after=invalid', { token })).status, 400);
    }
  } finally {
    await admin.query('DELETE FROM ownership_parties WHERE account_id=$1 AND id=ANY($2::uuid[])', [
      created.id,
      inserted,
    ]);
  }
});

test('SUP-001 AUTH-004 ACC-002 LP-11 LP-40: support messages require the current account principal and valid content', async () => {
  owner = await fresh(owner, created.id);
  const route = at('/support-messages');
  assert.equal((await request(route, { body: {message:'Synthetic support'}, headers:key() })).status,401);
  for (const who of ['staff','tenant1']) {
    const scoped = await scope(sessions[who],fixtures.accounts[0]);
    assert.equal((await request('/accounts/'+fixtures.accounts[0]+'/support-messages',{token:scoped.token,body:{message:'Denied synthetic request'},headers:key()})).status,403);
  }
  const other = await scope(sessions.landlord2,fixtures.accounts[1]);
  assert.equal((await request(route,{token:other.token,body:{message:'Foreign synthetic request'},headers:key()})).status,404);
  for(const body of [{message:'   '},{message:'x'.repeat(4001)},{message:'Valid',accountId:fixtures.accounts[1]}])
    assert.equal((await request(route,{token:owner.token,body,headers:key()})).status,400);
  assert.equal((await request(route,{token:owner.token,body:{message:'No replay key'}})).status,400);
});

test('SUP-001 SUP-002 AUD-004 LP-11 LP-13 LP-40: support sends once, persists and reaches the platform inbox without content in audit/replay', async () => {
  const message='SYNTHETIC SUPPORT ONLY '+run+'\nFeedback & <script>plain text</script>';
  const headers=key(), route=at('/support-messages');
  const results=await Promise.all(Array.from({length:5},()=>request(route,{token:owner.token,body:{message},headers})));
  assert(results.every(r=>r.status===201),JSON.stringify(results));
  assert.equal(new Set(results.map(r=>r.data.id)).size,1);
  const id=results[0].data.id;
  assert.equal((await admin.query('SELECT count(*) FROM support_messages WHERE account_id=$1 AND id=$2',[created.id,id])).rows[0].count,'1');
  const inbox=await request('/platform/support-messages',{token:sessions.operator.token});
  assert.equal(inbox.status,200,JSON.stringify(inbox));
  const row=inbox.data.items.find(m=>m.id===id);
  assert.equal(row.accountId,created.id);assert.equal(row.message,message);
  assert(row.accountName && row.senderName && row.senderEmail && row.createdAt);
  assert.equal((await request('/platform/support-messages',{token:owner.token})).status,403);
  assert.equal((await request('/platform/support-messages')).status,401);
  assert.equal((await request(route,{token:owner.token,body:{message:message+'changed'},headers})).status,409);
  const audit=(await admin.query("SELECT safe_change FROM audit_events WHERE account_id=$1 AND action_code='support.message_sent'",[created.id])).rows;
  assert.equal(audit.length,1);assert(!JSON.stringify(audit).includes(message));
  const replay=(await admin.query("SELECT protected_result FROM idempotency_requests WHERE account_id=$1 AND route_key='support.send'",[created.id])).rows;
  assert(!JSON.stringify(replay).includes(message));
  await assert.rejects(admin.query("UPDATE support_messages SET message='changed' WHERE id=$1",[id]),e=>e.code==='42501');
  const client=await admin.connect();
  try {await client.query('BEGIN');await client.query('SET LOCAL ROLE rental_accounts');await client.query("SELECT set_config('app.account_id',$1,true)",[fixtures.accounts[1]]);
    assert.equal((await client.query('SELECT * FROM support_messages WHERE id=$1',[id])).rowCount,0);
  } finally {await client.query('ROLLBACK');client.release();}
  const ctx=await s.auth.authenticate(owner.token);
  await assert.rejects(s.accounts.database.query('SELECT * FROM platform_support_inbox($1,$2,$3,NULL)',[ctx.userId,ctx.familyId,ctx.authVersion]),e=>e.code==='42501');
});

test('SUP-002 AUTH-007 LP-13 LP-40: admin inbox traverses bounded pages and rejects revoked sessions', async () => {
  const marker='SYNTHETIC SUPPORT PAGE '+run;
  const inserted=(await admin.query("INSERT INTO support_messages(account_id,sender_id,sender_name,sender_email,message) SELECT $1,$2,'Synthetic Sender','synthetic@example.test',$3||' '||n FROM generate_series(1,105) n RETURNING id",[created.id,(await s.auth.authenticate(owner.token)).userId,marker])).rows.map(r=>r.id);
  const seen=new Set();let after;
  do {const page=await request('/platform/support-messages'+(after?'?after='+after:''),{token:sessions.operator.token});assert.equal(page.status,200);assert(page.data.items.length<=100);
    for(const message of page.data.items){assert(!seen.has(message.id));seen.add(message.id)}after=page.data.nextAfter;
  } while(after);
  for(const id of inserted)assert(seen.has(id));
  assert.equal((await request('/platform/support-messages?after=invalid',{token:sessions.operator.token})).status,400);
  const temporary=await login(fixtures.users.operator.email,fixtures.users.operator.password), ctx=await s.auth.authenticate(temporary.token);
  await admin.query("UPDATE session_families SET revoked_at=now(),revoke_reason='Synthetic support session test' WHERE id=$1",[ctx.familyId]);
  assert.equal((await request('/platform/support-messages',{token:temporary.token})).status,401);
  await assert.rejects(s.accounts.database.query('SELECT * FROM platform_support_inbox($1,$2,$3,NULL)',[ctx.userId,ctx.familyId,ctx.authVersion]),e=>e.code==='42501');
});

test('SUP-003 AUTH-004 ACC-002 AUD-004 LP-11 LP-13 LP-40: admin reply is private, persistent, idempotent and readable by its landlord', async () => {
  const made=await request(at('/support-messages'),{token:owner.token,body:{message:'SYNTHETIC REPLY PARENT '+run},headers:key()});
  assert.equal(made.status,201);
  const id=made.data.id, path='/platform/support-messages/'+id+'/replies', own=at('/support-messages/'+id+'/replies');
  const message='SYNTHETIC ADMIN REPLY '+run+'\n<b>Plain text reply</b>', headers=key();
  assert.equal((await request(path,{body:{message},headers})).status,401);
  for(const token of [owner.token,sessions.staff.token,sessions.tenant1.token])
    assert.equal((await request(path,{token,body:{message},headers:key()})).status,403);
  for(const body of [{message:''},{message:'   '},{message:'x'.repeat(4001)},{message,accountId:created.id}])
    assert.equal((await request(path,{token:sessions.operator.token,body,headers:key()})).status,400);
  assert.equal((await request(path,{token:sessions.operator.token,body:{message}})).status,400);
  const results=await Promise.all(Array.from({length:5},()=>request(path,{token:sessions.operator.token,body:{message},headers})));
  assert(results.every(r=>r.status===201),JSON.stringify(results));
  assert.equal(new Set(results.map(r=>r.data.id)).size,1);
  assert.equal((await request('/platform/support-messages/'+id.toUpperCase()+'/replies',{token:sessions.operator.token,body:{message},headers})).data.id,results[0].data.id);
  assert.equal((await request(path,{token:sessions.operator.token,body:{message:message+'changed'},headers})).status,409);
  const landlord=await request(own,{token:owner.token}), platform=await request(path,{token:sessions.operator.token});
  assert.equal(landlord.status,200);assert.equal(platform.status,200);
  assert.deepEqual(landlord.data,platform.data);assert.equal(landlord.data.items.length,1);assert.equal(landlord.data.items[0].message,message);
  assert.equal(landlord.data.items[0].messageId,id);assert(landlord.data.items[0].responderName);
  const history=await request(at('/support-messages'),{token:owner.token});
  assert.equal(history.status,200);assert(history.data.items.some(m=>m.id===id));
  assert(history.data.items.every(m=>m.accountId===created.id));
  assert.equal((await request(path,{token:owner.token})).status,403);
  const other=await scope(sessions.landlord2,fixtures.accounts[1]);
  assert.equal((await request(own,{token:other.token})).status,404);
  assert.equal((await request('/accounts/'+fixtures.accounts[1]+'/support-messages/'+id+'/replies',{token:other.token})).status,404);
  const staffContext=await scope(sessions.staff,fixtures.accounts[0]);
  assert.equal((await request('/accounts/'+fixtures.accounts[0]+'/support-messages',{token:staffContext.token})).status,403);
  assert.equal((await request('/platform/support-messages/'+crypto.randomUUID()+'/replies',{token:sessions.operator.token,body:{message},headers:key()})).status,404);
  const saved=(await admin.query('SELECT id,message FROM support_replies WHERE support_message_id=$1',[id])).rows;
  assert.equal(saved.length,1);assert.equal(saved[0].message,message);
  const audit=(await admin.query("SELECT safe_change FROM audit_events WHERE account_id=$1 AND action_code='support.reply_sent'",[created.id])).rows;
  const replay=(await admin.query("SELECT protected_result FROM idempotency_requests WHERE account_id=$1 AND route_key=$2",[created.id,'support.reply:'+id])).rows;
  assert(!JSON.stringify(audit).includes(message));assert(!JSON.stringify(replay).includes(message));
  await assert.rejects(admin.query("UPDATE support_replies SET message='changed' WHERE id=$1",[saved[0].id]),e=>e.code==='42501');
  const client=await admin.connect();
  try {await client.query('BEGIN');await client.query('SET LOCAL ROLE rental_accounts');await client.query("SELECT set_config('app.account_id',$1,true)",[fixtures.accounts[1]]);
    assert.equal((await client.query('SELECT * FROM support_replies WHERE id=$1',[saved[0].id])).rowCount,0);
  } finally {await client.query('ROLLBACK');client.release();}
});

test('SUP-003 ACC-002 ACC-005 LP-11 LP-13 LP-40: support history and reply pages are complete, bounded and bound to one conversation', async () => {
  const made=await request(at('/support-messages'),{token:owner.token,body:{message:'SYNTHETIC REPLY PAGINATION '+run},headers:key()}), id=made.data.id;
  const operator=(await s.auth.authenticate(sessions.operator.token)).userId;
  const seeded=(await admin.query("INSERT INTO support_replies(account_id,support_message_id,responder_id,responder_name,message) SELECT $1,$2,$3,'Synthetic platform admin','Synthetic reply '||n FROM generate_series(1,105) n RETURNING id",[created.id,id,operator])).rows.map(row=>row.id);
  for(const path of [at('/support-messages/'+id+'/replies'),'/platform/support-messages/'+id+'/replies']) {
    const token=path.startsWith('/platform')?sessions.operator.token:owner.token;
    const seen=new Set();let after;
    do {const page=await request(path+(after?'?after='+after:''),{token});assert.equal(page.status,200);assert(page.data.items.length<=100);
      for(const reply of page.data.items){assert.equal(reply.messageId,id);assert(!seen.has(reply.id));seen.add(reply.id)}after=page.data.nextAfter;
    } while(after);
    assert.equal(seen.size,105);for(const reply of seeded)assert(seen.has(reply));
    assert.equal((await request(path+'?after=invalid',{token})).status,400);
  }
  const seen=new Set();let after;
  do {const page=await request(at('/support-messages')+(after?'?after='+after:''),{token:owner.token});assert.equal(page.status,200);assert(page.data.items.length<=100);
    for(const message of page.data.items){assert.equal(message.accountId,created.id);assert(!seen.has(message.id));seen.add(message.id)}after=page.data.nextAfter;
  } while(after);
  assert(seen.size>100);
  const other=await request(at('/support-messages'),{token:owner.token});
  const sibling=other.data.items.find(item=>item.id!==id);
  const isolated=await request(at('/support-messages/'+sibling.id+'/replies'),{token:owner.token});
  assert(isolated.data.items.every(reply=>reply.messageId===sibling.id));
});

test('SUP-003 AUTH-007 ACC-002 LP-13 LP-40: replies recheck revoked sessions and database sender/parent boundaries', async () => {
  const original=await request(at('/support-messages'),{token:owner.token,body:{message:'SYNTHETIC REVOCATION PARENT '+run},headers:key()});
  const id=original.data.id,path='/platform/support-messages/'+id+'/replies',temporary=await login(fixtures.users.operator.email,fixtures.users.operator.password);
  const ctx=await s.auth.authenticate(temporary.token), headers=key(), body={message:'Synthetic reply before session revocation'};
  assert.equal((await request(path,{token:temporary.token,body,headers})).status,201);
  await admin.query("UPDATE session_families SET revoked_at=now(),revoke_reason='Synthetic reply revocation test' WHERE id=$1",[ctx.familyId]);
  assert.equal((await request(path,{token:temporary.token,body,headers})).status,401);
  assert.equal((await request(path,{token:temporary.token})).status,401);
  await assert.rejects(s.accounts.database.query('SELECT platform_support_account($1,$2,$3,$4)',[ctx.userId,ctx.familyId,ctx.authVersion,id]),e=>e.code==='42501');
  const principal=await s.auth.authenticate(owner.token);
  await assert.rejects(admin.query("INSERT INTO support_replies(account_id,support_message_id,responder_id,responder_name,message) VALUES($1,$2,$3,'Fake admin','Denied')",[created.id,id,principal.userId]),e=>e.code==='42501');
  await assert.rejects(admin.query("INSERT INTO support_replies(account_id,support_message_id,responder_id,responder_name,message) VALUES($1,$2,$3,'Synthetic admin','Foreign parent')",[fixtures.accounts[1],id,ctx.userId]),e=>e.code==='23503');
});
