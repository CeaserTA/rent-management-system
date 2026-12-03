import {z} from 'zod';
import {planFeatures,featureDependencies} from './plan-features.js';
const featureKey=z.enum(planFeatures.map(feature=>feature.key));

export const signupInput = z.object({
  name:z.string().trim().min(1).max(200),
  email:z.string().trim().email().max(254).transform(value=>value.toLowerCase()),
  phone:z.string().trim().min(7).max(40).regex(/^\+?[0-9 ()-]+$/, 'Enter a valid phone number.').refine(value=>value.replace(/\D/g,'').length>=7),
  planId:z.string().min(1).max(16).optional(),
  billingInterval:z.enum(['monthly','yearly']).optional(),
  password:z.string().min(12).max(128),
}).strict();

const plan = z.object({
  id:z.enum(['starter','growth','portfolio']),name:z.string().trim().min(1).max(80),
  description:z.string().trim().max(240),
  monthly:z.number().finite().min(0).max(1000000000).nullable(),
  annually:z.number().finite().min(0).max(1000000000).nullable(),
  features:z.array(z.string().trim().min(1).max(120)).max(10),published:z.boolean(),
  capabilities:z.array(z.object({key:featureKey,label:z.string().trim().min(1).max(120)}).strict()).max(planFeatures.length),
  trialMonths:z.number().int().min(0).max(12),ctaLabel:z.string().trim().min(1).max(40),
}).strict();
export const catalogInput = z.object({version:z.number().int().positive(),currency:z.string().regex(/^[A-Z]{3}$/),expiryMode:z.enum(['read_only','blocked','notice']),plans:z.array(plan).length(3)}).strict().superRefine((value,ctx)=>{
  if(new Set(value.plans.map(plan=>plan.id)).size!==3)ctx.addIssue({code:'custom',message:'Use each plan once.'});
  const starter=value.plans.find(plan=>plan.id==='starter');
  if(!starter?.published || starter.trialMonths<1 || starter.monthly===0 || starter.annually===0)ctx.addIssue({code:'custom',message:'Starter must offer a finite trial, with positive or unconfirmed post-trial prices.'});
  for(const plan of value.plans){
    if(plan.id!=='starter'&&plan.trialMonths!==0)ctx.addIssue({code:'custom',message:'Public registration starts with the Starter trial only.'});
    if(new Set(plan.capabilities.map(feature=>feature.key)).size!==plan.capabilities.length)ctx.addIssue({code:'custom',message:'Select each feature once per plan.'});
    for(const feature of plan.capabilities)for(const dependency of featureDependencies[feature.key]??[])if(!plan.capabilities.some(item=>item.key===dependency))ctx.addIssue({code:'custom',message:feature.key+' requires '+dependency+'.',path:['plans',value.plans.indexOf(plan),'capabilities']});
    if(plan.published&&!plan.trialMonths&&(plan.monthly===null||plan.annually===null))ctx.addIssue({code:'custom',message:'Set both prices before publishing a plan without a trial.'});
  }
});
export const planAssignment=z.object({version:z.number().int().min(0),planId:z.string().min(1).max(16),unitLimitOverride:z.number().int().positive().max(4294967295).nullable().optional(),months:z.union([z.literal(1),z.literal(12)]),reason:z.string().trim().min(3).max(500)}).strict();
export const subscriptionRenewal=z.object({version:z.number().int().min(0),planId:z.string().min(1).max(16).optional(),billingInterval:z.enum(['monthly','yearly']).optional(),unitLimitOverride:z.number().int().positive().max(4294967295).nullable().optional(),paymentReference:z.string().trim().min(2).max(160),amount:z.number().min(0).optional(),reason:z.string().trim().min(3).max(500).optional()}).strict();
export type PublicSignup = z.infer<typeof signupInput>;
export type PricingCatalog = z.infer<typeof catalogInput>;
