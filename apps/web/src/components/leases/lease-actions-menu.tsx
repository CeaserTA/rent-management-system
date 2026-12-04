'use client';

import { Info, Trash2 } from 'lucide-react';
import type { LeaseDetail } from '@/lib/leases-client';
import { ActionMenu, Button, DisabledActionHint, type ActionMenuItem } from '../ui';

export function LeaseActionsMenu({
  lease, tenantView, busy, onAction,
}: {
  lease: LeaseDetail;
  tenantView: boolean;
  busy: boolean;
  onAction: (action: string) => void;
}) {
  const draft = !tenantView && lease.storedState === 'draft';
  const active = !tenantView && lease.storedState === 'active';
  const renewalHint = lease.endExclusive ? undefined : 'Open-ended leases need an end date before you can create a linked renewal.';
  const items: ActionMenuItem[] = [
    { label: 'Technical details', icon: <Info size={15} aria-hidden="true" />, onSelect: () => onAction('technical') },
  ];
  if (draft && lease.permissions.manage) {
    items.push({ label: 'Cancel draft', icon: <Trash2 size={15} aria-hidden="true" />, tone: 'danger', disabled: busy, onSelect: () => onAction('cancel') });
  }

  return (
    <div className="lease-sheet-actions inline-actions">
      {draft && lease.permissions.activate && (
        <Button disabled={busy} onClick={() => onAction('activate')}>Activate lease</Button>
      )}
      {draft && lease.permissions.manage && (
        <Button variant="secondary" disabled={busy} onClick={() => onAction('edit')}>Edit draft terms</Button>
      )}
      {active && lease.permissions.manage && (
        <>
          <DisabledActionHint disabled={busy || Boolean(renewalHint)} reason={renewalHint}>
            <Button variant="secondary" disabled={busy || Boolean(renewalHint)} disabledReason={renewalHint} onClick={() => onAction('renew')}>Create linked renewal</Button>
          </DisabledActionHint>
          <Button variant="secondary" disabled={busy} onClick={() => onAction('amend')}>Amend future terms</Button>
        </>
      )}
      {active && lease.permissions.moveout && (
        <Button variant="secondary" disabled={busy} onClick={() => onAction('moveout')}>Record move-out review</Button>
      )}
      <ActionMenu ariaLabel="More lease actions" iconOnly keyboardFocus items={items} />
    </div>
  );
}
