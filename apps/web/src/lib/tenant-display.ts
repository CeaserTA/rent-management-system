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

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  const base = `${day} ${month} ${year}`;
  if (!withTime) return base;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${base}, ${hh}:${mm}`;
}

export function formatChannel(channel: string | null | undefined): string {
  if (!channel) return 'Not set';
  if (channel.toLowerCase() === 'sms') return 'SMS';
  if (channel.toLowerCase() === 'email') return 'Email';
  return channel;
}

export function formatTenantStatus(state: string, archivedAt: string | null): string {
  if (archivedAt) return 'Archived';
  switch (state) {
    case 'prospect':
      return 'Prospect';
    case 'active':
      return 'Active';
    case 'notice_given':
      return 'Notice given';
    case 'past':
      return 'Past';
    case 'blacklisted':
      return 'Blacklisted';
    default:
      return state.replaceAll('_', ' ');
  }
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
