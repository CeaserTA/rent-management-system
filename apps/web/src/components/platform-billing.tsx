'use client';
import {useEffect,useRef,useState} from 'react';
import {foundationClient} from '@/lib/foundation-client';
import {Alert,Button,Card,Field,Input,PageHeading,Select} from './ui';

type Plan={id:'starter'|'growth'|'portfolio';name:string;description:string;monthly:number|null;annually:number|null;features:string[];published:boolean};
type Catalog={version:number;currency:string;plans:Plan[]};

export function PlatformBilling(){
  const [catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef({input:'',key:''});
  async function load(){setError('');try{setCatalog(await foundationClient.request<Catalog>('/platform/billing'));}catch(e){setError((e as Error).message);}}
  useEffect(()=>{void load();},[]);
  function edit(id:string,patch:Partial<Plan>){setNotice('');setCatalog(value=>value?{...value,plans:value.plans.map(plan=>plan.id===id?{...plan,...patch}:plan)}:value);}
  return <section aria-label="Billing and public pricing">
    <PageHeading title="Billing & pricing" description="Configure the plan details and prices published on your landing page." />
    {error&&<Alert tone="error">{error}</Alert>}{notice&&<Alert>{notice}</Alert>}
    <Card title="Free landlord signup" action={<Button variant="secondary" disabled={busy} onClick={()=>void load()}>Refresh pricing</Button>}><p>Landlords can get started on Starter for free. Additional published prices describe future plans; paid subscriptions and payment collection are not enabled.</p></Card>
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
      <div className="platform-billing-grid">{catalog.plans.map(plan=><Card key={plan.id} title={plan.id==='starter'?'Free Starter plan':plan.id==='growth'?'Growth plan':'Portfolio plan'}>
        <Field label="Plan name"><Input required maxLength={80} value={plan.name} onChange={e=>edit(plan.id,{name:e.target.value})} /></Field>
        <Field label="Description"><Input maxLength={240} value={plan.description} onChange={e=>edit(plan.id,{description:e.target.value})} /></Field>
        <Field label="Monthly price" hint={plan.id==='starter'?'Starter stays free.':'Leave blank until a price is confirmed.'}><Input type="number" min={0} max={1000000000} step={catalog.currency==='UGX'?'1':'0.01'} readOnly={plan.id==='starter'} required={plan.published} value={plan.monthly??''} onChange={e=>edit(plan.id,{monthly:e.target.value===''?null:Number(e.target.value)})} /></Field>
        <Field label="Annual price"><Input type="number" min={0} max={1000000000} step={catalog.currency==='UGX'?'1':'0.01'} readOnly={plan.id==='starter'} required={plan.published} value={plan.annually??''} onChange={e=>edit(plan.id,{annually:e.target.value===''?null:Number(e.target.value)})} /></Field>
        <Field label="Features — one per line" hint="Up to 10 features, 120 characters each."><textarea rows={5} value={plan.features.join('\n')} onChange={e=>edit(plan.id,{features:e.target.value.split('\n')})} /></Field>
        <label className="confirm"><input type="checkbox" checked={plan.published} disabled={plan.id==='starter'} onChange={e=>edit(plan.id,{published:e.target.checked})} />Show on landing page</label>
      </Card>)}</div>
      <div className="form-actions"><Button type="submit">{busy?'Saving…':'Save and publish pricing'}</Button></div>
    </fieldset></form>}
  </section>;
}
