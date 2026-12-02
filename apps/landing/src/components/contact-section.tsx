'use client';

import {CheckCircle2, Info, LifeBuoy, MessageSquareText, Send} from 'lucide-react';
import {useId, useRef, useState, type FormEvent} from 'react';

const topics = ['Getting started', 'Plans and pricing', 'Features and workflow', 'Something else'] as const;

/** Preview-only contact form. Nothing is sent or saved until an approved contact API is connected. */
export function ContactSection() {
  const id = useId();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get('message') ?? '').trim();
    if (message.length < 10) {
      setError('Write a message of at least 10 characters.');
      form.querySelector<HTMLTextAreaElement>('textarea')?.focus();
      return;
    }
    setError(null);
    form.reset();
    setSent(true);
    requestAnimationFrame(() => result.current?.querySelector('button')?.focus());
  }

  return <section className="section contact-section" id="contact" aria-labelledby="contact-title">
    <div className="container contact-grid">
      <div className="contact-copy">
        <h2 id="contact-title">Questions before you start?</h2>
        <p>Tell us about your buildings and how you keep records today. We’ll help you work out whether the workspace fits.</p>
        <ul className="contact-points">
          <li><span className="contact-icon"><MessageSquareText size={20} aria-hidden="true" /></span><div><h3>New to the workspace</h3><p>Ask about buildings, tenants, leases, invoices or cash records.</p></div></li>
          <li><span className="contact-icon"><LifeBuoy size={20} aria-hidden="true" /></span><div><h3>Already have an account?</h3><p>Sign in and open <strong>Support</strong> in the sidebar to message the platform team.</p></div></li>
        </ul>
      </div>

      <div className="contact-card">
        {sent ? <div className="contact-result" role="status" ref={result}>
          <CheckCircle2 size={36} aria-hidden="true" />
          <h3>Preview complete.</h3>
          <p>The contact form is ready. Messages will be delivered once the contact service is connected. Your message has not been sent or saved.</p>
          <button type="button" className="button secondary" onClick={() => setSent(false)}>Write another message</button>
        </div> : <form onSubmit={submit}>
          <p className="preview-notice"><Info size={17} aria-hidden="true" /><span>Preview only. Use example details; nothing is sent or saved.</span></p>
          <div className="contact-fields">
            <label htmlFor={id + '-name'}>Full name<input id={id + '-name'} name="name" autoComplete="name" required minLength={2} maxLength={120} placeholder="Your full name" /></label>
            <label htmlFor={id + '-email'}>Email address<input id={id + '-email'} name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
          </div>
          <label htmlFor={id + '-topic'}>Topic<select id={id + '-topic'} name="topic" defaultValue={topics[0]}>{topics.map(topic => <option key={topic}>{topic}</option>)}</select></label>
          <label htmlFor={id + '-message'}>Message<textarea id={id + '-message'} name="message" required minLength={10} maxLength={2000} rows={5} placeholder="How can we help?" aria-invalid={error ? true : undefined} aria-describedby={error ? id + '-message-error' : undefined} /></label>
          {error && <p className="form-error" role="alert" id={id + '-message-error'}>{error}</p>}
          <button className="button primary full" type="submit">Preview message<Send size={16} aria-hidden="true" /></button>
        </form>}
      </div>
    </div>
  </section>;
}
