'use client';

import Image from 'next/image';
import {useRef, useState} from 'react';
import {ArrowDown, ArrowRight, ArrowUp, BarChart3, Building2, Check, CheckCircle2, ChevronDown, Menu, ReceiptText, ShieldCheck, Users, Wallet, X} from 'lucide-react';
import {questions} from '@/lib/site-content';
import {workspaceLinks} from '@/lib/workspace-links';
import {PublicPricing} from './public-pricing';
import {PortfolioPreview} from './portfolio-preview';
import {FinancePreview} from './finance-preview';
import {ContactSection} from './contact-section';

const features = [
  {icon: Building2, title: 'Every building. Every unit.', text: 'Record floors, units and parking capacity for each building.'},
  {icon: Users, title: 'Tenants and leases, together.', text: 'Keep contacts, lease terms and documents with the right unit.'},
  {icon: ReceiptText, title: 'A clear record of the rent.', text: 'Prepare rent invoices, record cash receipts and follow outstanding balances.'},
  {icon: Wallet, title: 'Keep the money in view.', text: 'Track building expenses and deposits, with deposits kept separate from rent.'},
  {icon: ShieldCheck, title: 'Work solo. Or share the work.', text: 'Record sole or joint ownership. Set access for an accountant or assistant.'},
  {icon: BarChart3, title: 'Answers when you need them.', text: 'Review portfolio reports, export records and contact in-app support.'},
];

const featureGroups = [
  {title: 'Buildings & people', icon: Building2, items: features.slice(0, 2)},
  {title: 'Rent & finances', icon: Wallet, items: features.slice(2, 4)},
  {title: 'Ownership & insights', icon: ShieldCheck, items: features.slice(4, 6)},
];

