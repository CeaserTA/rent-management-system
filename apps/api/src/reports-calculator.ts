/**
 * Phase 9 (LP-37, LP-38, LP-39) — Deterministic monetary rounding, R-08 ownership-share
 * largest-remainder allocation, RFC 4180 safe CSV export, and valid PDF 1.4 export.
 */

export const INFORMATIONAL_SHARE_DISCLAIMER =
  'Informational ownership-share summary only. Asserts no payout, external transfer, tax deduction filing, or agency commission (SHR-004).';

export const TAX_SUMMARY_DISCLAIMER =
  'Accounting and tax preparation summary derived from authorized ledger records. Excludes security deposits and unapplied funds. Not a statutory tax filing.';

export function pow10(minorUnits: number): bigint {
  let r = 1n;
  for (let i = 0; i < minorUnits; i++) r *= 10n;
  return r;
}

/**
 * Convert a decimal number or numeric string to exact minor-unit BigInt using half-up rounding (R-08).
 */
export function toMinorUnits(value: number | string, minorUnits: number): bigint {
  const raw = typeof value === 'number' ? value.toFixed(Math.max(minorUnits + 4, 6)) : String(value).trim();
  if (!raw || raw === 'NaN') return 0n;
  const neg = raw.startsWith('-');
  const unsigned = neg ? raw.slice(1) : raw;
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = intPartRaw.replace(/^0+(?=\d)/, '') || '0';
  const paddedFrac = fracPartRaw.padEnd(minorUnits + 1, '0');
  const keptFrac = paddedFrac.slice(0, minorUnits);
  const nextDigit = Number(paddedFrac[minorUnits] ?? '0');

  let minor = BigInt(intPart + keptFrac);
  if (nextDigit >= 5) {
    minor += 1n;
  }
  return neg ? -minor : minor;
}

/**
 * Convert minor-unit BigInt back to a JS number rounded to configured currency precision.
 */
export function fromMinorUnits(minor: bigint, minorUnits: number): number {
  if (minorUnits === 0) return Number(minor);
  const scale = Number(pow10(minorUnits));
  return Number(minor) / scale;
}

/**
 * Format minor-unit BigInt as a fixed-precision decimal string.
 */
export function formatMinorUnits(minor: bigint, minorUnits: number): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  if (minorUnits === 0) return (neg ? '-' : '') + abs.toString();
  const str = abs.toString().padStart(minorUnits + 1, '0');
  const intPart = str.slice(0, -minorUnits);
  const fracPart = str.slice(-minorUnits);
  return `${neg ? '-' : ''}${intPart}.${fracPart}`;
}

export interface OwnershipShareInput {
  partyId: string;
  partyName: string;
  percentage: number | string;
}

export interface AllocatedOwnershipShare {
  partyId: string;
  partyName: string;
  percentage: number;
  amountMinor: bigint;
  amount: number;
}

const PCT_SCALE = 1_000_000n; // supports up to 6 decimal places in ownership_shares.percentage (numeric(9,6))
const PCT_DENOM = 100n * PCT_SCALE; // 100_000_000n

/**
 * Deterministic R-08 ownership share allocation:
 * - Sole owner (1 party at 100%) receives exactly 100% of sourceTotalMinor.
 * - Joint owners allocate floor shares and distribute residual minor units by largest remainder,
 *   with deterministic tie-break by partyId ascending (lexicographical UUID order).
 * - Invariant: sum(result.amountMinor) === sourceTotalMinor ALWAYS.
 */
