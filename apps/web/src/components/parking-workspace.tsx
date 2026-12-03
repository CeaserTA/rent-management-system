'use client';
import { useCallback, useEffect, useState } from 'react';
import { Banknote, Car, CheckCircle2, ParkingSquare, Plus, Settings2 } from 'lucide-react';
import { foundationClient } from '@/lib/foundation-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Input, PageHeading, Select } from './ui';

type BuildingParking = {
  id: string;
  name: string;
  currency: string;
  totalSlots: number;
  bookedSlots: number;
  availableSlots: number;
  defaultParkingRate: number | null;
};

type ParkingBooking = {
  id: string;
  propertyId: string;
  propertyName: string;
  tenantId: string;
  tenantName: string;
  slotsBooked: number;
  ratePerSlot: number;
  monthlyTotal: number;
  currency: string;
  startDate: string;
  endDate: string | null;
  status: 'active' | 'ended' | 'cancelled';
  bookedBy: 'landlord' | 'tenant';
  remarks: string | null;
  totalPaid: number;
};

type ParkingPayment = {
  id: string;
  bookingId: string;
  propertyName: string;
  tenantName: string;
  amount: number;
  currency: string;
  paymentDate: string;
  periodLabel: string;
  paymentMethod: string;
  reference: string | null;
  receiptNumber: string;
  remarks: string | null;
};

