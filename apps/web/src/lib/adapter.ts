import type {
  Account,
  Attachment,
  DepositEntry,
  Entity,
  Expense,
  Invoice,
  Lease,
  Member,
  MoveOut,
  Payment,
  Property,
  Request,
  Session,
  Snapshot,
  State,
  Tenant,
  Unit,
} from './types';
import {
  allocate,
  balance,
  canEdit,
  creditAvailable,
  DEMO_DATE,
  depositHeld,
  id,
  invoiceTotal,
  leaseError,
  ownershipError,
  propertyForLease,
  round,
  schedule,
} from './domain';
import { seed } from './seed';
export type Command =
  | { type: 'property'; value: Property }
  | { type: 'unit'; value: Unit }
  | { type: 'tenant'; value: Tenant }
  | { type: 'lease'; value: Lease }
  | {
      type: 'payment';
      value: Omit<Payment, 'allocations' | 'credit' | 'reversed' | 'refund'>;
      override?: string[];
      reason?: string;
    }
  | { type: 'invoice'; value: Invoice }
  | { type: 'late-fee'; invoiceId: string }
  | { type: 'resend'; paymentId: string }
  | { type: 'deposit'; value: DepositEntry }
  | { type: 'expense'; value: Expense }
  | { type: 'decision'; targetId: string; approved: boolean; reason: string }
  | { type: 'request'; value: Request }
  | { type: 'correction'; targetId: string; kind: Request['type']; amount: number; reason: string }
  | { type: 'moveout'; value: MoveOut }
  | { type: 'member'; value: Member }
  | { type: 'notice'; targetId: string }
  | { type: 'contact'; tenantId: string; name: string; email: string; phone: string }
  | { type: 'snapshot'; value: Snapshot }
  | { type: 'account'; value: Account }
  | { type: 'profile'; email: string }
  | { type: 'apply-funds'; paymentId: string }
  | { type: 'transfer'; fromLease: string; toLease: string; amount: number; reason: string };
