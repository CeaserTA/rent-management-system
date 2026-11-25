from pathlib import Path
import shutil
from model import ROOT,READY,ARCHIVED_READINESS,policy_text


def write_prototypes():
    folder=READY/'prototypes'; folder.mkdir(exist_ok=True)
    historical=ARCHIVED_READINESS/'prototypes/prototype.css'
    shutil.copy2(historical,folder/'prototype.css')
    with (folder/'prototype.css').open('a',encoding='utf-8') as f:
        f.write('\n.context-bar {display:flex;gap:1.2rem;align-items:end;flex-wrap:wrap;margin-bottom:1.5rem;padding:1rem;background:white;border:1px solid #d8e1ea;border-radius:.6rem;} .context-bar label {margin:0;} .context-bar select {width:auto;min-width:220px;} .context-status {margin:.2rem 0;color:#135d52;} .ownership-inputs {display:grid;grid-template-columns:1fr 1fr;gap:1rem;} @media(max-width:650px){.context-bar select{width:100%;min-width:0}.context-bar>div{width:100%}.ownership-inputs{grid-template-columns:1fr}}\n')
    (folder/'index.html').write_text(policy_text(HTML),encoding='utf-8')
    (folder/'prototype.js').write_text(JS,encoding='utf-8')


HTML='''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PMS · Landlord workflow review</title><link rel="stylesheet" href="prototype.css"><script src="prototype.js" defer></script></head>
<body><a class="skip" href="#main">Skip to workflow</a>
<div class="review-banner">CR-001 / Phase 0 · Fictional local prototype · No authentication, persistence, financial posting or messaging</div>
<div class="shell"><aside><div class="brand"><span class="brand-symbol" aria-hidden="true">P</span><div>Rental portfolio<span>Landlord workflow review</span></div></div>
<nav aria-label="Review workflows">
<button type="button" data-view="ownership" aria-controls="ownership" aria-current="page">Property ownership</button>
<button type="button" data-view="lease" aria-controls="lease">Lease activation</button>
<button type="button" data-view="cash" aria-controls="cash">Cash allocation</button>
<button type="button" data-view="moveout" aria-controls="moveout">Move-out review</button>
<button type="button" data-view="report" aria-controls="report">Rental and share report</button>
<button type="button" data-view="receipt" aria-controls="receipt">Tenant receipt</button></nav>
<p class="aside-note">Landlord accounts operate independently. Optional staff access comes from explicit membership grants, not property ownership percentages. Switching these fictional samples demonstrates layout only; it is not backend access control.</p></aside>
<main id="main" tabindex="-1"><div class="context-bar"><div><label for="account-choice">Fictional landlord account</label><select id="account-choice"><option value="a">Sample Landlord A portfolio</option><option value="b">Sample Landlord B portfolio</option></select></div><div><label for="review-role">Illustrated operator</label><select id="review-role"><option>Landlord</option><option>Optional accountant</option><option>Optional assistant</option></select></div></div>
<p id="context-status" class="context-status" role="status" aria-live="polite">Showing sample Landlord A portfolio.</p>
<section id="ownership" class="view" aria-labelledby="ownership-title" data-requirements="ACC-007 ACC-011 OWN-009 SHR-003">
<header><div><h1 id="ownership-title">Sole or jointly owned property</h1><p>Use one ownership workflow for both arrangements.</p></div><span class="badge">Draft review example</span></header>
<div class="columns"><article class="card"><h2>Operational portfolio</h2><dl><dt>Account</dt><dd data-text="account">Landlord A</dd><dt>Property</dt><dd data-text="property">Kampala Court</dd><dt>Landlord ownership party</dt><dd data-text="landlord">Sample Landlord A</dd><dt>Accountant or assistant</dt><dd>Optional membership, separate from ownership</dd></dl><p class="notice">The operating landlord owns all or a positive share of this property. A percentage records economic ownership; it does not grant login or another account's data.</p></article>
<form class="card" id="ownership-form"><h2>Ownership arrangement</h2><label for="ownership-mode">Ownership type</label><select id="ownership-mode"><option value="sole">Landlord owns property alone · 100%</option><option value="joint">Joint ownership · percentages total 100%</option></select>
<div class="ownership-inputs"><div><label for="landlord-share">Landlord percentage</label><input id="landlord-share" type="number" min="1" max="100" step="1" value="100" readonly></div><div id="coowner-group" hidden><label for="coowner-share">Other owner's percentage</label><input id="coowner-share" type="number" min="1" max="99" step="1" value="40"></div></div>
<p class="hint">Whole-percent fixture for review; the database design supports decimal percentages. Effective dates and historical shares are preserved in the application.</p><button class="primary" type="submit">Check sample arrangement</button><p id="ownership-result" class="result" role="status" aria-live="polite"></p></form></div></section>
<section id="lease" class="view" aria-labelledby="lease-title" hidden data-requirements="TEN-013 LEASE-001 LEASE-002 LEASE-004">
<header><div><h1 id="lease-title">Review lease activation</h1><p>One tenant, one unit and one landlord-account context.</p></div><span class="badge">Sample draft</span></header>
<div class="columns"><article class="card"><h2>Tenant and unit</h2><dl><dt>Tenant</dt><dd data-text="tenant">Grace Sample</dd><dt>Unit</dt><dd data-text="unit">A-01</dd><dt>Property</dt><dd data-text="property">Kampala Court</dd><dt>Currency</dt><dd>UGX</dd></dl><label for="identity">Identity verification</label><select id="identity"><option value="pending">Pending</option><option value="verified">Verified by authorized operator</option><option value="rejected">Rejected</option></select></article>
<article class="card"><h2>Schedule fixture</h2><dl><dt>Next monthly period starts</dt><dd>1 December 2026</dd><dt>Normal issue date</dt><dd>24 November 2026</dd><dt>Due day / grace days</dt><dd>Day 1 / 3 days</dd><dt>Late fee model</dt><dd>One-time after grace</dd></dl><p class="hint">Fixed preview only. The full five-cycle billing engine remains a later-phase implementation.</p><button class="primary" id="preview-activation" type="button">Check sample eligibility</button><p id="lease-result" class="result" role="status" aria-live="polite"></p></article></div></section>
<section id="cash" class="view" aria-labelledby="cash-title" hidden data-requirements="PAY-001 PAY-006 PAY-007 PAY-008 ACC-005">
<header><div><h1 id="cash-title">Cash receipt allocation</h1><p>Allocate ordinary funds oldest first; designated advance and deposits stay separate.</p></div><span class="badge">Cash-only launch</span></header>
<div class="columns"><form class="card" id="cash-form"><h2>Sample receipt</h2><p><span data-text="tenant">Grace Sample</span> · <span data-text="unit">A-01</span></p><label for="amount">Cash received in UGX</label><input id="amount" type="number" min="1" max="1000000000000" step="1" value="800000" required><label for="cash-date">Received date</label><input id="cash-date" type="date" value="2026-11-10" required><label class="check-label"><input id="cash-confirm" type="checkbox" required>I reviewed this fictional amount and allocation.</label><button class="primary" type="submit">Preview receipt outcome</button><p id="cash-result" class="result" role="status" aria-live="polite"></p></form>
<article class="card"><h2>Oldest-first preview</h2><div class="table-wrap"><table><caption>Outstanding sample invoices in the selected account</caption><thead><tr><th scope="col">Period</th><th scope="col">Balance</th><th scope="col">Allocate</th></tr></thead><tbody><tr><th scope="row">October</th><td id="balance-oct">400,000</td><td id="allocation-oct">400,000</td></tr><tr><th scope="row">November</th><td id="balance-nov">300,000</td><td id="allocation-nov">300,000</td></tr></tbody></table></div><div class="total"><span>Remaining ordinary credit</span><strong id="credit">UGX 100,000</strong></div><p class="hint">Changing the account clears this preview. A real backend must enforce account and source-fund boundaries transactionally.</p></article></div></section>
<section id="moveout" class="view" aria-labelledby="moveout-title" hidden data-requirements="MOVE-003 MOVE-005 MOVE-007 MOVE-008 DEP-008">
<header><div><h1 id="moveout-title">Move-out financial review</h1><p>Notice or expiry alone does not make the unit vacant.</p></div><span class="badge">Review fixture</span></header>
<div class="columns"><article class="card"><h2>Separate deposit example</h2><dl><dt>Deposit received</dt><dd>UGX 600,000</dd><dt>Authorized deduction</dt><dd>UGX 150,000</dd><dt>Refund to record</dt><dd>UGX 450,000</dd><dt>Held after completed refund</dt><dd>UGX 0</dd></dl><p class="hint">A preview is not a paid refund. Solo-landlord and staff authorization policy remains R-02 for review.</p></article>
<article class="card"><h2>Closure checklist</h2><form id="moveout-form"><label class="check-label"><input type="checkbox" name="close-check">Actual vacating confirmed</label><label class="check-label"><input type="checkbox" name="close-check">Final charges, credit and designated advance reviewed</label><label class="check-label"><input type="checkbox" name="close-check">Deposit deductions/refund disposition reviewed</label><label class="check-label"><input type="checkbox" name="close-check">Required policy authorizations and evidence recorded</label><label class="check-label"><input type="checkbox" name="close-check">Residual debt outcome and unit availability reviewed</label><button class="primary" type="submit">Preview closure outcome</button></form><p id="moveout-result" class="result" role="status" aria-live="polite"></p></article></div></section>
<section id="report" class="view" aria-labelledby="report-title" hidden data-requirements="REP-007 REP-008 SHR-001 SHR-002 SHR-003 SHR-004">
<header><div><h1 id="report-title">Rental and ownership-share report</h1><p>Illustrative allocated rent less authorized property expense. This is not a payout or tax-profit calculation.</p></div><span class="badge">November fixture</span></header>
<article class="card"><label for="report-mode">Compare ownership arrangements</label><select id="report-mode"><option value="sole">Sole owner · 100%</option><option value="joint">Joint owners · 60% / 40%</option></select><div class="columns statement"><div><h2>Property sources</h2><dl><dt>Allocated rent</dt><dd id="report-rent">UGX 10,000,000</dd><dt>Authorized expenses</dt><dd id="report-expense">UGX 500,000</dd></dl><div class="total"><span>Declared collection-less-expense amount</span><strong id="report-net">UGX 9,500,000</strong></div></div><div><h2>Informational ownership shares</h2><dl><dt id="primary-share-label">Landlord · 100%</dt><dd id="primary-share">UGX 9,500,000</dd><dt id="other-share-label" hidden>Joint owner · 40%</dt><dd id="other-share" hidden>UGX 3,800,000</dd></dl><p class="notice">No management commission is charged and no transfer is initiated. Real historical reports use effective-dated source shares and preserve issued snapshots.</p></div></div></article></section>
<section id="receipt" class="view" aria-labelledby="receipt-title" hidden data-requirements="TEN-010 TEN-012 PAY-005 PAY-012">
<header><div><h1 id="receipt-title">Tenant receipt view</h1><p>Fictional own-tenancy layout; no receipt has actually been issued.</p></div><span class="badge">Sample only</span></header><article class="card receipt"><p class="eyebrow" id="receipt-number">RCPT-SAMPLE-A</p><h2>Cash received</h2><p class="receipt-amount" id="receipt-total">UGX 800,000</p><dl><dt>Tenant</dt><dd data-text="tenant">Grace Sample</dd><dt>Property / unit</dt><dd data-text="property">Kampala Court</dd><dt>October allocation</dt><dd id="receipt-oct">UGX 400,000</dd><dt>November allocation</dt><dd id="receipt-nov">UGX 300,000</dd><dt>Carried-forward credit</dt><dd id="receipt-credit">UGX 100,000</dd></dl><p class="notice">This screen uses a fixed sample receipt, not a prior preview submission. No account, money or notification was created.</p></article></section>
<footer>Current model: shared landlord platform, optional staff, sole and joint ownership. <a href="../UX-AND-UAT.md">Workflow/source notes</a>.</footer></main></div></body></html>
'''

