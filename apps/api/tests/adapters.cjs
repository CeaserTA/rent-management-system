const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  net = require('node:net'),
  { EventEmitter } = require('node:events');
const { BullMqTransport } = require('../src/queue.js'),
  { DatabaseCronTransport } = require('../src/queue.js'),
  { redisConnection } = require('../src/service-timeout.js'),
  { ClamScanner } = require('../src/storage.js');
const immediate = () => new Promise((resolve) => setImmediate(resolve));
test('database-cron transport checks the database and refuses queue publication', async () => {
  let queries = 0;
  const transport = new DatabaseCronTransport({
    async query(sql) {
      queries++;
      assert.equal(sql, 'SELECT 1');
    },
  });
  assert.equal(await transport.ready(), true);
  assert.equal(queries, 1);
  await assert.rejects(
    () => transport.enqueue({ accountId: 'account-a', eventId: 'event-1' }),
    /scheduled processing owns the outbox/,
  );
  await transport.close();
});
class FakeQueue extends EventEmitter {
  static created = [];
  isReady = true;
  stall = false;
  disconnects = 0;
  constructor(name, options) {
    super();
    this.name = name;
    this.options = options;
    this.client = Promise.resolve({
      ping: async () => (this.isReady ? 'PONG' : Promise.reject(new Error('disconnected'))),
    });
    FakeQueue.created.push(this);
  }
  async waitUntilReady() {
    if (this.stall) return new Promise(() => {});
  }
  async add(name, data, options) {
    this.last = { name, data, options };
    if (this.stall) return new Promise(() => {});
  }
  async close() {
    if (this.stall) return new Promise(() => {});
  }
  async disconnect() {
    this.disconnects++;
  }
}
class FakeWorker extends EventEmitter {
  constructor(name, processor, options) {
    super();
    this.name = name;
    this.processor = processor;
    this.options = options;
  }
  async waitUntilReady() {}
  async close() {}
}
const engine = { Queue: FakeQueue, Worker: FakeWorker };
function transport(extra = {}, loader = async () => engine) {
  return new BullMqTransport(
    { REDIS_URL: 'redis://127.0.0.1:6379/5', QUEUE_READY_TIMEOUT_MS: 40, ...extra },
    loader,
  );
}
test('ACC-005 LP-07/09: Redis database, credentials and protocol are parsed without silently changing scope', () => {
  const c = redisConnection('rediss://user%40test:p%3Ass@localhost:6380/5');
  assert.equal(c.db, 5);
  assert.equal(c.username, 'user@test');
  assert.equal(c.password, 'p:ss');
  assert.deepEqual(c.tls, {});
  assert.equal(c.enableOfflineQueue, false);
  assert.equal(c.maxRetriesPerRequest, 1);
  for (const u of [
    'http://localhost/0',
    'redis://localhost/-1',
    'redis://localhost/1.5',
    'redis://localhost/0?db=7',
  ])
    assert.throws(() => redisConnection(u), /REDIS_URL/);
});
test('LP-07/12: queue readiness rechecks the current connection after its initial ready event', async () => {
  const t = transport();
  try {
    assert.equal(await t.ready(), true);
    const q = await t.getQueue();
    q.isReady = false;
    q.emit('error', new Error('synthetic connection error'));
    assert.equal(await t.ready(), false);
    q.isReady = true;
    assert.equal(await t.ready(), true);
  } finally {
    await t.close();
  }
});
test('LP-09/12: stalled readiness, publication and close are bounded and force cleanup', async () => {
  const t = transport(),
    q = await t.getQueue();
  q.stall = true;
  const start = Date.now();
  assert.equal(await t.ready(), false);
  await assert.rejects(
    () => t.enqueue({ accountId: 'account', eventId: 'event' }),
    (e) => e.code === 'DEPENDENCY_UNAVAILABLE',
  );
  await t.close();
  assert.equal(q.disconnects, 1);
  assert(Date.now() - start < 1500);
  await assert.rejects(() => t.getQueue());
});
test('LP-06/09: runtime failures remain unavailable and concurrent initialization creates one queue', async () => {
  let calls = 0;
  const t = transport({}, async () => {
    calls++;
    await immediate();
    if (calls === 1) throw new Error('package unavailable');
    return engine;
  });
  try {
    assert.equal(await t.ready(), false);
    const before = FakeQueue.created.length;
    const results = await Promise.all([t.getQueue(), t.getQueue(), t.getQueue()]);
    assert.equal(new Set(results).size, 1);
    assert.equal(FakeQueue.created.length - before, 1);
  } finally {
    await t.close();
  }
});
test('ACC-005 LP-09: worker preserves Redis database and account/event job envelopes', async () => {
  const t = transport({ QUEUE_NAME: 'isolated-test', QUEUE_PREFIX: 'isolated' }),
    received = [];
  let worker;
  try {
    worker = await t.worker(async (job) => {
      received.push(job);
    });
    assert.equal(worker.options.connection.db, 5);
    assert.equal(worker.options.connection.maxRetriesPerRequest, null);
    assert.equal(worker.options.connection.enableOfflineQueue, true);
    assert.equal(worker.name, 'isolated-test');
    const data = { accountId: 'account-a', eventId: 'event-a' };
    await worker.processor({ data });
    assert.deepEqual(received, [data]);
    await t.enqueue(data);
    const q = await t.getQueue();
    assert.equal(q.last.options.jobId, 'account-a-event-a');
    assert.equal(q.last.options.attempts, 8);
  } finally {
    await worker?.close();
    await t.close();
  }
});
async function scannerServer(handler, operation) {
  const sockets = new Set(),
    server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => {});
      handler(socket);
    });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const scanner = new ClamScanner({ CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: server.address().port });
  try {
    return await operation(scanner);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
}
function streamReply(socket, reply, onBytes = () => {}) {
  let buffer = Buffer.alloc(0),
    command = false,
    done = false;
  const parts = [];
  socket.on('data', (bytes) => {
    buffer = Buffer.concat([buffer, bytes]);
    if (!command) {
      const end = buffer.indexOf(0);
      if (end < 0) return;
      assert.equal(buffer.subarray(0, end).toString(), 'zINSTREAM');
      buffer = buffer.subarray(end + 1);
      command = true;
    }
    while (!done && buffer.length >= 4) {
      const length = buffer.readUInt32BE(0);
      if (buffer.length < 4 + length) return;
      buffer = buffer.subarray(4);
      if (length === 0) {
        done = true;
        onBytes(Buffer.concat(parts));
        socket.write(reply);
        return;
      }
      parts.push(buffer.subarray(0, length));
      buffer = buffer.subarray(length);
    }
  });
}
test('FILE-001 LP-10/12: scanner recognizes a fragmented null-terminated PONG without waiting for EOF', async () => {
  await scannerServer(
    (socket) =>
      socket.once('data', () => {
        socket.write('PO');
        setImmediate(() => socket.write(Buffer.from('NG\0')));
      }),
    async (scanner) => assert.equal(await scanner.ready(), true),
  );
});
test('FILE-001 LP-10: real TCP framing sends every INSTREAM byte and accepts only the clean response', async () => {
  const content = Buffer.alloc(150000, 65);
  let observed;
  await scannerServer(
    (socket) =>
      streamReply(socket, Buffer.from('stream: OK\0'), (bytes) => {
        observed = bytes;
      }),
    async (scanner) => assert.equal(await scanner.scan(content), 'clean'),
  );
  assert.deepEqual(observed, content);
});
test('FILE-001 LP-10: infected results remain infected and malformed success-like text fails closed', async () => {
  await scannerServer(
    (socket) => streamReply(socket, Buffer.from('stream: Eicar-Test-Signature FOUND\0')),
    async (scanner) => assert.equal(await scanner.scan(Buffer.from('synthetic')), 'infected'),
  );
  for (const result of ['stream: ERROR OK\0', 'stream: OK then error\0', 'garbage OK\0'])
    await scannerServer(
      (socket) => streamReply(socket, Buffer.from(result)),
      async (scanner) =>
        assert.rejects(
          () => scanner.scan(Buffer.from('synthetic')),
          (e) => e.code === 'DEPENDENCY_UNAVAILABLE',
        ),
    );
});
test('FILE-001 LP-10/12: peer closure without a response is unavailable and cannot leave a probe hanging', async () => {
  await scannerServer(
    (socket) => socket.once('data', () => socket.end()),
    async (scanner) => {
      assert.equal(await scanner.ready(), false);
      await assert.rejects(
        () => scanner.scan(Buffer.from('synthetic')),
        (e) => e.code === 'DEPENDENCY_UNAVAILABLE',
      );
    },
  );
});
test('FILE-001 LP-10: oversized scanner responses are rejected', async () => {
  await scannerServer(
    (socket) => socket.once('data', () => socket.write(Buffer.alloc(5000, 65))),
    async (scanner) =>
      assert.rejects(
        () => scanner.scan(Buffer.from('synthetic')),
        (e) => e.code === 'DEPENDENCY_UNAVAILABLE',
      ),
  );
});

