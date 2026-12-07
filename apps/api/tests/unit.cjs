const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../src/config.js');
const {
  passwordHash,
  verifyPassword,
  opaque,
  tokenHash,
  encrypt,
  decrypt,
  accessToken,
  verifyAccess,
  csrf,
  verifyCsrf,
  canonical,
} = require('../src/crypto.js');
const { parse, loginInput, fileIntentInput, expectedVersion } = require('../src/contracts.js');
const { contentMatches } = require('../src/storage.js');
const { randomUUID } = require('node:crypto');
const env = {
  WEB_ORIGIN: 'http://127.0.0.1:3000',
  DATABASE_URL: 'postgresql://test@127.0.0.1/test',
  AUTH_JWT_SECRET: 'a'.repeat(43),
  AUTH_TOKEN_PEPPER: 'b'.repeat(43),
};
const c = config(env);
test('LP-06 configuration: missing or placeholder secrets fail startup', () => {
  assert.throws(() => config({}), /configuration/);
  assert.throws(() => config({ ...env, AUTH_TOKEN_PEPPER: env.AUTH_JWT_SECRET }), /Distinct/);
  assert.throws(() => config({ ...env, NODE_ENV: 'production' }), /Production/);
  const cron = config({ ...env, BACKGROUND_JOBS: 'database-cron', REDIS_URL: 'not-used' });
  assert.equal(cron.BACKGROUND_JOBS, 'database-cron');
  const unscannedMaria = config({
    ...env,
    DATABASE_URL: 'mysql://test@127.0.0.1/test',
    FILE_SCAN_MODE: 'unscanned',
  });
  assert.equal(unscannedMaria.FILE_SCAN_MODE, 'unscanned');
  assert.throws(() => config({ ...env, FILE_SCAN_MODE: 'unscanned' }), /MariaDB schema/);
  assert.equal(config({ ...env, PORT: '4321' }).API_PORT, 4321);
});
test('AUTH-001 LP-08: salted scrypt password verification and mismatch', async () => {
  const hash = await passwordHash('synthetic-password');
  assert.equal(await verifyPassword('synthetic-password', hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
  assert.notEqual(hash, await passwordHash('synthetic-password'));
  assert(!hash.includes('synthetic-password'));
});
test('AUTH-002 LP-08: access tokens enforce signature, issuer and expiration', async () => {
  const claims = { sub: randomUUID(), sid: randomUUID(), uv: 1 };
  const token = await accessToken(claims, c);
  assert.equal((await verifyAccess(token, c)).sub, claims.sub);
  await assert.rejects(() => verifyAccess(token + 'x', c));
  await assert.rejects(() => verifyAccess(token, { ...c, JWT_AUDIENCE: 'other' }));
  const { SignJWT } = await import('jose');
  const expired = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(c.JWT_ISSUER)
    .setAudience(c.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(Buffer.from(c.AUTH_JWT_SECRET));
  await assert.rejects(() => verifyAccess(expired, c));
});
test('AUTH-009 LP-08: opaque recovery tokens are hashed and encrypted independently', () => {
  const token = opaque();
  assert.equal(token.length, 43);
  assert.notEqual(tokenHash(token, c), token);
  const encoded = encrypt(token, c);
  assert(!encoded.includes(token));
  assert.equal(decrypt(encoded, c), token);
  assert.throws(() => decrypt(encoded.slice(0, -2) + 'zz', c));
});
test('AUTH-002 LP-08: double-submit verification is signed and cannot be substituted', () => {
  const token = csrf(c);
  assert.doesNotThrow(() => verifyCsrf(token, token, c));
  assert.throws(() => verifyCsrf('forged.value', 'forged.value', c));
  assert.throws(() => verifyCsrf(token, csrf(c), c));
});
test('AUTH-004 ACC-005 LP-08: request allowlists reject scope and role injection', () => {
  assert.throws(() =>
    parse(loginInput, { email: 'user@example.test', password: 'p', accountId: randomUUID() }),
  );
  assert.throws(() =>
    parse(fileIntentInput, {
      parentId: randomUUID(),
      filename: '../secret.pdf',
      contentType: 'application/pdf',
      byteSize: 1,
      sha256: 'a'.repeat(64),
      sensitivity: 'standard',
    }),
  );
});
test('FILE-001 LP-10: file signatures and declared type must agree', () => {
  assert(contentMatches(Buffer.from('%PDF-1.7\n'), 'application/pdf'));
  assert(!contentMatches(Buffer.from('<html>'), 'application/pdf'));
  assert(!contentMatches(Buffer.from('%PDF-1.7'), 'image/png'));
});
test('LP-09 request canonicalization is stable; stale versions require explicit precondition', () => {
  assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }));
  assert.equal(expectedVersion('"12"'), 12);
  assert.throws(() => expectedVersion(undefined));
});
test('TEN-001 Phase 5C: parse returns plain-language field-specific validation errors instead of generic request text', () => {
  const { tenantInput } = require('../src/tenant-contracts');
  try {
    parse(tenantInput, { fullName: 'Amina', phone: '', email: '', preferredChannel: 'sms', language: 'en' });
    assert.fail('Expected validation error');
  } catch (err) {
    assert.equal(err.code, 'INVALID_REQUEST');
    assert.equal(err.fields?.phone, 'Enter a phone number to use SMS as the preferred contact channel.');
    assert(!err.message.includes('Check request fields'));
  }
  try {
    parse(tenantInput, { fullName: 'Amina', phone: '', email: '', preferredChannel: 'email', language: 'en' });
    assert.fail('Expected validation error');
  } catch (err) {
    assert.equal(err.fields?.email, 'Enter an email address to use Email as the preferred contact channel.');
    assert(!err.message.includes('Check request fields'));
  }
});
