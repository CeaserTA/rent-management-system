'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Plus } from 'lucide-react';
import { ApiFailure, type CapacityUpgrade } from '@/lib/foundation-client';
import {
  propertiesClient,
  type Property,
  type Reservation,
  type RoomRecord,
  type RoomType,
  type UnitInput,
} from '@/lib/properties-client';
import { leasesClient, type LeaseDetail, type LeaseInput, type LeaseOptions } from '@/lib/leases-client';
import { tenantsClient } from '@/lib/tenants-client';
import { LeaseForm } from './lease-workspace';
import { UnassignTenantDrawer } from './unassign-tenant-flow';
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatEnumLabel,
  formatMoney,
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
  Drawer,
  Empty,
  Field,
  FilterBar,
  Form,
  Input,
  RefreshButton,
  Select,
  type ActionMenuItem,
} from './ui';

type SortKey =
  | 'name'
  | 'propertyName'
  | 'floorWing'
  | 'roomType'
  | 'baseRent'
  | 'defaultDeposit'
  | 'status'
  | 'currentTenantName';

const PAGE_SIZE = 10;

function todayInTimezone(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatBedsBaths(room: RoomRecord): string {
  if (room.roomType !== 'apartment') return '—';
  const parts: string[] = [];
  if (room.bedrooms !== null && room.bedrooms !== undefined) {
    parts.push(`${stripNumericTrailingZeros(room.bedrooms)} ${Number(room.bedrooms) === 1 ? 'bed' : 'beds'}`);
  }
  if (room.bathrooms !== null && room.bathrooms !== undefined && String(room.bathrooms) !== '') {
    parts.push(`${stripNumericTrailingZeros(room.bathrooms)} ${Number(room.bathrooms) === 1 ? 'bath' : 'baths'}`);
  }
  return parts.length ? parts.join(' · ') : '—';
}

function roomStatusSortKey(room: RoomRecord): string {
  if (room.state === 'archived') return 'archived';
  return room.occupancy;
}

export function RoomsWorkspace({
  accountId,
  initialPropertyId = '',
  setupAction,
  onSetupOpened,
  readOnly = false,
  refreshVersion = 0,
  timezone = 'Africa/Kampala',
  canCloseMoveOut = false,
  canRecordPayment = false,
  canManageDeposit = false,
  onOpenBuildings,
  onOpenBuildingSetup,
  onOpenLease,
  onChanged,
}: {
  accountId: string;
  initialPropertyId?: string;
  setupAction?: 'unit';
  onSetupOpened?: () => void;
  readOnly?: boolean;
  refreshVersion?: number;
  timezone?: string;
  canCloseMoveOut?: boolean;
  canRecordPayment?: boolean;
  canManageDeposit?: boolean;
  onOpenBuildings?: () => void;
  onOpenBuildingSetup?: (propertyId: string) => void;
  onOpenLease?: (leaseId?: string) => void;
  onChanged?: () => void;
}) {
  const [buildings, setBuildings] = useState<Property[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [buildingFilter, setBuildingFilter] = useState(initialPropertyId);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [assignError, setAssignError] = useState('');
  const [message, setMessage] = useState('');

  const [mode, setMode] = useState<
    | null
    | 'add'
    | 'edit'
    | 'details'
    | 'reserve'
    | 'reservations'
    | 'archive'
    | 'delete'
    | 'cancel-reservation'
    | 'assign'
    | 'assign-inactive'
    | 'assign-reservation'
    | 'unassign'
  >(null);
  const [activeRoom, setActiveRoom] = useState<RoomRecord | null>(null);
  const [assignOptions, setAssignOptions] = useState<LeaseOptions>({
    units: [],
    tenants: [],
  });
  const [canAddTenant, setCanAddTenant] = useState(false);
  const [pendingActivationLease, setPendingActivationLease] = useState<LeaseDetail | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [activeReservation, setActiveReservation] = useState<Reservation | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<{
    message: string;
    upgrade: CapacityUpgrade;
  } | null>(null);

  const loadSeq = useRef(0);

  useEffect(() => {
    setBuildingFilter(initialPropertyId);
    setPage(1);
  }, [initialPropertyId]);

  async function load(opts?: { includeArchivedOverride?: boolean }) {
    const seq = ++loadSeq.current;
    setBusy(true);
    setError('');
    const showArch = opts?.includeArchivedOverride ?? includeArchived;
    try {
      const [bList, rList] = await Promise.all([
        propertiesClient.list(accountId, showArch ? { includeArchived: 'true' } : {}),
        propertiesClient.rooms(accountId, {
          ...(buildingFilter ? { propertyId: buildingFilter } : {}),
          ...(typeFilter ? { roomType: typeFilter } : {}),
          ...(statusFilter ? { occupancy: statusFilter } : {}),
          ...(showArch ? { includeArchived: 'true' } : {}),
        }),
      ]);
      if (seq !== loadSeq.current) return;
      setBuildings(bList);
      setRooms(rList);
    } catch (e) {
      if (seq === loadSeq.current) setError((e as Error).message);
    } finally {
      if (seq === loadSeq.current) setBusy(false);
    }
  }

  useEffect(() => {
    void load();
  }, [accountId, buildingFilter, typeFilter, statusFilter, includeArchived, refreshVersion]);

  const manageableBuildings = useMemo(
    () => buildings.filter((b) => b.manage && b.state !== 'archived'),
    [buildings],
  );

  useEffect(() => {
    if (setupAction === 'unit' && !busy && !readOnly && manageableBuildings.length > 0) {
      setActiveRoom(null);
      setMode('add');
      onSetupOpened?.();
    }
  }, [setupAction, busy, readOnly, manageableBuildings.length, onSetupOpened]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? rooms.filter((r) =>
          [r.name, r.propertyName, r.floorWing, r.roomType, r.currentTenantName]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
      : rooms;

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'baseRent' || sortBy === 'defaultDeposit') {
        cmp = Number(a[sortBy]) - Number(b[sortBy]);
      } else if (sortBy === 'status') {
        cmp = roomStatusSortKey(a).localeCompare(roomStatusSortKey(b));
      } else {
        const av = String(a[sortBy] ?? '');
        const bv = String(b[sortBy] ?? '');
        cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (cmp === 0) cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [rooms, search, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredAndSorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredAndSorted, safePage],
  );

  function toggleSort(key: SortKey) {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
    setPage(1);
  }

  async function openReservations(room: RoomRecord) {
    setBusy(true);
    setError('');
    try {
      const list = await propertiesClient.reservations(accountId, room.propertyId, room.id);
      setActiveRoom(room);
      setReservations(list);
      setMode('reservations');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openAssign(room: RoomRecord) {
    setError('');
    setAssignError('');
    setMessage('');
    setActiveRoom(room);
    if (room.propertyState !== 'active') {
      setMode('assign-inactive');
      return;
    }
    setBusy(true);
    try {
      const [opts, tenantCap] = await Promise.all([
        leasesClient.options(accountId),
        tenantsClient.capabilities(accountId).catch(() => null),
      ]);
      setAssignOptions(opts);
      setCanAddTenant(Boolean(tenantCap?.createTenant));
      setMode('assign');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignSave(
    input: Omit<LeaseInput, 'tenantId' | 'unitId'> & { tenantId?: string; unitId?: string },
    activate?: boolean,
  ) {
    if (!activeRoom) return;
    const created = await leasesClient.create(accountId, input as LeaseInput);
    if (!activate) {
      await afterMutation(`Lease draft saved for ${activeRoom.name}.`);
      return;
    }
    const detail = await leasesClient.detail(accountId, created.id);
    if (!detail.permissions.activate) {
      await afterMutation(
        `Lease draft saved for ${activeRoom.name}. Activation requires activation permission.`,
      );
      return;
    }
    if (detail.conversionReservations?.length) {
      setPendingActivationLease(detail);
      setMode('assign-reservation');
      await load();
      onChanged?.();
      return;
    }
    try {
      await leasesClient.activate(accountId, detail, 'Initial lease created and activated');
    } catch (err) {
      const current = await leasesClient.detail(accountId, detail.id).catch(() => null);
      if (current?.storedState !== 'active') {
        await load();
        onChanged?.();
        setMode(null);
        setAssignError(
          `Lease draft saved for ${activeRoom.name}, but activation failed: ${(err as Error).message} Use Continue lease to review and activate it.`,
        );
        return;
      }
    }
    await afterMutation(
      `Lease created and activated for ${detail.tenantName} in ${detail.propertyName} · ${detail.unitName}.`,
    );
  }

  async function afterMutation(notice: string) {
    setMode(null);
    setActiveRoom(null);
    setActiveReservation(null);
    setMessage(notice);
    await load();
    onChanged?.();
  }

  const hasActiveFilters = Boolean(
    search.trim() || buildingFilter || typeFilter || statusFilter || includeArchived,
  );

  function clearFilters() {
    setSearch('');
    setBuildingFilter('');
    setTypeFilter('');
    setStatusFilter('');
    setIncludeArchived(false);
    setPage(1);
  }

  function renderSortButton(key: SortKey, label: string) {
    const active = sortBy === key;
    return (
      <button
        type="button"
        className={'rooms-sort-btn' + (active ? ' active' : '')}
        aria-label={`Sort by ${label}`}
        onClick={() => toggleSort(key)}
      >
        <span>{label}</span>
        <ArrowUpDown size={13} aria-hidden="true" />
      </button>
    );
  }

  function buildRowMenuItems(room: RoomRecord): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    const isArchived = room.state === 'archived' || room.propertyState === 'archived';

    items.push({
      label: 'Room details',
      description: 'View floor, beds/baths, rent, and deposit',
      onSelect: () => {
        setActiveRoom(room);
        setMode('details');
      },
    });

    if (!isArchived && room.draftLeaseId && onOpenLease) {
      items.push({
        label: 'Continue lease',
        description: 'Open the draft lease for this room',
        onSelect: () => onOpenLease(room.draftLeaseId!),
      });
    }
    if (!isArchived && room.occupancy === 'occupied' && room.activeLeaseId) {
      if (room.moveOutStarted) {
        items.push({
          label: 'Continue move-out',
          description: 'Resume move-out review and closure',
          onSelect: () => {
            setActiveRoom(room);
            setMode('unassign');
          },
        });
      } else if (room.canMoveOut && !readOnly) {
        items.push({
          label: 'Unassign tenant',
          description: 'Start move-out review and release this room',
          onSelect: () => {
            setActiveRoom(room);
            setMode('unassign');
          },
        });
      }
    }
    if (
      !isArchived &&
      (room.occupancy === 'vacant' || room.occupancy === 'reserved') &&
      room.canAssignLease &&
      !readOnly
    ) {
      items.push({
        label: 'Assign tenant',
        description: 'Create a lease for this room',
        onSelect: () => void openAssign(room),
      });
    }

    if (room.manage && !readOnly) {
      items.push({
        label: 'Edit',
        description: isArchived ? 'Archived rooms cannot be edited.' : 'Update room details and rent',
        disabled: isArchived,
        onSelect: () => {
          setActiveRoom(room);
          setMode('edit');
        },
      });
    }

    if (room.manage && !readOnly && !isArchived && room.propertyState === 'active') {
      items.push({
        label: 'Reserve room',
        description: 'Place a temporary hold on this room',
        onSelect: () => {
          setActiveRoom(room);
          setMode('reserve');
        },
      });
    }

    items.push({
      label: 'View reservations',
      description: 'Inspect active and historical holds',
      onSelect: () => void openReservations(room),
    });

    if (room.manage && !readOnly && !isArchived) {
      items.push({
        label: 'Archive',
        description: 'Hide room while retaining lease history',
        tone: 'danger',
        onSelect: () => {
          setActiveRoom(room);
          setMode('archive');
        },
      });
      items.push({
        label: 'Delete',
        description: 'Permanent removal when unused',
        tone: 'danger',
        onSelect: () => {
          setActiveRoom(room);
          setMode('delete');
        },
      });
    }

    return items;
  }

  const defaultAddBuildingId = useMemo(() => {
    if (buildingFilter && manageableBuildings.some((b) => b.id === buildingFilter)) {
      return buildingFilter;
    }
    if (manageableBuildings.length === 1) return manageableBuildings[0].id;
    return '';
  }, [buildingFilter, manageableBuildings]);

  const noBuildings = !busy && buildings.length === 0 && !includeArchived;

  return (
    <section aria-label="Rooms workspace" className="rooms-workspace">
      {error && <Alert tone="error">{error}</Alert>}
      {assignError && <Alert tone="error">{assignError}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}

      {noBuildings ? (
        <Card title="Room directory">
          <Empty
            title="Add a building first"
            description="Create a building before adding apartments, shops, or offices."
            action={
              onOpenBuildings ? (
                <Button type="button" onClick={onOpenBuildings}>
                  Go to Buildings
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card
          title="Rooms"
          subtitle={
            filteredAndSorted.length === 1
              ? '1 room shown'
              : `${filteredAndSorted.length.toLocaleString()} rooms shown`
          }
          action={
            <div className="inline-actions">
              <RefreshButton label="Refresh rooms" busy={busy} onClick={() => void load()} />
              {!readOnly && manageableBuildings.length > 0 && (
                <Button
                  type="button"
                  onClick={() => {
                    setActiveRoom(null);
                    setMode('add');
                  }}
                >
                  <Plus size={15} aria-hidden="true" />
                  Add room
                </Button>
              )}
            </div>
          }
        >
          <FilterBar hasActiveFilters={hasActiveFilters} onClearFilters={clearFilters}>
            <Field label="Search rooms">
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search room, building, floor, or tenant…"
              />
            </Field>
            <Field label="Building">
              <Select
                value={buildingFilter}
                onChange={(e) => {
                  setBuildingFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All buildings</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Type">
              <Select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All types</option>
                <option value="apartment">Apartment</option>
                <option value="shop">Shop</option>
                <option value="office">Office</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="vacant">Vacant</option>
                <option value="reserved">Reserved</option>
                <option value="occupied">Occupied</option>
              </Select>
            </Field>
            <label className="confirm" style={{ alignSelf: 'flex-end', minHeight: 40 }}>
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
              />
              Show archived
            </label>
          </FilterBar>

          {pageRows.length === 0 ? (
            <Empty
              title={hasActiveFilters ? 'No rooms match your filters' : 'No rooms added yet'}
              description={
                hasActiveFilters
                  ? 'Clear or adjust your filters to see other rooms.'
                  : 'Add rooms to set rent, security deposit, and availability.'
              }
              action={
                hasActiveFilters ? (
                  <Button type="button" variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : !readOnly && manageableBuildings.length > 0 ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setActiveRoom(null);
                      setMode('add');
                    }}
                  >
                    Add room
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="table-scroll rooms-table-wrap">
                <table className="data-table rooms-table">
                  <thead>
                    <tr>
                      <th>{renderSortButton('name', 'Room')}</th>
                      <th>{renderSortButton('propertyName', 'Building')}</th>
                      <th>{renderSortButton('roomType', 'Type')}</th>
                      <th className="numeric">{renderSortButton('baseRent', 'Rent')}</th>
                      <th>{renderSortButton('status', 'Status')}</th>
                      <th>{renderSortButton('currentTenantName', 'Current tenant')}</th>
                      <th className="numeric">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((room) => {
                      const isArchived = room.state === 'archived' || room.propertyState === 'archived';
                      const statusLabel =
                        room.state === 'archived'
                          ? 'Archived'
                          : formatEnumLabel(room.occupancy);
                      const bedsBaths = formatBedsBaths(room);
                      const rowItems = buildRowMenuItems(room);
                      const showAssignBtn =
                        !isArchived &&
                        (room.occupancy === 'vacant' || room.occupancy === 'reserved') &&
                        room.canAssignLease &&
                        !readOnly &&
                        !room.draftLeaseId;
                      const showContinueLeaseBtn = !isArchived && Boolean(room.draftLeaseId && onOpenLease);
                      const showContinueMoveOutBtn =
                        !isArchived &&
                        room.occupancy === 'occupied' &&
                        Boolean(room.activeLeaseId) &&
                        Boolean(room.moveOutStarted);
                      const showUnassignBtn =
                        !isArchived &&
                        room.occupancy === 'occupied' &&
                        Boolean(room.activeLeaseId) &&
                        !room.moveOutStarted &&
                        room.canMoveOut &&
                        !readOnly;
                      return (
                        <tr key={room.id}>
                          <td data-label="Room">
                            <div className="rooms-cell-stack">
                              <strong>{room.name}</strong>
                              {room.floorWing && <small className="muted">Floor: {room.floorWing}</small>}
                            </div>
                          </td>
                          <td data-label="Building">{room.propertyName}</td>
                          <td data-label="Type">
                            <div className="rooms-cell-stack">
                              <span>{formatEnumLabel(room.roomType)}</span>
                              {bedsBaths !== '—' && <small className="muted">{bedsBaths}</small>}
                            </div>
                          </td>
                          <td data-label="Rent" className="numeric">
                            <div className="rooms-cell-stack rooms-cell-stack-end">
                              <span>{formatMoney(room.baseRent, room.currency)}</span>
                              <small className="muted">
                                Dep: {formatMoney(room.defaultDeposit, room.currency)}
                              </small>
                            </div>
                          </td>
                          <td data-label="Status">
                            <div className="rooms-status-cell">
                              <Badge>{statusLabel}</Badge>
                              {room.leaseExpiredOccupied && (
                                <small className="muted">Lease past end</small>
                              )}
                              {room.moveOutStarted && (
                                <small className="muted">Move-out started</small>
                              )}
                              {!room.activeLeaseId && room.draftLeaseId && (
                                <small className="muted">Draft lease</small>
                              )}
                            </div>
                          </td>
                          <td data-label="Current tenant">
                            {room.currentTenantName ?? <span className="muted">—</span>}
                          </td>
                          <td data-label="Actions" className="numeric">
                            <div className="rooms-row-actions">
                              {showAssignBtn && (
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  onClick={() => void openAssign(room)}
                                >
                                  Assign tenant
                                </Button>
                              )}
                              {showContinueLeaseBtn && (
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  variant="secondary"
                                  onClick={() => onOpenLease?.(room.draftLeaseId!)}
                                >
                                  Continue lease
                                </Button>
                              )}
                              {showContinueMoveOutBtn && (
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  variant="secondary"
                                  onClick={() => {
                                    setActiveRoom(room);
                                    setMode('unassign');
                                  }}
                                >
                                  Continue move-out
                                </Button>
                              )}
                              {showUnassignBtn && (
                                <Button
                                  type="button"
                                  className="btn-compact"
                                  variant="secondary"
                                  onClick={() => {
                                    setActiveRoom(room);
                                    setMode('unassign');
                                  }}
                                >
                                  Unassign tenant
                                </Button>
                              )}
                              <ActionMenu
                                iconOnly
                                portal
                                ariaLabel={`Actions for ${room.name}`}
                                items={rowItems}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="between rooms-pagination" style={{ marginTop: 12 }}>
                  <span className="muted">
                    Page {safePage} of {totalPages} ({filteredAndSorted.length} rooms)
                  </span>
                  <div className="inline-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {(mode === 'add' || (mode === 'edit' && activeRoom)) && (
        <RoomFormDrawer
          room={mode === 'edit' ? activeRoom : null}
          buildings={manageableBuildings}
          defaultBuildingId={defaultAddBuildingId}
          onCancel={() => {
            setMode(null);
            setActiveRoom(null);
          }}
          onSave={async (propertyId, input) => {
            try {
              await propertiesClient.unit(
                accountId,
                propertyId,
                mode === 'edit' ? activeRoom : null,
                input,
              );
              await afterMutation(mode === 'edit' ? 'Room updated.' : 'Room added.');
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
                  Your portfolio has reached the maximum self-serve room tier. Contact our sales
                  team to configure an Enterprise plan with unlimited active rooms.
                </p>
                <div className="inline-actions">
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
                    {Number(upgradePrompt.upgrade.price ?? 0).toLocaleString('en')} /{' '}
                    {upgradePrompt.upgrade.interval}
                  </strong>
                  {upgradePrompt.upgrade.savingPerIncludedUnit != null &&
                  upgradePrompt.upgrade.savingPerIncludedUnit > 0
                    ? ` — saving ${upgradePrompt.upgrade.currency} ${upgradePrompt.upgrade.savingPerIncludedUnit.toLocaleString('en')} per included room.`
                    : '.'}
                </p>
                <p className="muted">
                  Existing rooms, tenants, invoices, and payments remain fully accessible. Contact
                  the platform administrator or open Support to activate your upgrade.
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

      {mode === 'details' && activeRoom && (
        <Drawer
          title={`${activeRoom.name} · ${activeRoom.propertyName}`}
          description="Room specifications, default rent and deposit, and current occupancy."
          onClose={() => setMode(null)}
        >
          <dl className="invoice-calc-dl">
            <div>
              <dt>Building</dt>
              <dd>{activeRoom.propertyName}</dd>
            </div>
            <div>
              <dt>Floor</dt>
              <dd>{activeRoom.floorWing || 'Not set'}</dd>
            </div>
            <div>
              <dt>Room type</dt>
              <dd>{formatEnumLabel(activeRoom.roomType)}</dd>
            </div>
            {activeRoom.roomType === 'apartment' && (
              <div>
                <dt>Beds / baths</dt>
                <dd>{formatBedsBaths(activeRoom)}</dd>
              </div>
            )}
            <div>
              <dt>Rent</dt>
              <dd>{formatMoney(activeRoom.baseRent, activeRoom.currency)}</dd>
            </div>
            <div>
              <dt>Default security deposit</dt>
              <dd>{formatMoney(activeRoom.defaultDeposit, activeRoom.currency)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <Badge>
                  {activeRoom.state === 'archived'
                    ? 'Archived'
                    : formatEnumLabel(activeRoom.occupancy)}
                </Badge>
              </dd>
            </div>
            <div>
              <dt>Current tenant</dt>
              <dd>{activeRoom.currentTenantName ?? 'None'}</dd>
            </div>
          </dl>
        </Drawer>
      )}

      {mode === 'assign-inactive' && activeRoom && (
        <Drawer
          title="Building setup required"
          description={`Activate ${activeRoom.propertyName} before assigning a tenant to ${activeRoom.name}.`}
          onClose={() => setMode(null)}
        >
          <div className="form-fields">
            <Alert tone="info">
              <strong>{activeRoom.propertyName}</strong> is currently in draft setup. Complete its
              ownership arrangement and activate the building before creating a lease for{' '}
              <strong>{activeRoom.name}</strong>.
            </Alert>
            <div className="inline-actions">
              {onOpenBuildingSetup && (
                <Button
                  type="button"
                  onClick={() => {
                    const propertyId = activeRoom.propertyId;
                    setMode(null);
                    onOpenBuildingSetup(propertyId);
                  }}
                >
                  Go to Building setup
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={() => setMode(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {mode === 'assign' && activeRoom && (
        <LeaseForm
          key={`assign:${activeRoom.id}`}
          mode="create"
          options={assignOptions}
          lease={null}
          lockedRoom={{
            propertyId: activeRoom.propertyId,
            propertyName: activeRoom.propertyName,
            unitId: activeRoom.id,
            unitName: activeRoom.name,
            currency: activeRoom.currency,
            baseRent: activeRoom.baseRent,
            defaultDeposit: activeRoom.defaultDeposit,
          }}
          onAddTenant={
            canAddTenant
              ? async (input) => {
                  const tenant = await tenantsClient.create(accountId, input);
                  onChanged?.();
                  return tenant;
                }
              : undefined
          }
          onCancel={() => setMode(null)}
          onSave={async (input, _effective, activate) => {
            await handleAssignSave(input, activate === true);
          }}
        />
      )}

      {mode === 'assign-reservation' && pendingActivationLease && (
        <Drawer
          title="Convert eligible reservation"
          description={`Select an active reservation for ${pendingActivationLease.unitName} to convert during lease activation, or activate without converting.`}
          onClose={() => {
            setPendingActivationLease(null);
            setMode(null);
          }}
        >
          <Form
            submit="Activate lease"
            onCancel={() => {
              setPendingActivationLease(null);
              setMode(null);
            }}
            onSubmit={async (f) => {
              const chosenId = String(f.get('reservation') ?? '');
              const reservation = chosenId
                ? pendingActivationLease.conversionReservations?.find((r) => r.id === chosenId)
                : undefined;
              await leasesClient.activate(
                accountId,
                pendingActivationLease,
                'Initial lease created and activated',
                reservation ? { id: reservation.id, version: reservation.version } : undefined,
              );
              const label = `${pendingActivationLease.tenantName} in ${pendingActivationLease.propertyName} · ${pendingActivationLease.unitName}`;
              setPendingActivationLease(null);
              await afterMutation(`Lease created and activated for ${label}.`);
            }}
          >
            <Alert>
              A lease draft has been saved. Choose whether to convert an active reservation on this
              room before completing activation.
            </Alert>
            <Field label="Eligible reservation">
              <Select name="reservation" defaultValue={pendingActivationLease.conversionReservations?.[0]?.id ?? ''}>
                <option value="">Do not convert a reservation</option>
                {(pendingActivationLease.conversionReservations ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatDateRange(r.startOn, r.endExclusive)}
                  </option>
                ))}
              </Select>
            </Field>
          </Form>
        </Drawer>
      )}

      {mode === 'unassign' && activeRoom && activeRoom.activeLeaseId && (
        <UnassignTenantDrawer
          accountId={accountId}
          leaseId={activeRoom.activeLeaseId}
          roomLabel={`${activeRoom.propertyName} · ${activeRoom.name}`}
          timezone={activeRoom.propertyTimezone || timezone}
          canCloseMoveOut={canCloseMoveOut}
          canRecordPayment={canRecordPayment}
          canManageDeposit={canManageDeposit}
          readOnly={readOnly}
          onClose={() => setMode(null)}
          onUpdated={async () => {
            await load();
            onChanged?.();
          }}
          onCompleted={async () => {
            await afterMutation('Move-out financial closure completed and room released.');
          }}
        />
      )}

      {mode === 'reserve' && activeRoom && (
        <Drawer
          title="Reserve room"
          description={`Place a temporary hold on ${activeRoom.name} (${activeRoom.propertyName}).`}
          onClose={() => setMode(null)}
        >
          <Form
            submit="Create reservation"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const note = String(f.get('reason') ?? '').trim();
              await propertiesClient.reserve(accountId, activeRoom.propertyId, activeRoom.id, {
                startOn: String(f.get('start')),
                endExclusive: String(f.get('end')),
                expiresAt: new Date(String(f.get('expiry'))).toISOString(),
                reason: note || `Room ${activeRoom.name} reserved`,
              });
              await afterMutation(`Reservation created for ${activeRoom.name}.`);
            }}
          >
            <div className="form-grid">
              <DateInput
                label="Reservation starts"
                name="start"
                required
                defaultValue={todayInTimezone(activeRoom.propertyTimezone)}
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

      {mode === 'reservations' && activeRoom && (
        <Drawer
          wide
          title={`Reservations · ${activeRoom.name}`}
          description={`Active and historical holds for ${activeRoom.name} in ${activeRoom.propertyName}.`}
          onClose={() => setMode(null)}
        >
          <DataTable
            search={false}
            rows={reservations}
            empty={`No reservations for ${activeRoom.name}.`}
            emptyDescription="Use Reserve room from the room menu to hold this room for a prospective tenant."
            columns={[
              {
                label: 'Dates',
                render: (r) => (
                  <span>
                    <strong>{formatDateRange(r.startOn, r.endExclusive)}</strong>
                    <small>End date {formatDate(r.endExclusive)} not included</small>
                  </span>
                ),
              },
              { label: 'Expires', render: (r) => formatDateTime(r.expiresAt) },
              { label: 'Status', render: (r) => <Badge>{formatEnumLabel(r.state)}</Badge> },
              { label: 'Notes', render: (r) => r.reason },
              {
                label: 'Action',
                className: 'numeric',
                render: (r) =>
                  r.state === 'active' && activeRoom.manage && !readOnly ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setActiveReservation(r);
                        setMode('cancel-reservation');
                      }}
                    >
                      Cancel reservation
                    </Button>
                  ) : null,
              },
            ]}
          />
        </Drawer>
      )}

      {mode === 'cancel-reservation' && activeRoom && activeReservation && (
        <RoomReasonDrawer
          title="Cancel reservation"
          description="Release this hold and retain its original record in history."
          onCancel={() => setMode('reservations')}
          onSave={async (reason) => {
            await propertiesClient.cancel(
              accountId,
              activeRoom.propertyId,
              activeRoom.id,
              activeReservation,
              reason,
            );
            await afterMutation('Reservation cancelled.');
          }}
        />
      )}

      {mode === 'archive' && activeRoom && (
        <RoomReasonDrawer
          title={`Archive ${activeRoom.name}`}
          description="Archiving hides this room from new leases while preserving existing records and history."
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.archiveUnit(accountId, activeRoom.propertyId, activeRoom, reason);
            await afterMutation(`Archived ${activeRoom.name}.`);
          }}
        />
      )}

      {mode === 'delete' && activeRoom && (
        <RoomReasonDrawer
          title={`Delete ${activeRoom.name}`}
          description="Only rooms with no leases, reservations, financial records, or files can be permanently deleted."
          onCancel={() => setMode(null)}
          onSave={async (reason) => {
            await propertiesClient.deleteUnit(accountId, activeRoom.propertyId, activeRoom, reason);
            await afterMutation(`Deleted ${activeRoom.name}.`);
          }}
        />
      )}
    </section>
  );
}

function RoomFormDrawer({
  room,
  buildings,
  defaultBuildingId,
  onCancel,
  onSave,
}: {
  room: RoomRecord | null;
  buildings: Property[];
  defaultBuildingId: string;
  onCancel: () => void;
  onSave: (propertyId: string, input: UnitInput) => Promise<void>;
}) {
  const [propertyId, setPropertyId] = useState(room?.propertyId ?? defaultBuildingId);
  const [roomType, setRoomType] = useState<RoomType>(room?.roomType ?? 'apartment');

  const selectedBuilding = buildings.find((b) => b.id === propertyId);
  const currency = room?.currency ?? selectedBuilding?.currency ?? 'UGX';
  const isApartment = roomType === 'apartment';

  return (
    <Drawer
      title={room ? 'Edit room' : 'Add room'}
      description={`Save rent and default security deposit in the building currency (${currency}).`}
      onClose={onCancel}
    >
      <Form
        submit="Save room"
        onCancel={onCancel}
        onSubmit={async (f) => {
          const chosenPropertyId = room ? room.propertyId : propertyId;
          if (!chosenPropertyId) {
            throw new Error('Choose a building for this room.');
          }
          const payload: UnitInput = {
            name: String(f.get('name')).trim(),
            floorWing: String(f.get('floor') ?? '').trim(),
            roomType,
            ...(isApartment
              ? {
                  bedrooms:
                    f.get('bedrooms') === '' || f.get('bedrooms') === null
                      ? null
                      : Number(f.get('bedrooms')),
                  bathrooms:
                    f.get('bathrooms') === '' || f.get('bathrooms') === null
                      ? null
                      : String(f.get('bathrooms')),
                }
              : {}),
            baseRent: String(f.get('rent')).trim(),
            defaultDeposit: String(f.get('deposit')).trim(),
          };
          await onSave(chosenPropertyId, payload);
        }}
      >
        {room ? (
          <Field label="Building">
            <Input value={room.propertyName} readOnly disabled />
          </Field>
        ) : (
          <Field label="Building">
            <Select
              name="propertyId"
              required
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
            >
              <option value="">Choose a building</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.currency})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Room number or name">
          <Input name="name" required maxLength={100} defaultValue={room?.name} />
        </Field>
        <div className="form-grid">
          <Field label="Floor (optional)">
            <Input name="floor" maxLength={100} defaultValue={room?.floorWing ?? ''} />
          </Field>
          <Field label="Room type">
            <Select
              name="roomType"
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as RoomType)}
            >
              <option value="apartment">Apartment</option>
              <option value="shop">Shop</option>
              <option value="office">Office</option>
            </Select>
          </Field>
        </div>
        {isApartment && (
          <div className="form-grid">
            <Field label="Bedrooms (optional)">
              <Input
                name="bedrooms"
                type="number"
                min={0}
                step={1}
                defaultValue={room?.bedrooms ?? ''}
              />
            </Field>
            <Field label="Bathrooms (optional)">
              <Input
                name="bathrooms"
                type="number"
                min={0}
                max={999.9}
                step="0.1"
                defaultValue={room?.bathrooms ?? ''}
              />
            </Field>
          </div>
        )}
        <div className="form-grid">
          <Field label="Rent" hint={`In ${currency}`}>
            <Input name="rent" required inputMode="decimal" defaultValue={room?.baseRent ?? '0'} />
          </Field>
          <Field label="Default security deposit" hint={`In ${currency}`}>
            <Input
              name="deposit"
              required
              inputMode="decimal"
              defaultValue={room?.defaultDeposit ?? '0'}
            />
          </Field>
        </div>
      </Form>
    </Drawer>
  );
}

function RoomReasonDrawer({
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
        confirm="I confirm this change."
        onCancel={onCancel}
        onSubmit={async (f) => onSave(String(f.get('reason')).trim())}
      >
        <Field label="Reason for change">
          <Input name="reason" required minLength={3} maxLength={500} />
        </Field>
      </Form>
    </Drawer>
  );
}
