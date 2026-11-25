import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import type { Config } from './config.js';
import { dependency } from './errors.js';
function key(c: Config, purpose: string) {
  if (!c.TENANT_IDENTITY_KEY) throw dependency('Protected identity encryption is not configured.');
  return createHash('sha256')
    .update(purpose + ':' + c.TENANT_IDENTITY_KEY)
    .digest();
}
export function identitySeal(value: string, c: Config, aad: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(c, 'tenant-identity-encryption-v1'), iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function identityOpen(value: string, c: Config, aad: string) {
  const body = Buffer.from(value, 'base64url'),
    decipher = createDecipheriv(
      'aes-256-gcm',
      key(c, 'tenant-identity-encryption-v1'),
      body.subarray(0, 12),
    );
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(body.subarray(12, 28));
  return Buffer.concat([decipher.update(body.subarray(28)), decipher.final()]).toString('utf8');
}
export function identityDigest(value: string, c: Config, aad: string) {
  return createHmac('sha256', key(c, 'tenant-identity-index-v1'))
    .update(aad + ':' + value)
    .digest('hex');
}
export function normalizedIdentifier(value: string) {
  return value.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');
}
