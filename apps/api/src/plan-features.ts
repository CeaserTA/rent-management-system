import { isoString, nowSql, parseJson, type SqlClient } from './sql.js';
import {Problem,dependency,missing} from './errors.js';

// Supported operations are code-defined; plan membership and labels are stored in the catalog.
export const planFeatures=[
  {key:'buildings',label:'Building and unit records'},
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
export type PlanAccess={version:number;planId:string|null;planName:string;state:'legacy'|'trial'|'active'|'expired';startsAt:string|null;endsAt:string|null;features:PlanFeature[];readOnly:boolean;blocked:boolean};

export async function accountPlan(tx:SqlClient,accountId:string):Promise<PlanAccess>{
  await tx.query("SELECT set_config('app.account_id',$1,true)",[accountId]);
  const row=(await tx.query(`SELECT a.id,s.version,s.plan_id,s.access_kind,s.starts_at,s.ends_at,
    s.ends_at<=${nowSql(tx)} AS expired,c.plans,c.expiry_mode
    FROM landlord_accounts a CROSS JOIN platform_pricing_catalog c LEFT JOIN account_subscriptions s ON s.account_id=a.id
    WHERE a.id=$1 AND c.singleton`,[accountId])).rows[0];
  if(!row)throw missing();
  if(!row.plan_id)return {version:0,planId:null,planName:'Administrator-managed access',state:'legacy',startsAt:null,endsAt:null,features:planFeatures.map(feature=>feature.key),readOnly:false,blocked:false};
  const plans=parseJson<Array<{id:string;name:string;capabilities?:Array<{key:PlanFeature}>}>>(row.plans);
  const plan=plans.find((plan)=>plan.id===row.plan_id);
  if(!plan||!Array.isArray(plan.capabilities))throw dependency('Plan settings are unavailable.');
  const expired=Boolean(row.expired);
  return {version:row.version,planId:row.plan_id,planName:plan.name,state:expired?'expired':row.access_kind,
    startsAt:isoString(row.starts_at),endsAt:isoString(row.ends_at),features:plan.capabilities.map((feature)=>feature.key),readOnly:expired&&row.expiry_mode==='read_only',blocked:expired&&row.expiry_mode==='blocked'};
}
export async function requirePlanFeature(tx:SqlClient,accountId:string,key:PlanFeature){
  const plan=await accountPlan(tx,accountId);
  if(plan.blocked)throw new Problem(403,'PLAN_EXPIRED','Plan access has ended. Contact the platform administrator to activate a plan.');
  if(!plan.features.includes(key))throw new Problem(403,'PLAN_FEATURE_UNAVAILABLE','Your account plan does not include this feature. Contact the platform administrator.');
}
export async function requirePlanWrite(tx:SqlClient,accountId:string){
  const plan=await accountPlan(tx,accountId);
  if(plan.readOnly||plan.blocked)throw new Problem(403,'PLAN_EXPIRED','Plan access has ended. Your existing records are retained; contact the platform administrator.');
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
