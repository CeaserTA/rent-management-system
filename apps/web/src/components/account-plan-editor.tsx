'use client';
import {useEffect,useRef,useState} from 'react';
import {foundationClient} from '@/lib/foundation-client';
import {Alert,Drawer,Field,Form,Input,Select} from './ui';
import {formatDateTime} from '@/lib/display';
import type {AccountPlan} from '@/lib/foundation-client';
export function AccountPlanEditor({account,onClose}:{account:{id:string;name:string};onClose:()=>void}){
  const [current,setCurrent]=useState<AccountPlan|null>(null),[plans,setPlans]=useState<{id:string;name:string}[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState('');const request=useRef({input:'',key:''});
  useEffect(()=>{let live=true;Promise.all([foundationClient.request<AccountPlan>('/platform/accounts/'+account.id+'/subscription'),foundationClient.request<{plans:{id:string;name:string}[]}>('/platform/billing')]).then(([current,catalog])=>{if(live){setCurrent(current);setPlans(catalog.plans);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[account.id]);
  return <Drawer title={'Plan access: '+account.name} description="Grant access after your own billing review. This does not charge or record a payment." onClose={onClose}>
    <div className="account-plan-editor">
    {error&&<Alert tone="error">{error}</Alert>}{notice&&<Alert>{notice}</Alert>}
    {current&&<><p><strong>{current.planName}</strong> · {current.state}{current.endsAt&&<> · ends {formatDateTime(current.endsAt)}</>}</p>
      <Form onCancel={onClose} submit="Activate plan access" onSubmit={async data=>{
        setNotice('');const input=JSON.stringify({version:current.version,planId:String(data.get('planId')),months:Number(data.get('months')),reason:String(data.get('reason'))});
        if(request.current.input!==input)request.current={input,key:crypto.randomUUID()};
        setCurrent(await foundationClient.request<AccountPlan>('/platform/accounts/'+account.id+'/subscription',{method:'POST',headers:{'Idempotency-Key':request.current.key},body:input}));request.current={input:'',key:''};setNotice('Plan access activated. The trial was not restarted.');
      }}>
        <Field label="Plan"><Select name="planId" defaultValue={current.planId??'starter'}>{plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}</Select></Field>
        <Field label="Access period from activation"><Select name="months"><option value="1">1 calendar month</option><option value="12">12 calendar months</option></Select></Field>
        <Field label="Reason"><Input name="reason" required minLength={3} maxLength={500} /></Field>
      </Form></>}
    </div></Drawer>;
}
