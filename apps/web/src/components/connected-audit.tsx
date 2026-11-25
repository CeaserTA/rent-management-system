'use client';
import { useEffect, useState } from 'react';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Button, Card, DataTable } from './ui';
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
  return <Card title="Recent activity" subtitle="The latest 25 authorized account audit events."
    action={<Button variant="secondary" onClick={() => setVersion((value) => value + 1)}>Refresh activity</Button>}>
    {error && <Alert tone="error">{error}</Alert>}
    {loading ? <p role="status">Loading account activity…</p> : <DataTable rows={rows} columns={[
      { label: 'Activity', render: (event) => event.action.replaceAll('.', ' ').replaceAll('_', ' ') },
      { label: 'Record', render: (event) => event.targetType },
      { label: 'Date', render: (event) => new Date(event.occurredAt).toLocaleString() },
      { label: 'Reason', render: (event) => event.reason ?? '—' },
    ]} />}
  </Card>;
}
