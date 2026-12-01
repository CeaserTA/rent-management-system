import Image from 'next/image';

const statBounds = ['8 20 248 164','273 20 247 164','537 20 247 164','801 20 247 164'];

/** Supplied system screenshots, resized in layout; original PNGs remain unchanged. */
export function FinancePreview() {
  return <div className="finance-system-preview">
    <a className="finance-stats-preview" href="/screenshots/finance-quick-stats.png" target="_blank" rel="noopener noreferrer" aria-label="View full-size dashboard statistics in a new tab: cash received UGX 2,000,000, outstanding rent UGX 0, occupancy 17%, authorized expenses UGX 250,000.">
      <Image className="finance-stats-desktop" src="/screenshots/finance-quick-stats.png" width={1070} height={205} loading="eager" sizes="(max-width: 900px) 90vw, 600px" alt="The system dashboard's cash received, outstanding rent, occupancy and authorized expenses cards." />
      <span className="finance-stats-mobile" aria-hidden="true">{statBounds.map(bounds => <svg key={bounds} viewBox={bounds} width={248} height={164} focusable="false"><image href="/screenshots/finance-quick-stats.png" width={1070} height={205} /></svg>)}</span>
    </a>
    <div className="finance-records-window" tabIndex={0} role="region" aria-label="Cash records screenshot; scroll horizontally to view all columns">
      <a className="finance-records-preview" href="/screenshots/finance-cash-records.png" target="_blank" rel="noopener noreferrer" aria-label="View full-size cash records screenshot in a new tab">
        <Image src="/screenshots/finance-cash-records.png" width={1036} height={521} loading="eager" sizes="(max-width: 767px) 640px, 600px" alt="The system's cash records table showing posted cash receipts, tenancy allocations, amounts and receipt download actions." />
      </a>
    </div>
    <p className="ledger-note">Illustrative amounts only. This page does not collect payments.</p>
  </div>;
}
