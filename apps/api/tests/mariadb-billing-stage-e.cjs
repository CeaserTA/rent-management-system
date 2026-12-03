const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const { MariaDbDatabase } = require(path.resolve(__dirname, '../dist/src/mariadb-database.js'));
const { EnquiriesService, publicEnquiryInput } = require(path.resolve(__dirname, '../dist/src/enquiries.js'));

const testUrl = process.env.MARIADB_TEST_URL;
const mariaTest = testUrl?.startsWith('mysql://') ? test : test.skip;

let db, enquiries, opCtx, nonAdminCtx;
const createdEnquiries = [];
const createdUsers = [];

const dummyConfig = {
  AUTH_TOKEN_PEPPER: 'stage-e-test-pepper-at-least-32-characters-long',
};

async function makeUser(isOperator) {
  const userId = randomUUID();
  const familyId = randomUUID();
  await db.query(
    "INSERT INTO users(id,normalized_login,password_hash,display_name,status,auth_version,credential_state) VALUES($1,$2,'hash',$3,'active',1,'ready')",
    [userId, `${isOperator ? 'op' : 'usr'}-${userId.slice(0, 8)}@stagee.invalid`, isOperator ? 'StageE Op' : 'StageE User'],
  );
  if (isOperator) {
    await db.query(
      "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
      [userId],
    );
  }
  await db.query(
    'INSERT INTO session_families(id,user_id,expires_at) VALUES($1,$2,DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 7 DAY))',
    [familyId, userId],
  );
  createdUsers.push(userId);
  return { userId, familyId, authVersion: 1, contextType: isOperator ? 'platform' : 'membership' };
}

test.before(async () => {
  if (!testUrl?.startsWith('mysql://')) return;
  db = new MariaDbDatabase(testUrl);
  enquiries = new EnquiriesService(db, dummyConfig);
  opCtx = await makeUser(true);
  nonAdminCtx = await makeUser(false);
});

test.after(async () => {
  if (!db) return;
  try {
    await db.query('SET FOREIGN_KEY_CHECKS=0');
    for (const id of createdEnquiries) {
      await db.query('DELETE FROM contact_enquiries WHERE id=$1', [id]).catch(() => {});
    }
    for (const uid of createdUsers) {
      await db.query('DELETE FROM platform_operator_grants WHERE user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM session_families WHERE user_id=$1', [uid]).catch(() => {});
      await db.query('DELETE FROM users WHERE id=$1', [uid]).catch(() => {});
    }
    await db.query('SET FOREIGN_KEY_CHECKS=1');
  } finally {
    await db.close();
  }
});

mariaTest('Contact form validation, trimming, honeypot suppression, and plain-text storage work safely', async () => {
  // Rejects invalid email and too-short message
  assert.throws(() => publicEnquiryInput.parse({ name: 'A', email: 'bad', message: 'short' }));

  // Honeypot silently accepts without inserting a row
  const honeypotIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const hpInput = publicEnquiryInput.parse({
    source: 'general',
    name: 'Bot Sender',
    email: 'bot@example.invalid',
    message: 'Buy cheap links right now please!',
    website: 'https://spam.example',
  });
  const hpRes = await enquiries.submitPublic(hpInput, honeypotIp, 'BotUA/1.0');
  assert.equal(hpRes.accepted, true);
  assert.equal(hpRes.id, null);

  // Valid submission trims fields, stores literal HTML safely, and stores hashed IP (32 bytes)
  const validIp = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  const parsed = publicEnquiryInput.parse({
    source: 'enterprise',
    name: '  <script>alert(1)</script> Jane Doe  ',
    email: '  JANE@EXAMPLE.INVALID  ',
    phone: ' +256700111222 ',
    company: '  Acme Estates  ',
    unitCount: 180,
    message: '  We manage 180 units across 4 buildings and need Enterprise pricing.  ',
  });
  const saved = await enquiries.submitPublic(parsed, validIp, 'Mozilla/5.0');
  assert.equal(saved.accepted, true);
  assert.ok(saved.id);
  createdEnquiries.push(saved.id);

  const raw = (await db.query('SELECT name,email,company,unit_count,OCTET_LENGTH(request_ip_hash) AS ip_len FROM contact_enquiries WHERE id=$1', [saved.id])).rows[0];
  assert.equal(raw.name, '<script>alert(1)</script> Jane Doe');
  assert.equal(raw.email, 'jane@example.invalid');
  assert.equal(raw.company, 'Acme Estates');
  assert.equal(Number(raw.unit_count), 180);
  assert.equal(Number(raw.ip_len), 32);
});

