'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {CheckCircle2, Eye, EyeOff, Info, X} from 'lucide-react';
import {useEffect, useId, useRef, useState, type FormEvent} from 'react';
import {accountAccess} from '@/lib/account-access';
import {pricing, signupPreview, type BillingCycle, type PlanId} from '@/lib/site-content';

export type AccountMode = 'signup' | 'signin' | 'admin';
type FormError = {field: 'phone' | 'fullName' | null; message: string};

export function AccountDialog({mode, plan, cycle, onClose, onReturnFocus}: {
  mode: AccountMode; plan: PlanId; cycle: BillingCycle; onClose: () => void; onReturnFocus: () => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const signup = mode === 'signup';
  const title = signup ? 'Preview landlord sign-up' : mode === 'admin' ? 'Platform administrator' : 'Welcome back.';
  useEffect(() => {if (submitted) content.current?.querySelector<HTMLButtonElement>('.account-result button')?.focus();}, [submitted]);
  useEffect(() => {if (error?.field) content.current?.querySelector<HTMLInputElement>(`input[name="${error.field}"]`)?.focus();}, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    const phone = String(data.get('phone') ?? '').trim();
    if (signup && (!/^[+0-9 ()-]{7,32}$/.test(phone) || phone.replace(/\D/g, '').length < 7)) {
      setError({field: 'phone', message: 'Enter a phone number with 7–32 characters, using numbers, spaces, +, brackets or hyphens.'});
      return;
    }
    if (signup && String(data.get('fullName')).trim().length < 2) {
      setError({field: 'fullName', message: 'Enter your full name.'}); return;
    }
    setBusy(true);
    try {
      if (signup) await accountAccess.signup({
        fullName: String(data.get('fullName')).trim(), email: String(data.get('email')).trim(),
        phone: String(data.get('phone')).trim(), planId: String(data.get('plan')) as PlanId, billingCycle: cycle,
      });
      else await accountAccess.signin({email: String(data.get('email')).trim(), password: String(data.get('password')), portal: mode === 'admin' ? 'admin' : 'landlord'});
      form.reset();
      setSubmitted(true);
    } catch {
      setError({field: null, message: 'Your request could not be completed. Please try again.'});
    } finally {setBusy(false);}
  }

  return <Dialog.Root open onOpenChange={open => {if (!open && !busy) onClose();}}>
    <Dialog.Portal>
      <Dialog.Overlay className="account-overlay" />
      <Dialog.Content ref={content} className="account-dialog" onOpenAutoFocus={event => {event.preventDefault();content.current?.querySelector('input')?.focus();}} onCloseAutoFocus={event => {event.preventDefault();onReturnFocus();}}>
        <Dialog.Close className="dialog-close" aria-label="Close dialog" disabled={busy}><X size={20} aria-hidden="true" /></Dialog.Close>
        <div className="dialog-mark" aria-hidden="true">R<span>.</span></div>
        <Dialog.Title>{submitted ? 'Preview complete.' : title}</Dialog.Title>
        <Dialog.Description>{submitted
          ? 'This is a frontend preview. No account was created, no sign-in took place and no payment was made.'
          : signup ? 'Explore the form with example details.' : 'Sign in to your rental workspace.'}
        </Dialog.Description>
        {submitted ? <div className="account-result" role="status">
          <CheckCircle2 size={36} aria-hidden="true" />
          <h3>{signup ? 'Your sign-up form is ready.' : 'Your sign-in form is ready.'}</h3>
          <p>{signup ? 'Online registration will be enabled when the account service is connected.' : 'Account access will be enabled when sign-in is connected.'} Your details have not been sent or saved.</p>
          <button type="button" className="button primary full" onClick={onClose}>Back to the page</button>
        </div> : <>
          <p className="preview-notice"><Info size={17} aria-hidden="true" /><span>Preview only. Use example details; nothing is sent or saved.</span></p>
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              {signup && <><label htmlFor={id + '-name'}>Full name<input id={id + '-name'} name="fullName" autoComplete="name" required minLength={2} maxLength={120} placeholder="Your full name" aria-invalid={error?.field === 'fullName' || undefined} aria-describedby={error?.field === 'fullName' ? id + '-name-error' : undefined} /></label>{error?.field === 'fullName' && <p className="form-error" role="alert" id={id + '-name-error'}>{error.message}</p>}</>}
              <label htmlFor={id + '-email'}>Email address<input id={id + '-email'} name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
              {signup ? <>
                <label htmlFor={id + '-phone'}>Phone number<input id={id + '-phone'} name="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={32} placeholder="Your phone number" aria-invalid={error?.field === 'phone' || undefined} aria-describedby={error?.field === 'phone' ? id + '-phone-error' : undefined} /></label>
                {error?.field === 'phone' && <p className="form-error" role="alert" id={id + '-phone-error'}>{error.message}</p>}
                <div className="plan-preference"><label htmlFor={id + '-plan'}>Draft plan preference</label><select id={id + '-plan'} name="plan" defaultValue={plan} aria-describedby={id + '-plan-note'}>{pricing.plans.map(item => <option value={item.id} key={item.id}>{item.name} (draft)</option>)}</select><p className="plan-preference-note" id={id + '-plan-note'}>{cycle === 'monthly' ? 'Monthly' : 'Annual'} billing preference · preview only. Prices and plan differences are not confirmed.</p></div>
              </> : <div className="account-password">
                <label htmlFor={id + '-password'}>Password</label>
                <div className="account-password-input">
                  <input id={id + '-password'} name="password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" required maxLength={256} placeholder="Your password" />
                  <button type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-controls={id + '-password'} onClick={() => setPasswordVisible(current => !current)}>
                    {passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>}
              {error?.field === null && <p className="form-error" role="alert">{error.message}</p>}
              <button className="button primary full" type="submit" disabled={busy} title={busy ? 'Checking your details' : undefined}>{busy ? 'Checking details…' : signup ? signupPreview.submitLabel : 'Preview sign-in'}</button>
            </fieldset>
          </form>
          <p className="dialog-footnote">{signup ? 'No payment details are collected on this page.' : 'Your access will be determined by your account permissions.'}</p>
        </>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
