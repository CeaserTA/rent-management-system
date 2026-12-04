export type Role =
  'Landlord' | 'Accountant' | 'Assistant' | 'Tenant' | 'Platform admin' | 'Co-owner';
export type Currency = 'UGX' | 'USD' | 'RWF';
export type Cycle = 'Weekly' | 'Monthly' | 'Quarterly' | 'Semiannual' | 'Annual';
export type Section =
  | 'dashboard'
  | 'properties'
  | 'tenants'
  | 'leases'
  | 'invoices'
  | 'payments'
  | 'deposits'
  | 'move-outs'
  | 'expenses'
  | 'approvals'
  | 'reports'
  | 'notifications'
  | 'team'
  | 'settings'
  | 'audit'
  | 'accounts'
  | 'profile';
export interface Account {
  id: string;
  name: string;
  principal: string;
  email: string;
  currency: Currency;
  timezone: string;
  status: 'Active' | 'Suspended';
}
export interface Share {
  party: string;
  percent: number;
  partyId?: string;
  email?: string;
  phone?: string;
  identification?: string;
}
export interface Ownership {
  effective: string;
  shares: Share[];
}
export interface Property {
  id: string;
  accountId: string;
  name: string;
  address: string;
  type: string;
  currency: Currency;
  owners: Ownership[];
  totalFloors?: number;
  totalParkingSlots?: number;
  archived?: boolean;
}
export interface Unit {
  id: string;
  accountId: string;
  propertyId: string;
  name: string;
  bedrooms: number;
  rent: number;
  reserved: boolean;
  floor?: string;
  bathrooms?: number;
  defaultDeposit?: number;
}
export interface Tenant {
  id: string;
  accountId: string;
  name: string;
  email: string;
  phone: string;
  identity: 'Pending' | 'Verified' | 'Exception'; // Historical preview records only.
  nin?: string;
  tin?: string;
  identityNote: string;
  identifier?: string;
  identityType?: 'National ID' | 'Passport';
  verifiedOn?: string;
  verifiedBy?: Role;
  status?: 'Prospect' | 'Active' | 'Notice given' | 'Past' | 'Blacklisted';
  documents?: Attachment[];
}
export interface Lease {
  id: string;
  accountId: string;
  tenantId: string;
  unitId: string;
  start: string;
  end: string;
  rent: number;
  deposit: number;
  cycle: Cycle;
  dueDay: number;
  grace: number;
  lateFeeType: 'Fixed' | 'Percent';
  lateFee: number;
  status: 'Draft' | 'Active' | 'Ended';
  predecessor?: string;
  amendments: { effective: string; rent: number; reason: string }[];
  documents: Attachment[];
  proration: 'Daily' | 'None';
}
export interface Attachment {
  name: string;
  size: number;
  type: string;
}
export interface Invoice {
  id: string;
  accountId: string;
  leaseId: string;
  period: string;
  periodEnd: string;
  issued: string;
  due: string;
  rent: number;
  other: number;
  late: number;
  paid: number;
  voided: boolean;
  lateFeeAssessed?: boolean;
  lateFeeWaived?: boolean;
  waived?: boolean;
  graceEnd?: string;
  adjustments: { amount: number; reason: string }[];
}
export interface Allocation {
  invoiceId: string;
  amount: number;
  date?: string;
}
export interface Payment {
  id: string;
  accountId: string;
  tenantId: string;
  propertyId: string;
  currency: Currency;
  amount: number;
  date: string;
  reference: string;
  kind: 'Ordinary' | 'Advance';
  period?: string;
  allocations: Allocation[];
  credit: number;
  reversed: boolean;
  refund: number;
}
export interface DepositEntry {
  id: string;
  accountId: string;
  leaseId: string;
  kind: 'Receipt' | 'Deduction' | 'Refund' | 'Transfer in' | 'Transfer out';
  amount: number;
  date: string;
  reason: string;
  reference?: string;
}
export interface Expense {
  id: string;
  accountId: string;
  propertyId: string;
  amount: number;
  date: string;
  category: string;
  vendor: string;
  description: string;
  status: 'Pending' | 'Authorized' | 'Rejected';
  submittedBy: Role;
  evidence: Attachment[];
}
export interface Request {
  id: string;
  accountId: string;
  type:
    | 'Reversal'
    | 'Refund'
    | 'Write-off'
    | 'Deposit refund'
    | 'Identity exception'
    | 'Void invoice'
    | 'Waive invoice'
    | 'Waive late fee';
  targetId: string;
  amount: number;
  reason: string;
  by: Role;
  status: 'Pending' | 'Approved' | 'Rejected';
}
export interface MoveOut {
  id: string;
  accountId: string;
  leaseId: string;
  notice: string;
  intended?: string;
  vacated: string;
  documents?: Attachment[];
  holdForInspection?: boolean;
  inspection: boolean;
  keys: boolean;
  reviewed: boolean;
  residualReason: string;
  status: 'Review' | 'Closed';
}
export interface Member {
  id: string;
  accountId: string;
  name: string;
  email: string;
  role: 'Accountant' | 'Assistant' | 'Co-owner';
  properties: string[];
  status: 'Invited' | 'Active' | 'Revoked';
  permissions: string[];
}
export interface Notice {
  id: string;
  accountId: string;
  tenantId: string;
  type: string;
  date: string;
  status: 'Queued' | 'Failed' | 'Unknown' | 'Preview';
  attempts: number;
  text: string;
}
export interface Audit {
  id: string;
  accountId: string;
  date: string;
  actor: Role;
  action: string;
  entity: string;
  reason: string;
}
export interface Snapshot {
  from?: string;
  to?: string;
  sourceIncome?: number;
  sourceExpense?: number;
  id: string;
  accountId: string;
  date: string;
  propertyId: string;
  currency: Currency;
  rows: {
    party: string;
    percent: number;
    partyId?: string;
    email?: string;
    phone?: string;
    identification?: string;
    income: number;
    expense: number;
  }[];
}
export interface State {
  version: 1;
  accounts: Account[];
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  invoices: Invoice[];
  payments: Payment[];
  deposits: DepositEntry[];
  expenses: Expense[];
  requests: Request[];
  moveOuts: MoveOut[];
  members: Member[];
  notices: Notice[];
  audit: Audit[];
  snapshots: Snapshot[];
}
export interface Session {
  accountId: string;
  role: Role;
  tenantId?: string;
}
export type Entity = Exclude<keyof State, 'version'>;
export interface ApiError {
  code: 'VALIDATION' | 'FORBIDDEN' | 'CONFLICT' | 'OFFLINE' | 'SESSION_EXPIRED';
  message: string;
}