type ParkingOverview = {
  summary: {
    activeBookings: number;
    totalSlots: number;
    totalSlotsBooked: number;
    availableSlots: number;
    monthlyRevenue: number;
    currency: string;
  };
  buildings: BuildingParking[];
  tenants: { id: string; fullName: string; email: string }[];
  bookings: ParkingBooking[];
  payments: ParkingPayment[];
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

export function ParkingWorkspace({ accountId, readOnly = false }: { accountId: string; readOnly?: boolean }) {
  const [data, setData] = useState<ParkingOverview | null>(null);
  const [subTab, setSubTab] = useState<'bookings' | 'payments' | 'buildings'>('bookings');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Modals
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookPropId, setBookPropId] = useState('');
  const [bookTenantId, setBookTenantId] = useState('');
  const [bookSlots, setBookSlots] = useState('1');
  const [bookRate, setBookRate] = useState('');
  const [bookStart, setBookStart] = useState(todayIso);
  const [bookEnd, setBookEnd] = useState('');
  const [bookRemarks, setBookRemarks] = useState('');

  const [payBooking, setPayBooking] = useState<ParkingBooking | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIso);
  const [payPeriod, setPayPeriod] = useState(currentMonth);
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'mobile_money'>('cash');
  const [payRef, setPayRef] = useState('');
  const [payRemarks, setPayRemarks] = useState('');

  const [configBuilding, setConfigBuilding] = useState<BuildingParking | null>(null);
  const [cfgSlots, setCfgSlots] = useState('');
  const [cfgRate, setCfgRate] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await foundationClient.request<ParkingOverview>(`/accounts/${accountId}/parking`);
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNewBooking() {
    if (!data) return;
    const firstB = data.buildings.find((b) => b.availableSlots > 0) ?? data.buildings[0];
    setBookPropId(firstB?.id ?? '');
    setBookRate(firstB?.defaultParkingRate != null ? String(firstB.defaultParkingRate) : '');
    setBookTenantId(data.tenants[0]?.id ?? '');
    setBookSlots('1');
    setBookStart(todayIso());
    setBookEnd('');
    setBookRemarks('');
    setError('');
    setBookingOpen(true);
  }

  function openPaymentModal(b: ParkingBooking) {
    setPayBooking(b);
    setPayAmount(String(b.monthlyTotal));
    setPayDate(todayIso());
    setPayPeriod(currentMonth());
    setPayMethod('cash');
    setPayRef('');
    setPayRemarks('');
    setError('');
  }

  function openConfigModal(b: BuildingParking) {
    setConfigBuilding(b);
    setCfgSlots(String(b.totalSlots));
    setCfgRate(b.defaultParkingRate != null ? String(b.defaultParkingRate) : '');
    setError('');
  }

  async function submitBooking() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await foundationClient.request(`/accounts/${accountId}/parking/bookings`, {
        method: 'POST',
        body: JSON.stringify({
          propertyId: bookPropId,
          tenantId: bookTenantId,
          slotsBooked: Number(bookSlots),
          ratePerSlot: bookRate.trim() === '' ? undefined : Number(bookRate),
          startDate: bookStart,
          endDate: bookEnd.trim() || null,
          remarks: bookRemarks.trim() || null,
        }),
      });
      setBookingOpen(false);
      await load();
      setNotice('Parking booking created.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function updateBookingStatus(id: string, status: 'ended' | 'cancelled') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await foundationClient.request(`/accounts/${accountId}/parking/bookings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
      setNotice(`Parking booking ${status}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitPayment() {
    if (!payBooking) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await foundationClient.request<{ receiptNumber: string }>(`/accounts/${accountId}/parking/payments`, {
        method: 'POST',
        body: JSON.stringify({
          bookingId: payBooking.id,
          amount: Number(payAmount),
          paymentDate: payDate,
          periodLabel: payPeriod.trim(),
          paymentMethod: payMethod,
          reference: payRef.trim() || null,
          remarks: payRemarks.trim() || null,
        }),
      });
      setPayBooking(null);
      await load();
      setNotice(`Parking payment recorded (Receipt ${res.receiptNumber}).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitBuildingConfig() {
    if (!configBuilding) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await foundationClient.request(`/accounts/${accountId}/parking/buildings/${configBuilding.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          totalParkingSlots: cfgSlots.trim() === '' ? 0 : Number(cfgSlots),
          defaultParkingRate: cfgRate.trim() === '' ? null : Number(cfgRate),
        }),
      });
      setConfigBuilding(null);
      await load();
      setNotice(`Parking settings updated for ${configBuilding.name}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const selectedBookBuilding = data?.buildings.find((b) => b.id === bookPropId);
  const computedMonthly =
    Number(bookSlots || 0) > 0 && bookRate.trim() !== '' && Number(bookRate) >= 0
      ? Number(bookSlots) * Number(bookRate)
      : null;

  return (
    <section aria-label="Parking management">
      <div className="between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <PageHeading
          title="Parking Management"
          description="Track building parking slots, tenant bookings, and monthly parking payments."
        />
        {!readOnly && (
          <Button variant="primary" disabled={!data || busy} onClick={openNewBooking}>
            <Plus size={15} /> Book Parking
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      {!data && !error && <p role="status">Loading parking overview…</p>}

      {data && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 16,
              marginBottom: 18,
            }}
          >
            {[
              { label: 'Active Bookings', value: String(data.summary.activeBookings), icon: CheckCircle2, tint: '#e7f6f2', color: '#087a6d' },
              { label: 'Total Slots Booked', value: `${data.summary.totalSlotsBooked} / ${data.summary.totalSlots}`, icon: Car, tint: '#eef2ff', color: '#4338ca' },
              { label: 'Available Slots', value: String(data.summary.availableSlots), icon: ParkingSquare, tint: '#ecfdf5', color: '#047857' },
              {
                label: 'Monthly Parking Revenue',
                value: `${data.summary.currency} ${data.summary.monthlyRevenue.toLocaleString('en')}`,
                icon: Banknote,
                tint: '#fff7ed',
                color: '#c2410c',
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  style={{
                    background: '#fff',
                    border: '1px solid #e2eaee',
                    borderRadius: 14,
                    padding: '18px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, color: '#5b727d', marginBottom: 6 }}>{kpi.label}</div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#102d36', lineHeight: 1.1 }}>{kpi.value}</div>
                  </div>
                  <span
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 999,
                      background: kpi.tint,
                      color: kpi.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                </div>
              );
            })}
          </div>

          <div className="inline-actions" style={{ marginBottom: 16 }}>
            <Button variant={subTab === 'bookings' ? 'primary' : 'secondary'} onClick={() => setSubTab('bookings')}>
              Parking Bookings ({data.bookings.length})
            </Button>
            <Button variant={subTab === 'payments' ? 'primary' : 'secondary'} onClick={() => setSubTab('payments')}>
              Parking Payments ({data.payments.length})
            </Button>
            <Button variant={subTab === 'buildings' ? 'primary' : 'secondary'} onClick={() => setSubTab('buildings')}>
              Building Slots &amp; Rates ({data.buildings.length})
            </Button>
          </div>

          {subTab === 'bookings' && (
            <Card title="Parking bookings">
              <DataTable
                rows={data.bookings}
                columns={[
                  {
                    label: 'Tenant & Building',
                    render: (b) => (
                      <span>
                        <strong>{b.tenantName}</strong>
                        <small>
                          {b.propertyName} · {b.bookedBy === 'tenant' ? 'Self-booked' : 'Landlord-booked'}
                        </small>
                      </span>
                    ),
                  },
                  {
                    label: 'Slots & Rate',
                    render: (b) => (
                      <span>
                        <strong>{b.slotsBooked} slot(s)</strong>
                        <small>
                          {b.currency} {b.ratePerSlot.toLocaleString('en')} / slot
                        </small>
                      </span>
                    ),
                  },
                  {
                    label: 'Monthly Total',
                    render: (b) => (
                      <strong>
                        {b.currency} {b.monthlyTotal.toLocaleString('en')}
                      </strong>
                    ),
                  },
                  {
                    label: 'Dates',
                    render: (b) => `${b.startDate}${b.endDate ? ` → ${b.endDate}` : ' (ongoing)'}`,
                  },
                  {
                    label: 'Status',
                    render: (b) => (
                      <Badge tone={b.status === 'active' ? 'green' : b.status === 'cancelled' ? 'red' : 'neutral'}>
                        {b.status}
                      </Badge>
                    ),
                  },
                  {
                    label: 'Actions',
                    render: (b) =>
                      readOnly ? (
                        '—'
                      ) : (
                        <div className="inline-actions">
                          {b.status === 'active' && (
                            <>
                              <Button variant="primary" disabled={busy} onClick={() => openPaymentModal(b)}>
                                Pay
                              </Button>
                              <Button variant="secondary" disabled={busy} onClick={() => void updateBookingStatus(b.id, 'ended')}>
                                End
                              </Button>
                              <Button variant="danger" disabled={busy} onClick={() => void updateBookingStatus(b.id, 'cancelled')}>
                                Cancel
                              </Button>
                            </>
                          )}
                        </div>
                      ),
                  },
                ]}
              />
            </Card>
          )}

          {subTab === 'payments' && (
            <Card title="Parking payments">
              <DataTable
                rows={data.payments}
                columns={[
                  { label: 'Receipt', render: (p) => <strong>{p.receiptNumber}</strong> },
                  {
                    label: 'Tenant & Building',
                    render: (p) => (
                      <span>
                        <strong>{p.tenantName}</strong>
                        <small>{p.propertyName}</small>
                      </span>
                    ),
                  },
                  { label: 'Period', render: (p) => p.periodLabel },
                  {
                    label: 'Amount',
                    render: (p) => (
                      <strong>
                        {p.currency} {p.amount.toLocaleString('en')}
                      </strong>
                    ),
                  },
                  { label: 'Date & Method', render: (p) => `${p.paymentDate} · ${p.paymentMethod.replace('_', ' ')}` },
                  { label: 'Reference', render: (p) => p.reference ?? '—' },
                ]}
              />
            </Card>
          )}

          {subTab === 'buildings' && (
            <Card title="Building parking slots & default monthly rates">
              <DataTable
                rows={data.buildings}
                columns={[
                  { label: 'Building', render: (b) => <strong>{b.name}</strong> },
                  { label: 'Total Slots', render: (b) => String(b.totalSlots) },
                  { label: 'Booked', render: (b) => String(b.bookedSlots) },
                  {
                    label: 'Available',
                    render: (b) => <Badge tone={b.availableSlots > 0 ? 'green' : 'red'}>{b.availableSlots}</Badge>,
                  },
                  {
                    label: 'Default Rate / Slot',
                    render: (b) =>
                      b.defaultParkingRate !== null
                        ? `${b.currency} ${b.defaultParkingRate.toLocaleString('en')} / mo`
                        : 'Not set (required for tenant self-booking)',
                  },
                  {
                    label: 'Action',
                    render: (b) =>
                      readOnly ? (
                        '—'
                      ) : (
                        <Button variant="secondary" onClick={() => openConfigModal(b)}>
                          <Settings2 size={14} /> Configure
                        </Button>
                      ),
                  },
                ]}
              />
            </Card>
          )}
        </>
      )}

      {/* Book Parking Modal */}
      {bookingOpen && data && (
        <Drawer
          title="Book parking slot"
          description="Assign parking slots to a tenant. Slot availability is checked immediately."
          onClose={() => setBookingOpen(false)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Building">
              <Select
                value={bookPropId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBookPropId(id);
                  const b = data.buildings.find((x) => x.id === id);
                  setBookRate(b?.defaultParkingRate != null ? String(b.defaultParkingRate) : '');
                }}
              >
                {data.buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.availableSlots} of {b.totalSlots} available)
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tenant">
              <Select value={bookTenantId} onChange={(e) => setBookTenantId(e.target.value)}>
                {data.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} ({t.email})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Parking slots to book">
              <Input type="number" min={1} max={100} value={bookSlots} onChange={(e) => setBookSlots(e.target.value)} required />
            </Field>
            <Field label={`Monthly rate per slot (${selectedBookBuilding?.currency ?? 'UGX'})`}>
              <Input type="number" min={0} value={bookRate} onChange={(e) => setBookRate(e.target.value)} required />
            </Field>
            {computedMonthly !== null && (
              <div className="summary-line">
                <span>Total monthly parking payment</span>
                <strong>
                  {selectedBookBuilding?.currency ?? 'UGX'} {computedMonthly.toLocaleString('en')}
                </strong>
              </div>
            )}
            <Field label="Booking start date">
              <Input type="date" value={bookStart} onChange={(e) => setBookStart(e.target.value)} required />
            </Field>
            <Field label="Booking end date (optional)" hint="Leave blank for an ongoing monthly booking.">
              <Input type="date" value={bookEnd} onChange={(e) => setBookEnd(e.target.value)} />
            </Field>
            <Field label="Remarks (optional)" hint="e.g. Bay P-12, vehicle registration plate">
              <Input maxLength={500} value={bookRemarks} onChange={(e) => setBookRemarks(e.target.value)} />
            </Field>
            <div className="inline-actions">
              <Button disabled={busy || !bookPropId || !bookTenantId} onClick={() => void submitBooking()}>
                {busy ? 'Creating…' : 'Create booking'}
              </Button>
              <Button variant="secondary" onClick={() => setBookingOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Record Parking Payment Modal */}
      {payBooking && (
        <Drawer
          title="Record parking payment"
          description={`${payBooking.tenantName} · ${payBooking.propertyName} (${payBooking.slotsBooked} slot(s))`}
          onClose={() => setPayBooking(null)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label={`Amount (${payBooking.currency})`}>
              <Input type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
            </Field>
            <Field label="Payment date">
              <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
            </Field>
            <Field label="Billing period" hint="e.g. 2026-12 or December 2026">
              <Input maxLength={40} value={payPeriod} onChange={(e) => setPayPeriod(e.target.value)} required />
            </Field>
            <Field label="Payment method">
              <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as 'cash' | 'bank_transfer' | 'mobile_money')}>
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile money</option>
                <option value="bank_transfer">Bank transfer</option>
              </Select>
            </Field>
            <Field label="Reference (optional)">
              <Input maxLength={120} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Receipt or MoMo ref" />
            </Field>
            <Field label="Remarks (optional)">
              <Input maxLength={500} value={payRemarks} onChange={(e) => setPayRemarks(e.target.value)} />
            </Field>
            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void submitPayment()}>
                {busy ? 'Recording…' : 'Record payment'}
              </Button>
              <Button variant="secondary" onClick={() => setPayBooking(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}

      {/* Configure Building Parking Modal */}
      {configBuilding && (
        <Drawer
          title={`Parking settings: ${configBuilding.name}`}
          description="Set total parking slots and the default monthly rate used when tenants book available slots."
          onClose={() => setConfigBuilding(null)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Total parking slots">
              <Input type="number" min={0} value={cfgSlots} onChange={(e) => setCfgSlots(e.target.value)} />
            </Field>
            <Field label={`Default monthly rate per slot (${configBuilding.currency})`} hint="Required for tenant self-booking.">
              <Input type="number" min={0} value={cfgRate} onChange={(e) => setCfgRate(e.target.value)} />
            </Field>
            <div className="inline-actions">
              <Button disabled={busy} onClick={() => void submitBuildingConfig()}>
                {busy ? 'Saving…' : 'Save parking settings'}
              </Button>
              <Button variant="secondary" onClick={() => setConfigBuilding(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </section>
  );
}

export function TenantParkingSection({ accountId }: { accountId: string }) {
  const [data, setData] = useState<{
    buildings: BuildingParking[];
    bookings: Array<{
      id: string;
      propertyName: string;
      slotsBooked: number;
      ratePerSlot: number;
      monthlyTotal: number;
      currency: string;
      startDate: string;
      endDate: string | null;
      status: string;
      remarks: string | null;
    }>;
    payments: Array<{
      id: string;
      propertyName: string;
      amount: number;
      currency: string;
      paymentDate: string;
      periodLabel: string;
      receiptNumber: string;
    }>;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [propId, setPropId] = useState('');
  const [slots, setSlots] = useState('1');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await foundationClient.request<typeof data>(`/accounts/${accountId}/tenant-portal/parking`);
      setData(res);
    } catch {
      // ignore if tenant has no parking access yet
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return null;
  const bookable = data.buildings.filter((b) => b.availableSlots > 0 && b.defaultParkingRate !== null);
  const selected = data.buildings.find((b) => b.id === propId);

  return (
    <Card
      title="Parking"
      action={
        bookable.length > 0 && (
          <Button
            variant="primary"
            onClick={() => {
              setPropId(bookable[0].id);
              setSlots('1');
              setStartDate(todayIso());
              setEndDate('');
              setRemarks('');
              setError('');
              setOpen(true);
            }}
          >
            <Plus size={15} /> Book Parking Slot
          </Button>
        )
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      {data.buildings.length === 0 ? (
        <p className="muted">Parking booking is available once you have an active lease.</p>
      ) : (
        <>
          <p className="muted">
            {data.buildings
              .map(
                (b) =>
                  `${b.name}: ${b.availableSlots} slot(s) available` +
                  (b.defaultParkingRate !== null ? ` · ${b.currency} ${b.defaultParkingRate.toLocaleString('en')}/slot/mo` : ''),
              )
              .join(' | ')}
          </p>
          {data.bookings.length > 0 && (
            <DataTable
              search={false}
              rows={data.bookings}
              columns={[
                { label: 'Building', render: (b) => <strong>{b.propertyName}</strong> },
                { label: 'Slots', render: (b) => `${b.slotsBooked} slot(s)` },
                { label: 'Monthly Total', render: (b) => `${b.currency} ${b.monthlyTotal.toLocaleString('en')}` },
                { label: 'Dates', render: (b) => `${b.startDate}${b.endDate ? ` → ${b.endDate}` : ' (ongoing)'}` },
                { label: 'Status', render: (b) => <Badge tone={b.status === 'active' ? 'green' : 'neutral'}>{b.status}</Badge> },
              ]}
            />
          )}
        </>
      )}

      {open && (
        <Drawer
          title="Book a parking slot"
          description="Available slots are confirmed immediately at your building's monthly rate."
          onClose={() => setOpen(false)}
        >
          <div className="form-fields">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Building">
              <Select value={propId} onChange={(e) => setPropId(e.target.value)}>
                {bookable.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.availableSlots} available · {b.currency} {b.defaultParkingRate!.toLocaleString('en')}/mo)
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Number of slots">
              <Input type="number" min={1} max={selected?.availableSlots ?? 1} value={slots} onChange={(e) => setSlots(e.target.value)} required />
            </Field>
            {selected?.defaultParkingRate != null && (
              <div className="summary-line">
                <span>Total monthly payment</span>
                <strong>
                  {selected.currency} {(Number(slots || 0) * selected.defaultParkingRate).toLocaleString('en')}
                </strong>
              </div>
            )}
            <Field label="Start date">
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </Field>
            <Field label="End date (optional)">
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
            <Field label="Remarks (optional)" hint="e.g. Vehicle registration number">
              <Input maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </Field>
            <div className="inline-actions">
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    await foundationClient.request(`/accounts/${accountId}/tenant-portal/parking/bookings`, {
                      method: 'POST',
                      body: JSON.stringify({
                        propertyId: propId,
                        slotsBooked: Number(slots),
                        startDate,
                        endDate: endDate.trim() || null,
                        remarks: remarks.trim() || null,
                      }),
                    });
                    setOpen(false);
                    await load();
                    setNotice('Your parking slot is booked and active.');
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Booking…' : 'Confirm booking'}
              </Button>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Drawer>
      )}
    </Card>
  );
}
