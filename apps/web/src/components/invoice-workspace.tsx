'use client';
import { useEffect, useRef, useState } from 'react';
import {
  invoicesClient,
  type Invoice,
  type InvoiceDetail,
  type Correction,
  type BillingRun,
  type Calculation,
} from '@/lib/invoices-client';
import { Alert, Badge, Button, Card, DataTable, Drawer, Field, Form, Input, Select, SideAlert } from './ui';
const human = (v: string) => v.replaceAll('_', ' ');
export function InvoiceWorkspace({
  accountId,
  tenantView = false,
  refreshVersion = 0,
}: {
  accountId: string;
  tenantView?: boolean;
  refreshVersion?: number;
}) {
  const [cap, setCap] = useState<{ readInvoices: boolean; runBilling: boolean } | null>(null),
    [rows, setRows] = useState<Invoice[]>([]),
    [selected, setSelected] = useState<InvoiceDetail | null>(null),
    [calc, setCalc] = useState<Calculation | null>(null),
    [runs, setRuns] = useState<BillingRun[]>([]),
    [mode, setMode] = useState<string | null>(null),
    [request, setRequest] = useState<Correction | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [doc, setDoc] = useState(''),
    [paid, setPaid] = useState(''),
    [debt, setDebt] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [nextBatch, setNextBatch] = useState<string | null>(null);
  const sequence = useRef(0),
    selectedId = useRef<string | null>(null),
    filter = useRef<Record<string, string>>({});
  async function open(id: string) {
    const n = ++sequence.current;
    selectedId.current = id;
    setSelected(null);
    setCalc(null);
    setBusy(true);
    setError('');
    try {
      const [i, c] = await Promise.all([
        invoicesClient.detail(accountId, id),
        invoicesClient.calculation(accountId, id),
      ]);
      if (n === sequence.current) {
        setSelected(i);
        setCalc(c);
      }
    } catch (e) {
      if (n === sequence.current) setError((e as Error).message);
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }
  async function load(id = selectedId.current) {
    const n = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const c = await invoicesClient.capabilities(accountId);
      if (n !== sequence.current) return;
      setCap(c);
      if (!c.readInvoices) {
        setSelected(null);
        setRows([]);
        return;
      }
      const [r, j] = await Promise.all([
        invoicesClient.list(accountId, filter.current),
        c.runBilling && !tenantView ? invoicesClient.runs(accountId) : Promise.resolve([]),
      ]);
      if (n !== sequence.current) return;
      setRows(r);
      setRuns(j);
      if (id && r.some((x) => x.id === id)) await open(id);
      else {
        setSelected(null);
        setCalc(null);
        selectedId.current = null;
      }
    } catch (e) {
      if (n === sequence.current) setError((e as Error).message);
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
      selectedId.current = null;
    };
  }, [accountId, refreshVersion]);
  async function done(text: string) {
    setMode(null);
    setRequest(null);
    setMessage(text);
    await load();
  }
  if (cap && !cap.readInvoices) return null;
  return (
    <section
      className="invoice-workspace"
      aria-label={tenantView ? 'My invoices' : 'Invoices workspace'}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {message && <SideAlert onClose={() => setMessage('')}>{message}</SideAlert>}
      <Card
        title={tenantView ? 'My rent invoices' : 'Rent invoices'}
        subtitle="Issued rent, itemized charges, one-time fees and preserved calculation details."
        action={
          <div className="button-row">
            <Button variant="secondary" disabled={busy} onClick={() => void load()}>
              Refresh invoices
            </Button>
            {cap?.runBilling && !tenantView && (
              <Button disabled={busy} onClick={() => setMode('run')}>
                Run eligible billing
              </Button>
            )}
          </div>
        }
      >
        <div className="invoice-filters">
          <Field label="Invoice document filter">
            <Select value={doc} onChange={(e) => setDoc(e.target.value)}>
              <option value="">Any document</option>
              {['issued', 'void', 'waived'].map((x) => (
                <option key={x} value={x}>
                  {human(x)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Invoice payment filter">
            <Select value={paid} onChange={(e) => setPaid(e.target.value)}>
              <option value="">Any payment state</option>
              {['unpaid', 'part_paid', 'paid', 'settled'].map((x) => (
                <option key={x} value={x}>
                  {x === 'settled' ? 'Settled without payment' : human(x)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Invoice due filter">
            <Select value={debt} onChange={(e) => setDebt(e.target.value)}>
              <option value="">Any due state</option>
              {['upcoming', 'due_today', 'within_grace', 'overdue', 'none'].map((x) => (
                <option key={x} value={x}>
                  {human(x)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date from">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Due date through">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              filter.current = {
                documentState: doc,
                paymentState: paid,
                delinquency: debt,
                from,
                to,
              };
              void load();
            }}
          >
            Apply invoice filters
          </Button>
        </div>
        {busy && <p role="status">Loading invoice information…</p>}
        <DataTable
          rows={rows}
          columns={[
            {
              label: 'Invoice / tenancy',
              render: (i) => (
                <span>
                  <strong>{i.invoiceNumber}</strong>
                  <small>
                    {i.tenantName} · {i.propertyName} · {i.unitName}
                  </small>
                </span>
              ),
            },
            {
              label: 'Billing period / due',
              render: (i) => (
                <span>
                  {i.periodStart}
                  <small>
                    to {i.endExclusive} (exclusive) · due {i.dueOn}
                  </small>
                </span>
              ),
            },
            {
              label: 'Collectible balance',
              render: (i) => (
                <strong>
                  {i.balanceDue} {i.currency}
                </strong>
              ),
            },
            {
              label: 'State',
              render: (i) => (
                <span>
                  <Badge>{i.documentState}</Badge>
                  <small>
                    {human(i.paymentState)} · {human(i.delinquency)}
                  </small>
                </span>
              ),
            },
            {
              label: 'Action',
              render: (i) => (
                <Button variant="ghost" disabled={busy} onClick={() => void open(i.id)}>
                  Open invoice
                </Button>
              ),
            },
          ]}
        />
      </Card>
      {selected && (
        <>
          <Card
            title="Invoice details"
            subtitle={
              selected.invoiceNumber +
              ' · ' +
              selected.tenantName +
              ' · ' +
              selected.propertyName +
              ' · ' +
              selected.unitName
            }
            action={
              !tenantView ? (
                <div className="button-row">
                  {selected.permissions.manage && selected.documentState === 'issued' && (
                    <Button variant="secondary" disabled={busy} onClick={() => setMode('charge')}>
                      Add invoice charge
                    </Button>
                  )}
                  {selected.permissions.correct && selected.documentState === 'issued' && (
                    <Button disabled={busy} onClick={() => setMode('correct')}>
                      {selected.permissions.approve
                        ? 'Correct invoice'
                        : 'Request invoice correction'}
                    </Button>
                  )}
                  {selected.permissions.generate && (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setMode('lease-run')}
                    >
                      Run this lease billing
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            <p>
              <Badge>{selected.documentState}</Badge> · {human(selected.paymentState)} ·{' '}
              {human(selected.delinquency)}
            </p>
            <p>
              Period: {selected.periodStart} to {selected.endExclusive} (exclusive). Calendar:{' '}
              {selected.timezone}.
            </p>
            <p>
              Scheduled issue: {selected.scheduledIssueOn} · Posted: {selected.issueOn} · Due:{' '}
              {selected.dueOn} · Grace ends: {selected.graceEndOn}
            </p>
            <div className="invoice-totals">
              <span>
                Rent{' '}
                <strong>
                  {selected.rentDue} {selected.currency}
                </strong>
              </span>
              <span>
                Other charges{' '}
                <strong>
                  {selected.additionalCharges} {selected.currency}
                </strong>
              </span>
              <span>
                Late fees{' '}
                <strong>
                  {selected.lateFees} {selected.currency}
                </strong>
              </span>
              <span>
                Recorded allocations{' '}
                <strong>
                  {selected.amountPaid} {selected.currency}
                </strong>
              </span>
              <span>
                Collectible balance{' '}
                <strong>
                  {selected.balanceDue} {selected.currency}
                </strong>
              </span>
            </div>
            <Alert>
              Record payments in Cash records. Invoice waivers and adjustments change the
              collectible balance and do not represent cash receipts.
            </Alert>
          </Card>
          <Card
            title="Invoice line items"
            subtitle="Original amounts remain in history; approved adjustments change collectible amounts."
          >
            <DataTable
              search={false}
              rows={selected.lines}
              columns={[
                {
                  label: 'Component / description',
                  render: (l) => (
                    <span>
                      {human(l.component)}
                      <small>{l.description}</small>
                    </span>
                  ),
                },
                { label: 'Original amount', render: (l) => l.amount + ' ' + l.currency },
                { label: 'Current collectible', render: (l) => l.netAmount + ' ' + l.currency },
              ]}
            />
            {selected.adjustments.length > 0 && (
              <DataTable
                rows={selected.adjustments}
                columns={[
                  { label: 'Adjustment', render: (a) => a.signedAmount + ' ' + selected.currency },
                  { label: 'Posted', render: (a) => a.postingDate },
                  { label: 'Source line', render: (a) => a.lineId },
                ]}
              />
            )}
          </Card>
          {calc && (
            <Card
              title="Invoice calculation"
              subtitle="Immutable inputs captured when this invoice was issued."
            >
              <div className="invoice-calculation">
                <p>
                  Original anchor: <strong>{calc.originalAnchor}</strong> · Cycle:{' '}
                  {human(calc.billingCycle)} · Period index: {calc.periodIndex}
                </p>
                <p>
                  Original period rent: {calc.originalRent} {calc.currency} · Calculated rent:{' '}
                  {calc.rentAmount} {calc.currency}
                </p>
                <p>
                  Proration: {human(calc.prorationRule)} · Days: {calc.usedDays} of {calc.fullDays}{' '}
                  · Rounding: {human(calc.rounding)} to {calc.minorUnits} decimal places.
                </p>
                <p>
                  Committed terms reference:{' '}
                  <span className="record-reference">{calc.termsVersionId}</span>
                </p>
                <p>
                  Late fee rule:{' '}
                  {calc.feeEnabled
                    ? calc.feeValue +
                      (calc.feeType === 'percentage' ? '% of unpaid rent' : ' ' + calc.currency) +
                      ' once after grace'
                    : 'disabled'}
                  .
                </p>
                {selected.feeAssessment && (
                  <p>
                    Permanent assessment: {selected.feeAssessment.appliedOn}, unpaid rent base{' '}
                    {selected.feeAssessment.unpaidRentBase} {selected.currency}, original fee{' '}
                    {selected.feeAssessment.feeAmount} {selected.currency}. Waiving the fee keeps
                    this history and prevents a second assessment.
                  </p>
                )}
              </div>
            </Card>
          )}
          {!tenantView && selected.requests.length > 0 && (
            <Card
              title="Invoice correction requests"
              subtitle="Staff requests need current principal-landlord approval; stale financial targets cannot execute."
            >
              <DataTable
                rows={selected.requests}
                columns={[
                  {
                    label: 'Request',
                    render: (r) => (
                      <span>
                        {human(r.kind)}
                        <small>{r.reason}</small>
                      </span>
                    ),
                  },
                  {
                    label: 'State / version',
                    render: (r) => (
                      <span>
                        <Badge>{r.state}</Badge>
                        <small>
                          Target version {r.expectedInvoiceVersion}
                          {r.state === 'pending' && r.expectedInvoiceVersion !== selected.version
                            ? ' · stale; reject and request a current correction'
                            : ''}
                        </small>
                      </span>
                    ),
                  },
                  {
                    label: 'Action',
                    render: (r) =>
                      r.state === 'pending' && selected.permissions.approve ? (
                        <div className="button-row">
                          <Button
                            disabled={busy}
                            onClick={() => {
                              setRequest(r);
                              setMode('apply');
                            }}
                          >
                            Approve invoice correction
                          </Button>
                          <Button
                            variant="danger"
                            disabled={busy}
                            onClick={() => {
                              setRequest(r);
                              setMode('reject');
                            }}
                          >
                            Reject invoice correction
                          </Button>
                        </div>
                      ) : (
                        'Recorded'
                      ),
                  },
                ]}
              />
            </Card>
          )}
          <Card title="Invoice history">
            <DataTable
              rows={selected.events}
              columns={[
                { label: 'Event', render: (e) => human(e.type) },
                { label: 'Recorded', render: (e) => new Date(e.occurredAt).toLocaleString() },
                ...(!tenantView
                  ? [
                      {
                        label: 'Reason',
                        render: (e: InvoiceDetail['events'][number]) => e.reason ?? 'Recorded',
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
        </>
      )}
      {!tenantView && cap?.runBilling && (
        <Card
          title="Billing activity"
          subtitle="Durable account-scoped work. A failed attempt can be retried without duplicating canonical invoices."
        >
          <DataTable
            rows={runs}
            columns={[
              {
                label: 'Lease',
                render: (r) => <span className="record-reference">{r.leaseId}</span>,
              },
              { label: 'State', render: (r) => <Badge>{r.state}</Badge> },
              {
                label: 'Last completed',
                render: (r) =>
                  r.lastCompletedAt
                    ? new Date(r.lastCompletedAt).toLocaleString()
                    : 'Not completed',
              },
              { label: 'Next check', render: (r) => new Date(r.nextRunAt).toLocaleString() },
              { label: 'Error', render: (r) => r.lastErrorCode ?? 'None' },
            ]}
          />
        </Card>
      )}
      {selected && mode === 'charge' && (
        <Drawer
          title="Add invoice charge"
          description="Append a positive itemized charge in the invoice currency. Existing lines stay unchanged."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm invoice charge"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await invoicesClient.charge(
                accountId,
                selected,
                String(f.get('description')),
                String(f.get('amount')),
              );
              await done('Invoice charge recorded.');
            }}
          >
            <Field label="Charge description">
              <Input name="description" required maxLength={255} />
            </Field>
            <Field label={'Charge amount in ' + selected.currency}>
              <Input name="amount" required inputMode="decimal" />
            </Field>
            <Confirm />
          </Form>
        </Drawer>
      )}
      {selected && mode === 'correct' && (
        <CorrectionForm
          invoice={selected}
          onCancel={() => setMode(null)}
          onSave={async (input) => {
            const r = await invoicesClient.correct(accountId, selected, input);
            await done(
              r.state === 'applied'
                ? 'Invoice correction applied with retained history.'
                : 'Invoice correction request submitted for landlord approval.',
            );
          }}
        />
      )}
      {selected && request && ['apply', 'reject'].includes(mode ?? '') && (
        <Drawer
          title={mode === 'apply' ? 'Approve invoice correction' : 'Reject invoice correction'}
          description="The original request and current financial version are checked again when this decision executes."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm correction decision"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              await invoicesClient.decide(
                accountId,
                selected,
                request,
                mode === 'apply' ? 'apply' : 'reject',
                String(f.get('reason')),
              );
              await done('Invoice correction decision recorded.');
            }}
          >
            <p>
              {human(request.kind)} · {request.reason}
            </p>
            <Reason label="Decision reason" />
            <Confirm />
          </Form>
        </Drawer>
      )}
      {['run', 'lease-run'].includes(mode ?? '') && (
        <Drawer
          title="Run contractual billing"
          description="Generate only eligible canonical periods and one-time fees after grace. Existing posted sources are preserved."
          onClose={() => setMode(null)}
        >
          <Form
            submit="Confirm billing run"
            onCancel={() => setMode(null)}
            onSubmit={async (f) => {
              const r = await invoicesClient.run(
                accountId,
                mode === 'lease-run' ? selected?.leaseId : undefined,
                f.get('next') === 'on' ? (nextBatch ?? undefined) : undefined,
              );
              if (mode === 'run') setNextBatch(r.nextAfter);
              const created = r.results.reduce((n, x) => n + x.created, 0),
                fees = r.results.reduce((n, x) => n + x.fees, 0);
              await done(
                'Billing run completed: ' + created + ' invoices and ' + fees + ' fee assessments.',
              );
            }}
          >
            {mode === 'run' && (
              <>
                <p>
                  A run processes up to 20 authorized leases. Additional batches and long catch-up
                  work can be continued safely.
                </p>
                {nextBatch && (
                  <label className="confirm">
                    <input type="checkbox" name="next" defaultChecked />
                    Continue with the next lease batch
                  </label>
                )}
              </>
            )}
            <Confirm />
          </Form>
        </Drawer>
      )}
    </section>
  );
}
function CorrectionForm({
  invoice,
  onCancel,
  onSave,
}: {
  invoice: InvoiceDetail;
  onCancel: () => void;
  onSave: (input: {
    kind: string;
    lineId: string | null;
    signedAmount: string | null;
    reason: string;
  }) => Promise<void>;
}) {
  const [kind, setKind] = useState('adjustment');
  return (
    <Drawer
      title={invoice.permissions.approve ? 'Correct invoice' : 'Request invoice correction'}
      description={
        invoice.permissions.approve
          ? 'Confirm your own authorized correction with a reason. Original sources remain unchanged.'
          : 'Your request remains pending until the principal landlord approves the current target.'
      }
      onClose={onCancel}
    >
      <Form
        submit="Confirm invoice correction"
        onCancel={onCancel}
        onSubmit={async (f) =>
          onSave({
            kind,
            lineId: kind === 'adjustment' ? String(f.get('line')) : null,
            signedAmount: kind === 'adjustment' ? String(f.get('amount')) : null,
            reason: String(f.get('reason')),
          })
        }
      >
        <Field label="Correction type">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="adjustment">Adjust a collectible line</option>
            <option value="void">Void invoice</option>
            <option value="waive">Waive invoice balance</option>
            {invoice.feeAssessment && <option value="fee_waiver">Waive remaining late fee</option>}
          </Select>
        </Field>
        {kind === 'adjustment' && (
          <>
            <Field label="Invoice line to adjust">
              <Select name="line" required defaultValue="">
                <option value="">Choose a line</option>
                {invoice.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {human(l.component)} · {l.description} · {l.netAmount} {l.currency}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={'Signed adjustment in ' + invoice.currency}
              hint="Use a minus sign for a reduction. The collectible line cannot become negative."
            >
              <Input name="amount" required inputMode="decimal" />
            </Field>
          </>
        )}
        <Reason label="Invoice correction reason" />
        <Confirm />
      </Form>
    </Drawer>
  );
}
function Reason({ label }: { label: string }) {
  return (
    <Field label={label}>
      <Input name="reason" required minLength={3} maxLength={1000} />
    </Field>
  );
}
function Confirm() {
  return (
    <label className="confirm">
      <input type="checkbox" required />I confirm this invoice action.
    </label>
  );
}