export function allocateOwnershipShares(
  sourceTotalMinor: bigint,
  shares: OwnershipShareInput[],
  minorUnits: number,
): AllocatedOwnershipShare[] {
  if (shares.length === 0) return [];

  // Sole owner fast path (R-08: sole owner receives exactly 100%)
  if (shares.length === 1) {
    const only = shares[0];
    return [
      {
        partyId: only.partyId,
        partyName: only.partyName,
        percentage: Number(only.percentage),
        amountMinor: sourceTotalMinor,
        amount: fromMinorUnits(sourceTotalMinor, minorUnits),
      },
    ];
  }

  const sign = sourceTotalMinor < 0n ? -1n : 1n;
  const absTotal = sourceTotalMinor < 0n ? -sourceTotalMinor : sourceTotalMinor;

  const computed = shares.map((s) => {
    const pctNum = Number(s.percentage);
    const pctScaled = BigInt(Math.round(pctNum * Number(PCT_SCALE)));
    const numerator = absTotal * pctScaled;
    const floor = numerator / PCT_DENOM;
    const remainder = numerator % PCT_DENOM;
    return {
      partyId: s.partyId,
      partyName: s.partyName,
      percentage: pctNum,
      floor,
      remainder,
    };
  });

  const floorSum = computed.reduce((acc, item) => acc + item.floor, 0n);
  let residual = absTotal - floorSum;

  // Sort copy for residual distribution: largest remainder DESC, then partyId ASC (R-08)
  const order = [...computed].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.partyId.localeCompare(b.partyId);
  });

  const bonusByParty = new Map<string, bigint>();
  for (const item of order) {
    if (residual <= 0n) break;
    bonusByParty.set(item.partyId, (bonusByParty.get(item.partyId) ?? 0n) + 1n);
    residual -= 1n;
  }

  return computed
    .sort((a, b) => a.partyId.localeCompare(b.partyId))
    .map((item) => {
      const amountMinor = sign * (item.floor + (bonusByParty.get(item.partyId) ?? 0n));
      return {
        partyId: item.partyId,
        partyName: item.partyName,
        percentage: item.percentage,
        amountMinor,
        amount: fromMinorUnits(amountMinor, minorUnits),
      };
    });
}

/**
 * RFC 4180 CSV serialization with spreadsheet formula-injection neutralization.
 */
export function buildCsv(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return '';
    let str = String(val);
    // Neutralize formula injection in spreadsheet tools
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function escapePdfText(text: string): string {
  // Keep printable ASCII for Helvetica Type1 encoding; escape (, ), and \
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapPdfLine(text: string, maxLen = 106): string[] {
  if (text.length <= maxLen) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > maxLen) {
    let splitAt = rest.lastIndexOf(' ', maxLen);
    if (splitAt < 40) splitAt = maxLen;
    out.push(rest.slice(0, splitAt));
    rest = '  ' + rest.slice(splitAt).trimStart();
  }
  if (rest.trim().length > 0) out.push(rest);
  return out;
}

/**
 * Zero-dependency valid PDF 1.4 binary document generator (R-10, REP-010).
 * Produces multi-page readable reports with standard Helvetica font and exact xref table.
 */
export function buildPdfReport(title: string, subtitleLines: string[], bodyLines: string[]): Buffer {
  const LINES_PER_PAGE = 46;
  const allLines: Array<{ text: string; size: number; bold?: boolean }> = [
    ...wrapPdfLine(title, 80).map((t) => ({ text: t, size: 15, bold: true })),
    ...subtitleLines.flatMap((t) => wrapPdfLine(t).map((w) => ({ text: w, size: 9 }))),
    { text: '------------------------------------------------------------------------------------------------', size: 8 },
    ...bodyLines.flatMap((t) => wrapPdfLine(t).map((w) => ({ text: w, size: 9 }))),
  ];

  const pages: Array<Array<{ text: string; size: number; bold?: boolean }>> = [];
  for (let i = 0; i < allLines.length; i += LINES_PER_PAGE) {
    pages.push(allLines.slice(i, i + LINES_PER_PAGE));
  }
  if (pages.length === 0) {
    pages.push([{ text: title, size: 14, bold: true }]);
  }

  const objects: string[] = [];
  // Obj 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  // Obj 2: Pages (placeholder, filled below)
  const pageObjStart = 5;
  const pageKids: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageKids.push(`${pageObjStart + i * 2} 0 R`);
  }
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  // Obj 3: Font Regular
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  // Obj 4: Font Bold
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  pages.forEach((pageLines, idx) => {
    const pageObjNum = pageObjStart + idx * 2;
    const contentObjNum = pageObjNum + 1;
    const cmds: string[] = ['BT'];
    let y = 760;
    for (const line of pageLines) {
      const font = line.bold ? '/F2' : '/F1';
      cmds.push(`${font} ${line.size} Tf`);
      cmds.push(`1 0 0 1 40 ${y} Tm`);
      cmds.push(`(${escapePdfText(line.text.slice(0, 110))}) Tj`);
      y -= line.size >= 14 ? 20 : 14;
    }
    cmds.push(`/F1 8 Tf 1 0 0 1 40 28 Tm (Page ${idx + 1} of ${pages.length}) Tj`);
    cmds.push('ET');
    const stream = cmds.join('\n') + '\n';
    const streamByteLen = Buffer.byteLength(stream, 'utf8');

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${stream}endstream\nendobj\n`,
    );
  });

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets: number[] = [0];
  let currentOffset = chunks[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'utf8');
    chunks.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'utf8'));

  return Buffer.concat(chunks);
}
