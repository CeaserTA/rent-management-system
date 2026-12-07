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
// A locking read is used only after the caller has locked landlord_accounts.
export async function getLimits(tx: SqlClient, accountId: string, currentRead = false) {
  const lock = currentRead ? ' LOCK IN SHARE MODE' : '';
  const row = (await tx.query(`SELECT s.version,s.plan_id,s.starts_at,s.current_period_end,s.status,
      s.billing_interval,s.price_at_signup,s.snapshot_currency,s.unit_limit_override,p.name,p.unit_limit,
      b.upgrade_warning_threshold_percent,c.expiry_mode,
      UTC_TIMESTAMP(6)>=s.current_period_end AS elapsed,
      UTC_TIMESTAMP(6)>=DATE_ADD(s.current_period_end,INTERVAL b.past_due_grace_days DAY) AS after_grace
    FROM account_subscriptions s JOIN plans p ON p.id=s.plan_id
    JOIN billing_settings b ON b.singleton=1 JOIN platform_pricing_catalog c ON c.singleton=1
    WHERE s.account_id=$1` + lock, [accountId])).rows[0];
  if (!row?.status || !row.current_period_end) {
    throw new Problem(403, 'SUBSCRIPTION_REQUIRED', 'Contact the platform administrator to configure your subscription.');
  }
  const usage = Number((await tx.query("SELECT COUNT(*) AS n FROM units WHERE account_id=$1 AND state='active'" + lock, [accountId])).rows[0].n);
  const effectiveLimit = row.unit_limit_override ?? row.unit_limit;
  const status = row.elapsed && row.status !== 'cancelled' ? 'past_due' : row.status;
  const delinquent = status === 'past_due' && Boolean(row.after_grace);
  const cancelled = status === 'cancelled' && Boolean(row.elapsed);
  const blocked = cancelled && row.expiry_mode === 'blocked';
  const readOnly = delinquent || (cancelled && row.expiry_mode === 'read_only');
  return {
    version:row.version, planId:row.plan_id, planName:row.name, status, billingInterval:row.billing_interval,
    priceAtSignup:row.price_at_signup, currency:row.snapshot_currency, unitLimitOverride:row.unit_limit_override,
    startsAt:isoString(row.starts_at), endsAt:isoString(row.current_period_end), usage, effectiveLimit,
    warningThreshold:row.upgrade_warning_threshold_percent,
    nearLimit:effectiveLimit !== null && usage * 100 >= effectiveLimit * row.upgrade_warning_threshold_percent,
    // Keep the current dashboard response shape until the presentation stage.
    state:readOnly || blocked ? 'expired' : status, features:planFeatures.map(feature=>feature.key), readOnly, blocked,
    trialBannerText: process.env.TRIAL_BANNER_TEXT?.trim() || null,
    trialBannerContact: process.env.TRIAL_BANNER_CONTACT?.trim() || null,
  };
}

export const accountPlan = getLimits;

export function assertWritable(access: Awaited<ReturnType<typeof getLimits>>) {
  if (access.readOnly || access.blocked) throw new Problem(403,'PLAN_EXPIRED','Your subscription has ended. Contact the platform administrator to resume changes.');
}

export async function requirePlanWrite(tx:SqlClient,accountId:string) {
  assertWritable(await getLimits(tx,accountId));
}

export async function startTrial(tx: SqlClient, accountId: string, planId?: string, interval: 'monthly'|'yearly' = 'monthly') {
  const plan = (await tx.query(`SELECT p.*,b.trial_days FROM plans p JOIN billing_settings b ON b.singleton=1
    WHERE p.is_active=1 AND p.is_contact_only=0 AND ($1 IS NULL OR p.id=$1)
    ORDER BY p.sort_order LIMIT 1 LOCK IN SHARE MODE`, [planId ?? null])).rows[0];
  if (!plan) throw bad('Select an available self-service plan.');
  const price = interval === 'yearly' ? plan.price_yearly : plan.price_monthly;
  if (price === null) throw dependency('The selected interval has no published price.');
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

// Requires the account write lock. Future restore operations must use this check too.
export async function canAddUnit(tx: SqlClient, accountId: string) {
  const access = await getLimits(tx,accountId,true);
  assertWritable(access);
  if (access.effectiveLimit === null || access.usage < access.effectiveLimit) return;
  const next = (await tx.query(`SELECT id,name,unit_limit,price_monthly,price_yearly,currency,is_contact_only FROM plans
    WHERE is_active=1 AND id<>$1 AND (unit_limit IS NULL OR unit_limit>$2)
    ORDER BY unit_limit IS NULL,unit_limit,sort_order LIMIT 1 LOCK IN SHARE MODE`, [access.planId,access.usage])).rows[0];
  const price = access.billingInterval === 'yearly' ? next?.price_yearly : next?.price_monthly;
  const contact = !next || next.is_contact_only || next.unit_limit === null || price == null;
  const saving = !contact && access.priceAtSignup != null && access.currency === next.currency
    ? Math.max(0,Number((Number(access.priceAtSignup)/access.effectiveLimit - Number(price)/next.unit_limit).toFixed(2))) : null;
  const message = `Your plan allows ${access.effectiveLimit} active ${access.effectiveLimit === 1 ? 'room' : 'rooms'}. ` + (contact ? 'Contact sales.' :
    `${next.name} allows ${next.unit_limit} ${next.unit_limit === 1 ? 'room' : 'rooms'} for ${next.currency} ${Number(price).toLocaleString('en')} (${access.billingInterval}).`);
  throw new CapacityDenied(message, {usage:access.usage,limit:access.effectiveLimit,planId:next?.id ?? null,
    name:next?.name ?? null, price:contact ? null : price, currency:next?.currency ?? null, interval:access.billingInterval,
    savingPerIncludedUnit:saving, contactSales:Boolean(contact)});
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
