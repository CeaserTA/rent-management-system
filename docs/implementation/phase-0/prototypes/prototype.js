"use strict";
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
