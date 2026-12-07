import { z } from 'zod';
import { businessDate } from './property-contracts.js';
import { paymentMethods } from './payment-methods.js';

const amount = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/);

export const recordCashInput = z
  .object({
    leaseId: z.uuid(),
    invoiceId: z.uuid().optional(),
    method: z.enum(paymentMethods).optional(),
    amount,
    receivedAt: businessDate,
    reference: z.string().trim().max(150).optional(),
    notes: z.string().trim().max(1000).optional(),
    purpose: z.enum(['ordinary', 'advance']).default('ordinary'),
    advancePeriod: z
      .object({
        periodStart: businessDate,
        endExclusive: businessDate,
      })
      .optional(),
    allocations: z
      .array(
        z.object({
          invoiceId: z.uuid(),
          lineId: z.uuid(),
          amount,
        }),
      )
      .optional(),
    overrideReason: z.string().trim().max(1000).optional(),
    confirmed: z.literal(true),
  })
  .strict()
  .refine((x) => Number(x.amount) > 0, { path: ['amount'], message: 'Amount must be greater than zero.' })
  .refine(
    (x) =>
      x.purpose !== 'advance' ||
      (x.advancePeriod && x.advancePeriod.endExclusive > x.advancePeriod.periodStart),
    'Advance requires a valid period.',
  );

export const refundInput = z
  .object({
    fundId: z.uuid(),
    amount,
    reason: z.string().trim().min(3).max(1000),
    reference: z.string().trim().max(150).optional(),
    evidenceFileId: z.uuid().optional(),
    confirmed: z.literal(true),
  })
  .strict()
  .refine((x) => Number(x.amount) > 0, { path: ['amount'], message: 'Amount must be greater than zero.' });

export const paymentReversalInput = z
  .object({
    paymentId: z.uuid(),
    reason: z.string().trim().min(3).max(1000),
    confirmed: z.literal(true),
  })
  .strict();

export const depositEntryInput = z
  .object({
    leaseId: z.uuid(),
    type: z.enum(['receipt', 'deduction', 'refund']),
    amount,
    receiptMethod: z.enum(['cash']).optional(),
    reference: z.string().trim().max(150).optional(),
    reason: z.string().trim().max(1000).optional(),
    moveOutId: z.uuid().optional(),
    evidenceFileId: z.uuid().optional(),
    confirmed: z.literal(true),
  })
  .strict()
  .refine((x) => Number(x.amount) > 0, { path: ['amount'], message: 'Amount must be greater than zero.' })
  .refine(
    (x) => x.type !== 'receipt' || x.receiptMethod === 'cash',
    'Receipt requires cash method.',
  )
  .refine(
    (x) => x.type === 'receipt' || (Boolean(x.reason) && x.reason!.length >= 3),
    { path: ['reason'], message: 'Deduction and refund require a reason (at least 3 characters).' },
  );

export const depositRenewalTransferInput = z
  .object({
    fromLeaseId: z.uuid(),
    toLeaseId: z.uuid(),
    amount,
    reason: z.string().trim().min(3).max(1000),
    confirmed: z.literal(true),
  })
  .strict()
  .refine((x) => Number(x.amount) > 0, { path: ['amount'], message: 'Amount must be greater than zero.' })
  .refine((x) => x.fromLeaseId !== x.toLeaseId, 'Source and destination lease must differ.');

export const moveOutReviewCheckInput = z
  .object({
    checkCode: z.enum([
      'final_rent',
      'credit',
      'advance',
      'deposit',
      'authorization',
      'remaining_debt',
      'availability',
    ]),
    state: z.enum(['reviewed', 'pending', 'blocked']),
    notes: z.string().trim().max(1000).default(''),
    confirmed: z.literal(true),
  })
  .strict();

export const moveOutCompletionInput = z
  .object({
    outcome: z.string().trim().min(3).max(1000),
    notes: z.string().trim().max(1000).optional(),
    residualDebtDisposition: z
      .enum(['none', 'written_off', 'waived', 'settled', 'carried_over'])
      .default('none'),
    confirmed: z.literal(true),
  })
  .strict();

export const providerCallbackInput = z
  .object({
    providerCode: z.string().trim().min(1).max(50),
    eventReference: z.string().trim().min(1).max(150),
    transactionReference: z.string().trim().min(1).max(150),
    amount,
    currency: z.string().length(3),
    payload: z.record(z.string(), z.unknown()),
    signature: z.string().min(1),
  })
  .strict();

export const paymentFilter = z
  .object({
    after: z.uuid().optional(),
    leaseId: z.uuid().optional(),
    tenantId: z.uuid().optional(),
    propertyId: z.uuid().optional(),
    state: z.enum(['posted', 'reversed']).optional(),
    from: businessDate.optional(),
    to: businessDate.optional(),
  })
  .strict()
  .refine((x) => !x.from || !x.to || x.to >= x.from, 'End filter cannot precede start.');

export const paymentExportFilter = z
  .object({
    format: z.enum(['csv', 'pdf']).default('csv'),
    leaseId: z.uuid().optional(),
    tenantId: z.uuid().optional(),
    propertyId: z.uuid().optional(),
    state: z.enum(['posted', 'reversed']).optional(),
    from: businessDate.optional(),
    to: businessDate.optional(),
  })
  .strict()
  .refine((x) => !x.from || !x.to || x.to >= x.from, 'End filter cannot precede start.');
