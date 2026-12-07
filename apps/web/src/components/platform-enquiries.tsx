'use client';
import { useCallback, useEffect, useState } from 'react';
import { foundationClient } from '@/lib/foundation-client';
import { formatDateTime } from '@/lib/display';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Input, PageHeading, Select } from './ui';

type EnquiryItem = {
  id: string;
  source: 'general' | 'enterprise';
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  unitCount: number | null;
  message: string;
  status: 'new' | 'in_progress' | 'resolved' | 'spam';
  assignedTo: string | null;
  assignedName: string | null;
  assignedEmail: string | null;
  internalNotes: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

type EnquiryDetail = EnquiryItem & {
  audit: Array<{
    id: number;
    field: string;
    oldValue: unknown;
    newValue: unknown;
    actorName: string | null;
    createdAt: string;
  }>;
};

export function PlatformEnquiries({
  currentUserId,
  onNewCountChange,
}: {
  currentUserId: string;
  onNewCountChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<EnquiryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<EnquiryDetail | null>(null);
  const [draftStatus, setDraftStatus] = useState<EnquiryItem['status']>('new');
  const [draftAssigned, setDraftAssigned] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (sourceFilter) qs.set('source', sourceFilter);
      if (search.trim()) qs.set('q', search.trim());
      const query = qs.toString() ? '?' + qs.toString() : '';
      const res = await foundationClient.request<{ newCount: number; items: EnquiryItem[] }>(
        '/platform/enquiries' + query,
      );
      setItems(res.items);
      onNewCountChange?.(res.newCount);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [statusFilter, sourceFilter, search, onNewCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(id: string) {
    setError('');
    setNotice('');
    try {
      const d = await foundationClient.request<EnquiryDetail>('/platform/enquiries/' + id);
      setSelected(d);
      setDraftStatus(d.status);
      setDraftAssigned(d.assignedTo);
      setDraftNotes(d.internalNotes ?? '');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveChanges(overrideStatus?: EnquiryItem['status']) {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextStatus = overrideStatus ?? draftStatus;
      await foundationClient.request<EnquiryItem>('/platform/enquiries/' + selected.id, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          assignedTo: draftAssigned,
          internalNotes: draftNotes.trim() || null,
        }),
      });
      await openDetail(selected.id);
      await load();
      setNotice(nextStatus === 'spam' ? 'Enquiry marked as spam.' : 'Enquiry updated.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Public contact enquiries">
      <PageHeading
        title="Enquiries"
        description="Review general contact messages and Enterprise sales requests submitted from the public website."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}

      <Card
        title="Enquiry queue"
        action={
          <div className="inline-actions">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="new">New</option>
              <option value="in_progress">In progress</option>
              <option value="resolved">Resolved</option>
              <option value="spam">Spam</option>
            </Select>
            <Select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="">All sources</option>
              <option value="general">General</option>
              <option value="enterprise">Enterprise</option>
            </Select>
            <Input
              aria-label="Search enquiries"
              placeholder="Search name, email, company…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button variant="secondary" disabled={busy} onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        }
      >
        <DataTable
          search={false}
          rows={items}
          columns={[
            { label: 'Received', render: (e) => formatDateTime(e.createdAt) },
            {
              label: 'Source',
              render: (e) => (
                <Badge tone={e.source === 'enterprise' ? 'green' : 'neutral'}>
                  {e.source === 'enterprise' ? 'Enterprise' : 'General'}
                </Badge>
              ),
            },
            {
              label: 'Contact',
              render: (e) => (
                <span>
                  <strong>{e.name}</strong>
                  <small>
                    {e.email}
                    {e.company ? ` · ${e.company}` : ''}
                    {e.unitCount !== null ? ` · ${e.unitCount} ${e.unitCount === 1 ? 'room' : 'rooms'}` : ''}
                  </small>
                </span>
              ),
            },
            {
              label: 'Status',
              render: (e) => (
                <Badge tone={e.status === 'new' ? 'red' : e.status === 'resolved' ? 'green' : 'neutral'}>
                  {e.status.replace('_', ' ')}
                </Badge>
              ),
            },
            {
              label: 'Action',
              render: (e) => (
                <Button variant="secondary" onClick={() => void openDetail(e.id)}>
                  View
                </Button>
              ),
            },
          ]}
        />
      </Card>

      {selected && (
        <Drawer
          title={`${selected.name} (${selected.source === 'enterprise' ? 'Enterprise' : 'General'})`}
          description={`Received ${formatDateTime(selected.createdAt)} · ${selected.email}`}
          onClose={() => setSelected(null)}
        >
          <div className="form-fields">
            <p>
              <strong>Email:</strong> {selected.email}
              {selected.phone && (
                <>
                  <br />
                  <strong>Phone:</strong> {selected.phone}
                </>
              )}
              {selected.company && (
                <>
                  <br />
                  <strong>Company / Building:</strong> {selected.company}
                </>
              )}
              {selected.unitCount !== null && (
                <>
                  <br />
                  <strong>Rooms:</strong> {selected.unitCount}
                </>
              )}
              {selected.resolvedAt && (
                <>
                  <br />
                  <strong>Resolved:</strong> {formatDateTime(selected.resolvedAt)}
                </>
              )}
            </p>
            <Card title="Message">
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{selected.message}</p>
            </Card>

            <Field label="Status">
              <Select
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value as EnquiryItem['status'])}
              >
                <option value="new">New</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
                <option value="spam">Spam</option>
              </Select>
            </Field>

            <Field label="Assignment">
              <div className="inline-actions">
                <span className="muted">
                  {draftAssigned
                    ? draftAssigned === currentUserId
                      ? 'Assigned to you'
                      : selected.assignedName ?? selected.assignedEmail ?? draftAssigned
                    : 'Unassigned'}
                </span>
                {draftAssigned !== currentUserId && (
                  <Button variant="secondary" onClick={() => setDraftAssigned(currentUserId)}>
                    Assign to me
                  </Button>
                )}
                {draftAssigned && (
                  <Button variant="secondary" onClick={() => setDraftAssigned(null)}>
                    Unassign
                  </Button>
                )}
              </div>
            </Field>

            <Field label="Internal notes">
              <textarea
                rows={4}
                maxLength={8000}
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Internal follow-up notes (not visible to sender)…"
              />
            </Field>

            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void saveChanges()}>
                {busy ? 'Saving…' : 'Save changes'}
              </Button>
              {selected.status !== 'spam' && (
                <Button variant="danger" disabled={busy} onClick={() => void saveChanges('spam')}>
                  Mark as spam
                </Button>
              )}
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>

            {selected.audit.length > 0 && (
              <Card title="Audit history">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                  {selected.audit.map((a) => (
                    <li key={a.id}>
                      <strong>{a.field}</strong>: {JSON.stringify(a.oldValue)} → {JSON.stringify(a.newValue)} (
                      {a.actorName ?? 'Admin'}, {formatDateTime(a.createdAt)})
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </Drawer>
      )}
    </section>
  );
}
