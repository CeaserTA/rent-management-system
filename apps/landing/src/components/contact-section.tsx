'use client';

import { AlertCircle, CheckCircle2, LifeBuoy, MessageSquareText, Send } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

type Source = 'general' | 'enterprise';

export function ContactSection() {
  const id = useId();
  const [source, setSource] = useState<Source>('general');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [unitCount, setUnitCount] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('source') === 'enterprise') setSource('enterprise');
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: Source }>).detail;
      if (detail?.source === 'enterprise' || detail?.source === 'general') {
        setSource(detail.source);
        setSent(false);
        setError(null);
      }
    };
    window.addEventListener('rental:contact-source', handler);
    return () => window.removeEventListener('rental:contact-source', handler);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();
    if (trimmedName.length < 2) {
      setError('Enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (trimmedMessage.length < 10) {
      setError('Write a message of at least 10 characters.');
      return;
    }
    const parsedUnits = unitCount.trim() === '' ? null : Number(unitCount.trim());
    if (parsedUnits !== null && (!Number.isInteger(parsedUnits) || parsedUnits < 0 || parsedUnits > 1000000)) {
      setError('Enter a valid number of units (0 or higher).');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:4000';
      const response = await fetch(apiBase + '/api/v1/public/enquiries', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          name: trimmedName,
          email: trimmedEmail,
          phone: phone.trim() || undefined,
          company: company.trim() || undefined,
          unitCount: parsedUnits,
          message: trimmedMessage,
          website: website || undefined,
        }),
      });
      const envelope = await response.json().catch(() => null);
      if (!response.ok) {
        // Never lose the typed message on error
        setError(envelope?.error?.message ?? 'We could not send your message right now. Please try again in a moment.');
        return;
      }
      setName('');
      setEmail('');
      setPhone('');
      setCompany('');
      setUnitCount('');
      setMessage('');
      setWebsite('');
      setSent(true);
      requestAnimationFrame(() => result.current?.querySelector('button')?.focus());
    } catch {
      setError('We could not send your message right now. Please check your connection and try again — your message is still here.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section contact-section" id="contact" aria-labelledby="contact-title">
      <div className="container contact-grid">
        <div className="contact-copy">
          <h2 id="contact-title">
            {source === 'enterprise' ? 'Talk to sales about Enterprise' : 'Questions before you start?'}
          </h2>
          <p>
            {source === 'enterprise'
              ? 'Managing more than 120 active units or need custom onboarding? Tell us about your portfolio and our team will follow up.'
              : 'Tell us about your buildings and how you keep records today. We’ll help you work out whether the workspace fits.'}
          </p>
          <ul className="contact-points">
            <li>
              <span className="contact-icon">
                <MessageSquareText size={20} aria-hidden="true" />
              </span>
              <div>
                <h3>Plans, onboarding &amp; Enterprise</h3>
                <p>Ask about unit limits, portfolio setup, tenants, leases, invoices, or cash records.</p>
              </div>
            </li>
            <li>
              <span className="contact-icon">
                <LifeBuoy size={20} aria-hidden="true" />
              </span>
              <div>
                <h3>Already have an account?</h3>
                <p>
                  Sign in and open <strong>Support</strong> in the sidebar to message the platform team directly.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className="contact-card">
          {sent ? (
            <div className="contact-result" role="status" ref={result}>
              <CheckCircle2 size={36} aria-hidden="true" />
              <h3>Message received.</h3>
              <p>Thank you for reaching out. Our team has received your enquiry and will respond by email.</p>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setSent(false);
                  setSource('general');
                }}
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={'button ' + (source === 'general' ? 'primary' : 'secondary')}
                  onClick={() => setSource('general')}
                >
                  General enquiry
                </button>
                <button
                  type="button"
                  className={'button ' + (source === 'enterprise' ? 'primary' : 'secondary')}
                  onClick={() => setSource('enterprise')}
                >
                  Enterprise sales
                </button>
              </div>

              {/* Honeypot field — hidden from real users */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label htmlFor={id + '-website'}>
                  Website
                  <input
                    id={id + '-website'}
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </label>
              </div>

              <div className="contact-fields">
                <label htmlFor={id + '-name'}>
                  Full name
                  <input
                    id={id + '-name'}
                    name="name"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={200}
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label htmlFor={id + '-email'}>
                  Email address
                  <input
                    id={id + '-email'}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
              </div>

              <div className="contact-fields">
                <label htmlFor={id + '-phone'}>
                  Phone (optional)
                  <input
                    id={id + '-phone'}
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    placeholder="+256 700 000 000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
                <label htmlFor={id + '-company'}>
                  Company or property (optional)
                  <input
                    id={id + '-company'}
                    name="company"
                    maxLength={200}
                    placeholder="Portfolio or building name"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                  />
                </label>
              </div>

              <label htmlFor={id + '-units'}>
                Number of units (optional)
                <input
                  id={id + '-units'}
                  name="unitCount"
                  type="number"
                  min={0}
                  max={1000000}
                  placeholder={source === 'enterprise' ? 'e.g. 150' : 'e.g. 24'}
                  value={unitCount}
                  onChange={(e) => setUnitCount(e.target.value)}
                />
              </label>

              <label htmlFor={id + '-message'}>
                Message
                <textarea
                  id={id + '-message'}
                  name="message"
                  required
                  minLength={10}
                  maxLength={4000}
                  rows={5}
                  placeholder={
                    source === 'enterprise'
                      ? 'Tell us about your portfolio size and requirements...'
                      : 'How can we help?'
                  }
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? id + '-error' : undefined}
                />
              </label>

              {error && (
                <div
                  role="alert"
                  id={id + '-error'}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    marginBottom: 12,
                  }}
                >
                  <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{error}</span>
                </div>
              )}

              <button className="button primary full" type="submit" disabled={busy}>
                {busy ? 'Sending…' : source === 'enterprise' ? 'Contact sales' : 'Send message'}
                <Send size={16} aria-hidden="true" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
