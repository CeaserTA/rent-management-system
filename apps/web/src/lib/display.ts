const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const CURRENCY_DECIMALS_FALLBACK: Record<string, number> = {
  UGX: 0,
  KES: 2,
  TZS: 0,
  RWF: 0,
  USD: 2,
  EUR: 2,
  GBP: 2,
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  sw: 'Swahili',
  lg: 'Luganda',
  fr: 'French',
  ar: 'Arabic',
  es: 'Spanish',
  de: 'German',
  pt: 'Portuguese',
  rw: 'Kinyarwanda',
  so: 'Somali',
  am: 'Amharic',
  zh: 'Chinese',
  hi: 'Hindi',
};

export type BadgeTone = 'green' | 'amber' | 'red' | 'neutral';

export function currencyDefaultDecimals(currency: string, minorUnitsHint?: number): number {
  if (typeof minorUnitsHint === 'number' && Number.isInteger(minorUnitsHint) && minorUnitsHint >= 0) {
    return minorUnitsHint;
  }
  const code = (currency || '').trim().toUpperCase();
  if (code in CURRENCY_DECIMALS_FALLBACK) return CURRENCY_DECIMALS_FALLBACK[code];
  try {
    const opts = new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions();
    if (typeof opts.maximumFractionDigits === 'number') return opts.maximumFractionDigits;
  } catch {
    // Fall back to 2 decimals for custom/unrecognized ISO codes
  }
  return 2;
}

function addThousandsSeparators(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Unified display-only money formatter across the app:
 * - Always renders "<CURRENCY> <1,000,000>" (or "-<CURRENCY> <1,000>" when negative).
 * - Uses currency's normal decimals (UGX and RWF: 0, USD: 2).
 * - Strips trailing ".0000" when whole, while keeping any real fractional digits.
 * - Never performs floating-point arithmetic on stored string values.
 */
export function formatMoney(
  value: string | number | null | undefined,
  currency: string,
  minorUnitsHint?: number,
): string {
  const code = (currency || '').trim().toUpperCase();
  if (value === null || value === undefined || value === '') return code ? `${code} 0` : '0';
  const raw = String(value).trim();
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1).trim() : raw;
  if (!/^\d+(\.\d+)?$/.test(unsigned)) {
    return code ? `${code} ${raw}` : raw;
  }
  const [intRaw, fracRaw = ''] = unsigned.split('.');
  const cleanInt = intRaw.replace(/^0+(?=\d)/, '') || '0';
  const trimmedFrac = fracRaw.replace(/0+$/, '');
  const normalDecimals = currencyDefaultDecimals(code, minorUnitsHint);

  let finalFrac = '';
  if (trimmedFrac.length > 0) {
    finalFrac =
      trimmedFrac.length < normalDecimals ? trimmedFrac.padEnd(normalDecimals, '0') : trimmedFrac;
  } else if (normalDecimals > 0) {
    finalFrac = '0'.repeat(normalDecimals);
  }

  const isZero = cleanInt === '0' && (!finalFrac || /^0+$/.test(finalFrac));
  const sign = negative && !isZero ? '-' : '';
  const formattedNumber = addThousandsSeparators(cleanInt) + (finalFrac ? `.${finalFrac}` : '');
  return code ? `${sign}${code} ${formattedNumber}` : `${sign}${formattedNumber}`;
}

export const formatInvoiceMoney = formatMoney;

export function stripNumericTrailingZeros(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '0';
  const raw = String(value).trim();
  if (!raw) return '0';
  if (!raw.includes('.')) return raw;
  return raw.replace(/\.?0+$/, '') || '0';
}

export function dateInTimezone(timezone: string, date = new Date()): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Formats percentages cleanly: "100.000000" -> "100%", "33.333333" -> "33.333333%", "12.50" -> "12.5%".
 */
export function formatPercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0%';
  const clean = String(value).trim().replace(/%$/, '');
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return `${clean}%`;
  return `${stripNumericTrailingZeros(clean)}%`;
}

export function isCompleteIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= 1900 && year <= 2100;
}

