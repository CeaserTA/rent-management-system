import { z } from 'zod';
import { bad } from './errors.js';
export const loginInput = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((s) => s.trim().toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();
export const recoveryRequest = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((s) => s.trim().toLowerCase()),
  })
  .strict();
export const recoveryComplete = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: z.string().min(12).max(128) })
  .strict();
export const contextInput = z
  .object({
    accountId: z.uuid(),
    contextType: z.enum(['membership', 'tenant']),
    contextId: z.uuid(),
  })
  .strict();
export const fileIntentInput = z
  .object({
    parentId: z.uuid(),
    filename: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[^/\\\x00-\x1f]+$/),
    contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
    byteSize: z.number().int().positive(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    sensitivity: z.enum(['standard', 'identity']),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw bad(
      'Check request fields: ' +
        [...new Set(result.error.issues.map((i) => i.path.join('.') || 'request'))].join(', '),
    );
  return result.data;
}
export function uuid(value: string) {
  return parse(z.uuid(), value);
}
export function expectedVersion(value: string | undefined) {
  if (!value || !/^"?[1-9][0-9]*"?$/.test(value))
    throw bad('If-Match with the expected record version is required.');
  const n = Number(value.replaceAll('"', ''));
  if (!Number.isSafeInteger(n)) throw bad();
  return n;
}
