import { z } from 'zod';
import { businessDate } from './property-contracts.js';
const amount = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,4})?$/);
export const billingAction = z.object({ confirmed: z.literal(true) }).strict();
export const billingBatch = billingAction.extend({ afterLease: z.uuid().optional() }).strict();
export const invoiceCharge = z
  .object({ description: z.string().trim().min(1).max(255), amount, confirmed: z.literal(true) })
  .strict()
  .refine((x) => Number(x.amount) > 0, { path: ['amount'], message: 'Charge amount must be greater than zero.' });
export const correctionInput = z
  .object({
    kind: z.enum(['void', 'waive', 'adjustment', 'fee_waiver']),
    lineId: z.uuid().nullable(),
    signedAmount: z
      .string()
      .regex(/^-?(0|[1-9]\d{0,15})(\.\d{1,4})?$/)
      .nullable(),
    reason: z.string().trim().min(3).max(1000),
    confirmed: z.literal(true),
  })
  .strict()
  .superRefine((x, c) => {
    if (
      x.kind === 'adjustment'
        ? !x.lineId || !x.signedAmount || Number(x.signedAmount) === 0
        : x.signedAmount !== null || x.lineId !== null
    )
      c.addIssue({
        code: 'custom',
        message:
          'An adjustment requires its line and signed nonzero amount; other corrections derive their lines.',
      });
  });
export const correctionDecision = z
  .object({
    decision: z.enum(['apply', 'reject']),
    reason: z.string().trim().min(3).max(1000),
    confirmed: z.literal(true),
  })
  .strict();
export const invoiceFilter = z
  .object({
    after: z.uuid().optional(),
    leaseId: z.uuid().optional(),
    tenantId: z.uuid().optional(),
    propertyId: z.uuid().optional(),
    documentState: z.enum(['issued', 'void', 'waived']).optional(),
    paymentState: z.enum(['unpaid', 'part_paid', 'paid', 'settled']).optional(),
    delinquency: z.enum(['upcoming', 'due_today', 'within_grace', 'overdue', 'none']).optional(),
    from: businessDate.optional(),
    to: businessDate.optional(),
  })
  .strict()
  .refine((x) => !x.from || !x.to || x.to >= x.from, 'End filter cannot precede start.');
export const invoiceExportFilter = z
  .object({
    format: z.enum(['csv', 'pdf']).default('csv'),
    leaseId: z.uuid().optional(),
    tenantId: z.uuid().optional(),
    propertyId: z.uuid().optional(),
    documentState: z.enum(['issued', 'void', 'waived']).optional(),
    paymentState: z.enum(['unpaid', 'part_paid', 'paid', 'settled']).optional(),
    delinquency: z.enum(['upcoming', 'due_today', 'within_grace', 'overdue', 'none']).optional(),
    from: businessDate.optional(),
    to: businessDate.optional(),
  })
  .strict()
  .refine((x) => !x.from || !x.to || x.to >= x.from, 'End filter cannot precede start.');