function parseIsoDateParts(value: string): { year: number; monthIdx: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  return { year, monthIdx, day };
}

/**
 * Formats YYYY-MM-DD or ISO timestamps as "28 Nov 2026" (or "28 Nov 2026, 11:55" when withTime=true).
 * Date-only YYYY-MM-DD strings never shift across timezones.
 */
export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—';
  const direct = parseIsoDateParts(value);
  if (direct && !withTime) {
    return `${direct.day} ${SHORT_MONTHS[direct.monthIdx]} ${direct.year}`;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const base = direct
    ? `${direct.day} ${SHORT_MONTHS[direct.monthIdx]} ${direct.year}`
    : `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (!withTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base}, ${hh}:${mm}`;
}

export const formatInvoiceDate = (value: string | null | undefined) => formatDate(value, false);
export const formatInvoiceDateTime = (value: string | null | undefined) => formatDate(value, true);
export const formatDateTime = (value: string | null | undefined) => formatDate(value, true);

/**
 * Formats an ISO timestamp in a specific IANA timezone as "28 Nov 2026" or "28 Nov 2026, 11:55".
 */
export function formatDateInZone(
  value: string | Date | null | undefined,
  timezone: string,
  withTime = false,
): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const direct = parseIsoDateParts(value);
    if (direct && !withTime) {
      return `${direct.day} ${SHORT_MONTHS[direct.monthIdx]} ${direct.year}`;
    }
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
      })
        .formatToParts(d)
        .map((p) => [p.type, p.value]),
    );
    const base = `${Number(parts.day)} ${parts.month} ${parts.year}`;
    return withTime && parts.hour && parts.minute ? `${base}, ${parts.hour}:${parts.minute}` : base;
  } catch {
    return formatDate(d.toISOString(), withTime);
  }
}

/**
 * Formats date ranges cleanly as "28 Nov to 28 Dec 2026" or "28 Nov 2026 · Open-ended".
 */
export function formatDateRange(
  startOn: string | null | undefined,
  endOn: string | null | undefined,
  openEndedLabel = 'Open-ended',
): string {
  if (!startOn) return '—';
  if (!endOn) return `${formatDate(startOn)} · ${openEndedLabel}`;
  const start = parseIsoDateParts(startOn);
  const end = parseIsoDateParts(endOn);
  if (start && end) {
    if (start.year === end.year) {
      return `${start.day} ${SHORT_MONTHS[start.monthIdx]} to ${end.day} ${SHORT_MONTHS[end.monthIdx]} ${end.year}`;
    }
    return `${start.day} ${SHORT_MONTHS[start.monthIdx]} ${start.year} to ${end.day} ${SHORT_MONTHS[end.monthIdx]} ${end.year}`;
  }
  return `${formatDate(startOn)} to ${formatDate(endOn)}`;
}

/**
 * Calendar date shift in pure UTC (no local DST drift).
 * API and database store lease `endExclusive` as an exclusive end date (the day after the lease ends).
 * UI forms and summaries display the inclusive last day ("Lease ends on") by subtracting 1 calendar day,
 * and convert the entered inclusive last day back to `endExclusive` (+1 calendar day) on submission.
 */
