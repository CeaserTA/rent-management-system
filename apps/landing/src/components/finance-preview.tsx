import Image from 'next/image';

const statBounds = ['0 0 260 165','277 0 260 165','554 0 260 165','830 0 260 165'];
const statImage = '/screenshots/finance-room-stats.png';

/** Captured dashboard statistics and a supplied cash records screenshot. */
export function FinancePreview() {
  return <div className="finance-system-preview">
    <a className="finance-stats-preview" href={statImage} target="_blank" rel="noopener noreferrer" aria-label="View full-size dashboard statistics in a new tab: cash received UGX 2,000,000, outstanding rent UGX 0, occupancy 17%, authorized expenses UGX 250,000.">
      <Image className="finance-stats-desktop" src={statImage} width={1090} height={165} loading="eager" sizes="(max-width: 900px) 90vw, 600px" alt="The system dashboard's cash received, outstanding rent, occupancy and authorized expenses cards." />
      <span className="finance-stats-mobile" aria-hidden="true">{statBounds.map(bounds => <svg key={bounds} viewBox={bounds} width={260} height={165} focusable="false"><image href={statImage} width={1090} height={165} /></svg>)}</span>
    </a>
    <div className="finance-records-window" tabIndex={0} role="region" aria-label="Cash records screenshot; scroll horizontally to view all columns">
      <a className="finance-records-preview" href="/screenshots/finance-cash-records.png" target="_blank" rel="noopener noreferrer" aria-label="View full-size cash records screenshot in a new tab">
        <Image src="/screenshots/finance-cash-records.png" width={1036} height={521} loading="eager" sizes="(max-width: 767px) 640px, 600px" alt="The system's cash records table showing posted cash receipts, tenancy allocations, amounts and receipt download actions." />
      </a>
    </div>
    <p className="ledger-note">Illustrative amounts only. This page does not collect payments.</p>
  </div>;
}