test('FILE-004 LP-10: AWS SDK conditional-write and read wire contract (local protocol fixture)', async () => {
  const http = require('node:http'),
    { S3ObjectStore } = require('../src/storage.js'),
    objects = new Map();
  let conditional;
  const server = http.createServer(async (req, res) => {
    const objectPath = new URL(req.url, 'http://fixture').pathname;
    if (req.method === 'HEAD') {
      res.writeHead(200);
      res.end();
      return;
    }
    if (req.method === 'PUT') {
      conditional = req.headers['if-none-match'];
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (objects.has(objectPath)) {
        res.writeHead(412, { 'Content-Type': 'application/xml' });
        res.end('<Error><Code>PreconditionFailed</Code></Error>');
        return;
      }
      objects.set(objectPath, Buffer.concat(chunks));
      res.writeHead(200, { ETag: '"synthetic"' });
      res.end();
      return;
    }
    const bytes = objects.get(objectPath);
    res.writeHead(bytes ? 200 : 404, { 'Content-Type': 'application/octet-stream' });
    res.end(bytes);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const store = new S3ObjectStore({
      S3_ENDPOINT: 'http://127.0.0.1:' + server.address().port,
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'synthetic-contract',
      S3_ACCESS_KEY_ID: 'synthetic-key',
      S3_SECRET_ACCESS_KEY: 'synthetic-secret',
    }),
    content = Buffer.from('private fixture');
  try {
    assert.equal(await store.ready(), true);
    await store.put('accounts/fixture/one', content, 'application/pdf');
    assert.equal(conditional, '*');
    await assert.rejects(() =>
      store.put('accounts/fixture/one', Buffer.from('replacement'), 'application/pdf'),
    );
    assert.deepEqual(await store.read('accounts/fixture/one'), content);
  } finally {
    store.client.destroy();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
test('AUTH-009 LP-08: SMTP STARTTLS validates the certificate, authenticates and delivers only to a local protocol fixture', async () => {
  const fs = require('node:fs'),
    path = require('node:path'),
    tls = require('node:tls'),
    { spawnSync } = require('node:child_process'),
    { SmtpRecovery } = require('../src/recovery.js');
  const folder = path.resolve(__dirname, '../fixtures');
  fs.mkdirSync(folder, { recursive: true });
  const cert = path.join(folder, 'smtp.cert.pem'),
    key = path.join(folder, 'smtp.key.pem');
  const gitOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe',
    openssl = fs.existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl';
  const generated = spawnSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 },
  );
  assert.equal(generated.status, 0, 'OpenSSL is required for the isolated TLS protocol check.');
  fs.chmodSync(key, 0o600);
  const secureContext = tls.createSecureContext({
      key: fs.readFileSync(key),
      cert: fs.readFileSync(cert),
    }),
    connections = new Set(),
    messages = [];
  const server = net.createServer((socket) => {
    connections.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => connections.delete(socket));
    socket.write('220 localhost ESMTP synthetic protocol fixture\r\n');
    function listen(stream, encrypted) {
      let buffer = '',
        dataMode = false,
        body = '',
        authenticated = false;
      const received = (bytes) => {
        buffer += bytes.toString();
        for (;;) {
          const end = buffer.indexOf('\r\n');
          if (end < 0) return;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (dataMode) {
            if (line === '.') {
              messages.push(body);
              body = '';
              dataMode = false;
              stream.write('250 accepted locally\r\n');
            } else body += line + '\n';
            continue;
          }
          if (/^EHLO|^HELO/.test(line))
            stream.write(
              encrypted
                ? '250-localhost\r\n250 AUTH PLAIN\r\n'
                : '250-localhost\r\n250 STARTTLS\r\n',
            );
          else if (line === 'STARTTLS') {
            stream.removeListener('data', received);
            stream.write('220 begin TLS\r\n');
            const secured = new tls.TLSSocket(stream, { isServer: true, secureContext });
            secured.on('error', () => {});
            connections.add(secured);
            secured.on('close', () => connections.delete(secured));
            listen(secured, true);
            return;
          } else if (line.startsWith('AUTH PLAIN ')) {
            authenticated =
              encrypted &&
              Buffer.from(line.slice(11), 'base64').toString() ===
                '\0synthetic-user\0synthetic-password';
            stream.write(authenticated ? '235 authenticated\r\n' : '535 invalid credentials\r\n');
          } else if (line.startsWith('MAIL FROM:') || line.startsWith('RCPT TO:'))
            stream.write(authenticated ? '250 accepted\r\n' : '530 authentication required\r\n');
          else if (line === 'DATA') {
            dataMode = true;
            stream.write('354 end with dot\r\n');
          } else if (line === 'QUIT') {
            stream.end('221 closing\r\n');
            return;
          } else stream.write('250 OK\r\n');
        }
      };
      stream.on('data', received);
    }
    listen(socket, false);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const c = {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: server.address().port,
    SMTP_USER: 'synthetic-user',
    SMTP_PASSWORD: 'synthetic-password',
    SMTP_FROM: 'fixture@example.test',
    SMTP_TLS_SERVERNAME: 'localhost',
  };
  const message = {
    id: 'fixture',
    to: 'recipient@example.test',
    url: 'https://example.test/reset-password#token=synthetic',
  };
  try {
    const untrusted = new SmtpRecovery(c);
    await assert.rejects(() => untrusted.send(message));
    assert.equal(messages.length, 0);
    const trusted = new SmtpRecovery({ ...c, SMTP_TLS_CA_FILE: cert });
    await trusted.send(message);
    assert.equal(messages.length, 1);
    assert(messages[0].includes(message.url));
    await assert.rejects(() =>
      new SmtpRecovery({ ...c, SMTP_TLS_CA_FILE: cert, SMTP_PASSWORD: 'wrong' }).send(message),
    );
    assert.equal(messages.length, 1);
  } finally {
    for (const connection of connections) connection.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});
