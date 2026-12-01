# CR-009 — Shared login, public landlord signup and configurable pricing

Recorded 1 December 2026. Authority: the user's explicit request to connect the landing page to the backend, use the dashboard's existing login page, enable free landlord signup with name/email/phone/password, and manage public billing/pricing from platform administration while retaining administrator provisioning.

This supersedes CR-008's disconnected account forms and public-signup exclusion for this package. It authorizes real public landlord registration and published pricing configuration, not online payment collection, automatic subscription charging or a deployment gate.

| Requirement | Work packages | Delivery |
| --- | --- | --- |
| PUB-001 | LP-11/13/40 | Landing account links use the same dashboard login and new signup page. |
| PUB-002 | LP-08/13/40 | Validated, rate-limited and retry-safe signup creates a new isolated active landlord account and uses existing authentication/session behavior. Existing identities are never overwritten or automatically linked; public input cannot assign roles or account IDs. |
| PUB-003 | LP-11/13/40 | Current platform administrators configure plan copy, currency, monthly/annual prices, features and publication. Public landing reads only the published catalog. Writes require current authority, version and idempotency. |
| PUB-004 | LP-13/40 | Free Starter onboarding remains available; administrator provisioning remains. Additional published prices are informational until paid subscription activation is separately implemented. |

Implementation assumptions: initial account defaults are UGX, Africa/Nairobi and en-UG, editable through existing account settings. Name also supplies the initial portfolio and ownership-party names. Phone is retained on the landlord's private ownership-party profile. Email is a login identifier, not proof of verified ownership; no verification or delivery claim is introduced. Existing/invited emails are directed to sign in or complete their invitation rather than having credentials replaced.

11 original phases (0–10); this authorized follow-up does not accept additional phases or complete deferred release/hosting gates. Original specifications, historical evidence and applied migrations remain unchanged.
