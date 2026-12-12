'use client';
import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import {
  ndaruUsersClient,
  type NdaruBuildingRole,
  type NdaruBuildingSummary,
  type NdaruUserRecord,
} from '@/lib/ndaru-users-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Input, Select } from './ui';

type AssignmentRow = {
  propertyId: string;
  buildingRole: NdaruBuildingRole;
  isPrimary: boolean;
};

const ROLE_LABELS: Record<NdaruBuildingRole, string> = {
  manager: 'Manager',
  staff: 'Staff',
  accountant: 'Accountant',
};

function deliveryLabel(state: 'queued' | 'delivered' | 'failed') {
  if (state === 'delivered') return { label: 'Invite sent', tone: 'green' as const };
  if (state === 'failed') return { label: 'Delivery failed', tone: 'red' as const };
  return { label: 'Invite queued', tone: 'amber' as const };
}

export function NdaruUsersWorkspace({
  accountId,
  currentUserId,
  onChanged,
}: {
  accountId: string;
  currentUserId: string;
  onChanged?: () => void;
}) {
  const [users, setUsers] = useState<NdaruUserRecord[]>([]);
  const [buildings, setBuildings] = useState<NdaruBuildingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [setupUrl, setSetupUrl] = useState<string | null>(null);

  // Create user drawer state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newIsSuperAdmin, setNewIsSuperAdmin] = useState(false);
  const [newAssignments, setNewAssignments] = useState<AssignmentRow[]>([]);

  // Edit access drawer state
  const [editing, setEditing] = useState<NdaruUserRecord | null>(null);
  const [editIsSuperAdmin, setEditIsSuperAdmin] = useState(false);
  const [editAssignments, setEditAssignments] = useState<AssignmentRow[]>([]);
  const [editReason, setEditReason] = useState('');
  const [editConfirmed, setEditConfirmed] = useState(false);

  // Deactivate drawer state
  const [deactivating, setDeactivating] = useState<NdaruUserRecord | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [deactivateConfirmed, setDeactivateConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await ndaruUsersClient.list(accountId);
      setUsers(data.users);
      setBuildings(data.buildings);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setError('');
    setFeedback('');
    setSetupUrl(null);
    setNewName('');
    setNewEmail('');
    setNewIsSuperAdmin(false);
    setNewAssignments(
      buildings.length > 0
        ? [{ propertyId: buildings[0].id, buildingRole: 'staff', isPrimary: true }]
        : [],
    );
    setShowCreate(true);
  }

  function openEdit(user: NdaruUserRecord) {
    setError('');
    setFeedback('');
    setEditing(user);
    setEditIsSuperAdmin(user.isSuperAdmin);
    setEditAssignments(
      user.assignments.length > 0
        ? user.assignments.map((a) => ({
            propertyId: a.propertyId,
            buildingRole: a.buildingRole,
            isPrimary: a.isPrimary,
          }))
        : buildings.length > 0
          ? [{ propertyId: buildings[0].id, buildingRole: 'staff', isPrimary: true }]
          : [],
    );
    setEditReason('');
    setEditConfirmed(false);
  }

  function openDeactivate(user: NdaruUserRecord) {
    setError('');
    setFeedback('');
    setDeactivating(user);
    setDeactivateReason('');
    setDeactivateConfirmed(false);
  }

  function addRow(
    rows: AssignmentRow[],
    setRows: (next: AssignmentRow[]) => void,
  ) {
    const used = new Set(rows.map((r) => r.propertyId));
    const available = buildings.find((b) => !used.has(b.id));
    if (!available) return;
    setRows([
      ...rows,
      {
        propertyId: available.id,
        buildingRole: 'staff',
        isPrimary: rows.length === 0,
      },
    ]);
  }

  function updateRow(
    rows: AssignmentRow[],
    setRows: (next: AssignmentRow[]) => void,
    index: number,
    patch: Partial<AssignmentRow>,
  ) {
    setRows(
      rows.map((row, idx) => {
        if (patch.isPrimary) {
          return idx === index ? { ...row, ...patch, isPrimary: true } : { ...row, isPrimary: false };
        }
        return idx === index ? { ...row, ...patch } : row;
      }),
    );
  }

  function removeRow(
    rows: AssignmentRow[],
    setRows: (next: AssignmentRow[]) => void,
    index: number,
  ) {
    const next = rows.filter((_, idx) => idx !== index);
    if (next.length > 0 && !next.some((r) => r.isPrimary)) {
      next[0] = { ...next[0], isPrimary: true };
    }
    setRows(next);
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSetupUrl(null);
    if (!newName.trim() || !newEmail.trim()) {
      setError('Full name and email address are required.');
      return;
    }
    if (!newIsSuperAdmin && newAssignments.length === 0) {
      setError('Assign at least one building or grant Super Admin access.');
      return;
    }
    const primary = newAssignments.find((a) => a.isPrimary)?.propertyId ?? newAssignments[0]?.propertyId ?? null;
    setBusy(true);
    try {
      const result = await ndaruUsersClient.create(
        accountId,
        {
          displayName: newName.trim(),
          email: newEmail.trim().toLowerCase(),
          isSuperAdmin: newIsSuperAdmin,
          defaultPropertyId: newIsSuperAdmin ? null : primary,
          assignments: newIsSuperAdmin
            ? []
            : newAssignments.map((a, idx) => ({
                propertyId: a.propertyId,
                buildingRole: a.buildingRole,
                isPrimary: a.propertyId === primary || (primary === null && idx === 0),
              })),
        },
        crypto.randomUUID(),
      );
      setShowCreate(false);
      setFeedback(`Invitation queued for ${result.displayName} (${result.email}).`);
      if (result.setupUrl) setSetupUrl(result.setupUrl);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError('');
    if (!editIsSuperAdmin && editAssignments.length === 0) {
      setError('Assign at least one building or grant Super Admin access.');
      return;
    }
    if (!editReason.trim() || editReason.trim().length < 3) {
      setError('Provide a short audit reason (at least 3 characters).');
      return;
    }
    if (!editConfirmed) {
      setError('Confirm that this access change takes effect immediately.');
      return;
    }
    const primary = editAssignments.find((a) => a.isPrimary)?.propertyId ?? editAssignments[0]?.propertyId ?? null;
    setBusy(true);
    try {
      await ndaruUsersClient.updateAccess(
        accountId,
        editing.id,
        {
          isSuperAdmin: editIsSuperAdmin,
          defaultPropertyId: editIsSuperAdmin ? null : primary,
          assignments: editIsSuperAdmin
            ? []
            : editAssignments.map((a, idx) => ({
                propertyId: a.propertyId,
                buildingRole: a.buildingRole,
                isPrimary: a.propertyId === primary || (primary === null && idx === 0),
              })),
          reason: editReason.trim(),
          confirmed: true,
        },
        editing.version,
        crypto.randomUUID(),
      );
      setEditing(null);
      setFeedback(`Access updated for ${editing.displayName}. Existing sessions will require refreshed permissions.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user access.');
    } finally {
      setBusy(false);
    }
  }

  async function submitDeactivate(e: React.FormEvent) {
    e.preventDefault();
    if (!deactivating) return;
    setError('');
    if (!deactivateReason.trim() || deactivateReason.trim().length < 3) {
      setError('Provide a reason for deactivating this user.');
      return;
    }
    if (!deactivateConfirmed) {
      setError('Confirm revoking access before proceeding.');
      return;
    }
    setBusy(true);
    try {
      await ndaruUsersClient.deactivate(
        accountId,
        deactivating.id,
        deactivateReason.trim(),
        deactivating.version,
        crypto.randomUUID(),
      );
      setDeactivating(null);
      setFeedback(`${deactivating.displayName} has been deactivated and their sessions were revoked.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to deactivate user.');
    } finally {
      setBusy(false);
    }
  }

  async function resendInvite(user: NdaruUserRecord) {
    if (!user.latestInvitation) return;
    setBusy(true);
    setError('');
    setFeedback('');
    setSetupUrl(null);
    try {
      const result = await ndaruUsersClient.resendInvitation(
        accountId,
        user.latestInvitation.id,
        user.latestInvitation.version,
        crypto.randomUUID(),
      );
      setFeedback(`New invitation queued for ${user.displayName} (${user.email}). Previous link is superseded.`);
      if (result.setupUrl) setSetupUrl(result.setupUrl);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend invitation.');
    } finally {
      setBusy(false);
    }
  }

  function renderAssignmentEditor(
    rows: AssignmentRow[],
    setRows: (next: AssignmentRow[]) => void,
  ) {
    const usedIds = new Set(rows.map((r) => r.propertyId));
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Building assignments</strong>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || rows.length >= buildings.length}
            onClick={() => addRow(rows, setRows)}
          >
            <Plus size={15} /> Add building
          </Button>
        </div>
        {buildings.length === 0 && (
          <Alert>Add a building first before assigning building-scoped roles.</Alert>
        )}
        {rows.map((row, index) => (
          <div
            key={row.propertyId + ':' + index}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 140px auto auto',
              gap: '0.5rem',
              alignItems: 'center',
              padding: '0.625rem',
              border: '1px solid var(--border)',
              borderRadius: '8px',
            }}
          >
            <Select
              aria-label={`Building for assignment ${index + 1}`}
              value={row.propertyId}
              disabled={busy}
              onChange={(e) => updateRow(rows, setRows, index, { propertyId: e.target.value })}
            >
              {buildings
                .filter((b) => b.id === row.propertyId || !usedIds.has(b.id))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </Select>
            <Select
              aria-label={`Role for assignment ${index + 1}`}
              value={row.buildingRole}
              disabled={busy}
              onChange={(e) =>
                updateRow(rows, setRows, index, {
                  buildingRole: e.target.value as NdaruBuildingRole,
                })
              }
            >
              <option value="manager">Manager</option>
              <option value="staff">Staff</option>
              <option value="accountant">Accountant</option>
            </Select>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.85rem',
                whiteSpace: 'nowrap',
              }}
            >
              <input
                type="radio"
                name="primary-building"
                checked={row.isPrimary}
                disabled={busy}
                onChange={() => updateRow(rows, setRows, index, { isPrimary: true })}
              />
              Primary
            </label>
            <Button
              type="button"
              variant="ghost"
              aria-label="Remove building assignment"
              disabled={busy || rows.length <= 1}
              onClick={() => removeRow(rows, setRows, index)}
            >
              <Trash2 size={15} />
            </Button>
          </div>
        ))}
      </div>
    );
  }

  return (
    <section aria-label="Ndaru Rentals users">
      {error && <Alert tone="error">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}
      {setupUrl && (
        <Alert>
          <strong>Local invitation link (dev-spool):</strong>{' '}
          <a className="text-link" href={setupUrl}>
            {setupUrl}
          </a>
        </Alert>
      )}
      <Card
        title="Ndaru Rentals team & building access"
        subtitle="Invite internal users as Super Admin or assign per-building Manager, Staff, and Accountant roles."
        action={
          <Button onClick={openCreate} disabled={busy}>
            <UserPlus size={16} /> Add user
          </Button>
        }
      >
        {loading ? (
          <p className="muted">Loading users…</p>
        ) : (
          <DataTable
            searchLabel="Search users"
            empty="No users found"
            emptyDescription="Add a Super Admin or building-assigned team member."
            rows={users}
            columns={[
              {
                label: 'User',
                render: (u) => (
                  <span>
                    <strong>{u.displayName}</strong>
                    <small>{u.email}</small>
                  </span>
                ),
              },
              {
                label: 'Role & buildings',
                render: (u) =>
                  u.isSuperAdmin ? (
                    <Badge tone="green">
                      <ShieldCheck size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                      Super Admin · All buildings
                    </Badge>
                  ) : u.assignments.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      {u.assignments.map((a) => (
                        <Badge key={a.propertyId} tone={a.isPrimary ? 'blue' : 'slate'}>
                          {a.propertyName ?? 'Building'} · {ROLE_LABELS[a.buildingRole]}
                          {a.isPrimary ? ' (Primary)' : ''}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="muted">No buildings assigned</span>
                  ),
              },
              {
                label: 'Status',
                render: (u) => {
                  const inv = u.latestInvitation;
                  const delivery = inv && u.state === 'invited' ? deliveryLabel(inv.deliveryState) : null;
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      <Badge
                        tone={
                          u.state === 'active'
                            ? 'green'
                            : u.state === 'invited'
                              ? 'amber'
                              : 'red'
                        }
                      >
                        {u.state === 'active' ? 'Active' : u.state === 'invited' ? 'Invited' : 'Deactivated'}
                      </Badge>
                      {delivery && <Badge tone={delivery.tone}>{delivery.label}</Badge>}
                    </div>
                  );
                },
              },
              {
                label: 'Actions',
                render: (u) => (
                  <div className="inline-actions">
                    {u.state !== 'revoked' && (
                      <Button variant="secondary" disabled={busy} onClick={() => openEdit(u)}>
                        Edit access
                      </Button>
                    )}
                    {u.state === 'invited' && u.latestInvitation && (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void resendInvite(u)}
                      >
                        <RefreshCw size={14} /> Resend invite
                      </Button>
                    )}
                    {u.state !== 'revoked' && u.userId !== currentUserId && (
                      <Button variant="danger" disabled={busy} onClick={() => openDeactivate(u)}>
                        Deactivate
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>

      {showCreate && (
        <Drawer
          title="Add Ndaru Rentals user"
          description="Send a single-use invitation link so the user can set their own password."
          onClose={() => setShowCreate(false)}
        >
          <form onSubmit={(e) => void submitCreate(e)} className="stack">
            <Field label="Full name">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                maxLength={120}
                placeholder="e.g. Grace Namukasa"
              />
            </Field>
            <Field label="Email address">
              <Input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
                maxLength={254}
                placeholder="grace@ndarurentals.example"
              />
            </Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={newIsSuperAdmin}
                disabled={busy}
                onChange={(e) => setNewIsSuperAdmin(e.target.checked)}
              />
              <span>
                <strong>Super Admin</strong> — Full access across all buildings and user management
              </span>
            </label>
            {!newIsSuperAdmin && renderAssignmentEditor(newAssignments, setNewAssignments)}
            <div className="inline-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending invitation…' : 'Create user & send invite'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Drawer>
      )}

      {editing && (
        <Drawer
          title={`Edit access · ${editing.displayName}`}
          description={editing.email}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={(e) => void submitEdit(e)} className="stack">
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={editIsSuperAdmin}
                disabled={busy}
                onChange={(e) => setEditIsSuperAdmin(e.target.checked)}
              />
              <span>
                <strong>Super Admin</strong> — Full access across all buildings and user management
              </span>
            </label>
            {!editIsSuperAdmin && renderAssignmentEditor(editAssignments, setEditAssignments)}
            <Field label="Reason for access change">
              <Input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                required
                minLength={3}
                maxLength={300}
                placeholder="e.g. Promoted to Manager for Building A"
              />
            </Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={editConfirmed}
                disabled={busy}
                onChange={(e) => setEditConfirmed(e.target.checked)}
              />
              <span>I confirm this access change takes effect immediately.</span>
            </label>
            <div className="inline-actions">
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save access changes'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Drawer>
      )}

      {deactivating && (
        <Drawer
          title={`Deactivate ${deactivating.displayName}`}
          description="Revokes workspace access, building assignments, and active sessions immediately."
          onClose={() => setDeactivating(null)}
        >
          <form onSubmit={(e) => void submitDeactivate(e)} className="stack">
            <Alert tone="error">
              Deactivating {deactivating.displayName} ({deactivating.email}) will immediately end their
              active sessions and remove their building assignments. Audit history is preserved.
            </Alert>
            <Field label="Reason for deactivation">
              <Input
                value={deactivateReason}
                onChange={(e) => setDeactivateReason(e.target.value)}
                required
                minLength={3}
                maxLength={300}
                placeholder="e.g. Staff member left Ndaru Rentals"
              />
            </Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={deactivateConfirmed}
                disabled={busy}
                onChange={(e) => setDeactivateConfirmed(e.target.checked)}
              />
              <span>I confirm revoking this user’s Ndaru Rentals access.</span>
            </label>
            <div className="inline-actions">
              <Button type="submit" variant="danger" disabled={busy}>
                {busy ? 'Deactivating…' : 'Deactivate user'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setDeactivating(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Drawer>
      )}
    </section>
  );
}
