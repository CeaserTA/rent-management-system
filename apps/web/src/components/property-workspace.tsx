'use client';
import { useEffect, useRef, useState } from 'react';
import {
  propertiesClient,
  type Property,
  type PropertyInput,
  type Unit,
  type UnitInput,
  type Arrangement,
  type Draft,
  type Options,
  type Reservation,
} from '@/lib/properties-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Form, Input, Select, SideAlert } from './ui';
type Mode =
  | 'property'
  | 'unit'
  | 'ownership'
  | 'activation'
  | 'archive-property'
  | 'delete-property'
  | 'archive-unit'
  | 'delete-unit'
  | 'reserve'
  | 'cancel'
  | null;
function today(timezone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return p.year + '-' + p.month + '-' + p.day;
}
export function PropertyWorkspace({
  accountId,
  currency,
  timezone,
  onChanged,
  refreshVersion = 0,
  initialPropertyId = '',
}: {
  accountId: string;
  currency: string;
  timezone: string;
  onChanged: () => void;
  refreshVersion?: number;
  initialPropertyId?: string;
}) {
  const [rows, setRows] = useState<Property[]>([]),
    [selectedId, setSelectedId] = useState(initialPropertyId),
    [units, setUnits] = useState<Unit[]>([]),
    [arrangements, setArrangements] = useState<Arrangement[]>([]),
    [options, setOptions] = useState<Options>({ landlordPartyId: null, parties: [] }),
    [reservations, setReservations] = useState<Reservation[]>([]);
  const [cap, setCap] = useState<{
      readProperties: boolean;
      createProperty: boolean;
      currencies: { code: string; minorUnits: number }[];
      ownershipParties: { id: string; legalName: string }[];
    } | null>(null),
    [mode, setMode] = useState<Mode>(null),
    [editingProperty, setEditingProperty] = useState<Property | null>(null),
    [editingUnit, setEditingUnit] = useState<Unit | null>(null),
    [editingArrangement, setEditingArrangement] = useState<Arrangement | null>(null),
    [reservationUnit, setReservationUnit] = useState<Unit | null>(null),
    [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState({
      location: '',
      ownerId: '',
      occupancy: '',
      asOf: '',
      includeArchived: 'false',
    }),
    [applied, setApplied] = useState<Record<string, string>>({});
  const sequence = useRef(0),
    detailSequence = useRef(0),
    reservationSequence = useRef(0);
  const selected = rows.find((p) => p.id === selectedId);
  async function loadRows(filters: Record<string, string> = applied, preferred = selectedId) {
    const seq = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const permissions = await propertiesClient.capabilities(accountId);
      if (seq !== sequence.current) return;
      setCap(permissions);
      const list = permissions.readProperties
        ? await propertiesClient.list(accountId, filters)
        : [];
      if (seq !== sequence.current) return;
      setRows(list);
      const chosen = list.find((p) => p.id === preferred) ?? list[0];
      setSelectedId(chosen?.id ?? '');
      if (chosen) await loadDetails(chosen, filters.asOf);
      else {
        setUnits([]);
        setArrangements([]);
        setReservations([]);
      }
    } catch (e) {
      if (seq === sequence.current) setError((e as Error).message);
    } finally {
      if (seq === sequence.current) setBusy(false);
    }
  }
  async function loadDetails(p: Property, asOf = applied.asOf) {
    const seq = ++detailSequence.current;
    reservationSequence.current++;
    setError('');
    setUnits([]);
    setArrangements([]);
    setReservations([]);
    setReservationUnit(null);
    try {
      const [u, a, o] = await Promise.all([
        propertiesClient.units(accountId, p.id, asOf),
        propertiesClient.ownership(accountId, p.id),
        p.manageOwnership
          ? propertiesClient.options(accountId, p.id)
          : Promise.resolve({ landlordPartyId: null, parties: [] }),
      ]);
      if (seq !== detailSequence.current) return;
      setUnits(u);
      setArrangements(a);
      setOptions(o);
      setReservations([]);
      setReservationUnit(null);
    } catch (e) {
      if (seq === detailSequence.current) setError((e as Error).message);
    }
  }
  useEffect(() => {
    void loadRows();
    return () => {
      sequence.current++;
      detailSequence.current++;
    };
  }, [accountId, refreshVersion]);
  async function done(text: string, preferred = selectedId) {
    setMode(null);
    setMessage(text);
    await loadRows(applied, preferred);
    onChanged();
  }
  function choose(p: Property) {
    setSelectedId(p.id);
    setUnits([]);
    setArrangements([]);
    setReservations([]);
    setReservationUnit(null);
    void loadDetails(p);
  }
  async function holds(u: Unit) {
    if (!selected) return;
    setReservationUnit(u);
    const current = ++reservationSequence.current;
    setError('');
    try {
      const result = await propertiesClient.reservations(accountId, selected.id, u.id);
      if (current === reservationSequence.current) setReservations(result);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const totals = rows.reduce(
    (t, p) => ({
      units: t.units + p.units,
      vacant: t.vacant + p.vacant,
      reserved: t.reserved + p.reserved,
      occupied: t.occupied + p.occupied,
    }),
    { units: 0, vacant: 0, reserved: 0, occupied: 0 },
  );
  return (
    <section className="property-workspace" aria-label="Property portfolio">
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      <Card
        title="Properties & units"
        subtitle="Manage your own rental portfolio and effective ownership."
        action={
          <div className="inline-actions">
            <Button variant="secondary" disabled={busy} onClick={() => void loadRows()}>
              Refresh properties
            </Button>
            {cap?.createProperty && (
              <Button
                onClick={() => {
                  setEditingProperty(null);
                  setMode('property');
                }}
              >
                Add property
              </Button>
            )}
          </div>
        }
      >
        {busy && <p className="muted">Loading property records…</p>}
        {cap && !cap.readProperties ? (
          <p className="muted">Property access has not been granted to this membership.</p>
        ) : (
          <>
            <form
              className="property-filters"
              onSubmit={(e) => {
                e.preventDefault();
                setApplied(filter);
                void loadRows(filter);
              }}
            >
              <Field label="Property location">
                <Input
                  value={filter.location}
                  onChange={(e) => setFilter({ ...filter, location: e.target.value })}
                />
              </Field>
              <Field label="Ownership party">
                <Select
                  value={filter.ownerId}
                  onChange={(e) => setFilter({ ...filter, ownerId: e.target.value })}
                >
                  <option value="">Any ownership party</option>
                  {(cap?.ownershipParties ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.legalName}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Occupancy filter">
                <Select
                  value={filter.occupancy}
                  onChange={(e) => setFilter({ ...filter, occupancy: e.target.value })}
                >
                  <option value="">Any occupancy</option>
                  <option value="vacant">Vacant</option>
                  <option value="reserved">Reserved</option>
                  <option value="occupied">Occupied</option>
                </Select>
              </Field>
              <Field label="Portfolio date">
                <Input
                  type="date"
                  value={filter.asOf}
                  onChange={(e) => setFilter({ ...filter, asOf: e.target.value })}
                />
              </Field>
              <label className="confirm">
                <input
                  type="checkbox"
                  checked={filter.includeArchived === 'true'}
                  onChange={(e) =>
                    setFilter({ ...filter, includeArchived: String(e.target.checked) })
                  }
                />
                Include archived properties
              </label>
              <Button type="submit" variant="secondary" disabled={busy}>
                Apply property filters
              </Button>
            </form>
            <div className="property-summary" aria-label="Portfolio occupancy">
              <span>
                <strong>{rows.length}</strong> properties
              </span>
              <span>
                <strong>{totals.units}</strong> active units
              </span>
              <span>
                <strong>{totals.vacant}</strong> vacant
              </span>
              <span>
                <strong>{totals.reserved}</strong> reserved
              </span>
              <span>
                <strong>{totals.occupied}</strong> occupied
              </span>
            </div>
            <p className="muted">
              Counts follow the selected date and filters. Expired contracts retain physical
              occupancy until controlled completion; a linked renewal preserves continuity.
            </p>
            <DataTable
              rows={rows}
              empty="No authorized properties match these filters"
              columns={[
                {
                  label: 'Property',
                  render: (p) => (
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {p.addressLine1}, {p.city}
                      </small>
                    </span>
                  ),
                },
                { label: 'Currency', render: (p) => p.currency },
                {
                  label: 'Status',
                  render: (p) => (
                    <Badge tone={p.state === 'active' ? 'green' : 'amber'}>{p.state}</Badge>
                  ),
                },
                {
                  label: 'Ownership',
                  render: (p) =>
                    p.ownershipReady ? 'Effective arrangement' : 'No arrangement for this date',
                },
                { label: 'Units', render: (p) => p.units },
                {
                  label: 'Action',
                  render: (p) => (
                    <Button variant="ghost" onClick={() => choose(p)}>
                      Open property
                    </Button>
                  ),
                },
              ]}
            />
          </>
        )}
      </Card>
      {selected && (
        <>
          <Card
            title={selected.name}
            subtitle={selected.currency + ' · ' + selected.timezone}
            action={
              <div className="inline-actions">
                {selected.manage && selected.state !== 'archived' && (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditingProperty(selected);
                        setMode('property');
                      }}
                    >
                      Edit property
                    </Button>
                    {selected.state === 'draft' && (
                      <Button
                        onClick={() =>
                          void propertiesClient
                            .activate(accountId, selected)
                            .then(() => done('Property activated.'))
                            .catch((e) => setError(e.message))
                        }
                      >
                        Activate property
                      </Button>
                    )}
                    <Button variant="danger" onClick={() => setMode('archive-property')}>
                      Archive property
                    </Button>
                    <Button variant="danger" onClick={() => setMode('delete-property')}>
                      Delete property
                    </Button>
                  </>
                )}
              </div>
            }
          >
            <Field label="Selected property">
              <Select
                value={selectedId}
                onChange={(e) => {
                  const p = rows.find((p) => p.id === e.target.value);
                  if (p) choose(p);
                }}
              >
                {rows.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="muted">
              Ownership intervals use local dates in {selected.timezone}. An end date is exclusive.
            </p>
          </Card>
          <Card
            title="Property ownership"
            subtitle="Percentages do not grant login or staff permissions."
            action={
              selected.manageOwnership && selected.state !== 'archived' ? (
                <Button
                  disabled={!options.landlordPartyId}
                  onClick={() => {
                    setEditingArrangement(null);
                    setMode('ownership');
                  }}
                >
                  Draft ownership arrangement
                </Button>
              ) : undefined
            }
          >
            <DataTable
              rows={arrangements}
              columns={[
                {
                  label: 'Effective dates',
                  render: (a) => (
                    <span>
                      {a.effectiveFrom}
                      <small>to {a.effectiveTo ?? 'open ended'} (exclusive)</small>
                    </span>
                  ),
                },
                { label: 'State', render: (a) => <Badge>{a.state}</Badge> },
                {
                  label: 'Ownership shares',
                  render: (a) => (
                    <span>
                      {a.shares.map((s) => (
                        <small key={s.partyId}>
                          {s.legalName}: {s.percentage}%
                        </small>
                      ))}
                    </span>
                  ),
                },
                {
                  label: 'Actions',
                  render: (a) =>
                    selected.manageOwnership &&
                    selected.state !== 'archived' &&
                    a.state === 'draft' ? (
                      <div className="inline-actions">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditingArrangement(a);
                            setMode('ownership');
                          }}
                        >
                          Edit ownership draft
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setEditingArrangement(a);
                            setMode('activation');
                          }}
                        >
                          Activate ownership
                        </Button>
                      </div>
                    ) : (
                      <span className="muted">Preserved history</span>
                    ),
                },
              ]}
            />
          </Card>
          <Card
            title="Rental units"
            subtitle="Vacancy is derived from commitments; it cannot be entered directly."
            action={
              selected.manage && selected.state !== 'archived' ? (
                <Button
                  onClick={() => {
                    setEditingUnit(null);
                    setMode('unit');
                  }}
                >
                  Add unit
                </Button>
              ) : undefined
            }
          >
            <DataTable
              rows={units}
              columns={[
                {
                  label: 'Unit',
                  render: (u) => (
                    <span>
                      <strong>{u.name}</strong>
                      <small>
                        {u.floorWing} · {u.bedrooms ?? '—'} beds · {u.bathrooms ?? '—'} baths
                      </small>
                    </span>
                  ),
                },
                {
                  label: 'Rent / deposit',
                  render: (u) => (
                    <span>
                      {u.currency} {u.baseRent}
                      <small>Deposit {u.defaultDeposit}</small>
                    </span>
                  ),
                },
                {
                  label: 'Availability',
                  render: (u) => <Badge>{u.state === 'archived' ? 'archived' : u.occupancy}</Badge>,
                },
                {
                  label: 'Actions',
                  render: (u) =>
                    selected.manage && selected.state !== 'archived' && u.state === 'active' ? (
                      <div className="inline-actions">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditingUnit(u);
                            setMode('unit');
                          }}
                        >
                          Edit unit
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditingUnit(u);
                            setMode('archive-unit');
                          }}
                        >
                          Archive unit
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => {
                            setEditingUnit(u);
                            setMode('delete-unit');
                          }}
                        >
                          Delete
                        </Button>
                        <Button variant="secondary" onClick={() => void holds(u)}>
                          View reservations
                        </Button>
                        {selected.state === 'active' && (
                          <Button
                            onClick={() => {
                              setEditingUnit(u);
                              setMode('reserve');
                            }}
                          >
                            Reserve unit
                          </Button>
                        )}
                      </div>
                    ) : null,
                },
              ]}
            />
          </Card>
          {reservationUnit && (
            <Card
              title={'Reservations · ' + reservationUnit.name}
              subtitle="Reservations have explicit expiry. No tenant or lease is created by a hold."
            >
              <DataTable
                rows={reservations}
                columns={[
                  {
                    label: 'Dates',
                    render: (r) => (
                      <span>
                        {r.startOn}
                        <small>to {r.endExclusive} (exclusive)</small>
                      </span>
                    ),
                  },
                  { label: 'Expires', render: (r) => new Date(r.expiresAt).toLocaleString() },
                  { label: 'State', render: (r) => <Badge>{r.state}</Badge> },
                  { label: 'Reason', render: (r) => r.reason },
                  {
                    label: 'Action',
                    render: (r) =>
                      r.state === 'active' ? (
                        <Button
                          variant="danger"
                          onClick={() => {
                            setEditingReservation(r);
                            setEditingUnit(reservationUnit);
                            setMode('cancel');
                          }}
                        >
                          Cancel reservation
                        </Button>
                      ) : (
                        <span className="muted">Recorded</span>
                      ),
                  },
                ]}
              />
            </Card>
          )}
        </>
      )}
      {mode === 'property' && (
        <PropertyForm
          property={editingProperty}
          currency={currency}
          currencies={cap?.currencies ?? []}
          timezone={timezone}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            const p = editingProperty
              ? await propertiesClient.edit(accountId, editingProperty, input)
              : await propertiesClient.create(accountId, input);
            await done('Property saved. Configure valid ownership before activation.', p.id);
          }}
        />
      )}
      {mode === 'unit' && selected && (
        <UnitForm
          unit={editingUnit}
          currency={selected.currency}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            await propertiesClient.unit(accountId, selected.id, editingUnit, input);
            await done('Unit defaults saved.');
          }}
        />
      )}
      {mode === 'ownership' && selected && (
        <OwnershipForm
          arrangement={editingArrangement}
          options={options}
          timezone={selected.timezone}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            await propertiesClient.draft(accountId, selected.id, editingArrangement, input);
            await done('Ownership draft saved. Review and activate it separately.');
          }}
        />
      )}
      {mode === 'activation' && selected && editingArrangement && (
        <ActivationForm
          arrangement={editingArrangement}
          arrangements={arrangements}
          onCancel={() => setMode(null)}
          onSave={async (previous) => {
            await propertiesClient.activateOwnership(
              accountId,
              selected.id,
              editingArrangement,
              previous,
            );
            await done('Ownership activated. Prior committed shares remain preserved.');
          }}
        />
      )}
      {mode === 'archive-property' && selected && (
        <ReasonForm
          title="Archive property"
          description={'Archive ' + selected.name + ' while preserving its history.'}
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.archive(accountId, selected, reason);
            await done('Property archived. Use the archive filter to view its history.');
          }}
        />
      )}
      {mode === 'delete-property' && selected && (
        <ReasonForm
          title="Delete property"
          description={
            'Permanently delete ' +
            selected.name +
            '. Properties with units, leases, financial records, or files cannot be deleted and should be archived instead.'
          }
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.deleteProperty(accountId, selected, reason);
            setSelectedId('');
            await done('Property deleted.');
          }}
        />
      )}
      {mode === 'archive-unit' && selected && editingUnit && (
        <ReasonForm
          title="Archive unit"
          description={'Archive ' + editingUnit.name + ' while preserving its history.'}
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.archiveUnit(accountId, selected.id, editingUnit, reason);
            await done('Unit archived.');
          }}
        />
      )}
      {mode === 'delete-unit' && selected && editingUnit && (
        <ReasonForm
          title="Delete unit"
          description={
            'Permanently delete ' +
            editingUnit.name +
            '. Units with leases, reservations, or expenses cannot be deleted and should be archived instead.'
          }
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.deleteUnit(accountId, selected.id, editingUnit, reason);
            await done('Unit deleted.');
          }}
        />
      )}
      {mode === 'cancel' && selected && editingUnit && editingReservation && (
        <ReasonForm
          title="Cancel reservation"
          description="Release this hold and retain its original dates and reason."
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.cancel(
              accountId,
              selected.id,
              editingUnit.id,
              editingReservation,
              reason,
            );
            await done('Reservation cancelled.');
          }}
        />
      )}
      {mode === 'reserve' && selected && editingUnit && (
        <Drawer
          title="Reserve unit"
          description={'Hold ' + editingUnit.name + ' using dates in ' + selected.timezone + '.'}
          onClose={() => setMode(null)}
        >
          <Form
            submit="Create reservation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await propertiesClient.reserve(accountId, selected.id, editingUnit.id, {
                startOn: String(f.get('start')),
                endExclusive: String(f.get('end')),
                expiresAt: new Date(String(f.get('expiry'))).toISOString(),
                reason: String(f.get('reason')),
              });
              await done('Reservation created.');
            }}
          >
            <Field label="Reservation starts">
              <Input name="start" type="date" required defaultValue={today(selected.timezone)} />
            </Field>
            <Field label="Reservation ends (exclusive)">
              <Input name="end" type="date" required />
            </Field>
            <Field label="Hold expires (your device time)">
              <Input name="expiry" type="datetime-local" required />
            </Field>
            <Field label="Reservation reason">
              <Input name="reason" required minLength={3} maxLength={500} />
            </Field>
          </Form>
        </Drawer>
      )}
    </section>
  );
}
function PropertyForm({
  property,
  currency,
  currencies,
  timezone,
  onCancel,
  onSave,
}: {
  property: Property | null;
  currency: string;
  currencies: { code: string; minorUnits: number }[];
  timezone: string;
  onCancel: () => void;
  onSave: (input: PropertyInput) => Promise<void>;
}) {
  return (
    <Drawer
      title={property ? 'Edit property' : 'Add property'}
      description="Save this property in the selected landlord account."
      onClose={onCancel}
    >
      <Form
        submit="Save property"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            name: String(f.get('name')),
            propertyType: String(f.get('type')),
            addressLine1: String(f.get('address')),
            city: String(f.get('city')),
            district: String(f.get('district')),
            countryCode: String(f.get('country')).toUpperCase(),
            currency: String(f.get('currency')),
            timezone: String(f.get('timezone')),
          })
        }
      >
        <Field label="Property name">
          <Input name="name" required maxLength={200} defaultValue={property?.name} />
        </Field>
        <Field label="Property type">
          <Select name="type" defaultValue={property?.propertyType ?? 'apartment_building'}>
            <option value="apartment_building">Apartment building</option>
            <option value="single_family">Single-family</option>
            <option value="commercial">Commercial</option>
            <option value="compound">Compound</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Street address">
          <Input name="address" required maxLength={255} defaultValue={property?.addressLine1} />
        </Field>
        <Field label="City">
          <Input name="city" required maxLength={120} defaultValue={property?.city} />
        </Field>
        <Field label="District">
          <Input name="district" maxLength={120} defaultValue={property?.district} />
        </Field>
        <Field label="Country code">
          <Input
            name="country"
            required
            pattern="[A-Za-z]{2}"
            maxLength={2}
            defaultValue={property?.countryCode}
          />
        </Field>
        <Field label="Property currency">
          <Select name="currency" defaultValue={property?.currency ?? currency}>
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Property timezone">
          <Input name="timezone" required defaultValue={property?.timezone ?? timezone} />
        </Field>
        {property && (
          <Alert>
            Currency and timezone cannot reinterpret existing units or committed ownership history.
          </Alert>
        )}
      </Form>
    </Drawer>
  );
}
function UnitForm({
  unit,
  currency,
  onCancel,
  onSave,
}: {
  unit: Unit | null;
  currency: string;
  onCancel: () => void;
  onSave: (input: UnitInput) => Promise<void>;
}) {
  return (
    <Drawer
      title={unit ? 'Edit unit' : 'Add unit'}
      description={'Save defaults in the property currency, ' + currency + '.'}
      onClose={onCancel}
    >
      <Form
        submit="Save unit"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            name: String(f.get('name')),
            floorWing: String(f.get('floor')),
            bedrooms: f.get('bedrooms') === '' ? null : Number(f.get('bedrooms')),
            bathrooms: f.get('bathrooms') === '' ? null : String(f.get('bathrooms')),
            baseRent: String(f.get('rent')),
            defaultDeposit: String(f.get('deposit')),
          })
        }
      >
        <Field label="Unit name">
          <Input name="name" required maxLength={100} defaultValue={unit?.name} />
        </Field>
        <Field label="Floor or wing">
          <Input name="floor" maxLength={100} defaultValue={unit?.floorWing} />
        </Field>
        <Field label="Bedrooms">
          <Input
            name="bedrooms"
            type="number"
            min={0}
            step={1}
            defaultValue={unit?.bedrooms ?? ''}
          />
        </Field>
        <Field label="Bathrooms">
          <Input
            name="bathrooms"
            type="number"
            min={0}
            max={999.9}
            step="0.1"
            defaultValue={unit?.bathrooms ?? ''}
          />
        </Field>
        <Field label="Base rent">
          <Input name="rent" required inputMode="decimal" defaultValue={unit?.baseRent ?? '0'} />
        </Field>
        <Field label="Default security deposit">
          <Input
            name="deposit"
            required
            inputMode="decimal"
            defaultValue={unit?.defaultDeposit ?? '0'}
          />
        </Field>
      </Form>
    </Drawer>
  );
}
function OwnershipForm({
  arrangement,
  options,
  timezone,
  onCancel,
  onSave,
}: {
  arrangement: Arrangement | null;
  options: Options;
  timezone: string;
  onCancel: () => void;
  onSave: (input: Draft) => Promise<void>;
}) {
  const [shares, setShares] = useState(
    arrangement?.shares ?? [{ partyId: options.landlordPartyId ?? '', percentage: '100' }],
  );
  const total = shares.reduce(
    (n, s) =>
      /^\d{1,3}(\.\d{1,6})?$/.test(s.percentage)
        ? n +
          BigInt(s.percentage.replace('.', '').padEnd(s.percentage.split('.')[0].length + 6, '0'))
        : n,
    0n,
  );
  return (
    <Drawer
      title={arrangement ? 'Edit ownership draft' : 'Draft ownership arrangement'}
      description="Save a draft, then review and activate its effective dates and shares."
      wide
      onClose={onCancel}
    >
      <Form
        submit="Save ownership draft"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            effectiveFrom: String(f.get('from')),
            effectiveTo: String(f.get('to')) || null,
            shares: shares.map((s) => ({ partyId: s.partyId, percentage: s.percentage })),
          })
        }
      >
        <Field label="Ownership starts">
          <Input
            name="from"
            type="date"
            required
            defaultValue={arrangement?.effectiveFrom ?? today(timezone)}
          />
        </Field>
        <Field label="Ownership ends (exclusive)">
          <Input name="to" type="date" defaultValue={arrangement?.effectiveTo ?? ''} />
        </Field>
        {shares.map((s, index) => (
          <div className="ownership-share-row" key={index}>
            <Field label={'Ownership party ' + (index + 1)}>
              <Select
                required
                value={s.partyId}
                onChange={(e) =>
                  setShares(
                    shares.map((v, i) => (i === index ? { ...v, partyId: e.target.value } : v)),
                  )
                }
              >
                <option value="">Choose an ownership party</option>
                {options.parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName}
                    {p.id === options.landlordPartyId ? ' (operating landlord)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={'Share percentage ' + (index + 1)}>
              <Input
                required
                inputMode="decimal"
                value={s.percentage}
                onChange={(e) =>
                  setShares(
                    shares.map((v, i) => (i === index ? { ...v, percentage: e.target.value } : v)),
                  )
                }
              />
            </Field>
            {shares.length > 1 && (
              <Button
                variant="ghost"
                onClick={() => setShares(shares.filter((_, i) => i !== index))}
              >
                Remove share {index + 1}
              </Button>
            )}
          </div>
        ))}
        <Button
          variant="secondary"
          onClick={() => setShares([...shares, { partyId: '', percentage: '' }])}
        >
          Add ownership share
        </Button>
        <Alert tone={total === 100000000n ? 'success' : 'info'}>
          Total: {String(total / 1000000n)}.{String(total % 1000000n).padStart(6, '0')}%. Activation
          requires distinct positive shares totaling exactly 100%, including the operating landlord.
        </Alert>
      </Form>
    </Drawer>
  );
}
function ActivationForm({
  arrangement,
  arrangements,
  onCancel,
  onSave,
}: {
  arrangement: Arrangement;
  arrangements: Arrangement[];
  onCancel: () => void;
  onSave: (previous?: Arrangement) => Promise<void>;
}) {
  return (
    <Drawer
      title="Activate ownership"
      description="Commit these shares and dates to the property history."
      onClose={onCancel}
    >
      <Form
        submit="Confirm ownership activation"
        onCancel={onCancel}
        onSubmit={async (f) => onSave(arrangements.find((a) => a.id === f.get('previous')))}
      >
        <p>
          {arrangement.effectiveFrom} to {arrangement.effectiveTo ?? 'open ended'} (exclusive)
        </p>
        {arrangement.shares.map((s) => (
          <p key={s.partyId}>
            {s.legalName}: {s.percentage}%
          </p>
        ))}
        <Field label="Earlier arrangement to close">
          <Select name="previous" defaultValue="">
            <option value="">Keep existing intervals unchanged</option>
            {arrangements
              .filter((a) => a.state === 'active' && a.effectiveFrom < arrangement.effectiveFrom)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.effectiveFrom} to {a.effectiveTo ?? 'open ended'}
                </option>
              ))}
          </Select>
        </Field>
        <Alert>
          Closing an earlier arrangement preserves its original shares. Its end becomes the new
          start date. Existing historical dates cannot be rewritten here.
        </Alert>
        <label className="confirm">
          <input type="checkbox" required />I confirm these effective dates and ownership shares.
        </label>
      </Form>
    </Drawer>
  );
}
function ReasonForm({
  title,
  description,
  onCancel,
  onSave,
}: {
  title: string;
  description: string;
  onCancel: () => void;
  onSave: (reason: string) => Promise<void>;
}) {
  return (
    <Drawer title={title} description={description} onClose={onCancel}>
      <Form
        submit="Confirm change"
        onCancel={onCancel}
        onSubmit={async (f) => onSave(String(f.get('reason')))}
      >
        <Field label="Reason for change">
          <Input name="reason" required minLength={3} maxLength={500} />
        </Field>
        <label className="confirm">
          <input type="checkbox" required />I confirm this change.
        </label>
      </Form>
    </Drawer>
  );
}
