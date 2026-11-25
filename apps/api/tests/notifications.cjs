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
  tenantPassword = crypto.randomBytes(24).toString('base64url'),
  identifier = 'SYNTHETIC-P8-' + run,
  spool = path.resolve('../../.cache/phase8/invitations', run);

let admin, lock, app, s, c, url, operator, owner, other, staff, portal, account, otherAccount;
let property, unit, tenant, lease, invoiceId;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(d, days) {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function request(route, { token, body, headers = {}, method } = {}) {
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
    for (const directory of [
      spool,
      path.resolve('../../.cache/phase2/invitations'),
      path.resolve('../../.cache/phase4/invitations'),
      path.resolve('../../.cache/phase6/invitations'),
      path.resolve('../../.cache/phase7/invitations'),
    ]) {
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
    name: 'Synthetic Phase 8 property ' + run,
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

  const u = await cmd(pr + '/' + p.id + '/units', {
    name: 'Unit 801',
    floorWing: '8th floor',
    bedrooms: 2,
    bathrooms: '2.0',
    baseRent: '500000',
    defaultDeposit: '500000',
  });
  assert.equal(u.status, 201, JSON.stringify(u));
  return { ...p, unit: u.data };
}

const lRoot = () => '/accounts/' + account + '/leases';

async function leaseCreate(unitId, tenantId, rent = '500000', startOn = '2026-01-01', endExclusive = '2026-07-01') {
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
    },
    reason: 'Synthetic lease terms ' + run,
  });
  assert.equal(draft.status, 201, JSON.stringify(draft));
  return draft.data;
}

