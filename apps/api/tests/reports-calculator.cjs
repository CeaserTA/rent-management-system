const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  toMinorUnits,
  fromMinorUnits,
  formatMinorUnits,
  allocateOwnershipShares,
  buildCsv,
  buildPdfReport,
} = require('../dist/src/reports-calculator.js');

test('R-08 LP-37: half-up minor-unit conversion for 0-decimal (UGX) and 2-decimal (USD) currencies', () => {
  assert.equal(toMinorUnits('10000000', 0), 10000000n);
  assert.equal(toMinorUnits('123.5', 0), 124n);
  assert.equal(toMinorUnits('123.4', 0), 123n);
  assert.equal(toMinorUnits('123.455', 2), 12346n);
  assert.equal(toMinorUnits('123.454', 2), 12345n);
  assert.equal(fromMinorUnits(12346n, 2), 123.46);
  assert.equal(formatMinorUnits(12346n, 2), '123.46');
  assert.equal(formatMinorUnits(-500000n, 0), '-500000');
});

test('R-08 SHR-003 LP-38: sole owner receives exactly 100% of source total', () => {
  const shares = allocateOwnershipShares(
    9500000n,
    [{ partyId: '00000000-0000-0000-0000-000000000001', partyName: 'Sole Owner', percentage: 100 }],
    0,
  );
  assert.equal(shares.length, 1);
  assert.equal(shares[0].amount, 9500000);
  assert.equal(shares[0].amountMinor, 9500000n);
});

test('R-08 SHR-002 AT-20/21/26/31/36: joint 60/40 splits 9,500,000 into 5,700,000 and 3,800,000', () => {
  const shares = allocateOwnershipShares(
    9500000n,
    [
      { partyId: '00000000-0000-0000-0000-00000000000a', partyName: 'Landlord A', percentage: 60 },
      { partyId: '00000000-0000-0000-0000-00000000000b', partyName: 'Co-owner B', percentage: 40 },
    ],
    0,
  );
  assert.equal(shares.length, 2);
  assert.equal(shares[0].amount, 5700000);
  assert.equal(shares[1].amount, 3800000);
  assert.equal(shares[0].amountMinor + shares[1].amountMinor, 9500000n);
});

test('R-08 LP-38: joint 3-way split distributes residual by largest remainder and partyId ascending tie-break', () => {
  // 100 minor units split 33.333333 / 33.333333 / 33.333334 -> floor 33, 33, 33; largest remainder is party C (33.333334)
  const sharesA = allocateOwnershipShares(
    100n,
    [
      { partyId: '00000000-0000-0000-0000-000000000001', partyName: 'Party A', percentage: 33.333333 },
      { partyId: '00000000-0000-0000-0000-000000000002', partyName: 'Party B', percentage: 33.333333 },
      { partyId: '00000000-0000-0000-0000-000000000003', partyName: 'Party C', percentage: 33.333334 },
    ],
    2,
  );
  assert.equal(
    sharesA.reduce((s, x) => s + x.amountMinor, 0n),
    100n,
  );
  assert.equal(sharesA[0].amountMinor, 33n);
  assert.equal(sharesA[1].amountMinor, 33n);
  assert.equal(sharesA[2].amountMinor, 34n);

  // Exact tie: 1 minor unit split 50 / 50 -> tie-break gives residual to lower partyId ('...0001')
  const tie = allocateOwnershipShares(
    1n,
    [
      { partyId: '00000000-0000-0000-0000-000000000002', partyName: 'Party 2', percentage: 50 },
      { partyId: '00000000-0000-0000-0000-000000000001', partyName: 'Party 1', percentage: 50 },
    ],
    2,
  );
  assert.equal(tie[0].partyId, '00000000-0000-0000-0000-000000000001');
  assert.equal(tie[0].amountMinor, 1n);
  assert.equal(tie[1].amountMinor, 0n);
});

test('R-08 LP-38: negative net measure preserves sign and exact reconciliation', () => {
  const neg = allocateOwnershipShares(
    -101n,
    [
      { partyId: '00000000-0000-0000-0000-000000000001', partyName: 'P1', percentage: 50 },
      { partyId: '00000000-0000-0000-0000-000000000002', partyName: 'P2', percentage: 50 },
    ],
    2,
  );
  assert.equal(neg[0].amountMinor, -51n);
  assert.equal(neg[1].amountMinor, -50n);
  assert.equal(neg[0].amountMinor + neg[1].amountMinor, -101n);
});

test('R-10 REP-010 LP-39: CSV neutralizes formula injection and escapes quotes/commas', () => {
  const csv = buildCsv(['Name', 'Note'], [['=CMD()', 'Hello, "World"']]);
  assert(csv.includes("'=CMD()"));
  assert(csv.includes('"Hello, ""World"""'));
});

test('R-10 REP-010 LP-39: PDF 1.4 generator emits valid binary PDF with xref and EOF', () => {
  const pdf = buildPdfReport(
    'Monthly Landlord Summary',
    ['Period: 2026-01-01 to 2026-01-31'],
    Array.from({ length: 60 }, (_, i) => `Row ${i + 1} | Property A | 9500000`),
  );
  assert(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  const tail = pdf.subarray(pdf.length - 10).toString('utf8');
  assert(tail.includes('%%EOF'));
  assert(pdf.toString('utf8').includes('/Count 2'));

  // Long lines wrap across PDF lines without truncating trailing identifiers or amounts
  const longToken = 'END-MARKER-987654321';
  const wrappedPdf = buildPdfReport(
    'Invoice / Receipt Detail',
    ['Account: Sample Landlord'],
    ['Allocation detail: ' + 'X'.repeat(120) + ' ' + longToken],
  );
  assert(wrappedPdf.toString('latin1').includes(longToken));
});
