'use client';

import { ChevronDown, Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { exclusiveEndToLastDay, formatBillingCycle, formatDate, formatDateRange, formatMoney, formatProrationSummary, stripNumericTrailingZeros } from '@/lib/display';
import type { Lease, LeaseDetail } from '@/lib/leases-client';
import { CopyReference } from '../ui';

function Stat({ label, children, tabular = false }: { label: ReactNode; children: ReactNode; tabular?: boolean }) {
  const wide = tabular && typeof children === 'string' && children.length > 20;
  return (
    <div className={'lease-stat' + (wide ? ' lease-stat-wide' : '')}>
      <dt>{label}</dt>
      <dd className={tabular ? 'whitespace-nowrap tabular-nums lease-stat-number' : undefined}>{children}</dd>
    </div>
  );
}

function LeaseStatusStepper() {
  return (
    <ol className="lease-status-stepper" aria-label="Lease lifecycle">
      <li aria-current="step">Draft</li>
      <li>Active</li>
      <li>Move-out</li>
    </ol>
  );
}

export function LeaseSummaryGrid({ lease, predecessor, tenantView }: {
  lease: LeaseDetail;
  predecessor?: Lease;
  tenantView: boolean;
}) {
  const tooltipId = useId();
  const { terms, currency } = lease;
  const dueDate = terms.billingCycle === 'weekly' ? 'Period start'
    : terms.billingCycle === 'monthly' ? `Day ${terms.dueDay} monthly`
    : `Day ${terms.dueDay} of the starting month`;

  return (
    <div className="lease-summary">
      {lease.storedState === 'draft' && <LeaseStatusStepper />}
      <dl className="lease-stat-grid">
        <Stat label={`${formatBillingCycle(terms.billingCycle)} rent`} tabular>{formatMoney(terms.rent, currency)}</Stat>
        <Stat label={
          <>
            Security deposit
            <span className="lease-stat-help">
              <button type="button" aria-label="About the security deposit" aria-describedby={tooltipId}>
                <Info size={15} aria-hidden="true" />
              </button>
              <span id={tooltipId} role="tooltip">
                {tenantView ? 'Security deposits are held separately from rent.' : 'Expected deposit. Use Deposits for receipts, deductions and refunds.'}
              </span>
            </span>
          </>
        } tabular>
          {formatMoney(lease.deposit.expectedAmount ?? terms.deposit, currency)}
        </Stat>
        <Stat label="Start date" tabular>{formatDate(lease.startOn)}</Stat>
        <Stat label="Lease ends on" tabular>
          {lease.endExclusive ? formatDate(exclusiveEndToLastDay(lease.endExclusive)) : 'Open-ended'}
        </Stat>
      </dl>
      <details className="lease-payment-terms">
        <summary>Payment terms <ChevronDown size={16} aria-hidden="true" /></summary>
        <dl className="lease-stat-grid">
          <Stat label="Due date">{dueDate}</Stat>
          <Stat label="Days before rent is late">{terms.graceDays} {terms.graceDays === 1 ? 'day' : 'days'}</Stat>
          <Stat label="Late fee">
            {terms.feeEnabled ? (
              <>
                {terms.feeType === 'percentage' ? `${stripNumericTrailingZeros(terms.feeValue)}% of unpaid rent` : (
                  <span className="whitespace-nowrap tabular-nums">{formatMoney(terms.feeValue, currency)}</span>
                )}
                <small>Charged once after grace</small>
              </>
            ) : 'None'}
          </Stat>
          <Stat label="Proration">{terms.prorationRule === 'none' ? 'None' : formatProrationSummary(terms.prorationRule)}</Stat>
          <Stat label="Advance periods">{terms.advancePeriods} {terms.advancePeriods === 1 ? 'period' : 'periods'}</Stat>
        </dl>
      </details>
      {lease.previousLeaseId && (
        <dl className="lease-stat-grid">
          <Stat label="Linked predecessor">
            {predecessor && <span>{predecessor.tenantName} · {predecessor.unitName}<small>{formatDateRange(predecessor.startOn, predecessor.endExclusive)}</small></span>}
            <CopyReference value={lease.previousLeaseId} buttonLabel="Copy predecessor ID"
              revealLabel={predecessor ? undefined : `Lease ${lease.previousLeaseId.slice(0, 8)}…`} />
          </Stat>
        </dl>
      )}
    </div>
  );
}
