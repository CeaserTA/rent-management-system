let testLock;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Pool } = require('pg');
require('reflect-metadata');
process.loadEnvFile('.env.migration');
process.loadEnvFile('.env.worker');
const { config } = require('../dist/src/config.js'),
  { Database } = require('../dist/src/database.js'),
  { createApplication } = require('../dist/src/http.js'),
  { Outbox } = require('../dist/src/jobs.js'),
  { tokenHash, passwordHash } = require('../dist/src/crypto.js');
const fixtures = JSON.parse(fs.readFileSync('../../.cache/phase1/fixtures.json', 'utf8'));
assert.equal(fixtures.label, 'SYNTHETIC_PHASE_1_ONLY');
const target = new URL(process.env.MIGRATION_DATABASE_URL);
assert.equal(target.hostname, '127.0.0.1');
assert.equal(target.port, '55437');
assert.equal(target.pathname, '/rental_dev');
let app, services, base, db, worker, admin, c;
const sessions = {},
  deliveries = [];
const scanner = {
  available: true,
  async scan(bytes) {
    if (!this.available)
      throw new (require('../dist/src/errors.js').Problem)(
        503,
        'SCANNER_UNAVAILABLE',
        'Scanner unavailable; quarantine retained.',
      );
    return bytes.includes('EICAR') ? 'infected' : 'clean';
  },
  async ready() {
    return this.available;
  },
};
const transport = {
  jobs: new Map(),
  failEventId: null,
  async ready() {
    return true;
  },
  async close() {},
  async enqueue(job) {
    this.jobs.set(job.accountId + '-' + job.eventId, job);
    if (this.failEventId === job.eventId) {
      this.failEventId = null;
      throw new Error('Simulated queue acknowledgement loss');
    }
  },
};
before(async () => {
  c = config({ ...process.env, NODE_ENV: 'test' });
  db = new Database(c);
  worker = new Database(
    {
      DATABASE_URL: process.env.WORKER_DATABASE_URL,
      WORKER_DATABASE_URL: process.env.WORKER_DATABASE_URL,
    },
    true,
  );
  admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  testLock = await admin.connect();
  await testLock.query('SELECT pg_advisory_lock(674012349)');
  for (const kind of ['login', 'recovery'])
    for (const value of [
      '127.0.0.1',
      ...Object.values(fixtures.users).map((u) => u.email),
      'unknown@example.test',
      'no-such-user@example.test',
    ])
      await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
        tokenHash(kind + ':' + value, c),
      ]);
  const made = await createApplication(c, {
    db,
    scanner,
    queue: transport,
    recovery: {
      async send(m) {
        deliveries.push(m);
      },
    },
  });
  app = made.app;
  services = made.services;
  await app.listen(0, '127.0.0.1');
  base = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';
  for (const name of [
    'landlord1',
    'landlord2',
    'staff',
    'tenant1',
    'tenant2',
    'operator',
    'unlinked',
  ])
    sessions[name] = await login(name);
});
after(async () => {
  await app?.close();
  await db?.close();
  await worker?.close();
  if (testLock) {
    await testLock.query('SELECT pg_advisory_unlock(674012349)');
    testLock.release();
  }
  await admin?.end();
});
async function request(route, { method = 'GET', token, jar, body, headers = {} } = {}) {
  const r = await fetch(base + route, {
    method,
    headers: {
      Origin: c.WEB_ORIGIN,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(jar ? { Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (jar)
    for (const item of r.headers.getSetCookie()) {
      const pair = item.split(';')[0],
        i = pair.indexOf('=');
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  const envelope = await r.json().catch(() => null);
  return { status: r.status, data: envelope?.data, error: envelope?.error, headers: r.headers };
}
async function login(name) {
  const u = fixtures.users[name],
    jar = new Map(),
    r = await request('/auth/login', {
      method: 'POST',
      jar,
      body: { email: u.email, password: u.password },
    });
  assert.equal(r.status, 200, 'Synthetic login failed');
  return {
    token: r.data.accessToken,
    csrf: r.data.csrfToken,
    contexts: r.data.contexts,
    jar,
    user: u,
    cookieAttributes: r.headers.getSetCookie().map((v) => v.split(';').slice(1).join(';')),
  };
}
async function scoped(name, index = 0) {
  const s = sessions[name],
    context = s.contexts[index];
  assert(context);
  const r = await request('/auth/active-account', {
    method: 'POST',
    token: s.token,
    body: {
      accountId: context.accountId,
      contextId: context.contextId,
      contextType: context.contextType,
    },
  });
  assert.equal(r.status, 200);
  return { ...s, token: r.data.accessToken, context };
}
function fileBody(
  parent = fixtures.resources[0],
  bytes = Buffer.from('%PDF-1.7\nSynthetic phase 1 fixture\n'),
) {
  return {
    bytes,
    body: {
      parentId: parent,
      filename: 'synthetic.pdf',
      contentType: 'application/pdf',
      byteSize: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      sensitivity: 'standard',
    },
  };
}
async function intent(s, f = fileBody(), key = crypto.randomUUID()) {
  const r = await request('/accounts/' + s.context.accountId + '/files/upload-intents', {
    method: 'POST',
    token: s.token,
    headers: { 'Idempotency-Key': key },
    body: f.body,
  });
  assert.equal(r.status, 201, 'Upload intent failed');
  return { ...r.data, key, fixture: f };
}
async function upload(s, item) {
  const r = await fetch(base.replace('/api/v1', '') + item.upload.url, {
    method: 'PUT',
    headers: { Origin: c.WEB_ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: item.fixture.bytes,
  });
  assert.equal(r.status, 200, 'Private upload failed');
}
async function complete(s, item, key = crypto.randomUUID(), version = 1) {
  return request('/accounts/' + s.context.accountId + '/files/' + item.id + '/complete', {
    method: 'POST',
    token: s.token,
    headers: { 'Idempotency-Key': key, 'If-Match': String(version) },
    body: {},
  });
}
async function cleanFile(s, f = fileBody()) {
  const i = await intent(s, f);
  await upload(s, i);
  const r = await complete(s, i);
  assert.equal(r.status, 200);
  assert.equal(r.data.scanState, 'clean');
  return i;
}
test('AUTH-001/002 LP-08: login uses JWT and HttpOnly cookies; hashes are not returned', async () => {
  const s = sessions.landlord1,
    me = await request('/auth/me', { token: s.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.id, s.user.id);
  assert(
    s.cookieAttributes.every(
      (v) =>
        v.includes('HttpOnly') && v.includes('SameSite=Strict') && v.includes('Path=/api/v1/auth'),
    ),
  );
  assert(!JSON.stringify(me.data).includes('passwordHash'));
  const r = await request('/auth/login', {
      method: 'POST',
      body: { email: s.user.email, password: 'wrong' },
    }),
    unknown = await request('/auth/login', {
      method: 'POST',
      body: { email: 'unknown@example.test', password: 'wrong' },
    });
  assert.equal(r.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(unknown.error.code, r.error.code);
});
test('AUTH-004 ACC-002 LP-08: missing token, bad signature and foreign account path fail closed', async () => {
  assert.equal((await request('/accounts')).status, 401);
  const s = await scoped('landlord1');
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[1] + '/foundation', { token: s.token })).status,
    404,
  );
  assert.equal((await request('/auth/me', { token: s.token + 'x' })).status, 401);
});
test('ACC-005/006 LP-11: client scope and role overrides cannot authorize a request', async () => {
  const s = await scoped('landlord1');
  assert.equal(
    (
      await request('/accounts/' + s.context.accountId + '/foundation', {
        token: s.token,
        headers: { 'X-Account-Id': fixtures.accounts[1] },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request('/auth/active-account', {
        method: 'POST',
        token: s.token,
        body: {
          accountId: fixtures.accounts[1],
          contextType: 'membership',
          contextId: fixtures.memberships[1],
          role: 'landlord',
        },
      })
    ).status,
    400,
  );
});
test('ACC-010 LP-08: platform provisioning grant cannot browse portfolios', async () => {
  const s = sessions.operator;
  assert.equal((await request('/accounts', { token: s.token })).data.length, 0);
  assert.equal(
    (
      await request('/auth/active-account', {
        method: 'POST',
        token: s.token,
        body: {
          accountId: fixtures.accounts[0],
          contextType: 'membership',
          contextId: fixtures.memberships[0],
        },
      })
    ).status,
    404,
  );
  assert.equal(
    (await request('/accounts', { method: 'POST', token: s.token, body: {} })).status,
    404,
  );
});
test('AUTH-006/007 FILE-003 LP-10: own tenant relationship and staff parent grants restrict files', async () => {
  const l = await scoped('landlord1'),
    own = await cleanFile(l),
    other = await cleanFile(l, fileBody(fixtures.resources[1])),
    t = await scoped('tenant1'),
    s = await scoped('staff');
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[0] + '/files/' + own.id, { token: t.token }))
      .status,
    200,
  );
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[0] + '/files/' + other.id, { token: t.token }))
      .status,
    403,
  );
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[0] + '/files/' + other.id, { token: s.token }))
      .status,
    403,
  );
});
test('FILE-003 LP-10: identity evidence requires an additional sensitive grant', async () => {
  const s = await scoped('staff'),
    f = fileBody();
  f.body.sensitivity = 'identity';
  assert.equal(
    (
      await request('/accounts/' + fixtures.accounts[0] + '/files/upload-intents', {
        method: 'POST',
        token: s.token,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: f.body,
      })
    ).status,
    403,
  );
});
test('AUD-001/003 LP-09: parallel idempotent requests commit one file, audit and durable event', async () => {
  const s = await scoped('landlord1'),
    key = crypto.randomUUID(),
    f = fileBody(),
    r = await Promise.all(
      Array.from({ length: 8 }, () =>
        request('/accounts/' + fixtures.accounts[0] + '/files/upload-intents', {
          method: 'POST',
          token: s.token,
          headers: { 'Idempotency-Key': key },
          body: f.body,
        }),
      ),
    );
  assert(r.every((x) => x.status === 201));
  assert.equal(new Set(r.map((x) => x.data.id)).size, 1);
  const id = r[0].data.id;
  for (const [table, column] of [
    ['files', 'id'],
    ['audit_events', 'target_id'],
    ['outbox_events', 'aggregate_id'],
  ])
    assert.equal(
      Number(
        (await admin.query('SELECT count(*) FROM ' + table + ' WHERE ' + column + '=$1', [id]))
          .rows[0].count,
      ),
      1,
    );
  assert.equal(
    (
      await request('/accounts/' + fixtures.accounts[0] + '/files/upload-intents', {
        method: 'POST',
        token: s.token,
        headers: { 'Idempotency-Key': key },
        body: { ...f.body, filename: 'changed.pdf' },
      })
    ).status,
    409,
  );
});
test('FILE-001/003 LP-10: quarantine blocks download and links are created only after clean scanning', async () => {
  const s = await scoped('landlord1'),
    i = await intent(s),
    prefix = '/accounts/' + fixtures.accounts[0] + '/files/' + i.id;
  assert.equal((await request(prefix + '/download', { token: s.token })).status, 409);
  assert.equal(
    Number(
      (await admin.query('SELECT count(*) FROM document_links WHERE file_id=$1', [i.id])).rows[0]
        .count,
    ),
    0,
  );
  await upload(s, i);
  assert.equal((await complete(s, i)).status, 200);
  assert.equal(
    Number(
      (await admin.query('SELECT count(*) FROM document_links WHERE file_id=$1', [i.id])).rows[0]
        .count,
    ),
    1,
  );
  const cap = await request(prefix + '/download', { token: s.token }),
    raw = await fetch(base.replace('/api/v1', '') + cap.data.url);
  assert.equal(raw.status, 200);
  assert.equal(await raw.text(), i.fixture.bytes.toString());
  assert.equal(raw.headers.get('cache-control'), 'no-store');
});
test('FILE-003 LP-10: wrong account, expired tickets and content overwrite are rejected', async () => {
  const s = await scoped('landlord1'),
    i = await cleanFile(s),
    overwrite = await fetch(base.replace('/api/v1', '') + i.upload.url, {
      method: 'PUT',
      headers: { Origin: c.WEB_ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: i.fixture.bytes,
    });
  assert.equal(overwrite.status, 409);
  const cap = (
    await request('/accounts/' + fixtures.accounts[0] + '/files/' + i.id + '/download', {
      token: s.token,
    })
  ).data.url;
  assert.equal(
    (
      await fetch(
        base.replace('/api/v1', '') + cap.replace(fixtures.accounts[0], fixtures.accounts[1]),
      )
    ).status,
    404,
  );
  const token = new URL(cap, 'http://local').searchParams.get('ticket');
  await admin.query(
    "UPDATE file_tickets SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [tokenHash(token, c)],
  );
  assert.equal((await fetch(base.replace('/api/v1', '') + cap)).status, 404);
});
test('FILE-001 LP-10: infected files and scanner outages cannot become downloadable', async () => {
  const s = await scoped('landlord1'),
    i = await intent(
      s,
      fileBody(fixtures.resources[0], Buffer.from('%PDF-1.7\nEICAR synthetic test\n')),
    );
  await upload(s, i);
  assert.equal((await complete(s, i)).data.scanState, 'infected');
  assert.equal(
    (
      await request('/accounts/' + fixtures.accounts[0] + '/files/' + i.id + '/download', {
        token: s.token,
      })
    ).status,
    409,
  );
  const q = await intent(s);
  await upload(s, q);
  scanner.available = false;
  try {
    assert.equal((await complete(s, q)).status, 503);
  } finally {
    scanner.available = true;
  }
  assert.equal(
    (await request('/accounts/' + fixtures.accounts[0] + '/files/' + q.id, { token: s.token })).data
      .scanState,
    'quarantine',
  );
});
test('FILE-005 LP-10: completion replays are idempotent and stale versions fail', async () => {
  const s = await scoped('landlord1'),
    i = await intent(s);
  await upload(s, i);
  assert.equal((await complete(s, i, crypto.randomUUID(), 9)).status, 412);
  const key = crypto.randomUUID(),
    first = await complete(s, i, key),
    again = await complete(s, i, key);
  assert.equal(first.status, 200);
  assert.equal(again.data.version, first.data.version);
});
test('AUTH-004 ACC-004 LP-08: membership revocation immediately denies cached-response replay', async () => {
  const s = await scoped('staff'),
    i = await intent(s);
  await admin.query(
    "UPDATE memberships SET state='revoked',grant_version=grant_version+1 WHERE id=$1",
    [fixtures.memberships[2]],
  );
  try {
    assert.equal(
      (
        await request('/accounts/' + fixtures.accounts[0] + '/files/upload-intents', {
          method: 'POST',
          token: s.token,
          headers: { 'Idempotency-Key': i.key },
          body: i.fixture.body,
        })
      ).status,
      401,
    );
  } finally {
    await admin.query(
      "UPDATE memberships SET state='active',grant_version=grant_version+1 WHERE id=$1",
      [fixtures.memberships[2]],
    );
  }
});
test('AUD-005 ACC-005 LP-07: runtime cannot edit audit, assume migration role or retain RLS context', async () => {
  const s = await scoped('landlord1');
  await intent(s);
  const id = (
    await admin.query('SELECT id FROM audit_events WHERE account_id=$1 LIMIT 1', [
      fixtures.accounts[0],
    ])
  ).rows[0].id;
  await assert.rejects(
    () =>
      db.tx(
        (tx) => tx.query("UPDATE audit_events SET reason='tampered' WHERE id=$1", [id]),
        fixtures.accounts[0],
      ),
    (e) => e.code === '42501',
  );
  await assert.rejects(
    () => db.query('SET ROLE rental_migrator'),
    (e) => e.code === '42501',
  );
  assert.equal(Number((await db.query('SELECT count(*) FROM files')).rows[0].count), 0);
  await db.tx(
    async (tx) => assert(Number((await tx.query('SELECT count(*) FROM files')).rows[0].count) > 0),
    fixtures.accounts[0],
  );
  assert.equal(Number((await db.query('SELECT count(*) FROM files')).rows[0].count), 0);
});
test('ACC-002 FILE-003 LP-07: composite database FK rejects a foreign parent independently', async () => {
  await assert.rejects(
    () =>
      db.tx(
        (tx) =>
          tx.query(
            "INSERT INTO files(account_id,parent_id,opaque_object_key,original_name,content_type,byte_size,sha256,sensitivity,uploader) VALUES($1,$2,$3,'fake.pdf','application/pdf',1,$4,'standard',$5)",
            [
              fixtures.accounts[0],
              fixtures.resources[2],
              'invalid/' + crypto.randomUUID(),
              'a'.repeat(64),
              fixtures.users.landlord1.id,
            ],
          ),
        fixtures.accounts[0],
      ),
    (e) => e.code === '23503',
  );
});
test('AUTH-002 LP-08: refresh rotation and reuse detection revoke the token family', async () => {
  const s = await login('landlord1'),
    old = new Map(s.jar),
    r = await request('/auth/refresh', {
      method: 'POST',
      jar: s.jar,
      headers: { 'X-CSRF-Token': s.csrf },
    });
  assert.equal(r.status, 200);
  assert.equal(
    (
      await request('/auth/refresh', {
        method: 'POST',
        jar: old,
        headers: { 'X-CSRF-Token': s.csrf },
      })
    ).status,
    401,
  );
  assert.equal((await request('/auth/me', { token: r.data.accessToken })).status, 401);
});
test('AUTH-002 LP-08: cookie mutation requires signed CSRF and the configured origin', async () => {
  const s = await login('landlord1');
  assert.equal((await request('/auth/refresh', { method: 'POST', jar: s.jar })).status, 400);
  assert.equal(
    (
      await request('/auth/refresh', {
        method: 'POST',
        jar: s.jar,
        headers: { 'X-CSRF-Token': s.csrf, Origin: 'https://foreign.invalid' },
      })
    ).status,
    403,
  );
});
test('AUTH-009 LP-08: recovery is generic, single-use and revokes all old sessions', async () => {
  const u = fixtures.users.unlinked,
    s = sessions.unlinked,
    known = await request('/auth/recovery/request', { method: 'POST', body: { email: u.email } }),
    unknown = await request('/auth/recovery/request', {
      method: 'POST',
      body: { email: 'no-such-user@example.test' },
    });
  assert.equal(known.status, 202);
  assert.equal(unknown.status, 202);
  assert.equal(known.data.message, unknown.data.message);
  await services.auth.deliverRecovery();
  for (let n = 0; !deliveries.some((d) => d.to === u.email) && n < 30; n++)
    await new Promise((r) => setTimeout(r, 20));
  const message = deliveries.findLast((d) => d.to === u.email);
  assert(message);
  const token = new URLSearchParams(new URL(message.url).hash.slice(1)).get('token');
  assert(token);
  const password = 'new-synthetic-password-123';
  try {
    assert.equal(
      (await request('/auth/recovery/complete', { method: 'POST', body: { token, password } }))
        .status,
      200,
    );
    assert.equal((await request('/auth/me', { token: s.token })).status, 401);
    assert.equal(
      (await request('/auth/recovery/complete', { method: 'POST', body: { token, password } }))
        .status,
      422,
    );
    assert.equal(
      (await request('/auth/login', { method: 'POST', body: { email: u.email, password } })).status,
      200,
    );
  } finally {
    await admin.query('UPDATE users SET password_hash=$2 WHERE id=$1', [
      u.id,
      await passwordHash(u.password),
    ]);
  }
});
test('AUTH-009 LP-08: expired recovery links cannot change credentials', async () => {
  const u = fixtures.users.unlinked;
  assert.equal(
    (await request('/auth/recovery/request', { method: 'POST', body: { email: u.email } })).status,
    202,
  );
  await services.auth.deliverRecovery();
  for (let n = 0; deliveries.filter((d) => d.to === u.email).length < 2 && n < 30; n++)
    await new Promise((r) => setTimeout(r, 20));
  const message = deliveries.findLast((d) => d.to === u.email),
    token = new URLSearchParams(new URL(message.url).hash.slice(1)).get('token');
  await admin.query(
    "UPDATE recovery_tokens SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [tokenHash(token, c)],
  );
  assert.equal(
    (
      await request('/auth/recovery/complete', {
        method: 'POST',
        body: { token, password: 'synthetic-new-password' },
      })
    ).status,
    422,
  );
});
test('AUTH-001 LP-08: current-session revocation and user disablement take effect immediately', async () => {
  const s = await login('unlinked'),
    list = await request('/auth/sessions', { token: s.token }),
    current = list.data.find((x) => x.current);
  assert.equal(
    (await request('/auth/sessions/' + current.id + '/revoke', { method: 'POST', token: s.token }))
      .status,
    200,
  );
  assert.equal((await request('/auth/me', { token: s.token })).status, 401);
  const a = await login('unlinked');
  await admin.query("UPDATE users SET status='disabled' WHERE id=$1", [a.user.id]);
  try {
    assert.equal((await request('/auth/me', { token: a.token })).status, 401);
  } finally {
    await admin.query("UPDATE users SET status='active' WHERE id=$1", [a.user.id]);
  }
});
test('LP-09 outbox: enqueue acknowledgement loss retries safely and duplicate consumers commit once', async () => {
  const s = await scoped('landlord1'),
    i = await intent(s),
    e = (
      await admin.query(
        'SELECT account_id,event_id FROM outbox_events WHERE aggregate_id=$1 ORDER BY occurred_at LIMIT 1',
        [i.id],
      )
    ).rows[0];
  await admin.query("UPDATE outbox_events SET next_attempt_at='1970-01-01' WHERE event_id=$1", [
    e.event_id,
  ]);
  const outbox = new Outbox(worker, transport);
  transport.failEventId = e.event_id;
  await outbox.dispatch();
  assert.equal(
    (await admin.query('SELECT published_at FROM outbox_events WHERE event_id=$1', [e.event_id]))
      .rows[0].published_at,
    null,
  );
  await admin.query("UPDATE outbox_events SET next_attempt_at='1970-01-01' WHERE event_id=$1", [
    e.event_id,
  ]);
  await outbox.dispatch();
  assert(
    (await admin.query('SELECT published_at FROM outbox_events WHERE event_id=$1', [e.event_id]))
      .rows[0].published_at,
  );
  const job = { accountId: e.account_id, eventId: e.event_id },
    r = await Promise.all([outbox.consume(job), outbox.consume(job), outbox.consume(job)]);
  assert.equal(r.filter((x) => !x.duplicate).length, 1);
  assert.equal(
    Number(
      (await admin.query('SELECT count(*) FROM processed_events WHERE event_id=$1', [e.event_id]))
        .rows[0].count,
    ),
    1,
  );
  await assert.rejects(() =>
    outbox.consume({ accountId: fixtures.accounts[1], eventId: e.event_id }),
  );
});
test('LP-09 queue outage leaves the durable outbox unpublished', async () => {
  const s = await scoped('landlord1'),
    i = await intent(s),
    outbox = new Outbox(worker, {
      async ready() {
        return false;
      },
      async enqueue() {
        throw new Error('must not send');
      },
      async close() {},
    });
  await assert.rejects(() => outbox.dispatch());
  assert.equal(
    (await admin.query('SELECT published_at FROM outbox_events WHERE aggregate_id=$1', [i.id]))
      .rows[0].published_at,
    null,
  );
});
test('LP-06/12 health and OpenAPI describe the foundation without public signup', async () => {
  assert.equal((await request('/health/live')).status, 200);
  const r = await fetch(base.replace('/api/v1', '') + '/api/openapi.json');
  assert.equal(r.status, 200);
  const spec = await r.json();
  assert(spec.paths['/api/v1/auth/login']);
  assert(!spec.paths['/api/v1/auth/signup']);
});

test('AUTH-001 LP-08: login rate limits apply to unknown identities without revealing existence', async () => {
  const email = crypto.randomUUID() + '@example.test';
  for (let i = 0; i < 10; i++)
    assert.equal(
      (await request('/auth/login', { method: 'POST', body: { email, password: 'invalid' } }))
        .status,
      401,
    );
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { email, password: 'invalid' } })).status,
    429,
  );
});

test('LP-07/12: a non-responsive dependency returns incomplete readiness within the configured bound', async () => {
  const previous = services.queue.ready,
    oldTimeout = c.QUEUE_READY_TIMEOUT_MS;
  services.queue.ready = async () => new Promise(() => {});
  c.QUEUE_READY_TIMEOUT_MS = 100;
  try {
    const start = Date.now();
    const result = await request('/health/ready');
    assert.equal(result.status, 503);
    assert(Date.now() - start < 2000);
  } finally {
    services.queue.ready = previous;
    c.QUEUE_READY_TIMEOUT_MS = oldTimeout;
  }
});
