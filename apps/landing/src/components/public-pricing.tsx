'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';

type Plan = {
  id: string;
  name: string;
  description: string;
  unitLimit?: number | null;
  monthly: number | null;
  annually: number | null;
  currency?: string;
  isFeatured?: boolean;
  isContactOnly?: boolean;
  trialDays?: number;
  trialMonths?: number;
  ctaLabel?: string;
  features?: string[];
  capabilities?: { label: string }[];
};

type Catalog = {
  version: number;
  currency: string;
  trialDays?: number;
  plans: Plan[];
  trialSignup: boolean;
};

const INCLUDED_FEATURES = [
  'Building and room management',
  'Tenant and lease management',
  'Rent billing and collection',
  'Deposits and expenses',
  'Financial reporting',
  'Multiple owners and access control',
] as const;

function formatCurrency(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
}

export function PublicPricing({ signupUrl }: { signupUrl: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<'monthly' | 'annually'>('monthly');

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:4000') + '/api/v1/public/billing',
          { cache: 'no-store', credentials: 'omit', signal: controller.signal },
        );
        if (!response.ok) throw Error();
        const envelope = await response.json();
        if (!Array.isArray(envelope.data?.plans) || !envelope.data.plans.length) throw Error();
        if (current) {
          setCatalog(envelope.data);
          setError('');
        }
      } catch {
        if (current) {
          setCatalog(null);
          setError('Pricing is temporarily unavailable. You can still visit the free signup page.');
        }
      }
    }
    void load();
    window.addEventListener('focus', load);
    return () => {
      current = false;
      controller.abort();
      window.removeEventListener('focus', load);
    };
  }, []);

  function openEnterpriseContact() {
    window.dispatchEvent(new CustomEvent('rental:contact-source', { detail: { source: 'enterprise' } }));
    const target = document.getElementById('contact');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
      const firstInput = target.querySelector<HTMLInputElement>('input[name="name"]');
      if (firstInput) setTimeout(() => firstInput.focus(), 250);
    }
  }

  return (
    <section className="section pricing-section" id="pricing" aria-labelledby="pricing-title">
      <div className="container">
        <div className="section-heading centered">
          <h2 id="pricing-title">Find the right plan for your rentals.</h2>
          <p>
            Compare plans and choose the active-room limit that fits your portfolio. There are no automatic charges.
          </p>
        </div>

        {error && (
          <p role="alert" className="pricing-notice">
            {error} <a href={signupUrl}>Get started free</a>
          </p>
        )}
        {!catalog && !error && (
          <p role="status" className="pricing-notice">
            Loading current pricing…
          </p>
        )}

        {catalog && (
          <>
            <div className="billing-switch" role="group" aria-label="Billing period">
              <button type="button" aria-pressed={period === 'monthly'} onClick={() => setPeriod('monthly')}>
                Monthly
              </button>
              <button type="button" aria-pressed={period === 'annually'} onClick={() => setPeriod('annually')}>
                Annually
              </button>
            </div>
            <div className="pricing-grid unit-pricing-grid" data-plan-count={catalog.plans.length}>
              {catalog.plans.map((plan) => {
                const currency = plan.currency ?? catalog.currency ?? 'UGX';
                const isEnterprise = plan.isContactOnly ?? (plan.unitLimit === null && plan.monthly === null);
                const amount = plan[period];
                const features = plan.capabilities || plan.features
                  ? [...(plan.capabilities ?? []).map((feature) => feature.label), ...(plan.features ?? [])]
                  : INCLUDED_FEATURES;
                const signupInterval = period === 'annually' ? '&interval=yearly' : '';
                const planSignupHref = `${signupUrl}?plan=${encodeURIComponent(plan.id)}${signupInterval}`;
                const limitPill =
                  plan.unitLimit === null ? 'Unlimited rooms' : `Up to ${plan.unitLimit} ${plan.unitLimit === 1 ? 'room' : 'rooms'}`;

                return (
                  <article
                    className={
                      'price-card' +
                      (plan.isFeatured ? ' price-card-featured' : '') +
                      (isEnterprise ? ' price-card-dark' : '')
                    }
                    key={plan.id}
                    aria-labelledby={'plan-' + plan.id}
                  >
                    <div className="plan-title">
                      <h3 id={'plan-' + plan.id}>{plan.name}</h3>
                      {plan.isFeatured && <span className="plan-popular-badge">Most popular</span>}
                    </div>
                    <p className="plan-description">{plan.description}</p>

                    <div className="plan-price" aria-live="polite" aria-atomic="true">
                      <strong className={!isEnterprise && amount === null ? 'price-pending' : undefined}>
                        {isEnterprise ? 'Custom' : amount === null ? 'Price to be confirmed' : formatCurrency(amount, currency)}
                      </strong>
                      {!isEnterprise && amount !== null && <span>{period === 'monthly' ? '/ month' : '/ year'}</span>}
                    </div>
                    {Boolean(plan.trialMonths) && (
                      <p className="plan-trial-note">
                        Free for {plan.trialMonths} calendar {plan.trialMonths === 1 ? 'month' : 'months'}.
                      </p>
                    )}

                    <ul className="public-plan-features">
                      {plan.unitLimit !== undefined && (
                        <li className="plan-unit-limit">
                          <Check size={16} aria-hidden="true" />
                          <span>{limitPill}</span>
                        </li>
                      )}
                      {features.map((feature, index) => (
                        <li key={index}>
                          <Check size={16} aria-hidden="true" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>

                    {isEnterprise ? (
                      <a
                        className="button secondary full enterprise-cta"
                        href="#contact"
                        data-contact-source="enterprise"
                        onClick={(e) => {
                          e.preventDefault();
                          openEnterpriseContact();
                        }}
                      >
                        Contact sales
                      </a>
                    ) : (
                      <a className="button primary full" href={plan.unitLimit === undefined ? signupUrl : planSignupHref}>
                        {plan.ctaLabel || `Start ${plan.trialDays ?? catalog.trialDays ?? 14}-day trial`}
                      </a>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
