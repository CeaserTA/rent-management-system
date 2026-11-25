import { z } from 'zod';

export const updateSmsConfigInput = z.object({
  providerDriver: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9_-]+$/i, 'Alphanumeric provider driver required')
    .default('mock'),
  senderId: z.string().max(20).optional().nullable(),
  apiEndpoint: z.string().url().optional().nullable(),
  apiKey: z.string().max(256).optional().nullable(),
  testAllowlist: z.array(z.string().regex(/^\+[1-9]\d{1,14}$/, 'E.164 phone required')).default([]),
  isActive: z.boolean().default(true),
});

export const manualNotificationInput = z.object({
  tenantId: z.string().uuid(),
  recipientPhone: z.string().regex(/^\+[1-9]\d{1,14}$/, 'E.164 phone required'),
  messageBody: z.string().min(1).max(1000),
  leaseId: z.string().uuid().optional().nullable(),
  invoiceId: z.string().uuid().optional().nullable(),
});

export const notificationPageInput = z.object({
  after: z.string().uuid().optional().nullable(),
  status: z.enum(['queued', 'sent', 'delivered', 'failed', 'suppressed']).optional().nullable(),
  eventType: z.string().optional().nullable(),
  tenantId: z.string().uuid().optional().nullable(),
  invoiceId: z.string().uuid().optional().nullable(),
});

export const callbackInput = z.object({
  providerReference: z.string().min(1),
  status: z.enum(['delivered', 'failed', 'undelivered']),
  errorCode: z.string().optional().nullable(),
  errorMessage: z.string().optional().nullable(),
});

export const retryNotificationInput = z.object({
  confirmed: z.literal(true),
});

export const evaluateRemindersInput = z.object({
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required').optional().nullable(),
  confirmed: z.literal(true),
});