async function leaseActivate(id) {
  const l = (await request(lRoot() + '/' + id, { token: owner.token })).data;
  const act = await cmd(
    lRoot() + '/' + id + '/activate',
    { reason: 'Synthetic Phase 8 activation', confirmed: true },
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
  await lock.query('SELECT pg_advisory_lock(784012351)');

  for (const kind of ['login', 'invite-inspect', 'invite-accept']) {
    await admin.query('DELETE FROM auth_rate_limits WHERE key_hash=$1', [
      tokenHash(kind + ':127.0.0.1', c),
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

  const email = 'phase8-' + run + '@example.test';
  const made = await cmd(
    '/platform/accounts',
    {
      name: 'Synthetic Phase 8 account ' + run,
      principalEmail: email,
      principalName: 'Synthetic Phase 8 landlord',
      landlordLegalName: 'Synthetic Phase 8 legal landlord',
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
      name: 'Other Phase 8 account ' + run,
      principalEmail: 'other-p8-' + run + '@example.test',
      principalName: 'Other landlord P8',
      landlordLegalName: 'Other legal landlord P8',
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
  const otherIdentity = await login('other-p8-' + run + '@example.test', password);
  other = await scope(otherIdentity, otherAccount);

  // Staff invitation
  const staffEmail = 'staff-p8-' + run + '@example.test';
  const staffInvite = await cmd(
    '/accounts/' + account + '/invitations',
    {
      email: staffEmail,
      displayName: 'Staff P8',
      role: 'accountant',
      grants: [
        { permission: 'invoices.read', resourceId: null },
        { permission: 'leases.read', resourceId: null },
        { permission: 'tenants.read', resourceId: null },
        { permission: 'properties.read', resourceId: null },
        { permission: 'payments.read', resourceId: null },
        { permission: 'payments.record', resourceId: null },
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

  // Create tenant
  tenant = await make();
  assert.equal((await recordIdentity(tenant.id)).status, 201);
  assert.equal((await verifyIdentity(tenant.id)).status, 201);

  // Tenant portal invitation
  const tRow = await detail(tenant.id);
  const tInvite = await cmd(
    tRoot() + '/' + tenant.id + '/portal-invitations',
    { email: tenant.email },
    tRow.version,
    owner.token,
  );
  assert.equal(tInvite.status, 201);
  const rawToken = await tokenFor(tInvite.data.id);
  assert.equal(
    (await request('/invitations/accept', { body: { token: rawToken, password: tenantPassword } })).status,
    200,
  );
  const tenantIdentity = await login(tenant.email, tenantPassword);
  portal = await scope(tenantIdentity, account, 'tenant', tenant.id);

  // Asset and Lease
  const p = await asset();
  property = p.id;
  unit = p.unit.id;

  const lDraft = await leaseCreate(unit, tenant.id, '500000', '2026-01-01', '2026-07-01');
  lease = lDraft.id;
  await leaseActivate(lease);

  // Fetch created invoice (oldest first)
  const invRes = await admin.query(
    "SELECT id FROM rent_invoices WHERE account_id = $1 AND lease_id = $2 ORDER BY due_on ASC LIMIT 1",
    [account, lease],
  );
  assert(invRes.rows.length >= 1);
  invoiceId = invRes.rows[0].id;
});

after(async () => {
  if (lock) {
    await lock.query('SELECT pg_advisory_unlock(784012351)');
    lock.release();
  }
  await admin?.end();
  await app?.close();
  await s?.db?.close();
});

test('AUTH-004 ACC-002 NOT-001 NOT-002 LP-34: anonymous, cross-account and tenant access to SMS configuration is denied', async () => {
  // Anonymous
  const anon = await request('/accounts/' + account + '/notifications/config');
  assert.equal(anon.status, 401);

  // Tenant portal
  const ten = await request('/accounts/' + account + '/notifications/config', { token: portal.token });
  assert.equal(ten.status, 403);

  // Cross-account
  const cross = await request('/accounts/' + account + '/notifications/config', { token: other.token });
  assert.equal(cross.status, 404);

  // Landlord succeeds with default mock driver
  const ok = await request('/accounts/' + account + '/notifications/config', { token: owner.token });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.providerDriver, 'mock');
  assert.equal(ok.data.isActive, true);
});

test('NOT-001 NOT-002 NOT-014 NOT-015 LP-34: SMS config update, test allowlist filtering and provider-independent dispatch', async () => {
  // Update SMS config with sender ID and test allowlist
  const up = await cmd(
    '/accounts/' + account + '/notifications/config',
    {
      providerDriver: 'mock',
      senderId: 'ESTATE',
      testAllowlist: ['+256700000001'],
      isActive: true,
    },
    undefined,
    owner.token,
    crypto.randomUUID(),
    'PUT',
  );
  assert.equal(up.status, 200, JSON.stringify(up));
  assert.equal(up.data.senderId, 'ESTATE');
  assert.deepEqual(up.data.testAllowlist, ['+256700000001']);

  // Manual notice to allowlisted number -> sent
  const allowed = await cmd('/accounts/' + account + '/notifications/manual', {
    tenantId: tenant.id,
    recipientPhone: '+256700000001',
    messageBody: 'Hello allowlisted tenant',
  });
  assert.equal(allowed.status, 201, JSON.stringify(allowed));
  assert.equal(allowed.data.status, 'sent');

  // Manual notice to non-allowlisted number -> failed with NOT_IN_TEST_ALLOWLIST
  const blocked = await cmd('/accounts/' + account + '/notifications/manual', {
    tenantId: tenant.id,
    recipientPhone: '+256799999999',
    messageBody: 'Hello non-allowlisted tenant',
  });
  assert.equal(blocked.status, 201, JSON.stringify(blocked));
  assert.equal(blocked.data.status, 'failed');

  // Verify attempt detail
  const detail = await request('/accounts/' + account + '/notifications/' + blocked.data.id, { token: owner.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.attempts.length, 1);
  assert.equal(detail.data.attempts[0].errorCode, 'NOT_IN_TEST_ALLOWLIST');
});

test('NOT-005 NOT-006 NOT-007 NOT-008 NOT-012 LP-35: evaluateReminders generates overdue notice for overdue invoice', async () => {
  const evalRes = await cmd('/accounts/' + account + '/notifications/evaluate-reminders', {
    asOfDate: '2026-01-10',
    confirmed: true,
  });
  assert.equal(evalRes.status, 200, JSON.stringify(evalRes));
  assert(evalRes.data.generated >= 1);

  // Check generated notice
  const list = await request('/accounts/' + account + '/notifications?invoiceId=' + invoiceId, { token: owner.token });
  assert.equal(list.status, 200);
  assert(list.data.items.some((n) => n.eventType === 'overdue_notice' && n.status === 'sent'));
});

test('NOT-012 FRS-6.14 LP-35: dynamic balance recheck suppresses debt notice if invoice was already paid', async () => {
  // Create queued notification for invoiceId
  const notifRes = await admin.query(
    `INSERT INTO notifications(account_id, tenant_id, lease_id, invoice_id, channel, event_type, recipient_phone, message_body, schedule_key, status)
     VALUES($1, $2, $3, $4, 'sms', 'overdue_notice', '+256700000001', 'Overdue rent reminder', $5, 'queued')
     RETURNING id`,
    [account, tenant.id, lease, invoiceId, 'manual:test:recheck:' + crypto.randomUUID()],
  );
  const notifId = notifRes.rows[0].id;

  // Pay invoice in full
  const pay = await cmd('/accounts/' + account + '/payments/cash', {
    leaseId: lease,
    amount: '500000',
    receivedAt: '2026-01-05',
    notes: 'Paying invoice in full',
    confirmed: true,
  });
  assert.equal(pay.status, 201, JSON.stringify(pay));

  // Dispatching notification inside transaction rechecks balance dynamically
  await s.db.tx(async (tx) => {
    await s.notifications.dispatchNotificationTx(tx, account, notifId, crypto.randomUUID());
  }, account);

  const updated = (await admin.query('SELECT status, suppress_reason FROM notifications WHERE id=$1', [notifId])).rows[0];
  assert.equal(updated.status, 'suppressed');
  assert.equal(updated.suppress_reason, 'already_paid_or_settled');
});

test('NOT-012 LP-35: duplicate reminder evaluation commits once using unique schedule_key', async () => {
  const eval1 = await cmd('/accounts/' + account + '/notifications/evaluate-reminders', {
    asOfDate: '2026-01-10',
    confirmed: true,
  });
  assert.equal(eval1.status, 200);

  // Second evaluation on the same date generates 0 duplicates
  const eval2 = await cmd('/accounts/' + account + '/notifications/evaluate-reminders', {
    asOfDate: '2026-01-10',
    confirmed: true,
  });
  assert.equal(eval2.status, 200);
  assert.equal(eval2.data.generated, 0);
});

test('NOT-009 LP-35: recording a cash payment automatically triggers payment_receipt notification', async () => {
  const payRes = await cmd('/accounts/' + account + '/payments/cash', {
    leaseId: lease,
    amount: '100000',
    receivedAt: '2026-01-05',
    notes: 'Testing receipt notification',
    confirmed: true,
  });
  assert.equal(payRes.status, 201, JSON.stringify(payRes));
  const receiptNum = payRes.data.payment.receiptNumber;

  // Verify that receipt notification was automatically generated
  const notifList = await request('/accounts/' + account + '/notifications?eventType=payment_receipt', { token: owner.token });
  assert.equal(notifList.status, 200);
  const receiptNotice = notifList.data.items.find((n) => n.messageBody.includes(receiptNum));
  assert(receiptNotice, 'Payment receipt notification must be created');
  assert.equal(receiptNotice.status, 'sent');
  assert(receiptNotice.messageBody.includes('100000'));
});

test('NOT-011 NOT-013 LP-35: failed notification attempts are recorded and can be retried by landlord/staff', async () => {
  // Temporarily disable provider to force failure
  await cmd(
    '/accounts/' + account + '/notifications/config',
    {
      providerDriver: 'disabled',
      isActive: false,
    },
    undefined,
    owner.token,
    crypto.randomUUID(),
    'PUT',
  );

  const failManual = await cmd('/accounts/' + account + '/notifications/manual', {
    tenantId: tenant.id,
    recipientPhone: '+256700000001',
    messageBody: 'Notice will fail because provider is disabled',
  });
  assert.equal(failManual.status, 201);
  assert.equal(failManual.data.status, 'failed');

  // Re-enable mock driver
  await cmd(
    '/accounts/' + account + '/notifications/config',
    {
      providerDriver: 'mock',
      testAllowlist: ['+256700000001'],
      isActive: true,
    },
    undefined,
    owner.token,
    crypto.randomUUID(),
    'PUT',
  );

  // Retry the failed notice (staff or landlord can retry)
  const retryRes = await cmd(
    '/accounts/' + account + '/notifications/' + failManual.data.id + '/retry',
    { confirmed: true },
    undefined,
    staff.token,
  );
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.data.status, 'sent');

  // Verify attempt count is now 2
  const detail = await request('/accounts/' + account + '/notifications/' + failManual.data.id, { token: owner.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.attempts.length, 2);
  assert.equal(detail.data.attempts[0].status, 'failed');
  assert.equal(detail.data.attempts[1].status, 'sent');
});

test('NOT-011 LP-34 LP-35: webhook callback updates attempt and notification to delivered', async () => {
  const manual = await cmd('/accounts/' + account + '/notifications/manual', {
    tenantId: tenant.id,
    recipientPhone: '+256700000001',
    messageBody: 'Delivery status tracking test',
  });
  assert.equal(manual.status, 201);

  const detail = await request('/accounts/' + account + '/notifications/' + manual.data.id, { token: owner.token });
  const ref = detail.data.attempts[0].providerReference;
  assert(ref);

  // Send provider callback
  const cb = await cmd('/accounts/' + account + '/notifications/sms/callback', {
    providerReference: ref,
    status: 'delivered',
  });
  assert.equal(cb.status, 200);
  assert.equal(cb.data.status, 'delivered');

  const after = await request('/accounts/' + account + '/notifications/' + manual.data.id, { token: owner.token });
  assert.equal(after.data.status, 'delivered');
  assert.equal(after.data.attempts[0].status, 'delivered');
});

test('NOT-014 LP-34: generic HTTP SMS driver configuration works without vendor-specific SDKs', async () => {
  const genericCfg = await cmd(
    '/accounts/' + account + '/notifications/config',
    {
      providerDriver: 'generic_http',
      senderId: 'GENERIC_SMS',
      apiEndpoint: 'https://example.test/sms/send',
      apiKey: 'test-secret-key-12345',
      testAllowlist: ['+256700000001'],
      isActive: true,
    },
    undefined,
    owner.token,
    crypto.randomUUID(),
    'PUT',
  );
  assert.equal(genericCfg.status, 200);
  assert.equal(genericCfg.data.providerDriver, 'generic_http');
  assert.equal(genericCfg.data.apiEndpoint, 'https://example.test/sms/send');
});

test('NOT-011 NOT-015 ACC-002 AUTH-007 LP-35: tenant reads only own notifications and cross-account isolation holds', async () => {
  // Tenant portal reads notifications
  const tList = await request('/accounts/' + account + '/notifications', { token: portal.token });
  assert.equal(tList.status, 200);
  for (const n of tList.data.items) {
    assert.equal(n.tenantId, tenant.id);
  }

  // Cross-account isolation: other landlord cannot list or read this account's notices
  const otherList = await request('/accounts/' + account + '/notifications', { token: other.token });
  assert.equal(otherList.status, 404);
});

test('NOT-014 LP-34: pluggable provider abstraction allows registering custom SMS providers dynamically without rewriting notification functionality', async () => {
  // Register a custom external SMS provider dynamically into the provider registry
  const dispatchedMessages = [];
  const customProvider = {
    name: 'custom_gateway',
    async send(req) {
      dispatchedMessages.push(req);
      return {
        success: true,
        providerReference: 'custom-ref-' + crypto.randomUUID(),
      };
    },
  };
  s.notifications.providers.register(customProvider);
  assert(s.notifications.providers.has('custom_gateway'));

  // Configure account to use the newly registered provider
  const cfg = await cmd(
    '/accounts/' + account + '/notifications/config',
    {
      providerDriver: 'custom_gateway',
      senderId: 'CUSTOM',
      testAllowlist: ['+256700000001'],
      isActive: true,
    },
    undefined,
    owner.token,
    crypto.randomUUID(),
    'PUT',
  );
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.providerDriver, 'custom_gateway');

  // Send a notification through the existing notification workflow
  const notice = await cmd('/accounts/' + account + '/notifications/manual', {
    tenantId: tenant.id,
    recipientPhone: '+256700000001',
    messageBody: 'Notification routed through newly registered provider',
  });
  assert.equal(notice.status, 201);
  assert.equal(notice.data.status, 'sent');

  // Verify that the custom provider handled the send without rewriting any notification functionality
  assert.equal(dispatchedMessages.length, 1);
  assert.equal(dispatchedMessages[0].to, '+256700000001');
  assert.equal(dispatchedMessages[0].text, 'Notification routed through newly registered provider');

  // Verify attempt record captured the custom provider driver
  const detail = await request('/accounts/' + account + '/notifications/' + notice.data.id, { token: owner.token });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.attempts[0].providerDriver, 'custom_gateway');
  assert(detail.data.attempts[0].providerReference.startsWith('custom-ref-'));
});