JS='''"use strict";
// Fictional review data only. UI context switching is not authentication or account isolation.
const samples = {
  a: { account: "Landlord A portfolio", landlord: "Sample Landlord A", property: "Kampala Court", tenant: "Grace Sample", unit: "A-01", invoices: [400000, 300000], receipt: 800000, rent: 10000000, expense: 500000 },
  b: { account: "Landlord B portfolio", landlord: "Sample Landlord B", property: "Entebbe House", tenant: "Alex Example", unit: "B-01", invoices: [200000, 250000], receipt: 500000, rent: 2000000, expense: 100000 }
};
let account = "a";
const money = (amount) => `UGX ${new Intl.NumberFormat("en-UG").format(amount)}`;
const set = (id, text) => { document.getElementById(id).textContent = text; };
const outcome = (id, text, blocked = false) => { const el = document.getElementById(id); el.textContent = text; el.dataset.state = blocked ? "blocked" : "preview"; };
document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll(".view").forEach((view) => { view.hidden = view.id !== button.dataset.view; });
  document.querySelectorAll("[data-view]").forEach((item) => { if (item === button) item.setAttribute("aria-current", "page"); else item.removeAttribute("aria-current"); });
  document.getElementById("main").focus();
}));
function allocation(amount) {
  const values = samples[account].invoices;
  const valid = Number.isSafeInteger(amount) && amount > 0 && amount <= 1000000000000;
  const first = valid ? Math.min(amount, values[0]) : 0;
  const second = valid ? Math.min(Math.max(0, amount - first), values[1]) : 0;
  return { valid, first, second, credit: valid ? amount - first - second : 0 };
}
function previewCash() {
  const sample = samples[account]; const amount = Number(document.getElementById("amount").value); const result = allocation(amount);
  set("balance-oct", money(sample.invoices[0])); set("balance-nov", money(sample.invoices[1]));
  set("allocation-oct", money(result.first)); set("allocation-nov", money(result.second)); set("credit", money(result.credit));
  return result;
}
function previewReport() {
  const sample = samples[account]; const net = sample.rent - sample.expense; const joint = document.getElementById("report-mode").value === "joint";
  set("report-rent", money(sample.rent)); set("report-expense", money(sample.expense)); set("report-net", money(net));
  set("primary-share-label", joint ? "Landlord · 60%" : "Landlord · 100%"); set("primary-share", money(joint ? net * 60 / 100 : net));
  document.getElementById("other-share-label").hidden = !joint; document.getElementById("other-share").hidden = !joint;
  set("other-share", money(net * 40 / 100));
}
function switchSample() {
  const selected = document.getElementById("account-choice").value; if (!Object.hasOwn(samples, selected)) return; account = selected;
  const sample = samples[account]; document.querySelectorAll("[data-text]").forEach((el) => { el.textContent = sample[el.dataset.text]; });
  document.querySelectorAll(".result").forEach((el) => { el.textContent = ""; });
  document.querySelectorAll('input[type="checkbox"]').forEach((el) => { el.checked = false; });
  document.getElementById("identity").value = "pending"; document.getElementById("amount").value = sample.receipt;
  document.getElementById("review-role").selectedIndex = 0; document.getElementById("report-mode").value = "sole";
  document.getElementById("ownership-mode").value = "sole"; ownershipMode();
  set("context-status", `Showing fictional ${sample.account}. Previous sample previews cleared.`);
  set("receipt-number", `RCPT-SAMPLE-${account.toUpperCase()}`); set("receipt-total", money(sample.receipt));
  const receipt = allocation(sample.receipt); set("receipt-oct", money(receipt.first)); set("receipt-nov", money(receipt.second)); set("receipt-credit", money(receipt.credit));
  previewCash(); previewReport();
}
function ownershipMode() {
  const joint = document.getElementById("ownership-mode").value === "joint"; const input = document.getElementById("landlord-share");
  input.readOnly = !joint; input.value = joint ? "60" : "100"; input.max = joint ? "99" : "100";
  document.getElementById("coowner-group").hidden = !joint; document.getElementById("coowner-share").value = "40";
  outcome("ownership-result", "");
}
document.getElementById("account-choice").addEventListener("change", switchSample);
document.getElementById("ownership-mode").addEventListener("change", ownershipMode);
document.getElementById("ownership-form").addEventListener("submit", (event) => {
  event.preventDefault(); const joint = document.getElementById("ownership-mode").value === "joint";
  const primary = Number(document.getElementById("landlord-share").value); const other = joint ? Number(document.getElementById("coowner-share").value) : 0;
  const valid = Number.isInteger(primary) && primary > 0 && (!joint ? primary === 100 : Number.isInteger(other) && other > 0 && primary + other === 100);
  outcome("ownership-result", valid ? `${joint ? "Joint" : "Sole"} sample totals 100% and includes the landlord. No ownership arrangement was stored.` : `Invalid sample: shares must be positive and total exactly 100%. Current total ${primary + other}%.`, !valid);
});
["landlord-share", "coowner-share"].forEach((id) => document.getElementById(id).addEventListener("input", () => outcome("ownership-result", "")));
document.getElementById("preview-activation").addEventListener("click", () => {
  const verified = document.getElementById("identity").value === "verified";
  outcome("lease-result", verified ? "Sample identity gate satisfied. Real account, ownership, unit availability and authorization checks still belong to the backend. No lease activated." : "Ordinary activation blocked: verify identity or record an authorized exception. No lease activated.", !verified);
});
document.getElementById("amount").addEventListener("input", () => { previewCash(); document.getElementById("cash-confirm").checked = false; outcome("cash-result", ""); });
document.getElementById("cash-date").addEventListener("input", () => { document.getElementById("cash-confirm").checked = false; outcome("cash-result", ""); });
document.getElementById("cash-form").addEventListener("submit", (event) => {
  event.preventDefault(); const result = previewCash();
  outcome("cash-result", result.valid ? `Fictional ${samples[account].account}: ${money(result.first + result.second)} allocated and ${money(result.credit)} credit. No money or receipt posted.` : "Enter a valid positive whole UGX sample amount.", !result.valid);
});
document.getElementById("moveout-form").addEventListener("submit", (event) => {
  event.preventDefault(); const remaining = [...document.querySelectorAll('[name="close-check"]')].filter((el) => !el.checked).length;
  outcome("moveout-result", remaining ? `Closure blocked: ${remaining} review items remain.` : "Sample checklist complete. The backend must verify actual balances, account scope and accepted policy. No unit status changed.", Boolean(remaining));
});
document.querySelectorAll('[name="close-check"]').forEach((el) => el.addEventListener("change", () => outcome("moveout-result", "")));
document.getElementById("report-mode").addEventListener("change", previewReport);
document.getElementById("review-role").addEventListener("change", () => { set("context-status", `${samples[account].account} · ${document.getElementById("review-role").value} layout illustration only. Real permission checks are not implemented in this prototype.`); });
switchSample();
'''
