'use client';
import {useEffect,useRef,useState} from 'react';
import {foundationClient} from '@/lib/foundation-client';
import {Alert,Button,Card,Field,Input,PageHeading,Select} from './ui';

type Plan={id:'starter'|'growth'|'portfolio';name:string;description:string;monthly:number|null;annually:number|null;features:string[];published:boolean;capabilities:{key:string;label:string}[];trialMonths:number;ctaLabel:string};
type Catalog={version:number;currency:string;plans:Plan[];expiryMode:'read_only'|'blocked'|'notice'};
type Feature={key:string;label:string;requires:string[]};

export function PlatformBilling(){
  const [catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef({input:'',key:''});
  const [available,setAvailable]=useState<Feature[]>([]);
  async function load(){setError('');try{const {availableFeatures,...data}=await foundationClient.request<Catalog&{availableFeatures:Feature[]}>('/platform/billing');setCatalog(data);setAvailable(availableFeatures);}catch(e){setError((e as Error).message);}}
  useEffect(()=>{void load();},[]);
  function edit(id:string,patch:Partial<Plan>){setNotice('');setCatalog(value=>value?{...value,plans:value.plans.map(plan=>plan.id===id?{...plan,...patch}:plan)}:value);}
  function toggle(id:string,key:string,on:boolean){
    const plan=catalog!.plans.find(plan=>plan.id===id)!;const selected=new Map(plan.capabilities.map(feature=>[feature.key,feature.label]));
    function add(key:string){if(selected.has(key))return;const feature=available.find(feature=>feature.key===key)!;selected.set(key,feature.label);feature.requires.forEach(add);}
    if(on)add(key);else{selected.delete(key);let changed=true;while(changed){changed=false;for(const feature of available)if(selected.has(feature.key)&&feature.requires.some(key=>!selected.has(key))){selected.delete(feature.key);changed=true;}}}
    edit(id,{capabilities:available.filter(feature=>selected.has(feature.key)).map(feature=>({key:feature.key,label:selected.get(feature.key)!}))});
  }
  return <section aria-label="Billing and public pricing">
    <PageHeading title="Billing & pricing" description="Configure the plan details and prices published on your landing page." />
    {error&&<Alert tone="error">{error}</Alert>}{notice&&<Alert>{notice}</Alert>}
    <Card title="Plan access and trial settings" action={<Button variant="secondary" disabled={busy} onClick={()=>void load()}>Refresh pricing</Button>}><p>Choose the features each plan includes. Changes apply to its assigned accounts and public plan cards. Trials end on their original date; editing a plan does not restart them. Payment collection is not connected.</p></Card>
    {!catalog&&!error&&<p role="status">Loading pricing…</p>}
    {catalog&&<form onSubmit={async event=>{
      event.preventDefault();setBusy(true);setError('');setNotice('');
      try{
        const input=JSON.stringify({...catalog,plans:catalog.plans.map(plan=>({...plan,features:plan.features.map(value=>value.trim()).filter(Boolean)}))});if(request.current.input!==input)request.current={input,key:crypto.randomUUID()};
        setCatalog(await foundationClient.request<Catalog>('/platform/billing',{method:'POST',headers:{'Idempotency-Key':request.current.key},body:input}));
        request.current={input:'',key:''};setNotice('Pricing saved and published. The landing page uses these settings.');
      }catch(e){setError((e as Error).message);}finally{setBusy(false);}
    }}><fieldset disabled={busy} className="form-fields">
      <Card><Field label="Pricing currency"><Select value={catalog.currency} onChange={event=>{setNotice('');setCatalog({...catalog,currency:event.target.value});}}><option value="UGX">UGX — Ugandan shilling</option><option value="USD">USD — US dollar</option></Select></Field></Card>
      <Card><Field label="When trial or plan access ends" hint="Existing records are retained. Account security, plan status and support remain accessible."><Select value={catalog.expiryMode} onChange={event=>setCatalog({...catalog,expiryMode:event.target.value as Catalog['expiryMode']})}><option value="read_only">Read-only until a plan is activated</option><option value="blocked">Block workspace until a plan is activated</option><option value="notice">Show notice and continue full access</option></Select></Field></Card>
      <div className="platform-billing-grid">{catalog.plans.map(plan=><Card key={plan.id} title={plan.name}>
        <Field label="Plan name"><Input required maxLength={80} value={plan.name} onChange={e=>edit(plan.id,{name:e.target.value})} /></Field>
        <Field label="Description"><Input maxLength={240} value={plan.description} onChange={e=>edit(plan.id,{description:e.target.value})} /></Field>
        <Field label="Monthly price" hint={plan.trialMonths?'Post-trial price shown publicly. No automatic charging. Leave blank while unconfirmed.':'Leave blank until a price is confirmed.'}><Input type="number" min={plan.id==='starter'?(catalog.currency==='UGX'?1:0.01):0} max={1000000000} step={catalog.currency==='UGX'?'1':'0.01'} required={plan.published&&!plan.trialMonths} value={plan.monthly??''} onChange={e=>edit(plan.id,{monthly:e.target.value===''?null:Number(e.target.value)})} /></Field>
        <Field label="Annual price"><Input type="number" min={plan.id==='starter'?(catalog.currency==='UGX'?1:0.01):0} max={1000000000} step={catalog.currency==='UGX'?'1':'0.01'} required={plan.published&&!plan.trialMonths} value={plan.annually??''} onChange={e=>edit(plan.id,{annually:e.target.value===''?null:Number(e.target.value)})} /></Field>
        {plan.id==='starter'&&<Field label="Free trial — calendar months" hint="Applies to new Starter trials only. Existing trial end dates are retained."><Input type="number" min={1} max={12} required value={plan.trialMonths} onChange={e=>edit(plan.id,{trialMonths:Number(e.target.value)})} /></Field>}
        <Field label="Landing button text"><Input required maxLength={40} value={plan.ctaLabel} onChange={e=>edit(plan.id,{ctaLabel:e.target.value})} /></Field>
        <details className="plan-feature-panel"><summary>Included features ({plan.capabilities.length})</summary><fieldset className="plan-feature-picker"><legend>Choose included features</legend><p className="muted">Required companion features are selected together. Labels can be edited for the landing page.</p>{available.map(feature=>{
          const selected=plan.capabilities.find(item=>item.key===feature.key);
          return <div key={feature.key}><label className="confirm"><input type="checkbox" checked={Boolean(selected)} onChange={e=>toggle(plan.id,feature.key,e.target.checked)} />{feature.label}</label>{selected&&<Input aria-label={'Display label for '+feature.label} maxLength={120} required value={selected.label} onChange={e=>edit(plan.id,{capabilities:plan.capabilities.map(item=>item.key===feature.key?{...item,label:e.target.value}:item)})} />}</div>;
        })}</fieldset></details>
        <Field label="Additional display notes" hint="Optional text only; use the feature switches above to grant access."><textarea rows={3} value={plan.features.join('\n')} onChange={e=>edit(plan.id,{features:e.target.value.split('\n')})} /></Field>
        <label className="confirm"><input type="checkbox" checked={plan.published} disabled={plan.id==='starter'} onChange={e=>edit(plan.id,{published:e.target.checked})} />Show on landing page</label>
      </Card>)}</div>
      <div className="form-actions"><Button type="submit">{busy?'Saving…':'Save and publish pricing'}</Button></div>
    </fieldset></form>}
  </section>;
}
