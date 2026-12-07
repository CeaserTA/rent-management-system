import { z } from 'zod';
import { businessDate, decimalUnits } from './property-contracts.js';
const money = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/);
export const leaseTerms = z
  .object({
    billingCycle: z.enum(['weekly', 'monthly', 'quarterly', 'semi_annual', 'annual']),
    rent: money,
    deposit: money,
    dueDay: z.number().int().min(1).max(31).nullable(),
    dueOffset: z.literal(0).nullable(),
    graceDays: z.number().int().min(0).max(365),
    feeEnabled: z.boolean(),
    feeType: z.enum(['fixed', 'percentage']).nullable(),
    feeValue: money,
    prorationRule: z.enum(['none', 'actual_days']),
    advancePeriods: z.number().int().min(0).max(120),
  })
  .strict()
  .superRefine((x, c) => {
    if (
      x.billingCycle === 'weekly'
        ? x.dueDay !== null || x.dueOffset !== 0
        : x.dueDay === null || x.dueOffset !== null
    )
      c.addIssue({
        code: 'custom',
        message: 'Weekly due offset must be zero; longer cycles need a due day only.',
      });
    const fee = decimalUnits(x.feeValue, 4);
    if (
      x.feeEnabled
        ? !x.feeType || fee <= 0n || (x.feeType === 'percentage' && fee > 1000000n)
        : x.feeType !== null || fee !== 0n
    )
      c.addIssue({
        code: 'custom',
        message: 'Choose a one-time fixed or percentage fee, or explicitly disable it.',
      });
  });
const draftFields = z
  .object({
    startOn: businessDate,
    endExclusive: businessDate.nullable(),
    terms: leaseTerms,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
const validRange = (x: { startOn: string; endExclusive: string | null }) =>
  !x.endExclusive || x.endExclusive > x.startOn;
export const leaseDraft = draftFields
  .extend({ tenantId: z.uuid(), unitId: z.uuid() })
  .strict()
  .refine(validRange, { path: ['endExclusive'], message: 'Lease end date must be after the start date.' });
export const leaseEdit = draftFields.refine(validRange, {
  path: ['endExclusive'],
  message: 'Lease end date must be after the start date.',
});
export const leaseRenewal = draftFields
  .extend({ confirmed: z.literal(true) })
  .strict()
  .refine(validRange, { path: ['endExclusive'], message: 'Lease end date must be after the start date.' });
export const leaseAmendment = z
  .object({
    effectiveFrom: businessDate,
    terms: leaseTerms,
    reason: z.string().trim().min(3).max(500),
    confirmed: z.literal(true),
  })
  .strict();
export const leaseAction = z
  .object({ reason: z.string().trim().min(3).max(500), confirmed: z.literal(true) })
  .strict();
export const leaseActivation = leaseAction
  .extend({
    reservationId: z.uuid().optional(),
    reservationVersion: z.number().int().positive().optional(),
  })
  .strict()
  .refine(
    (x) => Boolean(x.reservationId) === Boolean(x.reservationVersion),
    'Reservation ID and version are required together.',
  );
export const leaseFilter = z
  .object({
    after: z.uuid().optional(),
    tenantId: z.uuid().optional(),
    propertyId: z.uuid().optional(),
    unitId: z.uuid().optional(),
    state: z.enum(['draft', 'scheduled', 'active', 'expired', 'cancelled']).optional(),
    expiryOnOrBefore: businessDate.optional(),
  })
  .strict();
export const leaseOptions = z
  .object({ afterTenant: z.uuid().optional(), afterUnit: z.uuid().optional() })
  .strict();
export const scheduleInput = z
  .object({
    count: z.number().int().min(1).max(60),
    afterIndex: z.number().int().min(0).max(12000).default(0),
  })
  .strict();
export const leaseAttachment = z.object({ fileId: z.uuid() }).strict();
export const moveOutInput = z
  .object({
    noticeOn: businessDate,
    intendedVacatingOn: businessDate,
    actualVacatingOn: businessDate.nullable(),
    inspectionState: z.enum(['required', 'ready']),
    keysReturned: z.boolean(),
    notes: z.string().trim().max(1000),
    confirmed: z.literal(true),
  })
  .strict()
  .refine(
    (x) =>
      x.intendedVacatingOn >= x.noticeOn &&
      (!x.actualVacatingOn || x.actualVacatingOn >= x.noticeOn),
    { path: ['intendedVacatingOn'], message: 'Vacating date cannot be earlier than the notice date.' },
  );
