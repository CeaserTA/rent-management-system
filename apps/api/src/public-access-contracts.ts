import {z} from 'zod';

export const signupInput = z.object({
  name:z.string().trim().min(1).max(200),
  email:z.string().trim().email().max(254).transform(value=>value.toLowerCase()),
  phone:z.string().trim().min(7).max(40).regex(/^\+?[0-9 ()-]+$/, 'Enter a valid phone number.').refine(value=>value.replace(/\D/g,'').length>=7),
  password:z.string().min(12).max(128),
}).strict();

const plan = z.object({
  id:z.enum(['starter','growth','portfolio']),name:z.string().trim().min(1).max(80),
  description:z.string().trim().max(240),
  monthly:z.number().finite().min(0).max(1000000000).nullable(),
  annually:z.number().finite().min(0).max(1000000000).nullable(),
  features:z.array(z.string().trim().min(1).max(120)).max(10),published:z.boolean(),
}).strict();
export const catalogInput = z.object({version:z.number().int().positive(),currency:z.string().regex(/^[A-Z]{3}$/),plans:z.array(plan).length(3)}).strict().superRefine((value,ctx)=>{
  if(new Set(value.plans.map(plan=>plan.id)).size!==3)ctx.addIssue({code:'custom',message:'Use each plan once.'});
  const free=value.plans.find(plan=>plan.id==='starter');
  if(!free?.published || free.monthly!==0 || free.annually!==0)ctx.addIssue({code:'custom',message:'The Starter plan must remain published and free.'});
  if(value.plans.some(plan=>plan.published&&(plan.monthly===null||plan.annually===null)))ctx.addIssue({code:'custom',message:'Set both prices before publishing a plan.'});
});
export type PublicSignup = z.infer<typeof signupInput>;
export type PricingCatalog = z.infer<typeof catalogInput>;
