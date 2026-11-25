/* LP-07/09/10/12. Real local service acceptance, never mocks or customer endpoints. */
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict'),
  { parseEnv } = require('node:util'),
  { Pool } = require('pg'),
  { spawnSync } = require('node:child_process');
require('reflect-metadata');
const root = path.resolve('../..'),
  base = path.join(root, '.cache/phase1-services'),
  result = {
    scope: 'ISOLATED_LOCAL_REAL_SERVICES_ONLY',
    status: 'NOT_RUN',
    cases: [],
    externalDeliveryVerified: false,
    stagingVerified: false,
  };
const output = () => {
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'acceptance.json'), JSON.stringify(result, null, 2) + '\n');
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitUntil(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return;
    await sleep(200);
  }
  throw new Error('Local service condition did not become ready.');
}
(async () => {
  if (!fs.existsSync(path.join(base, 'api.env')))
    throw new Error('Run services:prepare and services:up first.');
  try {
    require.resolve('bullmq');
  } catch {
    throw new Error(
      'The real BullMQ dependency is not installed. A network-enabled exact dependency install is required.',
    );
  }
  const { config } = require('../dist/src/config.js'),
    { createApplication } = require('../dist/src/http.js'),
    { Database } = require('../dist/src/database.js'),
    { BullMqTransport, Outbox } = require('../dist/src/jobs.js'),
    { SmtpRecovery } = require('../dist/src/recovery.js');
  const env = {
    ...process.env,
    ...parseEnv(fs.readFileSync('.env', 'utf8')),
    ...parseEnv(fs.readFileSync(path.join(base, 'api.env'), 'utf8')),
    NODE_ENV: 'test',
  };
  const migration = parseEnv(fs.readFileSync('.env.migration', 'utf8')),
    workerEnv = parseEnv(fs.readFileSync('.env.worker', 'utf8'));
  for (const value of [
    env.DATABASE_URL,
    migration.MIGRATION_DATABASE_URL,
    workerEnv.WORKER_DATABASE_URL,
  ]) {
    const url = new URL(value);
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(url.port, '55437');
    assert.equal(url.pathname, '/rental_dev');
  }
  assert.equal(env.S3_ENDPOINT, 'http://127.0.0.1:58333');
  assert.equal(env.S3_BUCKET, 'rental-phase1-private');
  assert.equal(env.REDIS_URL.split('@').at(-1), '127.0.0.1:56379/5');
  assert.equal(env.SMTP_HOST, '127.0.0.1');
  assert.equal(env.SMTP_PORT, '51025');
  assert.equal(env.CLAMAV_HOST, '127.0.0.1');
  assert.equal(env.CLAMAV_PORT, '53310');
  const fixture = JSON.parse(
    fs.readFileSync(path.join(root, '.cache/phase1/fixtures.json'), 'utf8'),
  );
  assert.equal(fixture.label, 'SYNTHETIC_PHASE_1_ONLY');
  const run = crypto.randomUUID(),
    c = config({ ...env, QUEUE_NAME: 'phase1-' + run }),
    made = await createApplication(c),
    app = made.app,
    s = made.services;
  const workerDb = new Database(
      {
        DATABASE_URL: workerEnv.WORKER_DATABASE_URL,
        WORKER_DATABASE_URL: workerEnv.WORKER_DATABASE_URL,
      },
      true,
    ),
    admin = new Pool({ connectionString: migration.MIGRATION_DATABASE_URL }),
    queue = new BullMqTransport(c),
    outbox = new Outbox(workerDb, queue);
  let worker;
  const check = async (name, fn) => {
    await fn();
    result.cases.push({ name, status: 'passed' });
    console.log('PASS:', name);
  };
  try {
    await app.listen(0, '127.0.0.1');
    const url = 'http://127.0.0.1:' + app.getHttpServer().address().port + '/api/v1';
    async function request(
      route,
      { token, body, headers = {}, method = body === undefined ? 'GET' : 'POST' } = {},
    ) {
      const r = await fetch(url + route, {
        method,
        signal: AbortSignal.timeout(20000),
        headers: {
          Origin: c.WEB_ORIGIN,
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, envelope: await r.json() };
    }
    await check('LP-07/12: real Redis/private storage/scanner readiness', async () => {
      await waitUntil(
        async () =>
          (await queue.ready()) && (await s.store.ready()) && (await s.files.scanner.ready()),
        120000,
      );
      assert.equal((await request('/health/ready')).status, 200);
    });
    const user = fixture.users.landlord1,
      login = await request('/auth/login', {
        body: { email: user.email, password: user.password },
      });
    assert.equal(login.status, 200);
    const context = login.envelope.data.contexts.find((x) => x.accountId === fixture.accounts[0]);
    assert(context);
    const selection = await request('/auth/active-account', {
      token: login.envelope.data.accessToken,
      body: {
        accountId: context.accountId,
        contextId: context.contextId,
        contextType: context.contextType,
      },
    });
    assert.equal(selection.status, 200);
    const token = selection.envelope.data.accessToken;
    const bytes = Buffer.from('%PDF-1.7\nSynthetic real-service foundation check\n'),
      intent = await request('/accounts/' + context.accountId + '/files/upload-intents', {
        token,
        body: {
          parentId: fixture.resources[0],
          filename: 'service-check.pdf',
          contentType: 'application/pdf',
          byteSize: bytes.length,
          sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
          sensitivity: 'standard',
        },
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });
    assert.equal(intent.status, 201);
    const file = intent.envelope.data;
    await check(
      'FILE-001 FILE-003 LP-10: S3 upload, ClamAV scan and private clean download',
      async () => {
        const upload = await fetch(url.replace('/api/v1', '') + file.upload.url, {
          method: 'PUT',
          headers: { Origin: c.WEB_ORIGIN, 'Content-Type': 'application/octet-stream' },
          body: bytes,
          signal: AbortSignal.timeout(20000),
        });
        assert.equal(upload.status, 200);
        const complete = await request(
          '/accounts/' + context.accountId + '/files/' + file.id + '/complete',
          { token, body: {}, headers: { 'Idempotency-Key': crypto.randomUUID(), 'If-Match': '1' } },
        );
        assert.equal(complete.status, 200);
        assert.equal(complete.envelope.data.scanState, 'clean');
        const link = await request(
          '/accounts/' + context.accountId + '/files/' + file.id + '/download',
          { token },
        );
        assert.equal(link.status, 200);
        const fetched = await fetch(url.replace('/api/v1', '') + link.envelope.data.url, {
          signal: AbortSignal.timeout(20000),
        });
        assert.equal(fetched.status, 200);
        assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), bytes);
        const row = (await admin.query('SELECT clean_object_key FROM files WHERE id=$1', [file.id]))
          .rows[0];
        const anonymous = await fetch(
          c.S3_ENDPOINT + '/' + c.S3_BUCKET + '/' + row.clean_object_key,
          { signal: AbortSignal.timeout(10000) },
        );
        assert([401, 403].includes(anonymous.status), 'Stored bytes must not be public');
      },
    );
    await check(
      'FILE-001 LP-10: real ClamAV rejects the standard harmless EICAR test pattern',
      async () => {
        const pattern = [
          'X5O!P%@AP[4',
          '\\PZX54(P^)7CC)7}$',
          'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
        ].join('');
        assert.equal(await s.files.scanner.scan(Buffer.from(pattern)), 'infected');
      },
    );
    await check(
      'FILE-001 FILE-003 LP-10: actual S3 conditional writes preserve immutable content',
      async () => {
        const key = 'accounts/' + context.accountId + '/acceptance/' + run;
        await s.store.put(key, bytes, 'application/pdf');
        await assert.rejects(() => s.store.put(key, Buffer.from('overwritten'), 'application/pdf'));
        assert.deepEqual(await s.store.read(key), bytes);
      },
    );
    await check(
      'AUTH-009 LP-08: authenticated TLS SMTP reaches only the local capture mailbox',
      async () => {
        const recipient = 'phase1-' + run + '@example.test',
          recovery = new SmtpRecovery(c),
          testUrl = c.WEB_ORIGIN + '/reset-password#token=synthetic-' + run;
        await recovery.send({ id: run, to: recipient, url: testUrl });
        await waitUntil(async () => {
          const response = await fetch('http://127.0.0.1:58025/api/v1/messages', {
              signal: AbortSignal.timeout(5000),
            }),
            data = await response.json();
          return data.messages?.some((m) => m.To?.some((to) => to.Address === recipient));
        });
        const invalidTrust = new SmtpRecovery({ ...c, SMTP_TLS_CA_FILE: undefined });
        await assert.rejects(() => invalidTrust.send({ id: run, to: recipient, url: testUrl }));
      },
    );
    await check(
      'ACC-005 LP-09: actual broker retry/acknowledgement loss gives one durable consumer effect',
      async () => {
        worker = await queue.worker((job) => outbox.consume(job).then(() => {}));
        await worker.waitUntilReady();
        const event = (
          await admin.query(
            'SELECT account_id,event_id FROM outbox_events WHERE aggregate_id=$1 ORDER BY occurred_at LIMIT 1',
            [file.id],
          )
        ).rows[0];
        assert(event);
        let lost = false;
        const publisher = new Outbox(workerDb, {
          ready: () => queue.ready(),
          close: async () => {},
          enqueue: async (job) => {
            await queue.enqueue(job);
            if (job.eventId === event.event_id && !lost) {
              lost = true;
              throw new Error('Synthetic acknowledgement loss after actual Redis enqueue');
            }
          },
        });
        await admin.query(
          "UPDATE outbox_events SET next_attempt_at='1970-01-01',leased_until=NULL WHERE event_id=$1",
          [event.event_id],
        );
        for (let attempt = 0; !lost && attempt < 20; attempt++) await publisher.dispatch();
        assert(lost);
        assert.equal(
          (
            await admin.query('SELECT published_at FROM outbox_events WHERE event_id=$1', [
              event.event_id,
            ])
          ).rows[0].published_at,
          null,
        );
        await admin.query(
          "UPDATE outbox_events SET next_attempt_at='1970-01-01' WHERE event_id=$1",
          [event.event_id],
        );
        await publisher.dispatch();
        const job = { accountId: event.account_id, eventId: event.event_id };
        const actual = await queue.getQueue();
        await actual.add('foundation', job, { jobId: 'duplicate-' + run + '-a' });
        await actual.add('foundation', job, { jobId: 'duplicate-' + run + '-b' });
        await waitUntil(
          async () =>
            Number(
              (
                await admin.query('SELECT count(*) FROM processed_events WHERE event_id=$1', [
                  event.event_id,
                ])
              ).rows[0].count,
            ) === 1,
        );
        await sleep(500);
        assert.equal(
          Number(
            (await admin.query('SELECT count(*) FROM job_runs WHERE event_id=$1', [event.event_id]))
              .rows[0].count,
          ),
          1,
        );
      },
    );
    result.status = 'PASS_LOCAL_REAL_SERVICE_CASES';
    result.redisRestartVerified = false;
    result.note =
      'Local service acceptance does not prove Redis process-restart persistence, external SMTP delivery, remote CI or staging. Synthetic fixture files/events are retained for audit/backup review.';
  } finally {
    await worker?.close(true);
    await queue.close();
    await s.queue.close();
    await app.close();
    await s.db.close();
    await workerDb.close();
    await admin.end();
  }
})()
  .catch((error) => {
    result.status = result.cases.length ? 'FAILED' : 'NOT_RUN_BLOCKED';
    result.reason = String(error.message).replace(
      /(?:redis|postgresql):\/\/[^\s]+/g,
      '[redacted connection]',
    );
    console.error('Real-service acceptance incomplete:', result.reason);
    process.exitCode = 2;
  })
  .finally(output);
