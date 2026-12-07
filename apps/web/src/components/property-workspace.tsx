'use client';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { ApiFailure, type CapacityUpgrade } from '@/lib/foundation-client';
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
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatEnumLabel,
  formatMoney,
  formatPercent,
  isCompleteIsoDate,
  stripNumericTrailingZeros,
} from '@/lib/display';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  DateInput,
  DisabledActionHint,
  Drawer,
  Empty,
  Field,
  FilterBar,
  Form,
  Input,
  RefreshButton,
  Select,
} from './ui';
import { SideAlert } from './ui/side-alert';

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

// Presentation only: retain the stored address, omitting repeated display segments.
function displayAddress(...parts: (string | null | undefined)[]) {
  const seen = new Set<string>();
  return parts.flatMap(part => (part ?? '').split(',')).map(part => part.trim()).filter(part => {
    const key = part.toLocaleLowerCase();
    if (!part || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(', ');
}

type PropertyDetailTab = 'overview' | 'ownership';
const defaultFilter = { location: '', ownerId: '', occupancy: '', asOf: '', includeArchived: 'false' };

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
  initialOwnership = false,
  view,
  readOnly,
  onOpenRooms,
  onOpenOwnership,
  setupAction,
  onSetupOpened,
}: {
  accountId: string;
  currency: string;
  timezone: string;
  onChanged: () => void;
  refreshVersion?: number;
  initialPropertyId?: string;
  initialOwnership?: boolean;
  view: 'buildings' | 'rooms';
  readOnly: boolean;
  onOpenRooms: (id: string) => void;
  onOpenOwnership: (id: string) => void;
  setupAction?: 'building' | 'unit';
  onSetupOpened?: () => void;
}) {
  const isRooms = view === 'rooms';
  const [rows, setRows] = useState<Property[]>([]),
    [selectedId, setSelectedId] = useState(initialPropertyId),
    [detailTab, setDetailTab] = useState<PropertyDetailTab>(initialOwnership ? 'ownership' : 'overview'),
    [detailOpen, setDetailOpen] = useState(Boolean(initialPropertyId) && !isRooms),
    [detailLoading, setDetailLoading] = useState(false),
    [activatingId, setActivatingId] = useState<string | null>(null),
    [units, setUnits] = useState<Unit[]>([]),
    [arrangements, setArrangements] = useState<Arrangement[]>([]),
    [options, setOptions] = useState<Options>({ landlordPartyId: null, parties: [] }),
    [reservations, setReservations] = useState<Reservation[]>([]);
  const [cap, setCap] = useState<{
      readProperties: boolean;
      createProperty: boolean;
      canAutoActivateSoleOwner?: boolean;
      currencies: { code: string; minorUnits: number }[];
      ownershipParties: { id: string; legalName: string }[];
    } | null>(null),
    [mode, setMode] = useState<Mode>(null),
    [editingProperty, setEditingProperty] = useState<Property | null>(null),
    [editingUnit, setEditingUnit] = useState<Unit | null>(null),
    [editingArrangement, setEditingArrangement] = useState<Arrangement | null>(null),
    [reservationUnit, setReservationUnit] = useState<Unit | null>(null),
    [editingReservation, setEditingReservation] = useState<Reservation | null>(null),
    [upgradePrompt, setUpgradePrompt] = useState<{ message: string; upgrade: CapacityUpgrade } | null>(null);
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [activationNotice, setActivationNotice] = useState(''),
    [activationWarning, setActivationWarning] = useState(''),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState(defaultFilter),
    [applied, setApplied] = useState<Record<string, string>>({});

  const sequence = useRef(0),
    detailSequence = useRef(0),
    reservationSequence = useRef(0),
    filterTimer = useRef<number | null>(null),
    tabRefs = useRef<Record<PropertyDetailTab, HTMLButtonElement | null>>({
      overview: null,
      ownership: null,
    });

  const selected = rows.find((p) => p.id === selectedId);
  useEffect(() => {
    if (setupAction === 'building' && cap?.createProperty && !readOnly) {
      setEditingProperty(null);
      setMode('property');
      onSetupOpened?.();
    }
    if (setupAction === 'unit' && selected?.id === initialPropertyId && selected.manage && !readOnly && selected.state !== 'archived') {
      setEditingUnit(null);
      setMode('unit');
      onSetupOpened?.();
    }
  }, [cap, initialPropertyId, onSetupOpened, readOnly, selected, setupAction]);

  async function loadRows(filters: Record<string, string> = applied, preferred = selectedId) {
    const seq = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const permissions = await propertiesClient.capabilities(accountId);
      if (seq !== sequence.current) return;
      setCap(permissions);
      let list = permissions.readProperties
        ? await propertiesClient.list(accountId, filters)
        : [];
      if (seq !== sequence.current) return;
      let chosen = list.find((p) => p.id === preferred);
      if (permissions.readProperties && !chosen && preferred && preferred === initialPropertyId && Object.keys(filters).length === 0) {
        const archivedFilter = { ...defaultFilter, includeArchived: 'true' };
        const withArchived = await propertiesClient.list(accountId, archivedFilter);
        if (seq !== sequence.current) return;
        chosen = withArchived.find((p) => p.id === preferred);
        if (chosen) {
          list = withArchived;
          setFilter(archivedFilter);
          setApplied(archivedFilter);
        }
      }
      setRows(list);
      chosen ??= isRooms && (!preferred || preferred !== initialPropertyId || Object.keys(filters).length > 0) ? list[0] : undefined;
      setSelectedId(chosen?.id ?? '');
      if (chosen) await loadDetails(chosen, filters.asOf);
      else {
        detailSequence.current++;
        setDetailOpen(false);
        setDetailLoading(false);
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
    setDetailLoading(true);
    setUnits([]);
    setArrangements([]);
    setReservations([]);
    setReservationUnit(null);
    try {
      const [u, a, o] = await Promise.all([
        isRooms ? propertiesClient.units(accountId, p.id, asOf) : Promise.resolve([]),
        isRooms ? Promise.resolve([]) : propertiesClient.ownership(accountId, p.id),
        !isRooms && p.manageOwnership && !readOnly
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
    } finally {
      if (seq === detailSequence.current) setDetailLoading(false);
    }
  }

  useEffect(() => {
    void loadRows();
    return () => {
      sequence.current++;
      detailSequence.current++;
      if (filterTimer.current) window.clearTimeout(filterTimer.current);
    };
  }, [accountId, refreshVersion]);

  function applyNextFilter(next: typeof filter, debounceMs = 0) {
    setFilter(next);
    if (filterTimer.current) window.clearTimeout(filterTimer.current);
    if (next.asOf && !isCompleteIsoDate(next.asOf)) return;
    const run = () => {
      setApplied(next);
      void loadRows(next);
    };
    if (debounceMs > 0) {
      filterTimer.current = window.setTimeout(run, debounceMs);
    } else {
      run();
    }
  }

  function clearFilters() {
    if (filterTimer.current) window.clearTimeout(filterTimer.current);
    setFilter(defaultFilter);
    setApplied(defaultFilter);
    void loadRows(defaultFilter);
  }

  async function done(text = '', preferred = selectedId, warning = '', resetFilters = false) {
    setMode(null);
    setMessage(text);
    setActivationWarning(warning);
    if (resetFilters) {
      if (filterTimer.current) window.clearTimeout(filterTimer.current);
      setFilter(defaultFilter);
      setApplied(defaultFilter);
    }
    await loadRows(resetFilters ? defaultFilter : applied, preferred);
    onChanged();
  }

  function choose(p: Property) {
    setSelectedId(p.id);
    setActivationWarning('');
    setUnits([]);
    setArrangements([]);
    setReservations([]);
    setReservationUnit(null);
    void loadDetails(p);
  }

  function openBuilding(p: Property, tab: PropertyDetailTab = 'overview') {
    setError('');
    setDetailTab(tab);
    setDetailOpen(true);
    choose(p);
  }

  function openArrangement(arrangement: Arrangement, nextMode: 'activation' | 'ownership') {
    setEditingArrangement(arrangement);
    setMode(nextMode);
  }

  async function activateBuilding(p: Property) {
    setError('');
    setActivatingId(p.id);
    try {
      await propertiesClient.activate(accountId, p);
      setActivationNotice('Building successfully activated.');
      await done('', p.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActivatingId(null);
    }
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

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next: PropertyDetailTab = detailTab === 'overview' ? 'ownership' : 'overview';
    setDetailTab(next);
    tabRefs.current[next]?.focus();
  }

  const hasActiveFilters = Boolean(
    filter.location.trim() ||
      filter.ownerId ||
      filter.occupancy ||
      filter.asOf ||
      filter.includeArchived === 'true',
  );

  const totals = rows.reduce(
    (t, p) => ({
      units: t.units + p.units,
      vacant: t.vacant + p.vacant,
      reserved: t.reserved + p.reserved,
      occupied: t.occupied + p.occupied,
    }),
    { units: 0, vacant: 0, reserved: 0, occupied: 0 },
  );
  const advancedFields = <>
    <Field label="Occupancy">
      <Select value={filter.occupancy} onChange={(e) => applyNextFilter({ ...filter, occupancy: e.target.value })}>
        <option value="">All occupancies</option>
        <option value="vacant">Vacant</option>
        <option value="reserved">Reserved</option>
        <option value="occupied">Occupied</option>
      </Select>
    </Field>
    <DateInput label="As of date" value={filter.asOf} placeholder="Today"
      onChange={(next) => applyNextFilter({ ...filter, asOf: next }, 220)} />
  </>;

  return (
    <section className="property-workspace" aria-label="Building portfolio">
      {!detailOpen && error && <Alert tone="error">{error}</Alert>}
      {!detailOpen && message && <Alert tone="success">{message}</Alert>}
      {!detailOpen && activationWarning && <Alert>{activationWarning}</Alert>}
      {activationNotice && <SideAlert onClose={() => setActivationNotice('')}>{activationNotice}</SideAlert>}

      <Card
        title={isRooms ? 'Rooms by building' : 'Building portfolio'}
        subtitle={isRooms ? 'Choose a building to manage its rooms and reservations.' : undefined}
        action={
          <div className="inline-actions">
            <RefreshButton
              label="Refresh buildings"
              busy={busy}
              onClick={() => void loadRows()}
            />
            {!isRooms && cap?.createProperty && !readOnly && (
              <Button
                onClick={() => {
                  setEditingProperty(null);
                  setMode('property');
                }}
              >
                <Plus size={16} aria-hidden="true" />
                Add building
              </Button>
            )}
          </div>
        }
      >
        {cap && !cap.readProperties ? (
          <Empty
            title="Building access restricted"
            description="Building access has not been granted to this membership."
          />
        ) : (
          <>
            <FilterBar
              hasActiveFilters={hasActiveFilters}
              clearDisabled={busy}
              onClearFilters={clearFilters}
            >
              <Field label="Location">
                <Input
                  value={filter.location}
                  placeholder="City, district or street"
                  onChange={(e) =>
                    applyNextFilter({ ...filter, location: e.target.value }, 220)
                  }
                />
              </Field>
              <Field label="Owner">
                <Select
                  value={filter.ownerId}
                  onChange={(e) => applyNextFilter({ ...filter, ownerId: e.target.value })}
                >
                  <option value="">All owners</option>
                  {(cap?.ownershipParties ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.legalName}
                    </option>
                  ))}
                </Select>
              </Field>
              {isRooms && advancedFields}
              <div className="app-filter-clear-wrap">
                <label className="tenant-archived-check">
                  <input
                    type="checkbox"
                    checked={filter.includeArchived === 'true'}
                    onChange={(e) =>
                      applyNextFilter({ ...filter, includeArchived: String(e.target.checked) })
                    }
                  />
                  Show archived
                </label>
              </div>
            </FilterBar>
            {!isRooms && <details className="building-advanced-filters">
              <summary>Advanced filters</summary>
              <div className="form-grid">{advancedFields}</div>
            </details>}

            <div className="app-summary-tiles" role="region" aria-label="Portfolio occupancy">
              <div className="app-summary-tile">
                <span>Buildings</span>
                <strong>{rows.length}</strong>
              </div>
              <div className="app-summary-tile">
                <span>Active rooms</span>
                <strong>{totals.units}</strong>
              </div>
              <div className="app-summary-tile">
                <span>Vacant</span>
                <strong>{totals.vacant}</strong>
              </div>
              <div className="app-summary-tile">
                <span>Reserved</span>
                <strong>{totals.reserved}</strong>
              </div>
              <div className="app-summary-tile">
                <span>Occupied</span>
                <strong>{totals.occupied}</strong>
              </div>
            </div>
            <p className="muted" style={{ margin: '0 23px 18px', fontSize: 13 }}>
              Counts match the selected date and filters. Expired leases remain occupied until
              move-out is completed; linked renewals keep occupancy continuous.
            </p>
          </>
        )}
      </Card>

      {busy && (
        <p className="invoice-loading-banner" role="status">
          Updating building records…
        </p>
      )}

      {(!cap || cap.readProperties) && (isRooms ? (
        <div className="app-master-detail">
          <Card
            className="property-list-card"
            title="Choose a building"
            subtitle={
              rows.length === 1
                ? '1 building shown'
                : `${rows.length.toLocaleString()} buildings shown`
            }
          >
            <DataTable
              rows={rows}
              search={true}
              searchOnlyWhenPaginated={true}
              searchLabel="Search buildings"
              placeholder="Search name, street or city…"
              selectedId={selected?.id ?? null}
              onRowClick={(p) => choose(p)}
              hasActiveFilters={hasActiveFilters}
              empty={
                hasActiveFilters ? 'No matching buildings' : 'No buildings added yet'
              }
              emptyDescription={
                hasActiveFilters
                  ? 'Clear or adjust the filters above to see all authorized buildings.'
                  : 'Add your first rental building to configure ownership shares and rooms.'
              }
              emptyAction={
                hasActiveFilters ? (
                  <Button type="button" variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : cap?.createProperty ? (
                  <a className="button primary" href="/connected#properties">Go to Buildings</a>
                ) : undefined
              }
              columns={[
                {
                  label: 'Building',
                  render: (p) => (
                    <span className="invoice-cell-primary">
                      <strong>{p.name}</strong>
                      <small>{displayAddress(p.addressLine1, p.city)} · {p.currency}</small>
                    <small>{p.units} {p.units === 1 ? 'room' : 'rooms'}</small>
                      <small>{p.totalFloors ?? '—'} floors · {p.totalParkingSlots ?? '—'} parking slots</small>
                    </span>
                  ),
                },
                {
                  label: 'Status',
                  render: (p) => (
                    <span className="invoice-status-stack">
                      <Badge>{formatEnumLabel(p.state)}</Badge>
                      <small className="invoice-doc-sub">
                        {p.ownershipReady ? 'Ownership active' : 'Ownership needed'}
                      </small>
                      {selected?.id === p.id ? (
                        <span className="property-selected-label" aria-current="true">Selected</span>
                      ) : (
                        <Button type="button" variant="ghost" onClick={() => choose(p)}>
                          Open building
                        </Button>
                      )}
                    </span>
                  ),
                },
              ]}
            />
          </Card>

          <div className="property-detail-column">
            {selected ? (
              <Card className="invoice-detail-card" title={selected.name} subtitle={displayAddress(selected.addressLine1, selected.city, selected.district)}>

                  <div
                    className="app-tab-body"
                  >
                    {!selected.ownershipReady && selected.manageOwnership && (
                      <div className="invoice-pending-callout" role="status">
                        <span>
                          <strong>Ownership arrangement needed before building activation.</strong>
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => onOpenOwnership(selected.id)}
                        >
                          Configure ownership
                        </Button>
                      </div>
                    )}

                    <div className="between property-section-heading">
                      <div>
                        <h3>Rental rooms</h3>
                        <p className="invoice-section-note">
                          Room availability is derived automatically from active leases and
                          reservations.
                        </p>
                      </div>
                      {selected.manage && !readOnly && selected.state !== 'archived' && (
                        <Button
                          onClick={() => {
                            setEditingUnit(null);
                            setMode('unit');
                          }}
                        >
                          <Plus size={15} aria-hidden="true" />
                          Add room
                        </Button>
                      )}
                    </div>

                    <DataTable
                      className="property-unit-table"
                      search={false}
                      rows={units}
                      empty={`No rooms added to ${selected.name} yet.`}
                      emptyDescription="Add rental rooms to set default rent, security deposit and availability."
                      emptyAction={
                        selected.manage && !readOnly && selected.state !== 'archived' ? (
                          <Button
                            type="button"
                            onClick={() => {
                              setEditingUnit(null);
                              setMode('unit');
                            }}
                          >
                            Add room
                          </Button>
                        ) : undefined
                      }
                      columns={[
                        {
                          label: 'Room',
                          render: (u) => (
                            <span className="property-unit-name" data-wide-label={u.name.length > 36 ? 'true' : undefined}>
                              <strong>{u.name}</strong>
                              <small>
                                {[
                                  u.floorWing || null,
                                  u.bedrooms !== null ? `${stripNumericTrailingZeros(u.bedrooms)} beds` : null,
                                  u.bathrooms !== null ? `${stripNumericTrailingZeros(u.bathrooms)} baths` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'No floor or room details'}
                              </small>
                            </span>
                          ),
                        },
                        {
                          label: 'Default rent / deposit',
                          className: 'numeric',
                          render: (u) => (
                            <span>
                              <strong>{formatMoney(u.baseRent, u.currency)}</strong>
                              <small>Deposit {formatMoney(u.defaultDeposit, u.currency)}</small>
                            </span>
                          ),
                        },
                        {
                          label: 'Availability',
                          render: (u) => (
                            <Badge>
                              {formatEnumLabel(u.state === 'archived' ? 'archived' : u.occupancy)}
                            </Badge>
                          ),
                        },
                        {
                          label: 'Actions',
                          className: 'numeric',
                          render: (u) =>
                            selected.manage && !readOnly &&
                            selected.state !== 'archived' &&
                            u.state === 'active' ? (
                              <div className="invoice-row-actions">
                                {selected.state === 'active' && (
                                  <Button
                                    onClick={() => {
                                      setEditingUnit(u);
                                      setMode('reserve');
                                    }}
                                  >
                                    Reserve room
                                  </Button>
                                )}
                                <Button
                                  variant="secondary"
                                  onClick={() => {
                                    setEditingUnit(u);
                                    setMode('unit');
                                  }}
                                >
                                  Edit room
                                </Button>
                                <ActionMenu
                                  iconOnly
                                  ariaLabel={`More actions for ${u.name}`}
                                  items={[
                                    {
                                      label: 'View reservations',
                                      description: 'Inspect active and historical holds',
                                      onSelect: () => void holds(u),
                                    },
                                    {
                                      label: 'Archive room',
                                      description: 'Hide room while retaining lease history',
                                      tone: 'danger',
                                      onSelect: () => {
                                        setEditingUnit(u);
                                        setMode('archive-unit');
                                      },
                                    },
                                    {
                                      label: 'Delete',
                                      description: 'Permanent removal when unused',
                                      tone: 'danger',
                                      onSelect: () => {
                                        setEditingUnit(u);
                                        setMode('delete-unit');
                                      },
                                    },
                                  ]}
                                />
                              </div>
                            ) : null,
                        },
                      ]}
                    />

                    {reservationUnit && (
                      <div className="invoice-subtable-block">
                        <h3>Reservations · {reservationUnit.name}</h3>
                        <p className="invoice-section-note">
                          Room holds expire automatically at their scheduled hold time unless
                          converted into an active lease or cancelled.
                        </p>
                        <DataTable
                          search={false}
                          rows={reservations}
                          empty={`No reservations for ${reservationUnit.name}.`}
                          emptyDescription="Use Reserve room above to hold this room for a prospective tenant."
                          columns={[
                            {
                              label: 'Dates',
                              render: (r) => (
                                <span>
                                  <strong>{formatDateRange(r.startOn, r.endExclusive)}</strong>
                                  <small>
                                    End date {formatDate(r.endExclusive)} not included
                                  </small>
                                </span>
                              ),
                            },
                            {
                              label: 'Hold expires',
                              render: (r) => formatDateTime(r.expiresAt),
                            },
                            {
                              label: 'Status',
                              render: (r) => <Badge>{formatEnumLabel(r.state)}</Badge>,
                            },
                            { label: 'Reason', render: (r) => r.reason },
                            {
                              label: 'Action',
                              className: 'numeric',
                              render: (r) =>
                                r.state === 'active' && selected.manage && !readOnly && selected.state !== 'archived' ? (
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
                      </div>
                    )}
                  </div>
              </Card>
            ) : (
              <Card title="Select a building">
                <p className="muted">Choose a building to see its rooms and reservations.</p>
              </Card>
            )}
          </div>
        </div>
      ) : (
        <Card className="building-table-card">
          <DataTable
            className="building-table"
            rows={rows}
            searchLabel="Search buildings"
            placeholder="Search name, street or city…"
            searchValue={(p) => [p.name, p.addressLine1, p.city, p.district].join(' ')}
            mobileSort
            resetPageKey={JSON.stringify(applied)}
            onRowClick={openBuilding}
            hasActiveFilters={hasActiveFilters}
            empty={busy ? 'Loading buildings…' : hasActiveFilters ? 'No matching buildings' : 'No buildings added yet'}
            emptyDescription="Add your first building to manage its rooms and ownership."
            emptyAction={!busy && (hasActiveFilters ? (
              <Button type="button" variant="secondary" onClick={clearFilters}>Clear filters</Button>
            ) : cap?.createProperty && !readOnly ? (
              <Button type="button" onClick={() => { setEditingProperty(null); setMode('property'); }}>Add building</Button>
            ) : undefined)}
            columns={[
              { label: 'Building name', value: (p) => p.name, render: (p) => (
                <button className="text-link building-name-link" type="button" onClick={() => openBuilding(p)}>{p.name}</button>
              ) },
              { label: 'Type', value: (p) => formatEnumLabel(p.propertyType), render: (p) => formatEnumLabel(p.propertyType) },
              { label: 'Address', render: (p) => displayAddress(p.addressLine1, p.city, p.district) || '—' },
              { label: 'Floors', value: (p) => p.totalFloors ?? -1, render: (p) => p.totalFloors ?? '—' },
              { label: 'Parking slots', value: (p) => p.totalParkingSlots ?? -1, render: (p) => p.totalParkingSlots ?? '—' },
              { label: 'Rooms', value: (p) => p.units, render: (p) => (
                <span className="invoice-cell-primary">
                  <strong>{p.units} total</strong>
                  <small>{p.occupied} occupied · {p.vacant} vacant</small>
                </span>
              ) },
              { label: 'Ownership', render: (p) => p.ownershipMode === 'joint' ? 'Joint' : p.ownershipMode === 'sole' ? 'Sole' : p.ownershipReady ? 'Ownership active' : 'Needs ownership' },
              { label: 'Status', value: (p) => p.state, render: (p) => <Badge>{formatEnumLabel(p.state)}</Badge> },
              { label: 'Actions', render: (p) => {
                const canManage = p.manage && !readOnly && p.state !== 'archived';
                const blocker = p.deleteBlocker === 'records' || p.units > 0
                  ? 'This building has rooms, leases, financial records, or files. Archive it to keep its records.'
                  : p.deleteBlocker === 'ownership' || p.ownershipReady
                    ? 'This building has ownership records. Archive it to keep its history.'
                    : undefined;
                return (
                  <ActionMenu portal keyboardFocus iconOnly ariaLabel={'More actions for ' + p.name} items={[
                    { label: 'Ownership', onSelect: () => openBuilding(p, 'ownership') },
                    { label: 'View rooms', onSelect: () => onOpenRooms(p.id) },
                    ...(canManage && p.state === 'draft' ? [{
                      label: 'Activate',
                      disabled: !p.ownershipReady || activatingId !== null,
                      description: !p.ownershipReady ? 'Activate an ownership arrangement for this building first.' : undefined,
                      onSelect: () => void activateBuilding(p),
                    }] : []),
                    ...(canManage ? [
                      { label: 'Edit', onSelect: () => { setEditingProperty(p); setMode('property'); } },
                      { label: 'Archive', tone: 'danger' as const, onSelect: () => { setSelectedId(p.id); setMode('archive-property'); } },
                      { label: 'Delete', tone: 'danger' as const, disabled: Boolean(blocker), description: blocker,
                        onSelect: () => { setSelectedId(p.id); setMode('delete-property'); } },
                    ] : []),
                  ]} />
                );
              } },
            ]}
          />
        </Card>
      ))}

      {!isRooms && detailOpen && selected && !mode && (
        <Drawer wide title={selected.name} description="Building information and ownership history." onClose={() => setDetailOpen(false)}>
          {error && <Alert tone="error">{error}</Alert>}
          {message && <Alert tone="success">{message}</Alert>}
          {activationWarning && <Alert>{activationWarning}</Alert>}
          <div className="app-detail-tabs" role="tablist" aria-label="Building sections">
            {(['overview', 'ownership'] as const).map((tab) => (
              <button key={tab} ref={(el) => { tabRefs.current[tab] = el; }} type="button" role="tab"
                id={'property-tab-' + tab} aria-controls={'property-tabpanel-' + tab}
                aria-selected={detailTab === tab} tabIndex={detailTab === tab ? 0 : -1}
                className={'app-detail-tab ' + (detailTab === tab ? 'active' : '')}
                onClick={() => setDetailTab(tab)} onKeyDown={handleTabKeyDown}>
                {tab === 'overview' ? 'Overview' : 'Ownership'}
              </button>
            ))}
          </div>
          {detailTab === 'overview' && (
            <div id="property-tabpanel-overview" role="tabpanel" aria-labelledby="property-tab-overview" className="app-tab-body">
              <dl className="invoice-calc-dl">
                <div><dt>Type</dt><dd>{formatEnumLabel(selected.propertyType)}</dd></div>
                <div><dt>Status</dt><dd><Badge>{formatEnumLabel(selected.state)}</Badge></dd></div>
                <div><dt>Address</dt><dd>{displayAddress(selected.addressLine1, selected.city, selected.district) || '—'}</dd></div>
                <div><dt>Floors</dt><dd>{selected.totalFloors ?? 'Not recorded'}</dd></div>
                <div><dt>Parking slots</dt><dd>{selected.totalParkingSlots ?? 'Not recorded'}</dd></div>
                <div><dt>Building currency</dt><dd>{selected.currency}</dd></div>
                <div><dt>Calendar / timezone</dt><dd>{selected.timezone}</dd></div>
              </dl>
              <Button variant="secondary" onClick={() => onOpenRooms(selected.id)}>View rooms</Button>
            </div>
          )}
                {detailTab === 'ownership' && (
                  <div
                    id="property-tabpanel-ownership"
                    role="tabpanel"
                    aria-labelledby="property-tab-ownership"
                    className="app-tab-body"
                  >
                    <div className="between building-ownership-heading">
                      <div>
                        <h3>Building ownership</h3>
                        <p className="invoice-section-note">
                          Sole (100%) or joint positive shares totaling 100%. Ownership shares are
                          for reporting and do not grant login access.
                        </p>
                      </div>
                      {selected.manageOwnership && !readOnly && selected.state !== 'archived' && (
                        <DisabledActionHint
                          disabled={!options.landlordPartyId}
                          reason={
                            !options.landlordPartyId
                              ? 'Add your operating landlord party in Team & access before drafting ownership.'
                              : undefined
                          }
                        >
                          <Button
                            disabled={!options.landlordPartyId}
                            disabledReason={
                              !options.landlordPartyId
                                ? 'Add your operating landlord party in Team & access before drafting ownership.'
                                : undefined
                            }
                            onClick={() => {
                              setEditingArrangement(null);
                              setMode('ownership');
                            }}
                          >
                            Draft ownership arrangement
                          </Button>
                        </DisabledActionHint>
                      )}
                    </div>

                    {detailLoading ? <p role="status">Loading ownership history…</p> : <DataTable
                      search={false}
                      rows={arrangements}
                      empty={`No ownership arrangements for ${selected.name} yet.`}
                      emptyDescription="Draft and activate a 100% sole or joint ownership arrangement before activating this building."
                      columns={[
                        {
                          label: 'Effective dates',
                          render: (a) => (
                            <span>
                              <strong>{formatDateRange(a.effectiveFrom, a.effectiveTo)}</strong>
                              {a.effectiveTo && (
                                <small>
                                  End date {formatDate(a.effectiveTo)} not included
                                </small>
                              )}
                            </span>
                          ),
                        },
                        {
                          label: 'Status',
                          render: (a) => <Badge>{formatEnumLabel(a.state)}</Badge>,
                        },
                        {
                          label: 'Ownership shares',
                          render: (a) => (
                            <span>
                              {a.shares.map((s) => (
                                <small key={s.partyId}>
                                  {s.legalName}: <strong>{formatPercent(s.percentage)}</strong>
                                </small>
                              ))}
                            </span>
                          ),
                        },
                        {
                          label: 'Actions',
                          className: 'numeric',
                          render: (a) =>
                            selected.manageOwnership && !readOnly &&
                            selected.state !== 'archived' &&
                            a.state === 'draft' ? (
                              <>
                                <div className="invoice-row-actions building-ownership-actions">
                                  <Button onClick={() => openArrangement(a, 'activation')}>Activate ownership</Button>
                                  <Button variant="secondary" onClick={() => openArrangement(a, 'ownership')}>Edit ownership draft</Button>
                                </div>
                                <div className="building-ownership-menu">
                                  <ActionMenu iconOnly ariaLabel={'Actions for ownership starting ' + formatDate(a.effectiveFrom)} items={[
                                    { label: 'Activate ownership', onSelect: () => openArrangement(a, 'activation') },
                                    { label: 'Edit ownership draft', onSelect: () => openArrangement(a, 'ownership') },
                                  ]} />
                                </div>
                              </>
                            ) : (
                              <span className="muted">Preserved history</span>
                            ),
                        },
                      ]}
                    />}

                    <details className="invoice-tech-details">
                      <summary>Other details</summary>
                      <dl className="invoice-calc-dl technical">
                        <div>
                          <dt>Total floors</dt>
                          <dd>{selected.totalFloors ?? 'Not recorded'}</dd>
                        </div>
                        <div className="tenant-kv-row">
                          <dt>Total parking slots</dt>
                          <dd>{selected.totalParkingSlots ?? 'Not recorded'}</dd>
                        </div>
                        <div className="tenant-kv-row">
                          <dt>Calendar / timezone</dt>
                          <dd>{selected.timezone}</dd>
                        </div>
                        <div>
                          <dt>Building currency</dt>
                          <dd>{selected.currency}</dd>
                        </div>
                        <div>
                          <dt>Boundary rule</dt>
                          <dd>
                            Ownership intervals use local dates in {selected.timezone}; end dates
                            are exclusive so successor arrangements start seamlessly on that date.
                          </dd>
                        </div>
                      </dl>
                    </details>
                  </div>
                )}
        </Drawer>
      )}

      {mode === 'property' && (
        <PropertyForm
          property={editingProperty}
          currency={currency}
          currencies={cap?.currencies ?? []}
          canAutoActivateSoleOwner={Boolean(cap?.canAutoActivateSoleOwner)}
          timezone={timezone}
          onCancel={() => setMode(null)}
          onSave={async (input, autoActivate) => {
            if (editingProperty) {
              const saved = await propertiesClient.edit(accountId, editingProperty, input);
              await done('Building saved.', saved.id);
              return;
            }
            const created = await propertiesClient.create(accountId, input, autoActivate);
            if (created.state === 'active') {
              setActivationNotice('Building saved and activated.');
              await done('', created.id);
            } else {
              setDetailTab('ownership');
              setDetailOpen(true);
              await done('Building saved. Configure valid ownership before activation.', created.id, created.activationWarning, hasActiveFilters);
            }
          }}
        />
      )}
      {mode === 'unit' && selected && (
        <UnitForm
          unit={editingUnit}
          currency={selected.currency}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            try {
              await propertiesClient.unit(accountId, selected.id, editingUnit, input);
              await done('Room defaults saved.');
            } catch (e) {
              if (e instanceof ApiFailure && e.code === 'UNIT_LIMIT_REACHED' && e.upgrade) {
                setMode(null);
                setUpgradePrompt({ message: e.message, upgrade: e.upgrade });
                return;
              }
              throw e;
            }
          }}
        />
      )}
      {upgradePrompt && (
        <Drawer
          title="Active room limit reached"
          description={`You are currently using ${upgradePrompt.upgrade.usage} of ${upgradePrompt.upgrade.limit} active rooms.`}
          onClose={() => setUpgradePrompt(null)}
        >
          <div className="form-fields">
            <Alert tone="error">{upgradePrompt.message}</Alert>
            {upgradePrompt.upgrade.contactSales ? (
              <>
                <p>
                  Your portfolio has reached the maximum self-serve room tier. Contact our sales team to configure an
                  Enterprise plan with unlimited active rooms.
                </p>
                <div className="inline-actions">
                  <a
                    className="button primary"
                    href={(process.env.NEXT_PUBLIC_LANDING_URL ?? 'http://127.0.0.1:3001') + '/?source=enterprise#contact'}
                  >
                    Contact sales
                  </a>
                  <Button variant="secondary" onClick={() => setUpgradePrompt(null)}>
                    Close
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Upgrade to <strong>{upgradePrompt.upgrade.name}</strong> for{' '}
                  <strong>
                    {upgradePrompt.upgrade.currency}{' '}
                    {Number(upgradePrompt.upgrade.price ?? 0).toLocaleString('en')} / {upgradePrompt.upgrade.interval}
                  </strong>
                  {upgradePrompt.upgrade.savingPerIncludedUnit != null && upgradePrompt.upgrade.savingPerIncludedUnit > 0
                    ? ` — saving ${upgradePrompt.upgrade.currency} ${upgradePrompt.upgrade.savingPerIncludedUnit.toLocaleString('en')} per included room.`
                    : '.'}
                </p>
                <p className="muted">
                  Existing rooms, tenants, invoices, and payments remain fully accessible. Contact the platform
                  administrator or open Support to activate your upgrade.
                </p>
                <div className="inline-actions">
                  <Button variant="secondary" onClick={() => setUpgradePrompt(null)}>
                    Close
                  </Button>
                </div>
              </>
            )}
          </div>
        </Drawer>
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
          title="Archive building"
          description={'Archive ' + selected.name + ' while preserving its history.'}
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.archive(accountId, selected, reason);
            await done('Building archived. Use the archive filter to view its history.');
          }}
        />
      )}
      {mode === 'delete-property' && selected && (
        <ReasonForm
          title="Delete building"
          description={
            'Permanently delete ' +
            selected.name +
            '. Buildings with rooms, leases, financial records, or files cannot be deleted and should be archived instead.'
          }
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.deleteProperty(accountId, selected, reason);
            setSelectedId('');
            await done('Building deleted.');
          }}
        />
      )}
      {mode === 'archive-unit' && selected && editingUnit && (
        <ReasonForm
          title="Archive room"
          description={'Archive ' + editingUnit.name + ' while preserving its history.'}
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.archiveUnit(accountId, selected.id, editingUnit, reason);
            await done('Room archived.');
          }}
        />
      )}
      {mode === 'delete-unit' && selected && editingUnit && (
        <ReasonForm
          title="Delete room"
          description={
            'Permanently delete ' +
            editingUnit.name +
            '. Rooms with leases, reservations, or expenses cannot be deleted and should be archived instead.'
          }
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.deleteUnit(accountId, selected.id, editingUnit, reason);
            await done('Room deleted.');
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
          title="Reserve room"
          description={`Place a temporary hold on ${editingUnit.name}.`}
          onClose={() => setMode(null)}
        >
          <Form
            submit="Create reservation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const note = String(f.get('reason') ?? '').trim();
              await propertiesClient.reserve(accountId, selected.id, editingUnit.id, {
                startOn: String(f.get('start')),
                endExclusive: String(f.get('end')),
                expiresAt: new Date(String(f.get('expiry'))).toISOString(),
                reason: note || `Room ${editingUnit.name} reserved`,
              });
              await done(`Reservation created for ${editingUnit.name}.`);
            }}
          >
            <div className="form-grid">
              <DateInput
                label="Reservation starts"
                name="start"
                required
                defaultValue={today(selected.timezone)}
              />
              <DateInput
                label="Reservation ends (exclusive)"
                name="end"
                required
                placeholder="Select end date"
              />
            </div>
            <Field label="Hold expires (your device time)">
              <Input name="expiry" type="datetime-local" required />
            </Field>
            <Field label="Notes (optional)">
              <Input name="reason" maxLength={500} placeholder="Optional hold details" />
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
  canAutoActivateSoleOwner,
  timezone,
  onCancel,
  onSave,
}: {
  property: Property | null;
  currency: string;
  currencies: { code: string; minorUnits: number }[];
  canAutoActivateSoleOwner: boolean;
  timezone: string;
  onCancel: () => void;
  onSave: (input: PropertyInput, autoActivate: boolean) => Promise<void>;
}) {
  return (
    <Drawer
      title={property ? 'Edit building' : 'Add building'}
      description="Save this building in the selected landlord account."
      onClose={onCancel}
    >
      <Form
        submit="Save building"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            name: String(f.get('name')),
            propertyType: String(f.get('type')),
            addressLine1: String(f.get('address')),
            city: String(f.get('city')),
            district: String(f.get('district')),
            countryCode: property?.countryCode ?? 'UG',
            currency: property?.currency ?? String(f.get('currency') ?? currency),
            timezone: property?.timezone ?? timezone,
            totalFloors: f.get('totalFloors') ? Number(f.get('totalFloors')) : null,
            totalParkingSlots: f.get('totalParkingSlots') ? Number(f.get('totalParkingSlots')) : null,
          }, !property && canAutoActivateSoleOwner && f.get('coOwners') !== 'on')
        }
      >
        <Field label="Building name">
          <Input name="name" required maxLength={200} defaultValue={property?.name} />
        </Field>
        <div className="form-grid">
          <Field label="Total floors" hint="Include the ground floor in the total.">
            <Input name="totalFloors" type="number" min={1} max={2147483647} step={1} required defaultValue={property?.totalFloors ?? ''} />
          </Field>
          <Field label="Total parking slots" hint="Enter 0 when the building has no parking.">
            <Input name="totalParkingSlots" type="number" min={0} max={2147483647} step={1} required defaultValue={property?.totalParkingSlots ?? ''} />
          </Field>
        </div>
        <Field label="Building type">
          <Select name="type" defaultValue={property?.propertyType ?? 'apartment_building'}>
            <option value="apartment_building">Apartment building</option>
            <option value="single_family">Single-family home</option>
            <option value="commercial">Commercial</option>
            <option value="compound">Compound</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        {!property && <input type="hidden" name="currency" value={currency} />}
        <Field label="Street address">
          <Input name="address" required maxLength={255} defaultValue={property?.addressLine1} />
        </Field>
        <div className="form-grid">
          <Field label="City">
            <Input name="city" required maxLength={120} defaultValue={property?.city} />
          </Field>
          <Field label="District">
            <Input name="district" maxLength={120} defaultValue={property?.district} />
          </Field>
        </div>
        {!property && (canAutoActivateSoleOwner ? (
          <label className="confirm">
            <input type="checkbox" name="coOwners" />
            This building has co-owners
          </label>
        ) : (
          <p className="muted">Set up this building’s owners in the Ownership tab after saving.</p>
        ))}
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
      title={unit ? 'Edit room' : 'Add room'}
      description={'Save default rent and deposit in the building currency (' + currency + ').'}
      onClose={onCancel}
    >
      <Form
        submit="Save room"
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
        <Field label="Room name">
          <Input name="name" required maxLength={100} defaultValue={unit?.name} />
        </Field>
        <Field label="Floor or wing">
          <Input name="floor" maxLength={100} defaultValue={unit?.floorWing} />
        </Field>
        <div className="form-grid">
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
        </div>
        <div className="form-grid">
          <Field label="Base rent" hint={`In ${currency}`}>
            <Input name="rent" required inputMode="decimal" defaultValue={unit?.baseRent ?? '0'} />
          </Field>
          <Field label="Default security deposit" hint={`In ${currency}`}>
            <Input
              name="deposit"
              required
              inputMode="decimal"
              defaultValue={unit?.defaultDeposit ?? '0'}
            />
          </Field>
        </div>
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
  const formattedTotal = formatPercent(
    `${String(total / 1000000n)}.${String(total % 1000000n).padStart(6, '0')}`,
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
        <div className="form-grid">
          <DateInput
            label="Ownership starts"
            name="from"
            required
            defaultValue={arrangement?.effectiveFrom ?? today(timezone)}
          />
          <DateInput
            label="Ownership ends (exclusive)"
            name="to"
            defaultValue={arrangement?.effectiveTo ?? ''}
            placeholder="Open-ended if left blank"
          />
        </div>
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
                type="button"
                variant="danger"
                onClick={() => setShares(shares.filter((_, i) => i !== index))}
              >
                Remove share {index + 1}
              </Button>
            )}
          </div>
        ))}
        <Button
          type="button"
          variant="secondary"
          onClick={() => setShares([...shares, { partyId: '', percentage: '' }])}
        >
          Add ownership share
        </Button>
        <Alert tone={total === 100000000n ? 'success' : 'info'}>
          Total: {formattedTotal}. Activation requires distinct positive shares totaling 100%,
          including the operating landlord.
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
      description="Commit these shares and dates to the building history."
      onClose={onCancel}
    >
      <Form
        submit="Confirm ownership activation"
        onCancel={onCancel}
        onSubmit={async (f) => onSave(arrangements.find((a) => a.id === f.get('previous')))}
      >
        <p>
          <strong>{formatDateRange(arrangement.effectiveFrom, arrangement.effectiveTo)}</strong>
        </p>
        {arrangement.shares.map((s) => (
          <p key={s.partyId}>
            {s.legalName}: <strong>{formatPercent(s.percentage)}</strong>
          </p>
        ))}
        <Field label="Earlier arrangement to close">
          <Select name="previous" defaultValue="">
            <option value="">Keep existing intervals unchanged</option>
            {arrangements
              .filter((a) => a.state === 'active' && a.effectiveFrom < arrangement.effectiveFrom)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {formatDateRange(a.effectiveFrom, a.effectiveTo)}
                </option>
              ))}
          </Select>
        </Field>
        <Alert>
          Closing an earlier arrangement preserves its original shares and ends it on the new
          arrangement’s start date.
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
