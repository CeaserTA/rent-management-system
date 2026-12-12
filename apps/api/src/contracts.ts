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
export const selfProfileInput = z
  .object({
    displayName: z.string().trim().min(1, 'Display name is required.').max(120),
  })
  .strict();
export const selfPasswordInput = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: z.string().min(12, 'New password must be at least 12 characters.').max(128),
  })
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
const FIELD_LABELS: Record<string, string> = {
  fullName: 'Full name',
  name: 'Name',
  email: 'Email address',
  phone: 'Phone number',
  preferredChannel: 'Preferred contact channel',
  language: 'Language',
  nin: 'NIN',
  tin: 'TIN',
  password: 'Password',
  reason: 'Reason',
  amount: 'Amount',
  signedAmount: 'Adjustment amount',
  rentAmount: 'Rent amount',
  depositExpected: 'Security deposit',
  baseRent: 'Monthly rent',
  defaultDeposit: 'Default deposit',
  receivedAt: 'Payment date',
  startOn: 'Start date',
  endExclusive: 'Lease ends on',
  effectiveFrom: 'Effective date',
  noticeOn: 'Notice date',
  intendedVacatingOn: 'Intended vacating date',
  actualVacatingOn: 'Actual vacating date',
  dueDay: 'Rent due on day',
  graceDays: 'Days before rent is late',
  lateFeeValue: 'Late fee',
  agreedAdvancePeriods: 'Months paid in advance',
  description: 'Description',
  addressLine1: 'Street address',
  city: 'City',
  totalFloors: 'Total floors',
  totalParkingSlots: 'Parking slots',
  propertyId: 'Building',
  unitId: 'Room',
  tenantId: 'Tenant',
  leaseId: 'Lease',
  paymentId: 'Receipt',
  recipientPhone: 'Recipient phone',
  messageBody: 'Message',
  expenseDate: 'Expense date',
  category: 'Category',
  vendorName: 'Vendor',
  subject: 'Subject',
};

function labelForPath(path: PropertyKey[]): string {
  const leaf = String(path.at(-1) ?? '');
  if (FIELD_LABELS[leaf]) return FIELD_LABELS[leaf];
  if (!leaf) return 'This field';
  return leaf.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function formatIssueMessage(issue: z.core.$ZodIssue): string {
  const leaf = String(issue.path.at(-1) ?? '');
  const label = labelForPath(issue.path);
  const msg = issue.message?.trim() ?? '';

  if (issue.code === 'custom' && msg) return msg;
  if (
    msg &&
    !/^(Invalid input|Too small|Too big|Invalid string|Unrecognized key)/i.test(msg)
  ) {
    return msg;
  }
  if (issue.code === 'too_small') {
    const min = 'minimum' in issue ? Number(issue.minimum) : 1;
    if (min <= 1) return `${label} is required.`;
    return `${label} must be at least ${min} characters.`;
  }
  if (issue.code === 'too_big') {
    const max = 'maximum' in issue ? Number(issue.maximum) : undefined;
    return max !== undefined ? `${label} must be at most ${max} characters.` : `${label} is too long.`;
  }
  if (leaf === 'phone' || leaf === 'recipientPhone') {
    return 'Enter a valid international phone number starting with + (for example, +256700000001).';
  }
  if (leaf === 'email') {
    return 'Enter a valid email address.';
  }
  if (/amount|rent|deposit|fee/i.test(leaf)) {
    return `Enter a valid ${label.toLowerCase()}.`;
  }
  if (/date|on$|from$|at$/i.test(leaf)) {
    return `Enter a valid ${label.toLowerCase()}.`;
  }
  if (issue.code === 'unrecognized_keys') {
    return 'One or more unsupported fields were included in the request.';
  }
  return `Check ${label.toLowerCase()} and try again.`;
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const fields: Record<string, string> = {};
    const messages: string[] = [];
    for (const issue of result.error.issues) {
      const formatted = formatIssueMessage(issue);
      const key = issue.path.length ? String(issue.path.at(-1)) : '';
      if (key && !fields[key]) fields[key] = formatted;
      if (!messages.includes(formatted)) messages.push(formatted);
    }
    throw bad(messages.join(' ') || 'Check the highlighted fields and try again.', fields);
  }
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
