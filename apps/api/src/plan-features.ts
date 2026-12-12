import { isoString, type SqlClient } from './sql.js';
import {Problem,bad,dependency} from './errors.js';

// Supported operations are code-defined; plan membership and labels are stored in the catalog.
export const planFeatures=[
  {key:'buildings',label:'Building and room records'},
  {key:'tenants',label:'Tenant contacts and documents'},
  {key:'leases',label:'Lease management'},
  {key:'invoices',label:'Rent invoices and outstanding balances'},
  {key:'cash_records',label:'Cash payments and PDF receipts'},
  {key:'deposits',label:'Deposit records'},
  {key:'expenses',label:'Expense records'},
  {key:'dashboard',label:'Dashboard and occupancy overview'},
  {key:'support',label:'In-app support'},
  {key:'team',label:'Accountant and assistant access'},
  {key:'approvals',label:'Staff approval workflows'},
  {key:'tenant_portal',label:'Tenant portal access'},
  {key:'reminders',label:'Rent reminders'},
  {key:'reports',label:'Detailed financial and building reports'},
  {key:'exports',label:'CSV and PDF report exports'},
  {key:'joint_ownership',label:'Joint ownership and share history'},
  {key:'coowner_access',label:'Controlled co-owner access'},
  {key:'ownership_reports',label:'Income and expenses by ownership share'},
  {key:'accounting_tax',label:'Accounting and tax summaries'},
  {key:'report_snapshots',label:'Saved issued report snapshots'},
  {key:'audit',label:'Detailed activity and audit history'},
] as const;
export type PlanFeature=typeof planFeatures[number]['key'];
export const featureDependencies:Partial<Record<PlanFeature,PlanFeature[]>>={leases:['buildings','tenants'],invoices:['leases'],cash_records:['invoices'],deposits:['leases'],expenses:['buildings'],dashboard:['buildings','invoices','cash_records'],approvals:['team','expenses'],tenant_portal:['leases'],reminders:['invoices'],reports:['dashboard','expenses'],joint_ownership:['buildings'],coowner_access:['team','joint_ownership'],ownership_reports:['reports'],accounting_tax:['reports'],report_snapshots:['reports']};
// CR-012: Ndaru Rentals single-organization model operates independently of legacy SaaS subscriptions.
// Valid Ndaru access works with no subscription row and ignores expired or capped legacy rows.
export async function getLimits(tx: SqlClient, accountId: string, currentRead = false) {
  const lock = currentRead ? ' LOCK IN SHARE MODE' : '';
  const usage = Number(
    (await tx.query("SELECT COUNT(*) AS n FROM units WHERE account_id=$1 AND state='active'" + lock, [accountId]))
      .rows[0]?.n ?? 0,
  );
  return {
    version: 1,
    planId: 'ndaru-internal',
    planName: 'Ndaru Rentals',
    status: 'active',
    billingInterval: 'monthly' as const,
    priceAtSignup: null,
    currency: 'UGX',
    unitLimitOverride: null,
    startsAt: null,
    endsAt: null,
    usage,
    effectiveLimit: null,
    warningThreshold: 100,
    nearLimit: false,
    state: 'active',
    features: planFeatures.map((feature) => feature.key).filter((key) => key !== 'support'),
    readOnly: false,
    blocked: false,
    trialBannerText: null,
    trialBannerContact: null,
  };
}

export const accountPlan = getLimits;

export function assertWritable(_access: Awaited<ReturnType<typeof getLimits>>) {
  // CR-012: No SaaS subscription write lock in Ndaru Rentals single-organization mode.
}

export async function requirePlanWrite(_tx: SqlClient, _accountId: string) {
  // CR-012: No subscription row required for Ndaru Rentals writes.
}

export async function startTrial(tx: SqlClient, accountId: string, planId?: string, interval: 'monthly'|'yearly' = 'monthly') {
  const plan = (await tx.query(`SELECT p.*,b.trial_days FROM plans p JOIN billing_settings b ON b.singleton=1
    WHERE p.is_active=1 AND p.is_contact_only=0 AND ($1 IS NULL OR p.id=$1)
    ORDER BY p.sort_order LIMIT 1 LOCK IN SHARE MODE`, [planId ?? null])).rows[0];
  if (!plan) return { plan: 'ndaru-internal', trialDays: 0, billingInterval: interval, priceAtSignup: 0, currency: 'UGX' };
  const price = interval === 'yearly' ? plan.price_yearly : plan.price_monthly;
  if (price === null) return { plan: plan.id, trialDays: 0, billingInterval: interval, priceAtSignup: 0, currency: plan.currency };
  await tx.query(`INSERT INTO account_subscriptions(account_id,plan_id,access_kind,status,starts_at,ends_at,
    current_period_end,billing_interval,price_at_signup,snapshot_currency)
    VALUES($1,$2,'trial','trial',UTC_TIMESTAMP(6),DATE_ADD(UTC_TIMESTAMP(6), INTERVAL $3 DAY),
      DATE_ADD(UTC_TIMESTAMP(6), INTERVAL $3 DAY),$4,$5,$6)`,
    [accountId,plan.id,plan.trial_days,interval,price,plan.currency]);
  return {plan:plan.id, trialDays:plan.trial_days, billingInterval:interval, priceAtSignup:price, currency:plan.currency};
}

