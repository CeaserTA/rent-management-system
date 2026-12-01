'use client';
import {useEffect,useState} from 'react';
import {Check} from 'lucide-react';
import {systemCapabilities} from '@/lib/site-content';
type Plan={id:string;name:string;description:string;monthly:number;annually:number;features:string[]};
type Catalog={version:number;currency:string;plans:Plan[];freeSignup:boolean};
export function PublicPricing({signupUrl}:{signupUrl:string}){
  const [catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState(''),[cycle,setCycle]=useState<'monthly'|'annually'>('monthly');
  useEffect(()=>{
    let current=true;const controller=new AbortController();
    async function load(){try{
      const response=await fetch((process.env.NEXT_PUBLIC_API_BASE_URL??'http://127.0.0.1:4000')+'/api/v1/public/billing',{cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!response.ok)throw Error();const envelope=await response.json();
      if(!Array.isArray(envelope.data?.plans)||!envelope.data.plans.length)throw Error();
      if(current){setCatalog(envelope.data);setError('');}
    }catch{if(current){setCatalog(null);setError('Pricing is temporarily unavailable. You can still visit the free signup page.');}}}
    void load();window.addEventListener('focus',load);
    return()=>{current=false;controller.abort();window.removeEventListener('focus',load);};
  },[]);
  return <section className="section pricing-section" id="pricing" aria-labelledby="pricing-title"><div className="container">
    <div className="section-heading centered"><h2 id="pricing-title">Get started for free.</h2><p>Create your landlord workspace. No payment is required to get started.</p></div>
    {error&&<p role="alert" className="pricing-notice">{error} <a href={signupUrl}>Get started free</a></p>}
    {!catalog&&!error&&<p role="status" className="pricing-notice">Loading current pricing…</p>}
    {catalog&&<>
      <div className="billing-switch" role="group" aria-label="Billing period"><button aria-pressed={cycle==='monthly'} onClick={()=>setCycle('monthly')}>Monthly</button><button aria-pressed={cycle==='annually'} onClick={()=>setCycle('annually')}>Annually</button></div>
      <div className="pricing-grid" data-plan-count={catalog.plans.length}>{catalog.plans.map(plan=>{
        const amount=plan[cycle];return <article className="price-card" key={plan.id} aria-labelledby={'plan-'+plan.id}>
          <div className="plan-title"><h3 id={'plan-'+plan.id}>{plan.name}</h3>{plan.id==='starter'&&<span>Free</span>}</div>
          <div className="plan-price"><strong>{amount===0?'Free':new Intl.NumberFormat('en-UG',{style:'currency',currency:catalog.currency}).format(amount)}</strong>{amount>0&&<span>{cycle==='monthly'?'/ month':'/ year'}</span>}</div>
          <p className="plan-description">{plan.description}</p>
          {plan.features.length>0&&<ul className="public-plan-features">{plan.features.map(feature=><li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}</ul>}
          <a className="button primary full" href={signupUrl}>Get started free</a>
          {plan.id!=='starter'&&<small className="plan-billing-note">Start on free Starter. Paid-plan activation is not available yet.</small>}
        </article>;
      })}</div>
    </>}
    <div className="pricing-capabilities"><h3>Current system capabilities</h3><p>Connected tools for your rental portfolio.</p><ul>{systemCapabilities.map(feature=><li key={feature}><Check size={18} aria-hidden="true" /><span>{feature}</span></li>)}</ul></div>
  </div></section>;
}
