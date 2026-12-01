'use client';
import { useEffect, useState } from 'react';
import { foundationClient } from '@/lib/foundation-client';
import { formatAuditAction, formatAuditTarget, formatDateTime } from '@/lib/display';
import { Alert, Card, DataTable, RefreshButton } from './ui';
type AuditEvent = { id: string; action: string; targetType: string; occurredAt: string; reason: string | null; actorId: string | null; process: string | null };
export function ConnectedAudit({ accountId }: { accountId: string }) {
  const [rows, setRows] = useState<AuditEvent[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    foundationClient.request<AuditEvent[]>(`/accounts/${accountId}/audit-events`)
      .then((result) => { if (current) setRows(result); })
      .catch((e) => { if (current) setError(e.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [accountId, version]);
  return <Card title="Recent activity" subtitle="The latest 25 account activity records you are allowed to see."
    action={<RefreshButton label="Refresh activity" busy={loading} onClick={() => setVersion((value) => value + 1)} />}>
    {error && <Alert tone="error">{error}</Alert>}
    {loading ? <p role="status" className="muted" style={{ margin: '20px 23px' }}>Loading account activity…</p> : <DataTable
      search={false}
      rows={rows}
      empty="No account activity recorded yet"
      emptyDescription="Changes to buildings, tenants, leases and payments will be listed here as they happen."
      columns={[
        { label: 'Activity', render: (event) => <strong>{formatAuditAction(event.action)}</strong> },
        { label: 'Record', render: (event) => formatAuditTarget(event.targetType) },
        { label: 'Date', render: (event) => formatDateTime(event.occurredAt) },
        { label: 'Reason', render: (event) => event.reason ?? '—' },
      ]} />}
  </Card>;
}
