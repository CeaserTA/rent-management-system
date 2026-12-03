import { z } from 'zod';
const text = z.string().trim().min(1).max(200);
export const email = z
  .email()
  .max(254)
  .transform((value) => value.trim().toLowerCase());
const timezone = z
  .string()
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'A valid timezone is required.');
const locale = z
  .string()
  .max(30)
  .refine((value) => {
    try {
      new Intl.Locale(value);
      return true;
    } catch {
      return false;
    }
  });
export const accountProfile = z
  .object({ name: text, defaultCurrency: z.string().regex(/^[A-Z]{3}$/), timezone, locale })
  .strict();
export const provisionInput = accountProfile
  .extend({
    planId: z.string().min(1).max(16).optional(),
    billingInterval: z.enum(['monthly','yearly']).optional(),
    principalEmail: email,
    principalName: text,
    landlordLegalName: text,
    partyType: z.enum(['person', 'organization']).default('person'),
  })
  .strict();
export const grantInput = z
  .object({
    permission: z.enum([
      'foundation.read',
      'files.read',
      'files.upload',
      'files.identity',
      'audit.read',
      'ownership.read',
      'ownership.manage',
      'properties.read',
      'properties.manage',
      'ownership.activate',
      'tenants.read',
      'tenants.manage',
      'tenants.identity',
      'tenants.verify',
      'tenants.invite',
      'leases.read',
      'leases.manage',
      'leases.activate',
      'leases.documents',
      'moveouts.manage',
      'invoices.read',
      'invoices.generate',
      'invoices.manage',
      'invoices.correct',
      'payments.read',
      'payments.record',
      'payments.refund',
      'deposits.read',
      'deposits.record',
      'deposits.refund',
      'moveouts.close',
      'expenses.read',
      'expenses.manage',
      'expenses.approve',
      'reports.read',
      'reports.issue',
      'reports.export',
    ]),
    resourceId: z.uuid().nullable().default(null),
  })
  .strict();
export const grantsInput = z.object({ grants: z.array(grantInput).max(64) }).strict();
export const invitationInput = grantsInput
  .extend({
    email,
    displayName: text,
    role: z.enum(['accountant', 'assistant', 'coowner']),
    ownershipPartyId: z.uuid().nullable().default(null),
  })
  .strict();
export const partyInput = z
  .object({
    partyType: z.enum(['person', 'organization']),
    legalName: text,
    email: z.union([email, z.literal('')]).default(''),
    phone: z.string().trim().max(40).default(''),
    address: z.string().trim().max(500).default(''),
    operatingLandlord: z.boolean().default(false),
  })
  .strict();
export const partyUpdate = partyInput
  .extend({ state: z.enum(['active', 'archived']).default('active') })
  .strict();
export const invitationToken = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
  .strict();
export const acceptInvitation = invitationToken
  .extend({ password: z.string().min(12).max(128).optional() })
  .strict();
export type Grant = z.infer<typeof grantInput>;

export const memberUpdate = grantsInput
  .extend({
    role: z.enum(['accountant', 'assistant', 'coowner']).optional(),
    ownershipPartyId: z.uuid().nullable().optional(),
  })
  .strict();
export const revokeInput = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export const accountPageInput = z.object({ after: z.uuid().optional() }).strict();