export function execute(source: State, session: Session, command: Command): State {
  command = structuredClone(command);
  const s = structuredClone(source),
    account = s.accounts.find((a) => a.id === session.accountId);
  const ensure = (ok: unknown, message: string): void => {
    if (!ok) throw new Error(message);
  };
  const scoped = (row: { accountId: string } | undefined) => {
    if (!row || row.accountId !== session.accountId)
      throw new Error('This record is not available in the current landlord account.');
  };
  const save = <T extends { id: string; accountId: string }>(key: Entity, value: T) => {
    scoped(value);
    const rows = s[key] as unknown as T[];
    const at = rows.findIndex((x) => x.id === value.id);
    if (at < 0) rows.unshift(value);
    else {
      scoped(rows[at]);
      rows[at] = value;
    }
  };
  const member = s.members.find(
    (m) => m.accountId === session.accountId && m.role === session.role && m.status === 'Active',
  );
  if (['Accountant', 'Assistant'].includes(session.role)) {
    ensure(member, 'This staff membership is not active.');
    const operational = ['property', 'unit', 'tenant', 'lease', 'moveout'];
    if (session.role === 'Accountant' && operational.includes(command.type))
      throw new Error('Accountants have financial read access to portfolio records.');
    if (
      session.role === 'Assistant' &&
      [
        'payment',
        'apply-funds',
        'invoice',
        'deposit',
        'transfer',
        'correction',
        'request',
      ].includes(command.type)
    )
      throw new Error('A financial grant is required for this action.');
  }
  const allowedProperties = new Set(member?.properties ?? []);
  const assertProperty = (propertyId: string) => {
    if (member && !allowedProperties.has(propertyId))
      throw new Error('This property is outside the staff grant.');
  };
  if ('value' in command && command.type !== 'account') {
    const v = command.value as unknown as Record<string, unknown>;
    if (typeof v.propertyId === 'string') assertProperty(v.propertyId);
    if (typeof v.unitId === 'string') {
      const u = s.units.find((u) => u.id === v.unitId);
      if (u) assertProperty(u.propertyId);
    }
    if (typeof v.leaseId === 'string') {
      const l = s.leases.find((l) => l.id === v.leaseId);
      if (l) assertProperty(propertyForLease(s, l).id);
    }
    if (command.type === 'property' && member)
      ensure(
        !s.properties.some((p) => p.id === command.value.id) ||
          allowedProperties.has(command.value.id),
        'Property access is required.',
      );
  }
  if (command.type !== 'account') {
    ensure(account?.status === 'Active', 'This landlord account is suspended.');
  }
  if (
    ['Landlord', 'Accountant', 'Assistant'].includes(session.role) === false &&
    !['contact', 'account'].includes(command.type)
  )
    throw new Error('You do not have permission to make this change.');
  let entity = '',
    action = command.type,
    reason = '';
  switch (command.type) {
    case 'property': {
      const p = command.value;
      ensure(canEdit(session.role), 'Property access required.');
      for (const h of p.owners) {
        const error = ownershipError(h.shares, account!.principal);
        ensure(!error, error);
      }
      const old = s.properties.find((x) => x.id === p.id);
      if (old) {
        scoped(old);
        ensure(
          JSON.stringify(p.owners.slice(0, old.owners.length)) === JSON.stringify(old.owners),
          'Past ownership history cannot be edited.',
        );
        if (p.owners.length > old.owners.length)
          ensure(
            p.owners.at(-1)!.effective > old.owners.at(-1)!.effective,
            'Use a later effective date for the new ownership arrangement.',
          );
      }
      if (p.archived)
        ensure(
          !s.leases.some((l) => l.status === 'Active' && propertyForLease(s, l).id === p.id),
          'End active tenancies through move-out before archiving the property.',
        );
      ensure(p.name.trim() && p.address.trim(), 'Enter a property name and address.');
      save('properties', p);
      entity = p.id;
      break;
    }
    case 'unit': {
      const u = command.value;
      const property = s.properties.find((p) => p.id === u.propertyId);
      if (property) {
        u.rent = round(u.rent, property.currency);
        if (u.defaultDeposit !== undefined)
          u.defaultDeposit = round(u.defaultDeposit, property.currency);
      }
      scoped(s.properties.find((p) => p.id === u.propertyId));
      ensure(
        u.name.trim() && Number.isFinite(u.rent) && u.rent > 0,
        'Enter a unit name and positive rent.',
      );
      ensure(
        !s.units.some(
          (x) =>
            x.id !== u.id &&
            x.propertyId === u.propertyId &&
            x.name.toLowerCase() === u.name.toLowerCase(),
        ),
        'Unit names must be unique within a property.',
      );
      save('units', u);
      entity = u.id;
      break;
    }
    case 'tenant': {
      const t = command.value;
      ensure(
        t.name.trim() && (t.phone.trim() || t.email.trim()),
        'A name and at least one contact method are required.',
      );
      if (t.identity === 'Exception')
        ensure(
          session.role === 'Landlord' && t.identityNote.trim(),
          'Only the landlord may authorize a reasoned identity exception.',
        );
      if (t.identity === 'Verified')
        ensure(t.identityNote.trim() && t.identifier?.trim(), 'Record the verification basis.');
      save('tenants', t);
      entity = t.id;
      break;
    }
    case 'contact': {
      ensure(
        session.role === 'Tenant' && command.tenantId === session.tenantId,
        'Only your own contact details can be updated.',
      );
      const t = s.tenants.find((t) => t.id === command.tenantId);
      scoped(t);
      ensure(
        command.name.trim() && (command.phone.trim() || command.email.trim()),
        'A name and at least one contact method are required.',
      );
      Object.assign(t!, { name: command.name, email: command.email, phone: command.phone });
      entity = command.tenantId;
      break;
    }
    case 'lease': {
      const l = command.value;
      ensure(
        l.amendments.every(
          (a) =>
            a.reason.trim() &&
            a.rent > 0 &&
            a.effective >= l.start &&
            (!l.end || a.effective <= l.end),
        ),
        'Check amendment dates, rent and reason.',
      );
      const error = leaseError(s, l);
      ensure(!error, error);
      const old = s.leases.find((x) => x.id === l.id);
      if (old) {
        scoped(old);
        ensure(old.status !== 'Ended', 'Closed lease terms are immutable.');
        if (old.status === 'Active')
          ensure(
            l.tenantId === old.tenantId &&
              l.unitId === old.unitId &&
              l.start === old.start &&
              l.rent === old.rent,
            'Use a dated amendment or linked renewal to change an active lease.',
          );
      }
      save('leases', l);
      entity = l.id;
      break;
    }
    case 'invoice': {
      const i = command.value,
        l = s.leases.find((l) => l.id === i.leaseId);
      scoped(l);
      ensure(l!.status === 'Active', 'Only active leases can be billed.');
      const currency = propertyForLease(s, l!).currency;
      i.rent = round(i.rent, currency);
      i.other = round(i.other, currency);
      i.late = round(i.late, currency);
      ensure([i.rent, i.other, i.late].every(Number.isFinite), 'Enter finite invoice amounts.');
      ensure(
        !s.invoices.some((x) => x.leaseId === i.leaseId && x.period === i.period),
        'An invoice already exists for this lease period.',
      );
      ensure(invoiceTotal(i) >= 0, 'Invoice total cannot be negative.');
      save('invoices', i);
      entity = i.id;
      break;
    }
    case 'payment': {
      const p = command.value;
      p.amount = round(p.amount, p.currency);
      scoped(s.tenants.find((t) => t.id === p.tenantId));
      const prop = s.properties.find((x) => x.id === p.propertyId);
      scoped(prop);
      ensure(
        s.leases.some(
          (l) =>
            l.accountId === session.accountId &&
            l.tenantId === p.tenantId &&
            propertyForLease(s, l).id === p.propertyId,
        ),
        'Select a property rented by this tenant.',
      );
      ensure(
        Number.isFinite(p.amount) && p.amount > 0 && p.currency === prop!.currency,
        'Check cash amount and property currency.',
      );
      ensure(
        !s.payments.some((x) => x.accountId === p.accountId && x.reference === p.reference),
        'This cash reference already exists.',
      );
      if (command.override)
        ensure(
          session.role === 'Landlord' && command.reason?.trim(),
          'An invoice-order override requires the landlord and a reason.',
        );
      if (p.kind === 'Advance')
        ensure(
          p.period && p.period > DEMO_DATE,
          'Designated advance rent requires a future period.',
        );
      const result =
        p.kind === 'Advance'
          ? { allocations: [], credit: p.amount }
          : allocate(s, p.accountId, p.tenantId, p.propertyId, p.amount, command.override);
      for (const x of result.allocations) {
        s.invoices.find((i) => i.id === x.invoiceId)!.paid += x.amount;
        (x as typeof x & { date: string }).date = p.date;
      }
      save('payments', { ...p, ...result, reversed: false, refund: 0 });
      entity = p.id;
      reason = command.reason ?? '';
      break;
    }
    case 'apply-funds': {
      const p = s.payments.find((p) => p.id === command.paymentId);
      scoped(p);
      ensure(!p!.reversed && creditAvailable(s, p!) > 0, 'There are no available funds.');
      const available = creditAvailable(s, p!);
      const allocationState =
        p!.kind === 'Advance'
          ? { ...s, invoices: s.invoices.filter((i) => i.period === p!.period) }
          : s;
      const result = allocate(allocationState, p!.accountId, p!.tenantId, p!.propertyId, available);
      if (p!.kind === 'Advance') {
        ensure(p!.period! <= DEMO_DATE, 'This designated advance is not due for consumption.');
        ensure(
          result.allocations.every(
            (a) => s.invoices.find((i) => i.id === a.invoiceId)!.period === p!.period,
          ),
          'Designated advances can only fund their reserved period.',
        );
      }
      ensure(result.allocations.length, 'No matching unpaid invoices are available.');
      for (const a of result.allocations)
        s.invoices.find((i) => i.id === a.invoiceId)!.paid += a.amount;
      p!.allocations.push(...result.allocations.map((x) => ({ ...x, date: DEMO_DATE })));
      p!.credit -= available - result.credit;
      entity = p!.id;
      break;
    }
    case 'resend': {
      const p = s.payments.find((p) => p.id === command.paymentId);
      scoped(p);
      ensure(!p!.reversed, 'A reversed receipt cannot be resent.');
      s.notices.unshift({
        id: id('SMS'),
        accountId: session.accountId,
        tenantId: p!.tenantId,
        type: 'Cash receipt',
        date: DEMO_DATE,
        status: 'Preview',
        attempts: 0,
        text:
          'Receipt ' +
          p!.id +
          ': ' +
          p!.currency +
          ' ' +
          p!.amount +
          '. Preview only; no SMS was sent.',
      });
      entity = p!.id;
      break;
    }
    case 'late-fee': {
      ensure(session.role === 'Landlord', 'The landlord must confirm fee assessment.');
      const i = s.invoices.find((i) => i.id === command.invoiceId);
      scoped(i);
      const l = s.leases.find((l) => l.id === i!.leaseId)!;
      ensure(
        DEMO_DATE >
          new Date(new Date(i!.due).getTime() + l.grace * 86400000).toISOString().slice(0, 10),
        'The grace period has not ended.',
      );
      ensure(!i!.voided, 'A void invoice cannot receive a fee.');
      ensure(!i!.lateFeeAssessed && !i!.late, 'This invoice has already had its one-time fee.');
      const unpaidRent = Math.max(0, i!.rent - i!.paid);
      ensure(unpaidRent > 0, 'There is no unpaid rent to assess.');
      i!.late = round(
        l.lateFeeType === 'Percent' ? (unpaidRent * l.lateFee) / 100 : l.lateFee,
        propertyForLease(s, l).currency,
      );
      i!.lateFeeAssessed = true;
      entity = i!.id;
      break;
    }
    case 'deposit': {
      const d = command.value;
      const lease = s.leases.find((l) => l.id === d.leaseId);
      if (lease) d.amount = round(d.amount, propertyForLease(s, lease).currency);
      scoped(s.leases.find((l) => l.id === d.leaseId));
      ensure(
        Number.isFinite(d.amount) && d.amount > 0 && d.reason.trim(),
        'A positive amount and reason are required.',
      );
      if (d.kind !== 'Receipt') {
        ensure(
          session.role === 'Landlord',
          'Staff must request landlord approval for deposit refunds.',
        );
        ensure(d.amount <= depositHeld(s, d.leaseId), 'The amount exceeds the deposit held.');
      }
      ensure(
        ['Receipt', 'Deduction', 'Refund'].includes(d.kind),
        'Use the linked renewal transfer action.',
      );
      save('deposits', d);
      entity = d.id;
      reason = d.reason;
      break;
    }
    case 'transfer': {
      ensure(session.role === 'Landlord', 'The landlord must confirm a deposit transfer.');
      const a = s.leases.find((l) => l.id === command.fromLease),
        b = s.leases.find((l) => l.id === command.toLease);
      scoped(a);
      scoped(b);
      ensure(
        b!.predecessor === a!.id &&
          a!.tenantId === b!.tenantId &&
          propertyForLease(s, a!).id === propertyForLease(s, b!).id,
        'Select the linked renewal for the same tenant and property.',
      );
      ensure(
        Number.isFinite(command.amount) &&
          command.amount > 0 &&
          command.amount <= depositHeld(s, a!.id) &&
          command.reason.trim(),
        'Check transfer amount and reason.',
      );
      for (const [lease, kind] of [
        [a, 'Transfer out'],
        [b, 'Transfer in'],
      ] as const)
        save('deposits', {
          id: id('DEP'),
          accountId: session.accountId,
          leaseId: lease!.id,
          kind,
          amount: command.amount,
          date: DEMO_DATE,
          reason: command.reason,
        });
      entity = b!.id;
      reason = command.reason;
      break;
    }
    case 'expense': {
      const e = command.value;
      const property = s.properties.find((p) => p.id === e.propertyId);
      if (property) e.amount = round(e.amount, property.currency);
      scoped(s.properties.find((p) => p.id === e.propertyId));
      ensure(
        Number.isFinite(e.amount) && e.amount > 0 && e.description.trim() && e.vendor.trim(),
        'Amount, vendor and description are required.',
      );
      e.status = session.role === 'Landlord' ? 'Authorized' : 'Pending';
      e.submittedBy = session.role;
      save('expenses', e);
      entity = e.id;
      break;
    }
    case 'member': {
      ensure(session.role === 'Landlord', 'Only the landlord manages invitations and access.');
      const m = command.value;
      ensure(
        m.properties.length &&
          m.properties.every((p) =>
            s.properties.some((x) => x.accountId === session.accountId && x.id === p),
          ),
        'Select at least one property from this account.',
      );
      ensure(m.email.includes('@') && m.name.trim(), 'Enter a name and valid email.');
      save('members', m);
      entity = m.id;
      break;
    }
    case 'request': {
      const r = command.value;
      const target = [...s.payments, ...s.invoices, ...s.leases, ...s.tenants].find(
        (x) => x.id === r.targetId,
      );
      scoped(target);
      ensure(r.reason.trim(), 'A reason is required.');
      r.status = 'Pending';
      r.by = session.role;
      save('requests', r);
      entity = r.id;
      reason = r.reason;
      break;
    }
    case 'decision': {
      ensure(session.role === 'Landlord', 'Only the landlord may decide staff requests.');
      ensure(command.reason.trim(), 'Record a decision reason.');
      const e = s.expenses.find((x) => x.id === command.targetId);
      if (e) {
        scoped(e);
        ensure(e.status === 'Pending', 'This expense has already been decided.');
        e.status = command.approved ? 'Authorized' : 'Rejected';
      } else {
        const r = s.requests.find((x) => x.id === command.targetId);
        scoped(r);
        ensure(r!.status === 'Pending', 'This request has already been decided.');
        if (command.approved)
          applyCorrection(s, session, r!.targetId, r!.type, r!.amount, r!.reason);
        r!.status = command.approved ? 'Approved' : 'Rejected';
      }
      entity = command.targetId;
      reason = command.reason;
      break;
    }
    case 'correction': {
      ensure(session.role === 'Landlord', 'Staff must request landlord approval.');
      applyCorrection(s, session, command.targetId, command.kind, command.amount, command.reason);
      entity = command.targetId;
      reason = command.reason;
      break;
    }
    case 'moveout': {
      const m = command.value,
        l = s.leases.find((l) => l.id === m.leaseId);
      scoped(l);
      if (m.status === 'Closed') {
        ensure(session.role === 'Landlord', 'Only the landlord may close a move-out.');
        ensure(
          m.vacated && m.inspection && m.keys && m.reviewed,
          'Record actual vacation and complete every review item.',
        );
        ensure(depositHeld(s, l!.id) === 0, 'Resolve the held deposit before closure.');
        const debt = s.invoices
          .filter((i) => i.leaseId === l!.id)
          .reduce((a, i) => a + balance(i), 0);
        ensure(!debt || m.residualReason.trim(), 'Record the plan for residual debt.');
        ensure(
          !s.payments.some(
            (p) =>
              p.accountId === session.accountId &&
              p.tenantId === l!.tenantId &&
              p.propertyId === propertyForLease(s, l!).id &&
              creditAvailable(s, p) > 0,
          ),
          'Resolve unallocated credit and designated advances before closure.',
        );
        l!.status = 'Ended';
        if (m.holdForInspection) s.units.find((u) => u.id === l!.unitId)!.reserved = true;
      }
      save('moveOuts', m);
      entity = m.id;
      break;
    }
    case 'notice': {
      const n = s.notices.find((n) => n.id === command.targetId);
      scoped(n);
      ensure(
        ['Failed', 'Unknown'].includes(n!.status),
        'Only failed or unknown attempts can be reviewed for retry.',
      );
      n!.status = 'Queued';
      n!.attempts++;
      entity = n!.id;
      reason = 'Preview retry queued; no provider delivery';
      break;
    }
    case 'snapshot': {
      ensure(session.role === 'Landlord', 'The landlord issues ownership report snapshots.');
      scoped(s.properties.find((p) => p.id === command.value.propertyId));
      ensure(
        !s.snapshots.some((x) => x.id === command.value.id),
        'Issued snapshots are immutable.',
      );
      save('snapshots', command.value);
      entity = command.value.id;
      break;
    }
    case 'account': {
      ensure(session.role === 'Platform admin', 'Only platform administrators provision accounts.');
      const a = command.value;
      ensure(
        a.name.trim() && a.principal.trim() && a.email.includes('@'),
        'Enter account name, principal and email.',
      );
      const at = s.accounts.findIndex((x) => x.id === a.id);
      if (at >= 0) s.accounts[at] = a;
      else s.accounts.push(a);
      entity = a.id;
      break;
    }
    case 'profile': {
      ensure(
        session.role === 'Landlord' && command.email.includes('@'),
        'Only the landlord can update this account contact.',
      );
      account!.email = command.email;
      entity = account!.id;
      break;
    }
  }
  s.audit.unshift({
    id: id('AUD'),
    accountId: command.type === 'account' ? command.value.id : session.accountId,
    date: new Date().toISOString(),
    actor: session.role,
    action,
    entity,
    reason,
  });
  return s;
}
function applyCorrection(
  s: State,
  session: Session,
  targetId: string,
  kind: Request['type'],
  amount: number,
  reason: string,
) {
  if (!reason.trim()) throw new Error('A correction reason is required.');
  const paymentCurrency = s.payments.find(
    (p) => p.id === targetId && p.accountId === session.accountId,
  )?.currency;
  const leaseId =
    s.invoices.find((i) => i.id === targetId && i.accountId === session.accountId)?.leaseId ??
    targetId;
  const targetLease = s.leases.find((l) => l.id === leaseId && l.accountId === session.accountId);
  const currency =
    paymentCurrency ??
    (targetLease
      ? propertyForLease(s, targetLease).currency
      : s.accounts.find((a) => a.id === session.accountId)!.currency);
  amount = round(amount, currency);
  if (!Number.isFinite(amount)) throw new Error('Enter a finite correction amount.');

  const p = s.payments.find((p) => p.id === targetId && p.accountId === session.accountId);
  if (kind === 'Reversal') {
    if (!p || p.reversed || p.refund > 0) throw new Error('This cash receipt cannot be reversed.');
    for (const a of p.allocations) s.invoices.find((i) => i.id === a.invoiceId)!.paid -= a.amount;
    p.reversed = true;
  } else if (kind === 'Refund') {
    if (!p || amount <= 0 || amount > creditAvailable(s, p))
      throw new Error('Refund cannot exceed available unallocated funds.');
    p.refund += amount;
  } else if (kind === 'Write-off') {
    const i = s.invoices.find((i) => i.id === targetId && i.accountId === session.accountId);
    if (!i || amount <= 0 || amount > balance(i))
      throw new Error('Write-off cannot exceed the invoice balance.');
    i.adjustments.push({ amount: -amount, reason });
  } else if (['Void invoice', 'Waive invoice', 'Waive late fee'].includes(kind)) {
    const i = s.invoices.find((i) => i.id === targetId && i.accountId === session.accountId);
    if (!i) throw new Error('Invoice unavailable.');
    if (kind === 'Void invoice') {
      if (i.paid) throw new Error('Reverse allocated cash before voiding an invoice.');
      i.voided = true;
    } else if (kind === 'Waive late fee') {
      if (!i.late || i.lateFeeWaived) throw new Error('No unwaived late fee is available.');
      i.lateFeeAssessed = true;
      i.lateFeeWaived = true;
      i.adjustments.push({
        amount: -Math.min(i.late, balance(i)),
        reason: 'Late fee waiver: ' + reason,
      });
    } else {
      const due = balance(i);
      if (!due) throw new Error('No outstanding invoice balance to waive.');
      i.adjustments.push({ amount: -due, reason: 'Invoice waiver: ' + reason });
      i.waived = true;
    }
  } else if (kind === 'Deposit refund') {
    const l = s.leases.find((l) => l.id === targetId && l.accountId === session.accountId);
    if (!l || amount <= 0 || amount > depositHeld(s, l.id))
      throw new Error('Refund cannot exceed held deposit.');
    s.deposits.push({
      id: id('DEP'),
      accountId: session.accountId,
      leaseId: l.id,
      kind: 'Refund',
      amount,
      date: DEMO_DATE,
      reason,
    });
  } else {
    const t = s.tenants.find((t) => t.id === targetId && t.accountId === session.accountId);
    if (!t) throw new Error('Tenant unavailable.');
    t.identity = 'Exception';
    t.identityNote = reason;
  }
}
export interface RentalAdapter {
  load(): Promise<State>;
  commit(state: State, session: Session, command: Command): Promise<State>;
  reset(): Promise<State>;
}
const STORAGE = 'rental-frontend-v1';
export const localAdapter: RentalAdapter = {
  async load() {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return seed();
    try {
      const parsed = JSON.parse(raw) as State;
      if (
        parsed.version !== 1 ||
        Object.keys(seed()).some(
          (k) =>
            k !== 'version' && !Array.isArray((parsed as unknown as Record<string, unknown>)[k]),
        )
      )
        throw new Error();
      return parsed;
    } catch {
      throw new Error(
        'Saved preview data could not be read. Reset the preview to restore the sample workspace.',
      );
    }
  },
  async commit(state, session, command) {
    const next = execute(state, session, command);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(next));
    } catch {
      throw new Error(
        'The browser could not save this change. Free browser storage or reset preview data.',
      );
    }
    return next;
  },
  async reset() {
    const next = seed();
    localStorage.setItem(STORAGE, JSON.stringify(next));
    return next;
  },
};