export class CapacityDenied extends Problem {
  constructor(message:string, readonly upgrade: Record<string,unknown>) {
    super(409,'UNIT_LIMIT_REACHED',message);
  }
}

export async function canAddUnit(_tx: SqlClient, _accountId: string) {
  // CR-012: Commercial SaaS room caps are retired for Ndaru Rentals; physical building/parking controls remain.
}

export async function recordCapacityDenial(tx:SqlClient, accountId:string, actor:string, requestId:string) {
  const hour = (await tx.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d %H:00:00') AS hour_utc")).rows[0].hour_utc;
  await tx.query(`INSERT INTO capacity_denial_counts(account_id,hour_utc) VALUES($1,$2)
    ON DUPLICATE KEY UPDATE denial_count=denial_count+1`,[accountId,hour]);
  const bucket=(await tx.query('SELECT audit_id FROM capacity_denial_counts WHERE account_id=$1 AND hour_utc=$2 FOR UPDATE',[accountId,hour])).rows[0];
  if (bucket.audit_id === null) {
    await tx.query(`INSERT INTO billing_audit_log(actor,actor_user_id,entity,entity_id,field,new_value,request_id)
      VALUES('landlord',$1,'capacity',$2,'denied',JSON_OBJECT('hourUtc',$3),$4)`,[actor,accountId,hour,requestId]);
    await tx.query('UPDATE capacity_denial_counts SET audit_id=LAST_INSERT_ID() WHERE account_id=$1 AND hour_utc=$2',[accountId,hour]);
  }
}

export function requestFeatures(path:string,method:string,body:Record<string,unknown>={},query:Record<string,unknown>={}):PlanFeature[]{
  const suffix=path.replace(/^\/api\/v1\/accounts\/[0-9a-f-]+\/?/i,'');
  const result:PlanFeature[]=[];
  if(/^properties(?:\/|$)/.test(suffix))result.push('buildings');
  else if(/^tenants(?:\/|$)/.test(suffix))result.push('tenants');
  else if(/^leases(?:\/|$)/.test(suffix))result.push('leases');
  else if(/^(invoices|billing)(?:\/|$)/.test(suffix))result.push('invoices');
  else if(/^payments(?:\/|$)/.test(suffix))result.push('cash_records');
  else if(/^deposits(?:\/|$)/.test(suffix))result.push('deposits');
  else if(/^move-outs(?:\/|$)/.test(suffix))result.push('leases','deposits','cash_records');
  else if(/^expenses(?:\/|$)/.test(suffix))result.push('expenses');
  else if(/^notifications(?:\/|$)/.test(suffix))result.push('reminders');
  else if(/^tenant-portal(?:\/|$)/.test(suffix))result.push('tenant_portal');
  else if(/^support-messages(?:\/|$)/.test(suffix))result.push('support');
  else if(/^audit-events(?:\/|$)/.test(suffix))result.push('audit');
  else if(/^(members|invitations)(?:\/|$)/.test(suffix))result.push('team');
  if(/^reports\/(dashboard|rental-summary)(?:\/|$)/.test(suffix))result.push('dashboard');
  else if(/^reports\/ownership-shares/.test(suffix))result.push('ownership_reports');
  else if(/^reports\/tax-summary/.test(suffix))result.push('accounting_tax');
  else if(/^reports\/issued/.test(suffix))result.push('report_snapshots');
  else if(/^reports(?:\/|$)/.test(suffix))result.push('reports');
  if(/\/export(?:\/|$)/.test(suffix))result.push('exports');
  if(/\/portal-(access|invitations)(?:\/|$)/.test(suffix))result.push('tenant_portal');
  if(/\/move-out(?:\/|$)/.test(suffix))result.push('deposits','cash_records');
  if(body.role==='coowner')result.push('coowner_access');
  if(method!=='GET'&&(/\/decision$/.test(suffix)||/correction-requests\/.+\/decision$/.test(suffix)))result.push('approvals');
  if(suffix==='reports/export'&&query.reportType==='tax_summary')result.push('accounting_tax');
  if(suffix==='reports/export'&&query.reportType==='ownership_share_summary')result.push('ownership_reports');
  if(suffix==='reports/export'&&query.reportType==='audit_history')result.push('audit');
  if(suffix==='reports/issued'&&body.reportType==='tax_summary')result.push('accounting_tax');
  if(suffix==='reports/issued'&&body.reportType==='ownership_share_summary')result.push('ownership_reports');
  return [...new Set(result)];
}
