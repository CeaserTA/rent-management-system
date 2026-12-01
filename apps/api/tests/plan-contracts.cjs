const {test}=require('node:test'),assert=require('node:assert/strict');
const {catalogInput,planAssignment}=require('../src/public-access-contracts.js');
const {planFeatures,requestFeatures}=require('../src/plan-features.js');
const catalog=()=>({version:1,currency:'UGX',expiryMode:'read_only',plans:['starter','growth','portfolio'].map((id,index)=>({id,name:id,description:'Test configuration only',monthly:index?10000:null,annually:index?100000:null,features:[],published:true,capabilities:planFeatures.map(({key,label})=>({key,label})),trialMonths:index?0:1,ctaLabel:index?'Contact support':'Try free'}))});
test('PLAN-001/002 LP-13/40: configurable known capabilities, unique selections and companion features',()=>{
  assert(catalogInput.safeParse(catalog()).success);
  for(const mutate of [
    value=>value.plans[0].capabilities.push({key:'imaginary_feature',label:'Unsupported'}),
    value=>value.plans[0].capabilities.push(value.plans[0].capabilities[0]),
    value=>value.plans[0].capabilities=value.plans[0].capabilities.filter(feature=>feature.key!=='tenants'),
    value=>value.permissions=['accounts.provision'],
  ]){const value=catalog();mutate(value);assert.equal(catalogInput.safeParse(value).success,false);}
  const value=catalog();value.plans[0].capabilities=[];value.plans[0].features=['Display note only'];assert(catalogInput.safeParse(value).success);
});
test('PLAN-003/004 LP-08/13/40: finite Starter trial and protected explicit activation contract',()=>{
  for(const months of [0,-1,13,1.5]){const value=catalog();value.plans[0].trialMonths=months;assert.equal(catalogInput.safeParse(value).success,false);}
  const value=catalog();value.plans[0].monthly=0;assert.equal(catalogInput.safeParse(value).success,false);
  value.plans[0].monthly=30000;assert(catalogInput.safeParse(value).success);
  assert(planAssignment.safeParse({version:0,planId:'starter',months:1,reason:'Manual review'}).success);
  assert.equal(planAssignment.safeParse({version:0,planId:'starter',months:0,reason:'Manual review'}).success,false);
});
test('PLAN-002 LP-13/40: extra report, export and tenant access checks preserve core receipt PDFs',()=>{
  const root='/api/v1/accounts/00000000-0000-4000-8000-000000000000/';
  assert.deepEqual(requestFeatures(root+'reports/export','GET',{}, {reportType:'tax_summary'}),['reports','exports','accounting_tax']);
  assert.deepEqual(requestFeatures(root+'reports/issued','POST',{reportType:'ownership_share_summary'}),['report_snapshots','ownership_reports']);
  assert.deepEqual(requestFeatures(root+'tenants/tenant/portal-invitations','POST'),['tenants','tenant_portal']);
  assert.deepEqual(requestFeatures(root+'payments/payment/receipt/pdf','GET'),['cash_records']);
  assert.deepEqual(requestFeatures(root+'invoices/invoice/pdf','GET'),['invoices']);
  assert.deepEqual(requestFeatures(root+'reports/dashboard','GET'),['dashboard']);
});
