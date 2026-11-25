import {
  randomBytes,
  createHmac,
  createHash,
  timingSafeEqual,
  scrypt as nativeScrypt,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import type { ScryptOptions } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.js';
import { unauthorized, bad } from './errors.js';
const scrypt = (password: string, salt: string, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    nativeScrypt(password, salt, length, options, (error, derived) =>
      error ? reject(error) : resolve(derived),
    ),
  );
export function opaque() {
  return randomBytes(32).toString('base64url');
}
export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
export function tokenHash(token: string, c: Config) {
  return createHmac('sha256', c.AUTH_TOKEN_PEPPER).update(token).digest('hex');
}
export function secureEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  })) as Buffer;
  return 'scrypt$32768$8$3$' + salt + '$' + key.toString('hex');
}
const DUMMY = 'scrypt$32768$8$3$00000000000000000000000000000000$' + '00'.repeat(64);
export async function verifyPassword(password: string, encoded?: string) {
  const parts = (encoded ?? DUMMY).split('$');
  if (
    parts.length !== 6 ||
    parts[0] !== 'scrypt' ||
    parts[1] !== '32768' ||
    parts[2] !== '8' ||
    parts[3] !== '3'
  )
    return false;
  const derived = (await scrypt(password, parts[4], 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  })) as Buffer;
  return secureEqual(derived.toString('hex'), parts[5]) && Boolean(encoded);
}
export type Claims = {
  sub: string;
  sid: string;
  uv: number;
  accountId?: string;
  contextType?: 'membership' | 'tenant';
  contextId?: string;
  gv?: number;
  role?: string;
};
export async function accessToken(claims: Claims, c: Config) {
  const { SignJWT } = await import('jose');
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setIssuer(c.JWT_ISSUER)
    .setAudience(c.JWT_AUDIENCE)
    .setExpirationTime(Math.floor(Date.now() / 1000) + c.ACCESS_TTL_SECONDS)
    .sign(Buffer.from(c.AUTH_JWT_SECRET));
}
const claimsSchema = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  uv: z.number().int().positive(),
  accountId: z.uuid().optional(),
  contextType: z.enum(['membership', 'tenant']).optional(),
  contextId: z.uuid().optional(),
  gv: z.number().int().positive().optional(),
  role: z.string().optional(),
});
export async function verifyAccess(token: string, c: Config): Promise<Claims> {
  try {
    const { jwtVerify } = await import('jose');
    const { payload } = await jwtVerify(token, Buffer.from(c.AUTH_JWT_SECRET), {
      issuer: c.JWT_ISSUER,
      audience: c.JWT_AUDIENCE,
      algorithms: ['HS256'],
      typ: 'JWT',
      requiredClaims: ['sub', 'sid', 'exp', 'iat', 'uv'],
    });
    return claimsSchema.parse(payload);
  } catch {
    throw unauthorized();
  }
}
export function csrf(c: Config) {
  const nonce = opaque();
  return (
    nonce +
    '.' +
    createHmac('sha256', c.AUTH_TOKEN_PEPPER)
      .update('csrf:' + nonce)
      .digest('base64url')
  );
}
export function verifyCsrf(value: string, cookie: string, c: Config) {
  const [nonce, signature, ...extra] = value.split('.');
  if (
    extra.length ||
    !nonce ||
    !signature ||
    !secureEqual(value, cookie) ||
    !secureEqual(
      signature,
      createHmac('sha256', c.AUTH_TOKEN_PEPPER)
        .update('csrf:' + nonce)
        .digest('base64url'),
    )
  )
    throw bad('Invalid request verification token.');
}
export function encrypt(value: string, c: Config) {
  const iv = randomBytes(12),
    key = createHash('sha256')
      .update('recovery-delivery:' + c.AUTH_TOKEN_PEPPER)
      .digest(),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
export function decrypt(value: string, c: Config) {
  const all = Buffer.from(value, 'base64url'),
    key = createHash('sha256')
      .update('recovery-delivery:' + c.AUTH_TOKEN_PEPPER)
      .digest(),
    decipher = createDecipheriv('aes-256-gcm', key, all.subarray(0, 12));
  decipher.setAuthTag(all.subarray(12, 28));
  return Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString('utf8');
}
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  );
}