export function shiftIsoDate(iso: string, deltaDays: number): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const d = new Date(Date.UTC(parts.year, parts.monthIdx, parts.day + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function exclusiveEndToLastDay(endExclusive: string | null | undefined): string {
  if (!endExclusive) return '';
  return shiftIsoDate(endExclusive, -1);
}

export function lastDayToExclusiveEnd(lastDay: string | null | undefined): string | null {
  if (!lastDay || !lastDay.trim()) return null;
  return shiftIsoDate(lastDay.trim(), 1);
}

export const formatBillingPeriodRange = (
  periodStart: string | null | undefined,
  endExclusive: string | null | undefined,
) => formatDateRange(periodStart, endExclusive);

export function capitalizeWords(raw: string): string {
  const clean = raw.replaceAll('.', ' ').replaceAll('_', ' ').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const ENUM_LABELS: Record<string, string> = {
  unit: 'Room',
  unit_reservation: 'Room reservation',
  // Lifecycle & document states
  active: 'Active',
  draft: 'Draft',
  scheduled: 'Scheduled',
  expired: 'Expired',
  cancelled: 'Cancelled',
  canceled: 'Cancelled',
  archived: 'Archived',
  retired: 'Retired',
  suspended: 'Suspended',
  vacant: 'Vacant',
  reserved: 'Reserved',
  occupied: 'Occupied',
  verified: 'Verified',
  pending: 'Pending',
  pending_approval: 'Pending approval',
  authorized: 'Authorized',
  approved: 'Approved',
  applied: 'Approved',
  rejected: 'Rejected',
  revoked: 'Revoked',
  invited: 'Invited',
  awaiting_principal: 'Awaiting principal',
  posted: 'Posted',
  reversed: 'Reversed',
  issued: 'Issued',
  void: 'Void',
  waived: 'Waived',
  paid: 'Paid',
  part_paid: 'Partly paid',
  unpaid: 'Unpaid',
  settled: 'Nothing to pay',
  upcoming: 'Upcoming',
  due_today: 'Due today',
  within_grace: 'In grace period',
  overdue: 'Overdue',
  none: 'None',
  clean: 'Clean',
  quarantine: 'Held for review',
  quarantined: 'Held for review',
  infected: 'Blocked: virus found',
  scan_failed: 'Blocked: could not be scanned',
  scan_error: 'Blocked: could not be scanned',
  unavailable: 'Blocked: scanner unavailable',
  sent: 'Sent',
  delivered: 'Delivered',
  failed: 'Failed',
  suppressed: 'Suppressed',
  queued: 'Queued',
  idle: 'Idle',
  working: 'Running',
  passed: 'Passed',
  ready: 'Ready',
  required: 'Inspection needed',
  prospect: 'Prospect',
  notice_given: 'Notice given',
  past: 'Past',
  blacklisted: 'Blacklisted',
  inactive: 'Disabled',
  disabled: 'Disabled',

  // Methods, channels, roles, party & property types
  cash: 'Cash',
  sms: 'SMS',
  email: 'Email',
  landlord: 'Landlord',
  assistant: 'Assistant',
  accountant: 'Accountant',
  coowner: 'Co-owner',
  tenant: 'Tenant',
  person: 'Person',
  organization: 'Organization',
  sole: 'Sole ownership',
  joint: 'Joint ownership',
  apartment_building: 'Apartment building',
  single_family: 'Single-family home',
  commercial: 'Commercial',
  compound: 'Compound',
  other: 'Other',

  // Deposit & residual debt
  receipt: 'Receipt (cash)',
  deduction: 'Deduct from deposit',
  refund: 'Refund',
  transfer_in: 'Renewal carryover in',
  transfer_out: 'Renewal carryover out',
  carry_as_debt: 'Keep as debt owed',
  write_off: 'Write off',

  // Billing cycles & rules
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  semi_annual: 'Semi-annual',
  annual: 'Annual',
  actual_days: 'Charge for days used',
  half_up: 'Half-up',

  // Expense categories
  utilities: 'Utilities',
  repairs_general: 'General repairs',
  cleaning: 'Cleaning',
  security: 'Security',
  property_tax: 'Building tax',
  insurance: 'Insurance',
  supplies: 'Supplies',
  professional_fees: 'Professional fees',

  // Report types
  monthly_landlord_summary: 'Monthly landlord summary',
  ownership_share_summary: 'Ownership share summary',
  tax_summary: 'Tax summary',
  property_performance: 'Building performance',
  invoice_pdf: 'Issued invoice PDF',
  invoice_register: 'Invoice register',
  payment_receipt_pdf: 'Payment receipt PDF',
  payment_register: 'Payment register',
};

export function formatEnumLabel(value: string | null | undefined): string {
  if (!value) return '—';
  const key = value.trim().toLowerCase();
  return ENUM_LABELS[key] ?? capitalizeWords(value.trim());
}

/**
 * Shared Convention 4 status badge tone resolver:
 * - green: active, verified, paid, posted, authorized, approved, clean, delivered, sent, occupied, passed, ready, connected
 * - amber: draft, prospect, scheduled, partly paid, upcoming, due today, in grace, pending, invited, reserved, quarantined, queued, running
 * - red: cancelled, overdue, failed, rejected, revoked, suspended, blacklisted, blocked
 * - neutral: idle, archived, retired, past, expired, vacant, void, waived, reversed, settled, suppressed, currency/neutral tags
 */
export function badgeToneFor(raw: string | null | undefined): BadgeTone {
  const t = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replaceAll('_', ' ');
  if (!t) return 'neutral';
  if (
    /overdue|cancel|failed|needs retry|reject|revok|suspend|blacklist|infect|blocked/.test(t)
  ) {
    return 'red';
  }
  if (
    /^(active|active lease|verified|paid|posted|authorized|approved|clean|delivered|sent|occupied|passed|ready|connected|up to date|100%)$/.test(
      t,
    )
  ) {
    return 'green';
  }
  if (
    /draft|prospect|schedul|partly paid|part paid|upcoming|due today|grace|pending|invit|awaiting|reserv|quarantin|held for review|queued|running|working|notice given|inspection needed|required|unknown|configuration pending/.test(
      t,
    )
  ) {
    return 'amber';
  }
  return 'neutral';
}

export function formatLanguage(code: string | null | undefined): string {
  if (!code) return 'Not set';
  const normalized = code.trim().toLowerCase();
  if (LANGUAGE_NAMES[normalized]) return LANGUAGE_NAMES[normalized];
  const base = normalized.split('-')[0];
  if (LANGUAGE_NAMES[base]) return LANGUAGE_NAMES[base];
  try {
    if (typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
      const display = new Intl.DisplayNames(['en'], { type: 'language' }).of(normalized);
      if (display && display.toLowerCase() !== normalized) return display;
    }
  } catch {
    // Fall back to raw code
  }
  return code;
}

export function formatChannel(channel: string | null | undefined): string {
  if (!channel) return 'Not set';
  const low = channel.trim().toLowerCase();
  if (low === 'sms') return 'SMS';
  if (low === 'email') return 'Email';
  return formatEnumLabel(channel);
}

export function formatTenantStatus(state: string, archivedAt: string | null): string {
  if (archivedAt) return 'Archived';
  return formatEnumLabel(state);
}

export function resolveVerifierName(
  verifiedBy: string,
  latest: { verifiedBy: string | null; verifiedByName: string | null },
): string {
  if (latest.verifiedBy && latest.verifiedBy === verifiedBy && latest.verifiedByName) {
    return latest.verifiedByName;
  }
  return verifiedBy;
}

export function formatRoleLabel(role: string | null | undefined): string {
  return formatEnumLabel(role);
}

export function formatExpenseCategory(category: string): string {
  return formatEnumLabel(category);
}

export function formatReportType(reportType: string): string {
  return formatEnumLabel(reportType);
}

export function formatLeaseSourceKind(
  sourceKind: string | null | undefined,
  isCommittedBase = false,
): string {
  if (!sourceKind) return 'Terms revision';
  if (sourceKind === 'draft') return isCommittedBase ? 'Initial committed terms' : 'Draft terms';
  if (sourceKind === 'amendment') return 'Future amendment';
  if (sourceKind === 'renewal') return 'Renewal terms';
  return formatEnumLabel(sourceKind);
}

const LEASE_EVENT_LABELS: Record<string, string> = {
  created: 'Draft created',
  updated: 'Draft updated',
  activated: 'Lease activated',
  cancelled: 'Draft cancelled',
  amended: 'Future terms amended',
  renewed: 'Linked renewal created',
  document_attached: 'Document attached',
  move_out_recorded: 'Move-out review recorded',
  move_out_completed: 'Move-out completed',
};

export function formatLeaseEventName(type: string): string {
  return LEASE_EVENT_LABELS[type] ?? formatEnumLabel(type);
}

const MOVE_OUT_CHECK_LABELS: Record<string, string> = {
  inspection: 'Building inspection',
  keys: 'Keys returned',
  final_charges: 'Final rent & charges',
  deposit: 'Security deposit settlement',
  residual_debt: 'Residual balance review',
};

export function formatMoveOutCheck(code: string): string {
  return MOVE_OUT_CHECK_LABELS[code] ?? formatEnumLabel(code);
}

export function formatNotificationEvent(eventType: string): string {
  const map: Record<string, string> = {
    manual_notice: 'Manual email notice',
    upcoming_due_reminder: 'Upcoming rent reminder',
    upcoming_rent_reminder: 'Upcoming rent reminder',
    due_today_reminder: 'Rent due today reminder',
    due_date_reminder: 'Rent due today reminder',
    grace_period_notice: 'Grace period reminder',
    overdue_reminder: 'Overdue rent reminder',
    overdue_notice: 'Overdue rent notice',
    payment_receipt: 'Payment receipt',
  };
  return map[eventType] ?? formatEnumLabel(eventType);
}

export function formatAuditAction(action: string): string {
  return capitalizeWords(action.replace(/(^|[._])unit(?=[._]|$)/gi, '$1room'));
}

export function formatAuditTarget(targetType: string): string {
  return formatEnumLabel(targetType);
}

export interface DerivedInvoiceStatus {
  primaryLabel: string;
  primaryTone: BadgeTone;
  documentLabel: string;
  documentTone: BadgeTone;
}

export function deriveInvoiceStatus(invoice: {
  documentState: string;
  paymentState: string;
  delinquency: string;
}): DerivedInvoiceStatus {
  const docMap: Record<string, string> = {
    issued: 'Issued',
    void: 'Void',
    waived: 'Waived',
  };
  const documentLabel = docMap[invoice.documentState] ?? capitalizeWords(invoice.documentState);
  const documentTone: BadgeTone = 'neutral';

  if (invoice.documentState === 'void') {
    return { primaryLabel: 'Void', primaryTone: 'neutral', documentLabel, documentTone };
  }
  if (invoice.documentState === 'waived') {
    return { primaryLabel: 'Waived', primaryTone: 'neutral', documentLabel, documentTone };
  }
  if (invoice.paymentState === 'paid') {
    return { primaryLabel: 'Paid', primaryTone: 'green', documentLabel, documentTone };
  }
  if (invoice.paymentState === 'settled') {
    return { primaryLabel: 'Nothing to pay', primaryTone: 'neutral', documentLabel, documentTone };
  }
  if (invoice.delinquency === 'overdue') {
    return {
      primaryLabel: invoice.paymentState === 'part_paid' ? 'Partly paid · Overdue' : 'Overdue',
      primaryTone: 'red',
      documentLabel,
      documentTone,
    };
  }
  if (invoice.paymentState === 'part_paid') {
    const suffix =
      invoice.delinquency === 'due_today'
        ? ' · Due today'
        : invoice.delinquency === 'within_grace'
          ? ' · In grace'
          : '';
    return {
      primaryLabel: `Partly paid${suffix}`,
      primaryTone: 'amber',
      documentLabel,
      documentTone,
    };
  }
  if (invoice.delinquency === 'due_today') {
    return { primaryLabel: 'Due today', primaryTone: 'amber', documentLabel, documentTone };
  }
  if (invoice.delinquency === 'within_grace') {
    return { primaryLabel: 'In grace period', primaryTone: 'amber', documentLabel, documentTone };
  }
  if (invoice.delinquency === 'upcoming') {
    return { primaryLabel: 'Upcoming', primaryTone: 'amber', documentLabel, documentTone };
  }
  return { primaryLabel: 'Unpaid', primaryTone: 'red', documentLabel, documentTone };
}

const INVOICE_EVENT_LABELS: Record<string, string> = {
  issued: 'Issued',
  charge_added: 'Additional charge added',
  late_fee_assessed: 'Late fee assessed',
  correction_requested: 'Correction requested',
  correction_applied: 'Correction applied',
  correction_rejected: 'Correction rejected',
};

export function formatInvoiceEventName(type: string): string {
  return INVOICE_EVENT_LABELS[type] ?? formatEnumLabel(type);
}

const COMPONENT_LABELS: Record<string, string> = {
  rent: 'Rent',
  additional_charge: 'Additional charge',
  late_fee: 'Late fee',
};

export function formatLineComponent(component: string): string {
  return COMPONENT_LABELS[component] ?? formatEnumLabel(component);
}

export function formatBillingCycle(cycle: string): string {
  return formatEnumLabel(cycle);
}

const CORRECTION_KIND_LABELS: Record<string, string> = {
  adjustment: 'Line adjustment',
  void: 'Void invoice',
  waive: 'Waive balance',
  fee_waiver: 'Waive late fee',
};

export function formatCorrectionKind(kind: string): string {
  return CORRECTION_KIND_LABELS[kind] ?? formatEnumLabel(kind);
}

const RUN_STATE_LABELS: Record<string, { label: string; tone: BadgeTone }> = {
  idle: { label: 'Idle', tone: 'neutral' },
  pending: { label: 'Scheduled', tone: 'amber' },
  working: { label: 'Running', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
};

export function formatBillingRunState(state: string): { label: string; tone: BadgeTone } {
  return RUN_STATE_LABELS[state] ?? { label: formatEnumLabel(state), tone: badgeToneFor(state) };
}

export function formatProrationSummary(
  prorationRule: string,
  usedDays?: number,
  fullDays?: number,
): string {
  if (typeof usedDays === 'number' && typeof fullDays === 'number') {
    if (prorationRule === 'none' || usedDays === fullDays) {
      return prorationRule === 'none'
        ? `Charge full rent (${usedDays} of ${fullDays} days)`
        : `Full period (${usedDays} of ${fullDays} days, charge for days used)`;
    }
    return `Charge for days used (${usedDays} of ${fullDays} days)`;
  }
  return prorationRule === 'actual_days' ? 'Charge for days used' : 'Charge full rent';
}

export function formatRoundingRule(rounding: string, minorUnits: number): string {
  const rule = rounding === 'half_up' ? 'Half-up' : formatEnumLabel(rounding);
  return `${rule} to ${minorUnits} decimal ${minorUnits === 1 ? 'place' : 'places'}`;
}

export function amountsDiffer(a: string | number, b: string | number): boolean {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) {
    return Math.abs(na - nb) > 0.000001;
  }
  return String(a).trim() !== String(b).trim();
}

export function formatTrialBanner(plan: {
  planName: string;
  endsAt: string | null;
  trialBannerText?: string | null;
  trialBannerContact?: string | null;
}): string {
  const ends = plan.endsAt ? formatDate(plan.endsAt) : 'soon';
  const template = plan.trialBannerText || process.env.NEXT_PUBLIC_TRIAL_BANNER_TEXT || '';
  if (template.trim()) {
    return template
      .replaceAll('{planName}', plan.planName)
      .replaceAll('{endsAt}', ends);
  }
  const contact =
    plan.trialBannerContact ||
    process.env.NEXT_PUBLIC_TRIAL_BANNER_CONTACT ||
    'Contact Support to choose a plan and continue. No payment is collected automatically.';
  return `Your ${plan.planName} free trial ends on ${ends}. ${contact}`;
}

export function formatSmsOutcome(
  status: string,
  recipient: string,
  suppressReason?: string | null,
): { message: string; outcome: 'success' | 'warning' } {
  const s = (status || '').toLowerCase();
  if (s === 'sent' || s === 'delivered') {
    return { message: `Message sent to ${recipient}.`, outcome: 'success' };
  }
  if (s === 'queued') {
    return { message: 'Message is queued; check Status for delivery.', outcome: 'success' };
  }
  if (s === 'suppressed') {
    return {
      message: `Message to ${recipient} was skipped${suppressReason ? ` (${suppressReason})` : ''}. Check Status for details.`,
      outcome: 'warning',
    };
  }
  return {
    message: `Message was not sent to ${recipient}. Check Status for delivery details.`,
    outcome: 'warning',
  };
}
