'use client';
import { useEffect, useRef, useState } from 'react';
import {
  leasesClient,
  type Lease,
  type LeaseDetail,
  type LeaseTerms,
  type LeaseOptions,
  type LeaseFile,
  type MoveOut,
  type Schedule,
  type LeaseInput,
} from '@/lib/leases-client';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Form, Input, Select, SideAlert } from './ui';
const human = (x: string) => x.replaceAll('_', ' ');
export function LeaseWorkspace({
  accountId,
  tenantView = false,
  onChanged,
}: {
  accountId: string;
  tenantView?: boolean;
  onChanged?: () => void;
}) {
  const [cap, setCap] = useState<{ readLeases: boolean; createLease: boolean } | null>(null),
    [rows, setRows] = useState<Lease[]>([]),
    [selected, setSelected] = useState<LeaseDetail | null>(null),
    [options, setOptions] = useState<LeaseOptions>({ units: [], tenants: [] }),
    [files, setFiles] = useState<LeaseFile[]>([]),
    [moveout, setMoveout] = useState<MoveOut | null>(null),
    [schedule, setSchedule] = useState<Schedule | null>(null),
    [mode, setMode] = useState<string | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [state, setState] = useState(''),
    [expiry, setExpiry] = useState(''),
    [upload, setUpload] = useState<File | null>(null);
  const seq = useRef(0),
    filter = useRef<Record<string, string>>({}),
    selectedId = useRef<string | null>(null);
  async function open(id: string) {
    const n = ++seq.current;
    selectedId.current = id;
    setSelected(null);
    setSchedule(null);
    setFiles([]);
    setMoveout(null);
    setUpload(null);
    setBusy(true);
    setError('');
    try {
      const d = await leasesClient.detail(accountId, id),
        p = await leasesClient.preview(accountId, id);
      if (n !== seq.current) return;
      setSelected(d);
      setSchedule(p);
      const [f, m] = await Promise.all([
        tenantView || d.permissions.documents
          ? leasesClient.files(accountId, id)
          : Promise.resolve([]),
        tenantView ? Promise.resolve(null) : leasesClient.moveout(accountId, id),
      ]);
      if (n === seq.current) {
        setFiles(f);
        setMoveout(m);
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  async function load(id?: string) {
    const n = ++seq.current;
    setBusy(true);
    setError('');
    try {
      const c = await leasesClient.capabilities(accountId);
      if (n !== seq.current) return;
      setCap(c);
      if (!c.readLeases) {
        setRows([]);
        setSelected(null);
        return;
      }
      const list = await leasesClient.list(accountId, filter.current);
      if (n !== seq.current) return;
      setRows(list);
      const chosen = id ?? selectedId.current;
      if (chosen && list.some((l) => l.id === chosen)) await open(chosen);
      else {
        setSelected(null);
        selectedId.current = null;
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
      selectedId.current = null;
    };
  }, [accountId]);
  async function done(text: string, id = selectedId.current ?? undefined) {
    setMode(null);
    setMessage(text);
    await load(id);
    onChanged?.();
  }
  async function prepare(next: string) {
    setError('');
    try {
      if (next === 'create') setOptions(await leasesClient.options(accountId));
      setMode(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (cap && !cap.readLeases) return null;
  return (
    <section className="lease-workspace" aria-label={tenantView ? 'My leases' : 'Leases workspace'}>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      <Card
        title={tenantView ? 'My leases' : 'Leases'}
        subtitle={
          tenantView
            ? 'Your rental terms, schedule previews and shared lease documents.'
            : 'Lease terms, occupancy commitments, renewal history and move-out review.'
        }
        action={
          <div className="button-row">
            <Button variant="secondary" disabled={busy} onClick={() => void load()}>
              Refresh leases
            </Button>
            {cap?.createLease && (
              <Button disabled={busy} onClick={() => void prepare('create')}>
                Create lease
              </Button>
            )}
          </div>
        }
      >
        <div className="form-grid">
          <Field label="Lease status filter">
            <Select value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">Any status</option>
              {['draft', 'scheduled', 'active', 'expired', 'cancelled'].map((x) => (
                <option key={x} value={x}>
                  {human(x)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Expiry on or before"
            hint="Choose a date to review upcoming or expired contractual end dates."
          >
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              filter.current = { state, expiryOnOrBefore: expiry };
              void load();
            }}
          >
            Apply lease filters
          </Button>
        </div>
        {busy && <p role="status">Loading lease information…</p>}
        <DataTable
          rows={rows}
          columns={[
            {
              label: 'Tenant / unit',
              render: (l) => (
                <span>
                  <strong>{l.tenantName}</strong>
                  <small>
                    {l.propertyName} · {l.unitName}
                  </small>
                  <small>Reference {l.id.slice(0, 8)}</small>
                </span>
              ),
            },
            {
              label: 'Dates',
              render: (l) => (
                <span>
                  {l.startOn}
                  <small>to {l.endExclusive ?? 'open end'} (exclusive)</small>
                </span>
              ),
            },
            { label: 'Status', render: (l) => <Badge>{l.state}</Badge> },
            {
              label: 'Action',
              render: (l) => (
                <Button variant="ghost" disabled={busy} onClick={() => void open(l.id)}>
                  Open lease
                </Button>
              ),
            },
          ]}
        />
      </Card>
      {selected && (
        <>
          <Card
            title="Lease details"
            subtitle={
              selected.tenantName + ' · ' + selected.propertyName + ' · ' + selected.unitName
            }
            action={
              !tenantView ? (
                <div className="button-row">
                  {selected.permissions.manage && selected.storedState === 'draft' && (
                    <Button variant="secondary" disabled={busy} onClick={() => setMode('edit')}>
                      Edit draft terms
                    </Button>
                  )}
                  {selected.permissions.activate && selected.storedState === 'draft' && (
                    <Button disabled={busy} onClick={() => setMode('activate')}>
                      Activate lease
                    </Button>
                  )}
                  {selected.permissions.manage && selected.storedState === 'draft' && (
                    <Button variant="danger" disabled={busy} onClick={() => setMode('cancel')}>
                      Cancel draft
                    </Button>
                  )}
                  {selected.permissions.manage && selected.storedState === 'active' && (
                    <>
                      <Button variant="secondary" disabled={busy} onClick={() => setMode('amend')}>
                        Amend future terms
                      </Button>
                      <Button
                        disabled={busy || !selected.endExclusive}
                        onClick={() => setMode('renew')}
                      >
                        Create linked renewal
                      </Button>
                    </>
                  )}
                  {selected.permissions.moveout && selected.storedState === 'active' && (
                    <Button variant="secondary" disabled={busy} onClick={() => setMode('moveout')}>
                      Record move-out review
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            <p>
              <Badge>{selected.state}</Badge> · {selected.currency} · {selected.timezone}
            </p>
            <p>
              {selected.startOn} to {selected.endExclusive ?? 'open end'} (end exclusive)
            </p>
            <p>
              Rent:{' '}
              <strong>
                {selected.terms.rent} {selected.currency}
              </strong>{' '}
              per {human(selected.terms.billingCycle)} period. Grace: {selected.terms.graceDays}{' '}
              days.
            </p>
            <p>
              Due:{' '}
              {selected.terms.billingCycle === 'weekly'
                ? 'period start'
                : 'day ' +
                  selected.terms.dueDay +
                  ' in the period-start month, clamped to month end'}
              .
            </p>
            <p>
              Proration: {human(selected.terms.prorationRule)}. Late fee:{' '}
              {selected.terms.feeEnabled
                ? selected.terms.feeValue +
                  (selected.terms.feeType === 'percentage'
                    ? '% of unpaid rent'
                    : ' ' + selected.currency) +
                  ' once after grace'
                : 'disabled'}
              .
            </p>
            <p>
              Agreed advance periods: {selected.terms.advancePeriods}. This agreement does not
              record cash received.
            </p>
            {selected.previousLeaseId && (
              <p>
                Linked predecessor:{' '}
                <span className="record-reference">{selected.previousLeaseId}</span>
              </p>
            )}
            {!tenantView && (
              <Alert tone={selected.activationReady ? 'success' : undefined}>
                {selected.activationReady
                  ? 'Current tenant identity readiness is satisfied.'
                  : 'Verify the current tenant identity or record a landlord-authorized exception before activation.'}
              </Alert>
            )}
            {selected.storedState === 'active' && (
              <p className="muted">
                A contractual expiry or a move-out notice does not release the unit. Actual vacating
                and final financial review are required.
              </p>
            )}
          </Card>
          <Card
            title="Expected security deposit"
            subtitle="Contractual expectation, separate from rent income."
          >
            <p>
              Expected under current terms:{' '}
              <strong>
                {selected.deposit.expectedAmount} {selected.currency}
              </strong>
            </p>
            <p className="muted">
              Deposit receipts, held funds, deductions, refunds and renewal carryover are not
              connected yet. No received or outstanding balance is asserted.
            </p>
          </Card>
          <Card
            title="Rent schedule preview"
            subtitle="Calendar preview only. No invoices or cash receipts are created."
          >
            <DataTable
              search={false}
              rows={(schedule?.items ?? []).map((r) => ({ ...r, id: String(r.index) }))}
              columns={[
                {
                  label: 'Period',
                  render: (r) => (
                    <span>
                      {r.startOn}
                      <small>
                        to {r.endExclusive} (exclusive){r.partial ? ' · partial' : ''}
                      </small>
                    </span>
                  ),
                },
                {
                  label: 'Issue / due',
                  render: (r) => (
                    <span>
                      {r.issueOn}
                      <small>
                        Due {r.dueOn} · grace ends {r.graceEndOn}
                      </small>
                    </span>
                  ),
                },
                {
                  label: 'Preview rent',
                  render: (r) => (
                    <strong>
                      {r.amount} {r.currency}
                    </strong>
                  ),
                },
              ]}
            />
            {schedule?.nextIndex !== null && schedule?.nextIndex !== undefined && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  const id = selected.id,
                    n = seq.current;
                  try {
                    const next = await leasesClient.preview(accountId, id, schedule.nextIndex!);
                    if (n === seq.current && id === selectedId.current) setSchedule(next);
                  } catch (e) {
                    if (n === seq.current) setError((e as Error).message);
                  }
                }}
              >
                Next schedule periods
              </Button>
            )}
          </Card>
          {(tenantView || selected.permissions.documents) && (
            <Card
              title="Lease documents"
              subtitle="Only authorized, scanned clean documents can be attached and shared."
            >
              {!tenantView && selected.storedState !== 'cancelled' && (
                <div className="upload-row">
                  <Field label="Private lease document">
                    <Input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={busy}
                      onChange={(e) => setUpload(e.target.files?.[0] ?? null)}
                    />
                  </Field>
                  <Button
                    disabled={busy || !upload}
                    onClick={async () => {
                      const d = selected;
                      setBusy(true);
                      setError('');
                      try {
                        await foundationClient.upload(accountId, d.id, upload!);
                        await done(
                          'Upload recorded. A clean scan is required before attachment.',
                          d.id,
                        );
                      } catch (e) {
                        setError((e as Error).message);
                        try {
                          const current = await leasesClient.files(accountId, d.id);
                          if (selectedId.current === d.id) setFiles(current);
                        } catch {}
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Upload lease document
                  </Button>
                </div>
              )}
              <DataTable
                rows={files}
                columns={[
                  { label: 'Document', render: (f) => f.filename },
                  {
                    label: 'Scan / shared status',
                    render: (f) => (
                      <span>
                        <Badge>{f.scanState}</Badge>
                        <small>{f.attachmentId ? 'Attached to lease' : 'Not attached'}</small>
                      </span>
                    ),
                  },
                  {
                    label: 'Action',
                    render: (f) => (
                      <div className="button-row">
                        {f.scanState === 'clean' && (
                          <Button
                            variant="ghost"
                            onClick={async () => {
                              try {
                                await foundationClient.download(accountId, f);
                              } catch (e) {
                                setError((e as Error).message);
                              }
                            }}
                          >
                            Download lease document
                          </Button>
                        )}
                        {!tenantView && f.scanState === 'quarantine' && (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setError('');
                              try {
                                await foundationClient.request(
                                  '/accounts/' + accountId + '/files/' + f.id + '/complete',
                                  {
                                    method: 'POST',
                                    headers: {
                                      'Idempotency-Key': crypto.randomUUID(),
                                      'If-Match': String(f.version),
                                    },
                                    body: '{}',
                                  },
                                );
                                await done('Document scan completed.');
                              } catch (e) {
                                setError((e as Error).message);
                                try {
                                  setFiles(await leasesClient.files(accountId, selected.id));
                                } catch {}
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Retry document scan
                          </Button>
                        )}
                        {!tenantView && !f.attachmentId && f.scanState === 'clean' && (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={async () => {
                              try {
                                await leasesClient.attach(accountId, selected, f.id);
                                await done('Clean document attached to the lease.');
                              } catch (e) {
                                setError((e as Error).message);
                              }
                            }}
                          >
                            Attach clean document
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          )}
          <Card
            title="Lease terms history"
            subtitle="Each saved revision is retained; renewals have their own linked lease."
          >
            <DataTable
              rows={selected.termsVersions}
              columns={[
                {
                  label: 'Revision / effective date',
                  render: (t) => (
                    <span>
                      {t.versionNumber} · {human(t.sourceKind ?? '')}
                      <small>{t.effectiveFrom}</small>
                    </span>
                  ),
                },
                {
                  label: 'Rent / deposit',
                  render: (t) => (
                    <span>
                      {t.rent} {selected.currency}
                      <small>Deposit {t.deposit}</small>
                    </span>
                  ),
                },
                {
                  label: 'Cycle / rule',
                  render: (t) => (
                    <span>
                      {human(t.billingCycle)}
                      <small>{human(t.prorationRule)}</small>
                    </span>
                  ),
                },
              ]}
            />
            <DataTable
              rows={selected.events}
              columns={[
                { label: 'Event', render: (e) => human(e.type) },
                { label: 'Recorded', render: (e) => new Date(e.occurredAt).toLocaleString() },
                ...(!tenantView
                  ? [
                      {
                        label: 'Reason',
                        render: (e: LeaseDetail['events'][number]) => e.reason ?? 'Recorded',
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
          {!tenantView && moveout && (
            <Card
              title="Move-out review"
              subtitle="Operational evidence is retained. Final financial review is still required."
            >
              <p>
                Notice: {moveout.noticeOn} · Intended vacating: {moveout.intendedVacatingOn} ·
                Actual: {moveout.actualVacatingOn ?? 'not recorded'}
              </p>
              <p>
                Inspection: {moveout.inspectionState} · Keys returned:{' '}
                {moveout.keysReturned ? 'yes' : 'no'}
              </p>
              <DataTable
                search={false}
                rows={moveout.checks.map((c) => ({ ...c, id: c.code }))}
                columns={[
                  { label: 'Review', render: (c) => human(c.code) },
                  { label: 'Status', render: (c) => <Badge>{c.state}</Badge> },
                  { label: 'Details', render: (c) => c.notes },
                ]}
              />
              <Alert>
                Financial completion is unavailable until final charges, credit, advance, deposit,
                authorization and remaining debt can be reviewed. The unit remains protected from
                false vacancy.
              </Alert>
            </Card>
          )}
        </>
      )}
      {['create', 'edit', 'amend', 'renew'].includes(mode ?? '') && (
        <LeaseForm
          mode={mode!}
          options={options}
          lease={selected}
          onCancel={() => setMode(null)}
          onSave={async (input, effective) => {
            if (mode === 'create') {
              const r = await leasesClient.create(accountId, input as LeaseInput);
              await done('Lease draft created.', r.id);
            } else if (mode === 'edit' && selected) {
              await leasesClient.edit(accountId, selected, input);
              await done('Draft terms saved with history.');
            } else if (mode === 'amend' && selected) {
              await leasesClient.amend(accountId, selected, input.terms, effective!, input.reason);
              await done('Prospective terms amendment recorded.');
            } else if (mode === 'renew' && selected) {
              const r = await leasesClient.renew(accountId, selected, input);
              await done('Linked renewal draft created.', r.id);
            }
          }}
        />
      )}
      {selected && ['activate', 'cancel'].includes(mode ?? '') && (
        <Drawer
          title={mode === 'activate' ? 'Review lease activation' : 'Cancel lease draft'}
          description="Review the selected lease and confirm with a reason."
          onClose={() => setMode(null)}
        >
          <Form
            submit={mode === 'activate' ? 'Confirm lease activation' : 'Confirm draft cancellation'}
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              if (mode === 'activate') {
                const reservation = selected.conversionReservations?.find(
                  (r) => r.id === String(f.get('reservation')),
                );
                await leasesClient.activate(
                  accountId,
                  selected,
                  String(f.get('reason')),
                  reservation,
                );
              } else await leasesClient.cancel(accountId, selected, String(f.get('reason')));
              await done(
                mode === 'activate'
                  ? 'Lease activated. Occupancy commitment recorded.'
                  : 'Lease draft cancelled.',
              );
            }}
          >
            <p>
              {selected.tenantName} · {selected.propertyName} · {selected.unitName}
            </p>
            <p>
              {selected.startOn} to {selected.endExclusive ?? 'open end'} (exclusive)
            </p>
            {mode === 'activate' && (
              <>
                <Alert>
                  Identity, account, currency, current property/unit eligibility and
                  occupied/reserved intervals are checked when this action executes.
                </Alert>
                <Field label="Reservation to convert">
                  <Select name="reservation" defaultValue="">
                    <option value="">Do not convert a reservation</option>
                    {selected.conversionReservations?.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.startOn} to {r.endExclusive} · {r.id}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <Reason />
            <Confirmation />
          </Form>
        </Drawer>
      )}
      {mode === 'moveout' && selected && (
        <Drawer
          title="Record move-out review"
          description="Record operational evidence. Saving does not close the lease or make the unit vacant."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Save move-out review"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await leasesClient.saveMoveout(accountId, selected, {
                noticeOn: String(f.get('notice')),
                intendedVacatingOn: String(f.get('intended')),
                actualVacatingOn: String(f.get('actual')) || null,
                inspectionState: String(f.get('inspection')),
                keysReturned: f.get('keys') === 'on',
                notes: String(f.get('notes')),
                confirmed: true,
              });
              await done('Move-out review saved. Financial completion remains pending.');
            }}
          >
            <Field label="Notice date">
              <Input
                name="notice"
                type="date"
                required
                defaultValue={moveout?.noticeOn ?? selected.today}
                min={selected.startOn}
                max={selected.today}
              />
            </Field>
            <Field label="Intended vacating date">
              <Input
                name="intended"
                type="date"
                required
                defaultValue={moveout?.intendedVacatingOn}
              />
            </Field>
            <Field label="Actual vacating date">
              <Input
                name="actual"
                type="date"
                defaultValue={moveout?.actualVacatingOn ?? ''}
                min={selected.startOn}
                max={selected.today}
              />
            </Field>
            <Field label="Inspection / repairs readiness">
              <Select name="inspection" defaultValue={moveout?.inspectionState ?? 'required'}>
                <option value="required">Inspection or repairs required</option>
                <option value="ready">Reviewed and ready</option>
              </Select>
            </Field>
            <label className="confirm">
              <input type="checkbox" name="keys" defaultChecked={moveout?.keysReturned} />
              Keys returned
            </label>
            <Field label="Operational notes">
              <Input name="notes" maxLength={1000} defaultValue={moveout?.notes} />
            </Field>
            <Confirmation />
          </Form>
        </Drawer>
      )}
    </section>
  );
}
function LeaseForm({
  mode,
  options,
  lease,
  onCancel,
  onSave,
}: {
  mode: string;
  options: LeaseOptions;
  lease: LeaseDetail | null;
  onCancel: () => void;
  onSave: (
    input: Omit<LeaseInput, 'tenantId' | 'unitId'> & { tenantId?: string; unitId?: string },
    effective?: string,
  ) => Promise<void>;
}) {
  const initial = mode === 'create' ? undefined : lease?.termsVersions.at(-1),
    [unit, setUnit] = useState(''),
    selectedUnit = options.units.find((u) => u.id === unit);
  return (
    <Drawer
      wide
      title={
        mode === 'create'
          ? 'Create lease draft'
          : mode === 'edit'
            ? 'Edit lease draft'
            : mode === 'amend'
              ? 'Amend future lease terms'
              : 'Create linked lease renewal'
      }
      description="One tenant and one unit. Dates use the property calendar; end dates are exclusive. Saved versions remain in history."
      onClose={onCancel}
    >
      <Form
        submit={
          mode === 'amend'
            ? 'Save future amendment'
            : mode === 'renew'
              ? 'Save renewal draft'
              : 'Save lease draft'
        }
        onCancel={onCancel}
        onSubmit={async (f) => {
          const term = readTerms(f),
            start = String(f.get('start')),
            end = String(f.get('end')) || null;
          const input = {
            startOn: mode === 'amend' ? lease!.startOn : start,
            endExclusive: mode === 'amend' ? lease!.endExclusive : end,
            terms: term,
            reason: String(f.get('reason')),
            ...(mode === 'create' ? { unitId: unit, tenantId: String(f.get('tenant')) } : {}),
          };
          await onSave(input, mode === 'amend' ? String(f.get('effective')) : undefined);
        }}
      >
        {mode === 'create' && (
          <>
            <Field label="Lease tenant">
              <Select name="tenant" required defaultValue="">
                <option value="">Choose an authorized tenant</option>
                {options.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lease unit">
              <Select name="unit" required value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">Choose an authorized unit</option>
                {options.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.propertyName} · {u.name} · {u.currency}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedUnit && (
              <p>
                Currency: {selectedUnit.currency} · Calendar: {selectedUnit.timezone} · Unit
                defaults: rent {selectedUnit.baseRent}, deposit {selectedUnit.defaultDeposit}
              </p>
            )}
          </>
        )}
        {mode === 'amend' ? (
          <>
            <Field
              label="Amendment effective date"
              hint="Choose a future billing boundary from the original anchor. The billing cycle stays unchanged."
            >
              <Input name="effective" type="date" required min={lease?.today} />
            </Field>
            <Alert>
              Old terms remain unchanged. This amendment applies to future canonical periods.
            </Alert>
          </>
        ) : (
          <>
            <Field label="Lease start date">
              <Input
                name="start"
                type="date"
                required
                defaultValue={mode === 'renew' ? (lease?.endExclusive ?? '') : lease?.startOn}
                readOnly={mode === 'renew'}
              />
            </Field>
            <Field
              label="Lease end date (exclusive)"
              hint="Leave empty for an open-ended lease. A renewal starts on the predecessor's exclusive end."
            >
              <Input
                name="end"
                type="date"
                defaultValue={mode === 'renew' ? '' : (lease?.endExclusive ?? '')}
              />
            </Field>
          </>
        )}
        <TermsFields key={mode} initial={initial} stableCycle={mode === 'amend'} />
        <Reason />
        <Confirmation />
      </Form>
    </Drawer>
  );
}
function TermsFields({ initial, stableCycle }: { initial?: LeaseTerms; stableCycle: boolean }) {
  const [cycle, setCycle] = useState(initial?.billingCycle ?? ''),
    [fee, setFee] = useState(
      initial ? (initial.feeEnabled ? (initial.feeType ?? '') : 'none') : '',
    );
  return (
    <>
      <Field label="Billing cycle">
        <Select
          name="cycle"
          required
          value={cycle}
          onChange={(e) => setCycle(e.target.value)}
          disabled={stableCycle}
        >
          <option value="">Choose a billing cycle</option>
          {['weekly', 'monthly', 'quarterly', 'semi_annual', 'annual'].map((c) => (
            <option value={c} key={c}>
              {human(c)}
            </option>
          ))}
        </Select>
      </Field>
      {stableCycle && <input type="hidden" name="cycle" value={cycle} />}
      <Field label="Rent per billing period">
        <Input name="rent" inputMode="decimal" required defaultValue={initial?.rent} />
      </Field>
      <Field label="Agreed security deposit">
        <Input name="deposit" inputMode="decimal" required defaultValue={initial?.deposit} />
      </Field>
      {cycle === 'weekly' ? (
        <p>Weekly rent is due at period start (offset zero).</p>
      ) : (
        <Field label="Due day in period-start month">
          <Input
            name="due"
            type="number"
            required
            min={1}
            max={31}
            defaultValue={initial?.dueDay ?? undefined}
          />
        </Field>
      )}
      <Field label="Grace days">
        <Input
          name="grace"
          type="number"
          required
          min={0}
          max={365}
          defaultValue={initial?.graceDays}
        />
      </Field>
      <Field label="One-time late fee rule">
        <Select name="fee" required value={fee} onChange={(e) => setFee(e.target.value)}>
          <option value="">Choose a rule</option>
          <option value="none">No late fee</option>
          <option value="fixed">Fixed amount once after grace</option>
          <option value="percentage">Percentage of unpaid rent once after grace</option>
        </Select>
      </Field>
      {fee && fee !== 'none' && (
        <Field label={fee === 'percentage' ? 'Late fee percentage' : 'Late fee fixed amount'}>
          <Input name="feeValue" inputMode="decimal" required defaultValue={initial?.feeValue} />
        </Field>
      )}
      <Field
        label="Proration rule"
        hint="Choose explicitly. Actual-days applies only when selected."
      >
        <Select name="proration" required defaultValue={initial?.prorationRule ?? ''}>
          <option value="">Choose a proration rule</option>
          <option value="none">No proration</option>
          <option value="actual_days">Actual days</option>
        </Select>
      </Field>
      <Field
        label="Agreed advance periods"
        hint="Contract metadata only; this is not a cash receipt."
      >
        <Input
          name="advance"
          type="number"
          required
          min={0}
          max={120}
          defaultValue={initial?.advancePeriods ?? 0}
        />
      </Field>
    </>
  );
}
function readTerms(f: FormData): LeaseTerms {
  const cycle = String(f.get('cycle')),
    fee = String(f.get('fee'));
  return {
    billingCycle: cycle,
    rent: String(f.get('rent')),
    deposit: String(f.get('deposit')),
    dueDay: cycle === 'weekly' ? null : Number(f.get('due')),
    dueOffset: cycle === 'weekly' ? 0 : null,
    graceDays: Number(f.get('grace')),
    feeEnabled: fee !== 'none',
    feeType: fee === 'none' ? null : fee,
    feeValue: fee === 'none' ? '0' : String(f.get('feeValue')),
    prorationRule: String(f.get('proration')),
    advancePeriods: Number(f.get('advance')),
  };
}
function Reason() {
  return (
    <Field label="Reason for lease change">
      <Input name="reason" required minLength={3} maxLength={500} />
    </Field>
  );
}
function Confirmation() {
  return (
    <label className="confirm">
      <input type="checkbox" required />I confirm these lease details.
    </label>
  );
}
