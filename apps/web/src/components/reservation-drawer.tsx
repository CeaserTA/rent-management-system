'use client';

import { useEffect, useState } from 'react';
import { leasesClient, type LeaseOptions } from '@/lib/leases-client';
import { propertiesClient, type Reservation } from '@/lib/properties-client';
import { tenantsClient } from '@/lib/tenants-client';
import { NewLeaseTenant } from './lease-workspace';
import { Alert, Button, DateInput, Drawer, Field, Form, Input, Select } from './ui';

export function ReservationDrawer({
  accountId, propertyId, unitId, roomName, startDate, activeReservation, onClose, onSaved,
}: {
  accountId: string;
  propertyId: string;
  unitId: string;
  roomName: string;
  startDate: string;
  activeReservation?: Reservation | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [reservationTenants, setReservationTenants] = useState<LeaseOptions['tenants']>([]);
  const [reservationTenantId, setReservationTenantId] = useState('');
  const [tenantSearch, setTenantSearch] = useState('');
  const [addingReservationTenant, setAddingReservationTenant] = useState(false);
  const [canAddTenant, setCanAddTenant] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    void Promise.all([
      leasesClient.options(accountId),
      tenantsClient.capabilities(accountId).catch(() => null),
    ]).then(([options, capabilities]) => {
      if (!current) return;
      setReservationTenants(options.tenants);
      setCanAddTenant(Boolean(capabilities?.createTenant));
    }).catch((error: Error) => {
      if (current) setError(error.message);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [accountId]);

  return (
    <>
      <Drawer
        title={activeReservation ? 'Link reservation tenant' : 'Reserve room'}
        description={activeReservation
          ? `Assign a tenant to the existing hold on ${roomName}.`
          : `Place a temporary hold on ${roomName}.`}
        onClose={onClose}
      >
        {loading && <p role="status">Loading tenants...</p>}
        {error && <Alert tone="error">{error}</Alert>}
        {!loading && !error && <Form
          submit={activeReservation ? 'Link tenant' : 'Create reservation'}
          onCancel={onClose}
          onSubmit={async (f) => {
            if (activeReservation) {
              await propertiesClient.linkReservationTenant(accountId, propertyId, unitId, activeReservation, reservationTenantId);
              await onSaved('Tenant linked to the room reservation.');
              return;
            }
            const note = String(f.get('reason') ?? '').trim();
            await propertiesClient.reserve(accountId, propertyId, unitId, {
              tenantId: reservationTenantId,
              startOn: String(f.get('start')),
              endExclusive: String(f.get('end')),
              expiresAt: new Date(String(f.get('expiry'))).toISOString(),
              reason: note || `Room ${roomName} reserved`,
            });
            await onSaved(`Reservation created for ${roomName}.`);
          }}
        >
          <Field label="Find a tenant">
            <Input value={tenantSearch} onChange={(event) => setTenantSearch(event.target.value)} placeholder="Search by name" />
          </Field>
          <Field label="Reserved for">
            <Select required value={reservationTenantId} onChange={(event) => setReservationTenantId(event.target.value)}>
              <option value="">Select a tenant</option>
              {reservationTenants.filter((tenant) =>
                tenant.id === reservationTenantId || tenant.fullName.toLowerCase().includes(tenantSearch.trim().toLowerCase()),
              ).map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.fullName}</option>)}
            </Select>
          </Field>
          {canAddTenant && (
            <Button type="button" variant="secondary" onClick={() => setAddingReservationTenant(true)}>
              Add new tenant
            </Button>
          )}
          {!activeReservation && <>
            <div className="form-grid">
              <DateInput
                label="Reservation starts"
                name="start"
                required
                defaultValue={startDate}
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
          </>}
        </Form>}
      </Drawer>
      {addingReservationTenant && (
        <NewLeaseTenant
          onCancel={() => setAddingReservationTenant(false)}
          onSave={async (input) => {
            const tenant = await tenantsClient.create(accountId, input);
            setReservationTenants((items) => [...items, tenant]);
            setReservationTenantId(tenant.id);
            setTenantSearch('');
            setAddingReservationTenant(false);
          }}
        />
      )}

    </>
  );
}
