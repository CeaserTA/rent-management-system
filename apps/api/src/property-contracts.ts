import { z } from 'zod';
export const businessDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value + 'T00:00:00Z');
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value &&
      value >= '0001-01-01'
    );
  }, 'A real calendar date is required.');
const timezone = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });
const money = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,15})(\.\d{1,4})?$/,
    'Enter a nonnegative decimal amount, up to 4 decimal places.',
  );
export const propertyInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    propertyType: z.enum([
      'apartment_building',
      'single_family',
      'commercial',
      'shopping_mall',
      'compound',
      'other',
    ]),
    addressLine1: z.string().trim().min(1).max(500),
    city: z.string().trim().max(120).optional(),
    district: z.string().trim().max(120).optional(),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    currency: z.string().regex(/^[A-Z]{3}$/),
    timezone,
    totalFloors: z.number().int().min(1).max(2147483647).nullable().optional(),
    totalParkingSlots: z.number().int().min(0).max(2147483647).nullable().optional(),
  })
  .strict();
export const propertyCreateInput = propertyInput.extend({ autoActivateSoleOwner: z.boolean().optional() });

export const unitInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    floorWing: z.string().trim().max(100).default(''),
    roomType: z.enum(['apartment', 'shop', 'office']).optional(),
    bedrooms: z.number().int().min(0).max(2147483647).nullable().default(null),
    bathrooms: z
      .string()
      .regex(/^\d{1,3}(\.\d)?$/)
      .nullable()
      .default(null),
    baseRent: money,
    defaultDeposit: money,
  })
  .strict();
export const arrangementInput = z
  .object({
    effectiveFrom: businessDate,
    effectiveTo: businessDate.nullable().default(null),
    shares: z
      .array(
        z
          .object({
            partyId: z.uuid(),
            percentage: z.string().regex(/^(0|[1-9]\d{0,2})(\.\d{1,6})?$/),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(
    (x) => !x.effectiveTo || x.effectiveTo > x.effectiveFrom,
    'End date must follow start date.',
  )
  .refine(
    (x) => new Set(x.shares.map((s) => s.partyId.toLowerCase())).size === x.shares.length,
    'Each ownership party must be distinct.',
  )
  .refine(
    (x) =>
      x.shares.every((s) => {
        const n = decimalUnits(s.percentage, 6);
        return n > 0n && n <= 100000000n;
      }),
    'Shares must be positive and at most 100%.',
  );
export const activationInput = z
  .object({
    previousId: z.uuid().optional(),
    previousVersion: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (x) => Boolean(x.previousId) === Boolean(x.previousVersion),
    'Previous arrangement and version are required together.',
  );
export const reasonInput = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
export const reservationInput = reasonInput
  .extend({
    tenantId: z.uuid().nullable().optional(),
    startOn: businessDate,
    endExclusive: businessDate,
    expiresAt: z.iso.datetime({ offset: true }),
  })
  .strict()
  .refine((x) => x.endExclusive > x.startOn, {
    path: ['endExclusive'],
    message: 'Reservation end date must be after the start date.',
  });
export const propertyFilter = z
  .object({
    after: z.uuid().optional(),
    ownerId: z.uuid().optional(),
    location: z.string().trim().max(255).optional(),
    occupancy: z.enum(['vacant', 'reserved', 'occupied']).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
    asOf: businessDate.optional(),
  })
  .strict();
export const roomFilter = z
  .object({
    propertyId: z.uuid().optional(),
    roomType: z.enum(['apartment', 'shop', 'office']).optional(),
    occupancy: z.enum(['vacant', 'reserved', 'occupied']).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();
export const emptyInput = z.object({}).strict();
export function decimalUnits(value: string, scale: number): bigint {
  const [whole, fraction = ''] = value.split('.');
  return (
    BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale))
  );
}
