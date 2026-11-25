'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useStore } from './store';
import { Alert, Button, Drawer, Field, FilePicker, Form, Input, KV, Select } from './ui';
import {
  addDays,
  addMonths,
  allocate,
  amountInput,
  balance,
  DEMO_DATE,
  depositHeld,
  id,
  money,
  nextPeriod,
  propertyForLease,
  round,
  schedule,
} from '@/lib/domain';
import type {
  Attachment,
  Cycle,
  DepositEntry,
  Lease,
  Member,
  MoveOut,
  Payment,
  Property,
  Request,
  Share,
  Tenant,
  Unit,
} from '@/lib/types';
export type EditorKind =
  | 'property'
  | 'ownership'
  | 'unit'
  | 'tenant'
  | 'lease'
  | 'renewal'
  | 'amendment'
  | 'payment'
  | 'deposit'
  | 'expense'
  | 'correction'
  | 'member'
  | 'moveout'
  | 'invoice'
  | 'transfer';
export interface EditorProps {
  kind: EditorKind;
  targetId?: string;
  parentId?: string;
  onClose: () => void;
}
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Number(f.get(k));
export function Editor(props: EditorProps) {
  const titles: Record<EditorKind, string> = {
    property: props.targetId ? 'Edit property' : 'Add property',
    ownership: 'New ownership arrangement',
    unit: props.targetId ? 'Edit unit' : 'Add unit',
    tenant: props.targetId ? 'Edit tenant' : 'Add tenant',
    lease: 'Create lease',
    renewal: 'Create linked renewal',
    amendment: 'Add lease amendment',
    payment: 'Record cash payment',
    deposit: 'Deposit transaction',
    expense: 'Record property expense',
    correction: 'Controlled correction',
    member: props.targetId ? 'Manage access' : 'Invite team member',
    moveout: 'Move-out review',
    invoice: 'Issue invoice preview',
    transfer: 'Transfer renewal deposit',
  };
  return (
    <Drawer
      title={titles[props.kind]}
      onClose={props.onClose}
      wide={['lease', 'renewal', 'payment', 'ownership'].includes(props.kind)}
    >
      <EditorBody {...props} />
    </Drawer>
  );
}
function EditorBody({ kind, targetId, parentId, onClose }: EditorProps) {
  const { state: s, session, change } = useStore();
  const a = session!.accountId,
    account = s.accounts[0],
    landlord = session!.role === 'Landlord';
  const [files, setFiles] = useState<Attachment[]>([]);
  const property = s.properties.find((p) => p.id === targetId);
  const tenant = s.tenants.find((t) => t.id === targetId);
  const initialLease = s.leases.find((l) => l.id === targetId);
  const [shares, setShares] = useState<Share[]>(
    property?.owners.at(-1)?.shares ?? [{ party: account.principal, percent: 100 }],
  );
  const [lease, setLease] = useState<Lease>(() => {
    const base: Lease = initialLease
      ? {
          ...initialLease,
          id: id('LSE'),
          predecessor: initialLease.id,
          start: addDays(initialLease.end || DEMO_DATE, 1),
          end: addMonths(initialLease.end || DEMO_DATE, 12),
          status: 'Draft',
          amendments: [],
          documents: [],
        }
      : {
          id: id('LSE'),
          accountId: a,
          tenantId: s.tenants[0]?.id ?? '',
          unitId:
            parentId ??
            s.units.find((u) => !s.leases.some((l) => l.unitId === u.id && l.status === 'Active'))
              ?.id ??
            s.units[0]?.id ??
            '',
          start: DEMO_DATE,
          end: addDays(addMonths(DEMO_DATE, 12), -1),
          rent: 850000,
          deposit: 850000,
          cycle: 'Monthly',
          dueDay: 5,
          grace: 5,
          lateFeeType: 'Percent',
          lateFee: 5,
          status: 'Draft',
          amendments: [],
          documents: [],
          proration: 'Daily',
        };
    return base;
  });
  const [payTenant, setPayTenant] = useState(parentId ?? s.tenants[0]?.id ?? '');
  const matchingProps = s.properties.filter((p) =>
    s.leases.some((l) => l.tenantId === payTenant && propertyForLease(s, l).id === p.id),
  );
  const [payProperty, setPayProperty] = useState(matchingProps[0]?.id ?? '');
  const [payAmount, setPayAmount] = useState(0),
    [payKind, setPayKind] = useState<Payment['kind']>('Ordinary'),
    [override, setOverride] = useState(false),
    [firstInvoice, setFirstInvoice] = useState('');
  const [depositLease, setDepositLease] = useState(parentId ?? s.leases[0]?.id ?? ''),
    [depositKind, setDepositKind] = useState<DepositEntry['kind']>('Receipt');
  const [correctionKind, setCorrectionKind] = useState<Request['type']>(
    parentId === 'invoice'
      ? 'Write-off'
      : parentId === 'tenant'
        ? 'Identity exception'
        : parentId === 'deposit'
          ? 'Deposit refund'
          : 'Reversal',
  );
  const [correctionTarget, setCorrectionTarget] = useState(targetId ?? '');
  const [billingPeriod, setBillingPeriod] = useState('');
  const [selectedLease, setSelectedLease] = useState(
    initialLease?.id ?? s.leases.find((l) => l.status === 'Active')?.id ?? '',
  );
  const move = s.moveOuts.find((m) => m.leaseId === selectedLease);
  const [memberRole, setMemberRole] = useState<Member['role']>(
    s.members.find((m) => m.id === targetId)?.role ?? 'Assistant',
  );
  async function done(command: Parameters<typeof change>[0]) {
    await change(command);
    onClose();
  }
  if (kind === 'property' || kind === 'ownership')
    return (
      <Form
        onCancel={onClose}
        submit={
          kind === 'ownership'
            ? 'Save new arrangement'
            : property
              ? 'Save property'
              : 'Add property'
        }
        onSubmit={async (f) => {
          const value: Property =
            kind === 'ownership'
              ? {
                  ...property!,
                  owners: [...property!.owners, { effective: str(f, 'effective'), shares }],
                }
              : {
                  id: property?.id ?? id('PROP'),
                  accountId: a,
                  name: str(f, 'name'),
                  address: str(f, 'address'),
                  type: str(f, 'type'),
                  currency: (str(f, 'currency') ||
                    property?.currency ||
                    account.currency) as Property['currency'],
                  archived: f.has('archived'),
                  owners: property?.owners ?? [
                    {
                      effective: str(f, 'effective'),
                      shares: shares.map((x) => ({
                        ...x,
                        partyId: x.partyId ?? x.party.toLowerCase().trim(),
                      })),
                    },
                  ],
                };
          await done({ type: 'property', value });
        }}
      >
        {kind === 'property' && (
          <>
            <Field label="Property name">
              <Input
                name="name"
                required
                defaultValue={property?.name}
                placeholder="e.g. Riverside Apartments"
              />
            </Field>
            <Field label="Address / location">
              <Input
                name="address"
                required
                defaultValue={property?.address}
                placeholder="Area, city"
              />
            </Field>
            <div className="form-grid">
              <Field label="Property type">
                <Select name="type" defaultValue={property?.type ?? 'Apartments'}>
                  {['Apartments', 'Single-family', 'Commercial', 'Compound', 'Other'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Currency"
                hint={property ? 'Currency is fixed once the property is created.' : undefined}
              >
                <Select
                  name="currency"
                  disabled={!!property}
                  defaultValue={property?.currency ?? account.currency}
                >
                  <option>UGX</option>
                  <option>USD</option>
                </Select>
              </Field>
            </div>
          </>
        )}
        {(kind === 'ownership' || !property) && (
          <>
            <Alert>
              Use one owner at 100%, or distinct positive joint shares totaling 100%. The operating
              landlord must be included.
            </Alert>
            <Field label="Effective date">
              <Input
                name="effective"
                type="date"
                required
                defaultValue={DEMO_DATE}
                min={property ? addDays(property.owners.at(-1)!.effective, 1) : undefined}
              />
            </Field>
            <div className="ownership-edit">
              {shares.map((share, i) => (
                <div className="share-row" key={i}>
                  <Field label={'Owner ' + (i + 1)}>
                    <Input
                      required
                      value={share.party}
                      onChange={(e) =>
                        setShares(
                          shares.map((s, n) => (n === i ? { ...s, party: e.target.value } : s)),
                        )
                      }
                    />
                  </Field>
                  <Field label="Share (%)">
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="100"
                      required
                      value={share.percent}
                      onChange={(e) =>
                        setShares(
                          shares.map((s, n) =>
                            n === i ? { ...s, percent: Number(e.target.value) } : s,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={'Remove owner ' + (i + 1)}
                    disabled={shares.length === 1}
                    onClick={() => setShares(shares.filter((_, n) => n !== i))}
                  >
                    <Trash2 size={17} />
                  </Button>
                </div>
              ))}
              <div className="between">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShares([...shares, { party: '', percent: 0 }])}
                >
                  <Plus size={16} />
                  Add owner
                </Button>
                <strong>Total {shares.reduce((n, s) => n + s.percent, 0).toFixed(2)}%</strong>
              </div>
              {shares.map((share, i) => (
                <div className="owner-contact" key={i}>
                  <h3>{share.party || 'Owner'} · contact & identity metadata</h3>
                  <div className="form-grid">
                    <Field label={'Owner ' + (i + 1) + ' email'}>
                      <Input
                        type="email"
                        value={share.email ?? ''}
                        onChange={(e) =>
                          setShares(
                            shares.map((x, n) => (n === i ? { ...x, email: e.target.value } : x)),
                          )
                        }
                      />
                    </Field>
                    <Field label={'Owner ' + (i + 1) + ' phone'}>
                      <Input
                        type="tel"
                        value={share.phone ?? ''}
                        onChange={(e) =>
                          setShares(
                            shares.map((x, n) => (n === i ? { ...x, phone: e.target.value } : x)),
                          )
                        }
                      />
                    </Field>
                  </div>
                  <Field
                    label={'Owner ' + (i + 1) + ' identity reference'}
                    hint="Synthetic metadata only. Private verification belongs to the backend."
                  >
                    <Input
                      value={share.identification ?? ''}
                      onChange={(e) =>
                        setShares(
                          shares.map((x, n) =>
                            n === i ? { ...x, identification: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </Field>
                </div>
              ))}
            </div>
          </>
        )}
        {property && kind === 'property' && (
          <label className="confirm">
            <input type="checkbox" name="archived" defaultChecked={property.archived} />
            <span>Archive this property (requires no active tenancies)</span>
          </label>
        )}
      </Form>
    );
  if (kind === 'unit') {
    const u = s.units.find((u) => u.id === targetId);
    return (
      <Form
        onCancel={onClose}
        onSubmit={async (f) => {
          await done({
            type: 'unit',
            value: {
              id: u?.id ?? id('UNIT'),
              accountId: a,
              propertyId: str(f, 'property'),
              name: str(f, 'name'),
              bedrooms: num(f, 'bedrooms'),
              rent: amountInput(f.get('rent')),
              reserved: f.has('reserved'),
              floor: str(f, 'floor'),
              bathrooms: num(f, 'bathrooms'),
              defaultDeposit: num(f, 'defaultDeposit'),
            },
          });
        }}
      >
        <Field label="Property">
          <Select name="property" defaultValue={u?.propertyId ?? parentId}>
            {s.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit name">
          <Input name="name" required defaultValue={u?.name} placeholder="e.g. A-03" />
        </Field>
        <div className="form-grid">
          <Field label="Bedrooms">
            <Input name="bedrooms" type="number" min="0" required defaultValue={u?.bedrooms ?? 1} />
          </Field>
          <Field label="Base rent per cycle">
            <Input
              name="rent"
              type="number"
              min="0.01"
              step="any"
              required
              defaultValue={u?.rent ?? 850000}
            />
          </Field>
        </div>
        <div className="form-grid">
          <Field label="Floor / wing (optional)">
            <Input name="floor" defaultValue={u?.floor} />
          </Field>
          <Field label="Bathrooms">
            <Input
              name="bathrooms"
              type="number"
              min="0"
              required
              defaultValue={u?.bathrooms ?? 1}
            />
          </Field>
          <Field label="Default security deposit">
            <Input
              name="defaultDeposit"
              type="number"
              min="0"
              step="any"
              required
              defaultValue={u?.defaultDeposit ?? u?.rent ?? 850000}
            />
          </Field>
        </div>
        <label className="confirm">
          <input type="checkbox" name="reserved" defaultChecked={u?.reserved} />
          <span>Reserve this unit</span>
        </label>
      </Form>
    );
  }
  if (kind === 'tenant')
    return (
      <Form
        onCancel={onClose}
        onSubmit={async (f) => {
          await done({
            type: 'tenant',
            value: {
              id: tenant?.id ?? id('TEN'),
              accountId: a,
              name: str(f, 'name'),
              email: str(f, 'email'),
              phone: str(f, 'phone'),
              identity: str(f, 'identity') as Tenant['identity'],
              identityNote: str(f, 'note'),
              identifier: str(f, 'identifier'),
              identityType: str(f, 'identityType') as Tenant['identityType'],
              status: str(f, 'status') as Tenant['status'],
              verifiedOn: str(f, 'identity') === 'Pending' ? undefined : DEMO_DATE,
              verifiedBy: str(f, 'identity') === 'Pending' ? undefined : session!.role,
              documents: files.length ? files : tenant?.documents,
            },
          });
        }}
      >
        <Field label="Full name">
          <Input name="name" required defaultValue={tenant?.name} />
        </Field>
        <Field label="Phone number">
          <Input
            name="phone"
            type="tel"
            pattern="[+0-9 ()-]{7,20}"
            defaultValue={tenant?.phone}
            placeholder="+256…"
          />
        </Field>
        <Field label="Email address">
          <Input name="email" type="email" defaultValue={tenant?.email} />
        </Field>
        <div className="form-grid">
          <Field label="Tenant status">
            <Select name="status" defaultValue={tenant?.status ?? 'Prospect'}>
              {['Prospect', 'Active', 'Notice given', 'Past', 'Blacklisted'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Identity document type">
            <Select name="identityType" defaultValue={tenant?.identityType ?? 'National ID'}>
              <option>National ID</option>
              <option>Passport</option>
            </Select>
          </Field>
        </div>
        <Field
          label="National ID / passport identifier"
          hint="Use a fictional identifier only. Real identity data requires the secure backend."
        >
          <Input
            name="identifier"
            defaultValue={tenant?.identifier}
            placeholder="SAMPLE-ID-001"
            autoComplete="off"
          />
        </Field>
        <Field label="Identity verification">
          <Select name="identity" defaultValue={tenant?.identity ?? 'Pending'}>
            <option>Pending</option>
            <option>Verified</option>
            {landlord && <option>Exception</option>}
          </Select>
        </Field>
        <Field
          label="Verification basis / exception reason"
          hint="Record the check performed. Use synthetic notes in this preview."
        >
          <textarea name="note" defaultValue={tenant?.identityNote} rows={3} />
        </Field>
        <FilePicker onChange={setFiles} label="Identity evidence preview" />
        {files.length > 0 && (
          <Alert>
            Evidence is not uploaded or verified. Only metadata and your verification note will be
            saved.
          </Alert>
        )}
      </Form>
    );
  if (kind === 'lease' || kind === 'renewal') {
    const update = <K extends keyof Lease>(k: K, v: Lease[K]) => setLease({ ...lease, [k]: v });
    const currency =
      s.properties.find((p) => p.id === s.units.find((u) => u.id === lease.unitId)?.propertyId)
        ?.currency ?? account.currency;
    return (
      <Form
        onCancel={onClose}
        submit="Save lease draft"
        onSubmit={() => done({ type: 'lease', value: { ...lease, documents: files } })}
      >
        <div className="form-grid">
          <Field label="Tenant">
            <Select
              required
              value={lease.tenantId}
              onChange={(e) => update('tenantId', e.target.value)}
              disabled={kind === 'renewal'}
            >
              <option value="">Select tenant</option>
              {s.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.identity}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Property / unit">
            <Select
              required
              value={lease.unitId}
              onChange={(e) => {
                const u = s.units.find((u) => u.id === e.target.value)!;
                setLease({
                  ...lease,
                  unitId: u.id,
                  rent: u.rent,
                  deposit: u.defaultDeposit ?? u.rent,
                });
              }}
            >
              <option value="">Select unit</option>
              {s.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {s.properties.find((p) => p.id === u.propertyId)?.name} · {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Start date">
            <Input
              type="date"
              required
              value={lease.start}
              onChange={(e) => update('start', e.target.value)}
            />
          </Field>
          <Field label="End date (optional)">
            <Input
              type="date"
              min={lease.start}
              value={lease.end}
              onChange={(e) => update('end', e.target.value)}
            />
          </Field>
          <Field label={'Rent per billing cycle (' + currency + ')'}>
            <Input
              type="number"
              min="0.01"
              step="any"
              required
              value={lease.rent}
              onChange={(e) => update('rent', Number(e.target.value))}
            />
          </Field>
          <Field label="Expected security deposit">
            <Input
              type="number"
              min="0"
              step="any"
              required
              value={lease.deposit}
              onChange={(e) => update('deposit', Number(e.target.value))}
            />
          </Field>
          <Field label="Billing cycle">
            <Select value={lease.cycle} onChange={(e) => update('cycle', e.target.value as Cycle)}>
              {['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Due day (weekly uses period start)">
            <Input
              type="number"
              min="1"
              max="31"
              value={lease.dueDay}
              onChange={(e) => update('dueDay', Number(e.target.value))}
            />
          </Field>
          <Field label="Grace days">
            <Input
              type="number"
              min="0"
              max="90"
              value={lease.grace}
              onChange={(e) => update('grace', Number(e.target.value))}
            />
          </Field>
          <Field label="Partial-period treatment">
            <Select
              value={lease.proration}
              onChange={(e) => update('proration', e.target.value as Lease['proration'])}
            >
              <option value="Daily">Daily proration</option>
              <option value="None">No proration (full period)</option>
            </Select>
          </Field>
          <Field label="One-time late fee type">
            <Select
              value={lease.lateFeeType}
              onChange={(e) => update('lateFeeType', e.target.value as Lease['lateFeeType'])}
            >
              <option>Fixed</option>
              <option>Percent</option>
            </Select>
          </Field>
          <Field label="Late fee amount / percentage">
            <Input
              type="number"
              min="0"
              step="any"
              value={lease.lateFee}
              onChange={(e) => update('lateFee', Number(e.target.value))}
            />
          </Field>
        </div>
        <FilePicker onChange={setFiles} label="Lease agreement preview" />
        <h3>Billing schedule preview</h3>
        <p className="muted">
          Invoices issue seven days before each period. Activation checks tenant identity and
          occupancy.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Issue date</th>
                <th>Due date</th>
                <th className="numeric">Rent</th>
              </tr>
            </thead>
            <tbody>
              {lease.start &&
                lease.end &&
                schedule(lease, 4).map((r) => (
                  <tr key={r.start}>
                    <td>
                      {r.start}
                      <small>to {r.end}</small>
                    </td>
                    <td>{r.issued}</td>
                    <td>{r.due}</td>
                    <td className="numeric">{money(round(r.amount, currency), currency)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {kind === 'renewal' && (
          <Alert>
            This draft is linked to {initialLease?.id}. Deposit carryover is a separate paired
            transfer, without new cash.
          </Alert>
        )}
      </Form>
    );
  }
  if (kind === 'amendment')
    return (
      <Form
        onCancel={onClose}
        confirm="I confirm these future terms and have recorded a reason."
        onSubmit={async (f) => {
          const effective = str(f, 'effective');
          if (effective < DEMO_DATE || (initialLease!.end && effective > initialLease!.end))
            throw new Error('Use a future date within the active lease.');
          await done({
            type: 'lease',
            value: {
              ...initialLease!,
              amendments: [
                ...initialLease!.amendments,
                { effective, rent: amountInput(f.get('rent')), reason: str(f, 'reason') },
              ],
            },
          });
        }}
      >
        <Alert>
          Existing invoices retain their original calculation. New terms apply to future billing
          previews.
        </Alert>
        <Field label="Effective date">
          <Input name="effective" type="date" min={DEMO_DATE} max={initialLease?.end} required />
        </Field>
        <Field label="New rent per cycle">
          <Input
            name="rent"
            type="number"
            min="0.01"
            step="any"
            required
            defaultValue={initialLease?.rent}
          />
        </Field>
        <Field label="Amendment reason">
          <textarea name="reason" required rows={3} />
        </Field>
      </Form>
    );
  if (kind === 'payment') {
    const prop = s.properties.find((p) => p.id === payProperty);
    const unpaid = s.invoices.filter((i) => {
      const l = s.leases.find((l) => l.id === i.leaseId);
      return (
        l?.tenantId === payTenant && propertyForLease(s, l).id === payProperty && balance(i) > 0
      );
    });
    const order =
      override && firstInvoice
        ? [firstInvoice, ...unpaid.map((i) => i.id).filter((i) => i !== firstInvoice)]
        : undefined;
    const preview = allocate(s, a, payTenant, payProperty, payAmount, order);
    return (
      <Form
        onCancel={onClose}
        submit="Confirm cash receipt"
        confirm="I confirm this cash was received. This preview does not post to a real ledger."
        onSubmit={async (f) => {
          if (!prop) throw new Error('Select the tenant’s rental property.');
          await done({
            type: 'payment',
            value: {
              id: id('RCT'),
              accountId: a,
              tenantId: payTenant,
              propertyId: payProperty,
              currency: prop.currency,
              amount: round(amountInput(f.get('amount')), prop.currency),
              date: str(f, 'date'),
              reference: str(f, 'reference'),
              kind: payKind,
              period: payKind === 'Advance' ? str(f, 'period') : undefined,
            },
            override: order,
            reason: str(f, 'reason'),
          });
        }}
      >
        <Alert>
          Cash only. Funds stay within this landlord account, tenant, property and currency.
          Deposits use their separate ledger.
        </Alert>
        <div className="form-grid">
          <Field label="Tenant">
            <Select
              required
              value={payTenant}
              onChange={(e) => {
                setPayTenant(e.target.value);
                setPayProperty(
                  s.leases
                    .filter((l) => l.tenantId === e.target.value)
                    .map((l) => propertyForLease(s, l).id)[0] ?? '',
                );
              }}
            >
              {s.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Rental property">
            <Select required value={payProperty} onChange={(e) => setPayProperty(e.target.value)}>
              <option value="">Select property</option>
              {matchingProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.currency}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={'Cash amount (' + (prop?.currency ?? 'UGX') + ')'}>
            <Input
              type="number"
              min="0.01"
              step="any"
              name="amount"
              required
              value={payAmount || ''}
              onChange={(e) => setPayAmount(Number(e.target.value))}
            />
          </Field>
          <Field label="Date received">
            <Input type="date" name="date" required defaultValue={DEMO_DATE} max={DEMO_DATE} />
          </Field>
          <Field label="Cash reference">
            <Input name="reference" required placeholder="Unique cashbook reference" />
          </Field>
          <Field label="Funds purpose">
            <Select value={payKind} onChange={(e) => setPayKind(e.target.value as Payment['kind'])}>
              <option value="Ordinary">Current rent / ordinary credit</option>
              <option value="Advance">Designated future advance</option>
            </Select>
          </Field>
        </div>
        {payKind === 'Advance' ? (
          <>
            <Field label="Reserved future period start">
              <Input type="date" name="period" min={addDays(DEMO_DATE, 1)} required />
            </Field>
            <Alert>
              The full amount remains a designated advance until its reserved period is billed. It
              is separate from ordinary credit.
            </Alert>
          </>
        ) : (
          <>
            <h3>Allocation preview</h3>
            <p className="muted">
              Oldest invoice first. Within each invoice: rent, other charges, then late fee.
            </p>
            {preview.allocations.length ? (
              <KV
                items={preview.allocations.map(
                  (x) => [x.invoiceId, money(x.amount, prop?.currency)] as [string, string],
                )}
              />
            ) : (
              <p className="muted">No invoice allocation for this amount.</p>
            )}
            <div className="summary-line">
              <span>Remaining ordinary credit</span>
              <strong>{money(preview.credit, prop?.currency)}</strong>
            </div>
            {landlord && unpaid.length > 1 && (
              <>
                <label className="confirm">
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(e) => setOverride(e.target.checked)}
                  />
                  <span>Override invoice order</span>
                </label>
                {override && (
                  <>
                    <Field label="Allocate to this invoice first">
                      <Select
                        value={firstInvoice}
                        onChange={(e) => setFirstInvoice(e.target.value)}
                        required
                      >
                        <option value="">Choose invoice</option>
                        {unpaid.map((i) => (
                          <option key={i.id}>{i.id}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Override reason">
                      <textarea name="reason" required rows={2} />
                    </Field>
                  </>
                )}
              </>
            )}
          </>
        )}
      </Form>
    );
  }
  if (kind === 'deposit')
    return (
      <Form
        onCancel={onClose}
        submit="Confirm deposit entry"
        confirm="I confirm this separate deposit transaction and the recorded reason."
        onSubmit={async (f) => {
          if (depositKind === 'Refund' && !landlord) {
            await done({
              type: 'request',
              value: {
                id: id('REQ'),
                accountId: a,
                targetId: depositLease,
                type: 'Deposit refund',
                amount: amountInput(f.get('amount')),
                reason: str(f, 'reason'),
                by: session!.role,
                status: 'Pending',
              },
            });
            return;
          }
          await done({
            type: 'deposit',
            value: {
              id: id('DEP'),
              accountId: a,
              leaseId: depositLease,
              kind: depositKind,
              amount: amountInput(f.get('amount')),
              date: str(f, 'date'),
              reason: str(f, 'reason'),
              reference: str(f, 'reference'),
            },
          });
        }}
      >
        <Field label="Lease">
          <Select value={depositLease} onChange={(e) => setDepositLease(e.target.value)}>
            {s.leases.map((l) => (
              <option key={l.id} value={l.id}>
                {l.id} · {s.tenants.find((t) => t.id === l.tenantId)?.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="summary-line">
          Deposit held{' '}
          <strong>
            {money(
              depositHeld(s, depositLease),
              s.leases.find((l) => l.id === depositLease)
                ? propertyForLease(
                    s,
                    s.leases.find((l) => l.id === depositLease)!,
                  ).currency
                : account.currency,
            )}
          </strong>
        </div>
        <Field label="Transaction">
          <Select
            value={depositKind}
            onChange={(e) => setDepositKind(e.target.value as DepositEntry['kind'])}
          >
            <option>Receipt</option>
            {landlord && <option>Deduction</option>}
            <option>Refund</option>
          </Select>
        </Field>
        <Field label="Amount">
          <Input name="amount" type="number" min="0.01" step="any" required />
        </Field>
        <Field label="Date">
          <Input name="date" type="date" required defaultValue={DEMO_DATE} />
        </Field>
        <Field label="Cash reference">
          <Input name="reference" required placeholder="Deposit cashbook reference" />
        </Field>
        <Field label="Reason / reference">
          <textarea name="reason" required rows={3} />
        </Field>
        {!landlord && depositKind === 'Refund' && (
          <Alert>This becomes a request for landlord approval.</Alert>
        )}
      </Form>
    );
  if (kind === 'expense')
    return (
      <Form
        onCancel={onClose}
        submit={landlord ? 'Confirm and authorize expense' : 'Submit for landlord approval'}
        confirm={
          landlord
            ? 'I confirm and authorize this expense.'
            : 'I confirm this expense request is ready for landlord review.'
        }
        onSubmit={(f) =>
          done({
            type: 'expense',
            value: {
              id: id('EXP'),
              accountId: a,
              propertyId: str(f, 'property'),
              amount: amountInput(f.get('amount')),
              date: str(f, 'date'),
              category: str(f, 'category'),
              vendor: str(f, 'vendor'),
              description: str(f, 'description'),
              status: landlord ? 'Authorized' : 'Pending',
              submittedBy: session!.role,
              evidence: files,
            },
          })
        }
      >
        <Field label="Property">
          <Select name="property" required>
            {s.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.currency}
              </option>
            ))}
          </Select>
        </Field>
        <div className="form-grid">
          <Field label="Amount">
            <Input name="amount" type="number" min="0.01" step="any" required />
          </Field>
          <Field label="Expense date">
            <Input name="date" type="date" required defaultValue={DEMO_DATE} />
          </Field>
        </div>
        <Field label="Category">
          <Select name="category">
            {['Utilities', 'Cleaning', 'Security', 'Insurance', 'Property tax', 'Other'].map(
              (c) => (
                <option key={c}>{c}</option>
              ),
            )}
          </Select>
        </Field>
        <Field label="Vendor">
          <Input name="vendor" required />
        </Field>
        <Field label="Description">
          <textarea name="description" required rows={3} />
        </Field>
        <FilePicker onChange={setFiles} />
        <Alert>
          {landlord
            ? 'Your explicit confirmation authorizes the expense.'
            : 'Staff submissions await the landlord. No delegated spending limit is assumed.'}
        </Alert>
      </Form>
    );
  if (kind === 'correction') {
    const options: Request['type'][] = [
      'Reversal',
      'Refund',
      'Write-off',
      'Void invoice',
      'Waive invoice',
      'Waive late fee',
      'Deposit refund',
      'Identity exception',
    ];
    const targets =
      correctionKind === 'Identity exception'
        ? s.tenants
        : ['Write-off', 'Void invoice', 'Waive invoice', 'Waive late fee'].includes(correctionKind)
          ? s.invoices
          : correctionKind === 'Deposit refund'
            ? s.leases
            : s.payments;
    return (
      <Form
        onCancel={onClose}
        submit={landlord ? 'Confirm correction' : 'Request landlord approval'}
        confirm={
          landlord
            ? 'I confirm this correction, its amount and its audit reason.'
            : 'I understand the landlord must approve this request.'
        }
        onSubmit={(f) => {
          const amount = [
            'Reversal',
            'Identity exception',
            'Void invoice',
            'Waive invoice',
            'Waive late fee',
          ].includes(correctionKind)
            ? 0
            : amountInput(f.get('amount'));
          return done(
            landlord
              ? {
                  type: 'correction',
                  targetId: correctionTarget,
                  kind: correctionKind,
                  amount,
                  reason: str(f, 'reason'),
                }
              : {
                  type: 'request',
                  value: {
                    id: id('REQ'),
                    accountId: a,
                    type: correctionKind,
                    targetId: correctionTarget,
                    amount,
                    reason: str(f, 'reason'),
                    by: session!.role,
                    status: 'Pending',
                  },
                },
          );
        }}
      >
        <Field label="Correction type">
          <Select
            value={correctionKind}
            onChange={(e) => {
              setCorrectionKind(e.target.value as Request['type']);
              setCorrectionTarget('');
            }}
          >
            {options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Field>
        <Field label="Related record">
          <Select
            value={correctionTarget}
            required
            onChange={(e) => setCorrectionTarget(e.target.value)}
          >
            <option value="">Select record</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id}
                {'name' in t ? ' · ' + t.name : ''}
              </option>
            ))}
          </Select>
        </Field>
        {![
          'Reversal',
          'Identity exception',
          'Void invoice',
          'Waive invoice',
          'Waive late fee',
        ].includes(correctionKind) && (
          <Field label="Amount">
            <Input name="amount" type="number" min="0.01" step="any" required />
          </Field>
        )}
        <Field label="Reason">
          <textarea name="reason" required rows={3} />
        </Field>
        <Alert>
          Original records remain in history. Refunds are limited to available funds; write-offs are
          limited to the outstanding balance.
        </Alert>
      </Form>
    );
  }
  if (kind === 'member') {
    const member = s.members.find((m) => m.id === targetId);
    return (
      <Form
        onCancel={onClose}
        submit={member ? 'Save access' : 'Create invitation preview'}
        onSubmit={(f) =>
          done({
            type: 'member',
            value: {
              id: member?.id ?? id('MEM'),
              accountId: a,
              name: str(f, 'name'),
              email: str(f, 'email'),
              role: memberRole,
              properties: f.getAll('properties').map(String),
              status: (str(f, 'status') || 'Invited') as Member['status'],
              permissions:
                memberRole === 'Co-owner'
                  ? ['Read property reports']
                  : memberRole === 'Accountant'
                    ? ['Read financials', 'Record cash', 'Submit expenses']
                    : ['Manage tenants', 'Manage leases', 'Submit expenses'],
            },
          })
        }
      >
        <Field label="Full name">
          <Input name="name" required defaultValue={member?.name} />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" required defaultValue={member?.email} />
        </Field>
        <Field label="Role">
          <Select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as Member['role'])}
          >
            <option>Accountant</option>
            <option>Assistant</option>
            <option>Co-owner</option>
          </Select>
        </Field>
        <Field label="Status">
          <Select name="status" defaultValue={member?.status ?? 'Invited'}>
            <option>Invited</option>
            <option>Active</option>
            <option>Revoked</option>
          </Select>
        </Field>
        <fieldset className="checkbox-list">
          <legend>Property access</legend>
          {s.properties.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                name="properties"
                value={p.id}
                defaultChecked={member?.properties.includes(p.id)}
              />
              {p.name}
            </label>
          ))}
        </fieldset>
        <Alert>
          Ownership percentages do not grant login access. Invitations require an explicit property
          grant. No invitation email is sent in this preview.
        </Alert>
      </Form>
    );
  }
  if (kind === 'moveout')
    return (
      <Form
        key={selectedLease}
        onCancel={onClose}
        submit="Save move-out review"
        onSubmit={(f) =>
          done({
            type: 'moveout',
            value: {
              id: move?.id ?? id('MOVE'),
              accountId: a,
              leaseId: selectedLease,
              notice: str(f, 'notice'),
              intended: str(f, 'intended'),
              documents: files,
              holdForInspection: f.has('hold'),
              vacated: str(f, 'vacated'),
              inspection: f.has('inspection'),
              keys: f.has('keys'),
              reviewed: f.has('reviewed'),
              residualReason: str(f, 'residual'),
              status: str(f, 'status') as MoveOut['status'],
            },
          })
        }
      >
        <Field label="Lease">
          <Select value={selectedLease} onChange={(e) => setSelectedLease(e.target.value)}>
            {s.leases
              .filter((l) => l.status !== 'Draft')
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id} · {s.tenants.find((t) => t.id === l.tenantId)?.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Notice date">
          <Input name="notice" type="date" defaultValue={move?.notice ?? DEMO_DATE} required />
        </Field>
        <Field label="Intended vacation date">
          <Input name="intended" type="date" defaultValue={move?.intended} />
        </Field>
        <Field label="Actual vacation date">
          <Input name="vacated" type="date" defaultValue={move?.vacated} />
        </Field>
        <div className="checkbox-list">
          {[
            ['inspection', 'Inspection completed'],
            ['keys', 'Keys returned'],
            ['reviewed', 'Final charges, funds and deposit reviewed'],
          ].map(([n, t]) => (
            <label key={n}>
              <input type="checkbox" name={n} defaultChecked={move?.[n as 'inspection']} />
              {t}
            </label>
          ))}
        </div>
        <label className="confirm">
          <input type="checkbox" name="hold" defaultChecked={move?.holdForInspection} />
          <span>Hold the unit as reserved for further inspection after closure</span>
        </label>
        <FilePicker onChange={setFiles} label="Move-out evidence preview" />
        <h3>Financial review</h3>
        <KV
          items={[
            [
              'Unpaid invoices',
              money(
                s.invoices
                  .filter((i) => i.leaseId === selectedLease)
                  .reduce((a, i) => a + balance(i), 0),
                s.leases.find((l) => l.id === selectedLease)
                  ? propertyForLease(
                      s,
                      s.leases.find((l) => l.id === selectedLease)!,
                    ).currency
                  : account.currency,
              ),
            ],
            [
              'Deposit held',
              money(
                depositHeld(s, selectedLease),
                s.leases.find((l) => l.id === selectedLease)
                  ? propertyForLease(
                      s,
                      s.leases.find((l) => l.id === selectedLease)!,
                    ).currency
                  : account.currency,
              ),
            ],
          ]}
        />
        <p className="muted">Review unallocated tenant funds in Cash records before closing.</p>
        <Field label="Residual debt disposition">
          <textarea name="residual" defaultValue={move?.residualReason} rows={3} />
        </Field>
        <Field label="Review status">
          <Select name="status" defaultValue={move?.status ?? 'Review'}>
            <option>Review</option>
            {landlord && <option>Closed</option>}
          </Select>
        </Field>
        <Alert>
          Closure requires actual vacation, completed checks, resolved deposits and unallocated
          funds, and a recorded residual-debt disposition where needed.
        </Alert>
      </Form>
    );
  if (kind === 'transfer')
    return (
      <Form
        onCancel={onClose}
        submit="Confirm paired deposit transfer"
        confirm="I confirm this carryover to the linked renewal. No new cash is recorded."
        onSubmit={(f) =>
          done({
            type: 'transfer',
            fromLease: targetId!,
            toLease: str(f, 'to'),
            amount: amountInput(f.get('amount')),
            reason: str(f, 'reason'),
          })
        }
      >
        <Field label="Linked renewal">
          <Select name="to" required>
            <option value="">Choose renewal</option>
            {s.leases
              .filter((l) => l.predecessor === targetId)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id} · {l.start}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Transfer amount">
          <Input
            name="amount"
            type="number"
            min="0.01"
            step="any"
            max={depositHeld(s, targetId!)}
            required
          />
        </Field>
        <Field label="Reason">
          <textarea name="reason" required rows={3} />
        </Field>
      </Form>
    );
  if (kind === 'invoice') {
    const l = s.leases.find((l) => l.id === selectedLease);
    const available = l
      ? schedule(l, 100).filter(
          (r) => !s.invoices.some((i) => i.leaseId === l.id && i.period === r.start),
        )
      : [];
    const period =
      available.find((r) => r.start === billingPeriod) ??
      available.find((r) => r.start >= '2026-11-01') ??
      available[0];
    return (
      <Form
        onCancel={onClose}
        submit="Issue sample invoice"
        confirm="I confirm the dates and calculation shown."
        onSubmit={(f) => {
          if (!l || !period) throw new Error('No unbilled period is available.');
          const currency = propertyForLease(s, l).currency;
          return done({
            type: 'invoice',
            value: {
              id: id('INV'),
              accountId: a,
              leaseId: l.id,
              period: period.start,
              periodEnd: period.end,
              issued: period.issued,
              due: period.due,
              graceEnd: addDays(period.due, l.grace),
              rent: round(period.amount, currency),
              other: Number(f.get('other') ?? 0),
              late: 0,
              paid: 0,
              voided: false,
              adjustments: [],
            },
          });
        }}
      >
        <Field label="Active lease">
          <Select value={selectedLease} onChange={(e) => setSelectedLease(e.target.value)}>
            {s.leases
              .filter((l) => l.status === 'Active')
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id} · {s.tenants.find((t) => t.id === l.tenantId)?.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Unbilled period">
          <Select
            value={period?.start ?? ''}
            onChange={(e) => setBillingPeriod(e.target.value)}
            required
          >
            <option value="">Choose period</option>
            {available.map((r) => (
              <option key={r.start} value={r.start}>
                {r.start} — {r.end}
              </option>
            ))}
          </Select>
        </Field>
        {period && l ? (
          <KV
            items={Object.entries({
              Period: period.start + ' to ' + period.end,
              'Issue date': period.issued,
              'Due date': period.due,
              Rent: money(
                round(period.amount, propertyForLease(s, l).currency),
                propertyForLease(s, l).currency,
              ),
            })}
          />
        ) : (
          <Alert>No unbilled period is available.</Alert>
        )}
        <Field label="Other charges">
          <Input name="other" type="number" min="0" step="any" defaultValue={0} />
        </Field>
        <Alert>
          This is a local billing preview. Scheduled jobs and authoritative invoice posting are part
          of the backend.
        </Alert>
      </Form>
    );
  }
  return null;
}