mariaTest('Per-IP rate limiting blocks the 6th enquiry within 15 minutes with 429 RATE_LIMITED', async () => {
  const rateIp = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
  for (let i = 1; i <= 5; i++) {
    const input = publicEnquiryInput.parse({
      source: 'general',
      name: `Rate User ${i}`,
      email: `rate${i}@example.invalid`,
      message: `Enquiry number ${i} testing per-IP rate limiting.`,
    });
    const res = await enquiries.submitPublic(input, rateIp, 'TestUA');
    createdEnquiries.push(res.id);
  }
  const sixth = publicEnquiryInput.parse({
    source: 'general',
    name: 'Rate User 6',
    email: 'rate6@example.invalid',
    message: 'Sixth enquiry within 15 minutes must be rate limited.',
  });
  await assert.rejects(
    enquiries.submitPublic(sixth, rateIp, 'TestUA'),
    (e) => e.status === 429 && e.code === 'RATE_LIMITED',
  );
});

mariaTest('Non-admins are denied admin enquiry endpoints; admin status workflow, assignment, notes, filters and audit work', async () => {
  // Create a fresh enterprise enquiry
  const ip = `198.51.100.${Math.floor(Math.random() * 50) + 201}`;
  const created = await enquiries.submitPublic(
    publicEnquiryInput.parse({
      source: 'enterprise',
      name: 'Workflow Landlord',
      email: 'workflow@example.invalid',
      company: 'Skyline Towers',
      unitCount: 200,
      message: 'Looking for an Enterprise deployment for Skyline Towers.',
    }),
    ip,
    'TestUA',
  );
  createdEnquiries.push(created.id);

  // Non-admin denied on all admin endpoints
  await assert.rejects(enquiries.summary(nonAdminCtx), (e) => e.status === 403);
  await assert.rejects(enquiries.list(nonAdminCtx, { limit: 20 }), (e) => e.status === 403);
  await assert.rejects(enquiries.detail(nonAdminCtx, created.id), (e) => e.status === 403);
  await assert.rejects(enquiries.update(nonAdminCtx, created.id, { status: 'in_progress' }, randomUUID()), (e) => e.status === 403);

  // Admin summary & filtered search
  const sum = await enquiries.summary(opCtx);
  assert.ok(sum.newCount >= 1);
  const listed = await enquiries.list(opCtx, { source: 'enterprise', status: 'new', q: 'Skyline', limit: 20 });
  assert.ok(listed.items.some((i) => i.id === created.id));

  // Assigning to non-operator is rejected
  await assert.rejects(
    enquiries.update(opCtx, created.id, { assignedTo: nonAdminCtx.userId }, randomUUID()),
    /active platform administrator/i,
  );

  // Move to in_progress + assign to operator + add internal note
  const step1 = await enquiries.update(
    opCtx,
    created.id,
    { status: 'in_progress', assignedTo: opCtx.userId, internalNotes: 'Called landlord, sending proposal.' },
    randomUUID(),
  );
  assert.equal(step1.status, 'in_progress');
  assert.equal(step1.assignedTo, opCtx.userId);
  assert.equal(step1.internalNotes, 'Called landlord, sending proposal.');
  assert.equal(step1.resolvedAt, null);

  // Resolve -> sets resolvedAt
  const step2 = await enquiries.update(opCtx, created.id, { status: 'resolved' }, randomUUID());
  assert.equal(step2.status, 'resolved');
  assert.ok(step2.resolvedAt);

  // Mark as spam -> clears resolvedAt
  const step3 = await enquiries.update(opCtx, created.id, { status: 'spam' }, randomUUID());
  assert.equal(step3.status, 'spam');
  assert.equal(step3.resolvedAt, null);

  // Detail includes audit history for status, assignedTo, internalNotes
  const detail = await enquiries.detail(opCtx, created.id);
  const auditedFields = new Set(detail.audit.map((a) => a.field));
  assert.ok(auditedFields.has('status'));
  assert.ok(auditedFields.has('assignedTo'));
  assert.ok(auditedFields.has('internalNotes'));
});
