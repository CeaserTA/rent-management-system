import { z } from 'zod';
import { businessDate } from './property-contracts.js';

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const dashboardTasksQuery = z.object({
  list: z.enum(['overdue', 'dueSoon', 'ending']).optional(),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
}).strict();

export const expenseCategories = [
  'utilities',
  'repairs_general',
  'cleaning',
  'security',
  'property_tax',
  'insurance',
  'supplies',
  'professional_fees',
  'other',
] as const;

export const expenseStatuses = [
  'pending_approval',
  'authorized',
  'rejected',
  'reversed',
] as const;

export const createExpenseInput = z.object({
  propertyId: z.string().uuid(),
  unitId: z.string().uuid().optional().nullable(),
  amount: z.number().positive().max(9999999999999),
  expenseDate: isoDate,
  category: z.enum(expenseCategories),
  taxDeductible: z.boolean().optional().default(true),
  vendorName: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().min(3).max(1000),
  evidenceFileId: z.string().uuid().optional().nullable(),
  confirmed: z.boolean().optional().default(false),
});

export const expenseListQuery = z.object({
  propertyId: z.string().uuid().optional(),
  category: z.enum(expenseCategories).optional(),
  status: z.enum(expenseStatuses).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const expenseDecisionInput = z.object({
  decision: z.enum(['authorize', 'reject']),
  reason: z.string().trim().min(3).max(1000),
  expectedVersion: z.number().int().positive(),
});

export const expenseReverseInput = z.object({
  reason: z.string().trim().min(3).max(1000),
  expectedVersion: z.number().int().positive(),
  confirmed: z.literal(true),
});

export const reportPeriodQuery = z.object({
  periodStart: isoDate.optional(),
  periodEnd: isoDate.optional(),
  propertyId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  partyId: z.string().uuid().optional(),
  currency: z.string().trim().length(3).optional(),
  status: z.string().trim().max(40).optional(),
});

export const issueReportTypes = [
  'monthly_landlord_summary',
  'ownership_share_summary',
  'tax_summary',
  'property_performance',
] as const;

export const issueReportInput = z.object({
  reportType: z.enum(issueReportTypes),
  periodStart: isoDate,
  periodEnd: isoDate,
  propertyId: z.string().uuid().optional().nullable(),
  currency: z.string().trim().length(3).optional(),
  revisionOfId: z.string().uuid().optional().nullable(),
  supersedesReason: z.string().trim().min(3).max(1000).optional().nullable(),
});

export const issuedReportListQuery = z.object({
  reportType: z.enum(issueReportTypes).optional(),
  propertyId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const essentialReportTypes = [
  'rent_roll',
  'receivables_aging',
  'profit_and_loss',
  'deposit_liability',
  'tax_summary',
  'ownership_share_summary',
  'occupancy_utilization',
  'vacancy_turnover',
  'lease_expiration',
  'maintenance_cost_roi',
] as const;

export const essentialReportQuery = z.object({
  reportType: z.enum(essentialReportTypes),
  periodStart: businessDate.optional(),
  periodEnd: businessDate.optional(),
  propertyId: z.uuid().optional(),
}).strict();

export type EssentialReportQuery = z.infer<typeof essentialReportQuery>;

export const exportReportQuery = z.object({
  reportType: z.enum([
    'monthly_landlord_summary',
    ...essentialReportTypes,
    'property_performance',
    'expenses',
    'overdue_invoices',
    'audit_history',
  ]),
  format: z.enum(['csv', 'pdf']),
  periodStart: businessDate.optional(),
  periodEnd: businessDate.optional(),
  propertyId: z.string().uuid().optional(),
  partyId: z.string().uuid().optional(),
  currency: z.string().trim().length(3).optional(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseInput>;
export type ExpenseListQuery = z.infer<typeof expenseListQuery>;
export type ExpenseDecisionInput = z.infer<typeof expenseDecisionInput>;
export type ExpenseReverseInput = z.infer<typeof expenseReverseInput>;
export type ReportPeriodQuery = z.infer<typeof reportPeriodQuery>;
export type IssueReportInput = z.infer<typeof issueReportInput>;
export type IssuedReportListQuery = z.infer<typeof issuedReportListQuery>;
export type ExportReportQuery = z.infer<typeof exportReportQuery>;
