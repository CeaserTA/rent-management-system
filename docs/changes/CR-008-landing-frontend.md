# CR-008 — Standalone public landing frontend

Recorded 27 November 2026. Authority: the user's current request for a one-page Next.js landing application, separate from the existing application, using Pricing Table 1 in the supplied screenshot, explaining the system's features and providing landlord sign-up. The user explicitly places backend/API connection, including platform administrator account access, later. Local frontend implementation is authorized; user acceptance and deployment remain pending.

| New source ID | Requested behavior | Delivery mapping |
| --- | --- | --- |
| LAND-001 | Independent single-page Next.js public landing application presenting actual system capabilities | LP-11 frontend presentation; LP-40 browser/accessibility verification |
| LAND-002 | Three-card pricing layout styled after Pricing Table 1, Monthly/Annually preference and plan selection | New presentation overlay; LP-11/LP-40, no subscription billing gate completed |
| LAND-003 | Landlord sign-up entry and prepared account access UI; actual APIs connected later | LP-11 presentation / future LP-13 account boundary; actual public provisioning/authentication not implemented |
| LAND-004 | Responsive navigation, clear previews and accessible page/form interactions | LP-11/LP-40 frontend checks only |

## Scope disposition

R-01 and prior project documents did not authorize public signup or subscription billing. This later user instruction now explicitly authorizes their public **frontend presentation**. It does not authorize changing the existing backend provisioning/session rules in this milestone, charging subscriptions or presenting a browser preview as actual account creation. The landing form is implemented with an explicitly disconnected adapter and honest completion copy. The current application's account/session/permission behavior is preserved.

The supplied screenshot is a layout reference, not an approved rental-platform price catalog. The assistant requested plan names, currency, monthly/annual prices, limits, brand and contact details while implementing independent work. No values were supplied by the end of the local delivery. The existing Rent Management System brand is reused; Starter/Growth/Portfolio and all displayed pricing are explicitly drafts, with no numerical amounts, discounts or plan restrictions invented. All rates remain null. No contact email is fabricated.

The hero/chart/ledger are code-native illustrations with clearly labelled fictional data, not customer statistics or live records. Cash recording, building/tenant/lease records, deposits/expenses, reports, sole/joint ownership, optional staff access and in-app support are grounded in the current application and its overlays. Maintenance, currency conversion and online collection remain excluded.

The six approved specifications and their historical approval states remain unchanged. Original phases: 11 total (0–10); this frontend follow-up advances no integrated phase or deployment gate. See the additive frontend readiness entries and landing delivery report.
