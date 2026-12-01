import { z } from 'zod';
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[ ()-]/g, ''))
  .pipe(z.union([z.literal(''), z.string().regex(/^\+[1-9]\d{6,14}$/)]));
const email = z.union([z.literal(''), z.email().max(254)]).transform((v) => v.trim().toLowerCase());
export const contactInput = z
  .object({
    phone,
    email,
    preferredChannel: z.enum(['sms', 'email']),
    language: z
      .string()
      .min(2)
      .max(35)
      .refine((v) => {
        try {
          new Intl.Locale(v);
          return true;
        } catch {
          return false;
        }
      }),
  })
  .strict()
  .refine((v) => Boolean(v.phone || v.email), 'A usable contact is required.')
  .refine(
    (v) => (v.preferredChannel === 'sms' ? Boolean(v.phone) : Boolean(v.email)),
    'Preferred channel needs its contact.',
  );
const identifier = z.string().trim().max(100).regex(/^[A-Za-z0-9 ./-]*$/);
export const tenantInput = z
  .object({
    fullName: z.string().trim().min(1).max(200),
    nin: identifier.optional(),
    tin: identifier.optional(),
    phone,
    email,
    preferredChannel: z.enum(['sms', 'email']),
    language: z
      .string()
      .min(2)
      .max(35)
      .refine((v) => {
        try {
          new Intl.Locale(v);
          return true;
        } catch {
          return false;
        }
      }),
  })
  .strict()
  .refine((v) => Boolean(v.phone || v.email), 'A usable contact is required.')
  .refine(
    (v) => (v.preferredChannel === 'sms' ? Boolean(v.phone) : Boolean(v.email)),
    'Preferred channel needs its contact.',
  );
export const tenantFilter = z
  .object({
    after: z.uuid().optional(),
    search: z.string().trim().max(200).optional(),
    state: z.enum(['prospect', 'active', 'notice_given', 'past', 'blacklisted']).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
  })
  .strict();
export const tenantState = z
  .object({
    state: z.enum(['prospect', 'active', 'notice_given', 'past', 'blacklisted']),
    reason: z.string().trim().min(3).max(500),
    confirmed: z.literal(true),
  })
  .strict();
export const tenantReason = z
  .object({ reason: z.string().trim().min(3).max(500), confirmed: z.literal(true) })
  .strict();
export const identityInput = z
  .object({
    documentType: z.enum(['national_id', 'passport']),
    issuingCountry: z.string().regex(/^[A-Z]{2}$/),
    identifier: z
      .string()
      .trim()
      .min(3)
      .max(100)
      .regex(/^[A-Za-z0-9 ./-]+$/)
      .refine(
        (value) => value.replace(/[^A-Za-z0-9]/g, '').length >= 3,
        'Enter a usable identifier.',
      ),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export const verificationInput = z
  .object({
    documentId: z.uuid(),
    result: z.enum(['pending', 'verified', 'rejected']),
    notes: z.string().trim().max(1000).default(''),
    confirmed: z.literal(true),
  })
  .strict();
export const exceptionInput = tenantReason
  .extend({ expiresAt: z.iso.datetime({ offset: true }).nullable() })
  .strict();
export const attachmentInput = z.object({ documentId: z.uuid(), fileId: z.uuid() }).strict();
export const tenantInvite = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((v) => v.trim().toLowerCase()),
  })
  .strict();
export const noFields = z.object({}).strict();