export function LandingPage() {
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const links=workspaceLinks();
  return <>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <header className="site-header">
      <div className="container header-inner">
        <a href="#home" className="site-brand" aria-label="Rent Management System home"><Image src="/brand/logo.png" width={190} height={75} priority alt="Rent Management System" /></a>
        <nav className="desktop-nav" aria-label="Main navigation"><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQs</a><a href="#contact">Contact</a></nav>
        <div className="header-actions">
          <a className="button text-button sign-in" href={links.signin}>Sign in</a>
          <a className="button accent header-cta" href={links.signup}>Get started free</a>
          <button ref={menuButton} className="menu-toggle" aria-expanded={menu} aria-controls={menu ? 'mobile-navigation' : undefined} aria-label={menu ? 'Close navigation' : 'Open navigation'} onClick={() => setMenu(value => !value)}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
        </div>
      </div>
      {menu && <nav id="mobile-navigation" className="mobile-nav" aria-label="Mobile navigation" onKeyDown={event => {if (event.key === 'Escape') {setMenu(false);menuButton.current?.focus();}}}>{[['Features','#features'], ['How it works','#how-it-works'], ['Pricing','#pricing'], ['FAQs','#faq'], ['Contact','#contact']].map(([label, href]) => <a href={href} key={href} onClick={() => setMenu(false)}>{label}</a>)}<a href={links.signin}>Sign in</a><a className="button accent" href={links.signup}>Get started free</a></nav>}
    </header>

    <main id="main-content">
      <section className="hero" id="home" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-copy">
            <h1 id="hero-title">Run every building, tenant and rent payment <span>from one place.</span></h1>
            <p>Keep leases, rent invoices and cash records connected to the right building.</p>
            <div className="hero-actions">
              <a className="button primary large hero-create-compact" href={links.signup}>Get started free</a>
            <a className="button secondary large" href="#features">Explore the features</a></div>
          </div>
          <div className="hero-portfolio"><PortfolioPreview /></div>
        </div>

      </section>

      <section className="section features-section" id="features" aria-labelledby="features-title">
        <div className="container">
          <div className="section-heading feature-introduction"><h2 id="features-title">All the moving parts.<br />One connected system.</h2><p>Explore the tools for your buildings, rental finances and the people you work with.</p></div>
          <div className="feature-overview">
            <div className="feature-artwork" aria-hidden="true">
              {/* Frame the existing image's visible bounds without editing the supplied PNG. */}
              <svg viewBox="218 227 2076 1937" width={2076} height={1937} preserveAspectRatio="xMinYMax" focusable="false"><image href="/images/rental-management-overview.png" width={2422} height={2214} /></svg>
            </div>
            <div className="feature-topics">{featureGroups.map(({title, icon: Icon, items}, index) => <details className="feature-topic" name="system-features" open={index === 0} key={title}>
              <summary><Icon size={24} aria-hidden="true" /><h3>{title}</h3><ChevronDown className="feature-chevron" size={20} aria-hidden="true" /></summary>
              <div className="feature-topic-content">{index === 0 ? <>
                <p className="feature-topic-intro">Keep building details, units and tenant records connected.</p>
                <ul className="feature-points">{items.map(item => <li className="feature-description" key={item.title}><h4>{item.title}</h4><p>{item.text}</p></li>)}</ul>
              </> : items.map(item => <article className="feature-description" key={item.title}><h4>{item.title}</h4><p>{item.text}</p></article>)}</div>
            </details>)}</div>
          </div>
        </div>
      </section>

      <section className="finance-section" aria-labelledby="finance-title"><div className="container finance-grid">
        <div className="finance-copy"><h2 id="finance-title">Know what’s due.<br />Record what’s paid.</h2><p>Follow outstanding invoices and cash received, with deposits recorded separately.</p><ul><li><Check size={19} aria-hidden="true" />Match recorded cash payments to rent invoices.</li><li><Check size={19} aria-hidden="true" />Keep deposits separate and expenses visible.</li><li><Check size={19} aria-hidden="true" />Review reports when it’s time to make a decision.</li></ul><a className="button finance-button" href="#pricing">View pricing preview<ArrowDown size={17} aria-hidden="true" /></a></div>
        <div className="finance-visual"><FinancePreview /></div>
      </div></section>

      <section className="section how-section" id="how-it-works" aria-labelledby="how-title"><div className="container"><div className="section-heading centered"><h2 id="how-title">One rental. <br />A connected set of records.</h2><p id="workflow-disclosure">Illustrative example only. These fictional records show the workflow; this page creates no leases, invoices or payments.</p></div>
        <ol className="rental-workflow" aria-describedby="workflow-disclosure">
          <li><div className="workflow-topline"><span className="workflow-badge"><Building2 size={22} aria-hidden="true" /></span><span className="workflow-step">Step 1<ArrowRight size={14} aria-hidden="true" /></span></div><div className="workflow-heading"><h3>Identify the rental</h3><p>Keep the building and unit together.</p></div><dl><div><dt>Building</dt><dd>Bukoto Court</dd></div><div><dt>Unit</dt><dd>A-01 in Bukoto Court</dd></div></dl></li>
          <li><div className="workflow-topline"><span className="workflow-badge"><Users size={22} aria-hidden="true" /></span><span className="workflow-step">Step 2<ArrowRight size={14} aria-hidden="true" /></span></div><div className="workflow-heading"><h3>Connect tenant and lease</h3><p>Connect the tenant to the lease.</p></div><dl><div><dt>Tenant</dt><dd>Example tenant · Unit A-01</dd></div><div><dt>Lease</dt><dd>Unit A-01 · UGX 800,000 monthly rent</dd></div></dl></li>
          <li><div className="workflow-topline"><span className="workflow-badge"><ReceiptText size={22} aria-hidden="true" /></span><span className="workflow-settled"><CheckCircle2 size={13} aria-hidden="true" />Settled</span></div><div className="workflow-heading"><h3>Record rent and receipt</h3><p>Link the payment to the rent invoice.</p></div><dl><div><dt>Rent invoice</dt><dd>UGX 800,000 for the lease</dd></div><div><dt>Cash payment</dt><dd>UGX 800,000 recorded against the invoice</dd></div><div><dt>Receipt / record</dt><dd>Payment receipt · invoice balance UGX 0</dd></div></dl></li>
        </ol>
      </div></section>

      <PublicPricing signupUrl={links.signup} />

      <section className="section faq-section" id="faq" aria-labelledby="faq-title"><div className="container faq-grid"><div className="section-heading"><h2 id="faq-title">FAQs</h2><p>Get to know the workspace before you get started.</p></div><div className="faq-list">{questions.map((item,index) => <article className="faq-item" data-open={openQuestion === index} key={item.question}><h3><button aria-expanded={openQuestion === index} aria-controls={'faq-answer-' + index} onClick={() => setOpenQuestion(value => value === index ? null : index)}>{item.question}<ChevronDown size={20} aria-hidden="true" /></button></h3><div className="faq-answer" id={'faq-answer-' + index} data-open={openQuestion === index} aria-hidden={openQuestion !== index}><div className="faq-answer-inner"><p>{item.answer}</p></div></div></article>)}</div></div></section>

      <ContactSection />

      <section className="cta-section" aria-labelledby="cta-title"><div className="container"><div className="cta-panel"><div><h2 id="cta-title">Give your rentals<br />a place to come together.</h2><p>One workspace for the portfolio you’ve worked to build.</p><p className="cta-proof">Buildings, leases and cash receipts, connected.</p></div><div className="closing-signup"><a className="button accent large" href={links.signup}>Get started free</a></div></div></div></section>
    </main>

    <footer className="site-footer"><div className="container footer-main"><div className="footer-brand-column"><a className="site-brand footer-brand" href="#home" aria-label="Rent Management System home"><Image src="/brand/logo.png" width={190} height={75} alt="Rent Management System" /></a><p>Buildings, tenants, leases and rent records for independent landlords, kept in one connected workspace.</p></div>
      <nav aria-label="Footer navigation">
        <div className="footer-group"><h3>Product</h3><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a></div>
        <div className="footer-group"><h3>Support</h3><a href="#faq">Help & FAQs</a><a href="#contact">Contact us</a></div>
        <div className="footer-group footer-account"><h3>Account</h3><a href={links.signin}>Sign in</a><a className="footer-create" href={links.signup}>Get started free</a><a href={links.signin}>Platform admin</a></div>
      </nav>
    </div><div className="container footer-bottom"><span>© {new Date().getFullYear()} Rent Management System. Built for independent landlords.</span><a className="footer-top" href="#home">Back to top<ArrowUp size={15} aria-hidden="true" /></a></div></footer>
  </>;
}
