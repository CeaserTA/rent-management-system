import type {BillingCycle, PlanId} from './site-content';

export type SignupDetails = {
  fullName: string;
  email: string;
  phone: string;
  planId: PlanId;
  billingCycle: BillingCycle;
};

export type SigninDetails = {email: string; password: string; portal: 'landlord' | 'admin'};
export type AccessResult = {kind: 'preview'};

/** Frontend-only boundary. Replace these actions with the approved API adapter later.
 * No requests, credential storage, account creation or billing take place here.
 * A future backend must derive permissions and prices itself, never from these fields.
 */
export const accountAccess = {
  async signup(_details: SignupDetails): Promise<AccessResult> {return {kind: 'preview'};},
  async signin(_details: SigninDetails): Promise<AccessResult> {return {kind: 'preview'};},
};
