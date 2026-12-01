# Landlord support and tenant overview — local delivery

Later extension, 26 November 2026: platform administrators can now reply, and landlords can read saved conversations on the Support page. See [CR-006 delivery](SUPPORT_REPLIES_REPORT.md) for the current reply functionality and validation; the original evidence below is retained.

Recorded 26 November 2026. Status: **local software complete for user review**. Authority and scope are recorded in [CR-005](../../changes/CR-005-landlord-support.md). User acceptance remains pending.

## Delivered

The tenant overview no longer repeats the ID uploader. Add/Edit tenant retains the optional national ID file input. Existing documents remain available on the overview for authorized review, scan retry and clean-only download, with no empty upload card.

Support has its own landlord sidebar page at `/connected#support`, with the requested support/feedback/inquiry text and 24-hour response wording, a message box and Send message. It no longer appears on the dashboard, following the user's later placement correction on 26 November 2026. A successful submission is stored in PostgreSQL and appears in the platform administrator's **Support messages** inbox with sender/account/contact/date. Support remains usable when portfolio reports fail. Failures retain the draft; safe retries avoid duplicate messages.

Backend access requires the current principal of the selected active landlord account. A different landlord, staff member or tenant cannot send for that account. Only a current platform administrator can read the cross-account inbox. The inbox is paginated, existing message content is immutable, and message content is excluded from generic audit/replay results. User-entered markup renders as plain text.

This uses in-app storage and delivery. The response wording is user-requested copy; it does not claim an actual reply or introduce an automated response service. No live email/provider setup or next delivery phase was started.

## Validation

See [machine-readable evidence](support-validation.json) and [requirement coverage](support-coverage.csv).

| Check | Result |
| --- | --- |
| Account/platform API integration, including three support cases | 22 passed |
| Connected browser: support and tenant workflows | 8 passed in one execution |
| Frontend domain/unit checks | 30 passed |
| API compilation, frontend typecheck and production build | Passed |
| Selected support mobile accessibility and overflow checks | Passed |
| Mobile support screenshot | Visually reviewed |
| Runtime | Login and API health verified locally |

Tests cover authorization, malformed/empty/oversized input, concurrent replay, persistent admin delivery, account isolation, message immutability, bounded pagination, revoked sessions, draft preservation on failure, safe text rendering, and upload through Edit tenant without repeating it on the overview. Browser/API data is explicitly synthetic. National ID copies retain the existing quarantine boundary; scanner acceptance is not claimed.

New migration **0020** is applied. Earlier applied migrations and approved source/archive manifests are preserved. Existing work in the shared working tree is retained; no deployment or source approval was performed.

## Phase accounting and remaining inputs

**11 original phases (0–10); zero additional original phases completed by this follow-up.** The current LP-40 delivery report records phases 0–9 local software and Phase 10 LP-40 delivered, with Phase 10 release packages LP-41–LP-44 unpassed. The previously recorded discrepancy in older status counters is preserved; this update does not invent phase acceptance. Original phase/gate states and the separate frontend milestone are unchanged.

No additional configuration is needed for this in-app support delivery. Existing hosting/provider/UAT release inputs and the earlier unconfirmed TIN/NIN requiredness remain separate. Stop for user review.

## Sidebar placement follow-up — 26 November 2026

The user's later correction is delivered: Support is a dedicated sidebar workspace, removed from Dashboard. Frontend typecheck and the updated end-to-end Support browser case passed, covering desktop/mobile navigation, page refresh, dashboard absence, failure/retry, sending and persistent admin delivery. No backend change or migration was needed. Existing delivery test results above remain historical evidence; this small follow-up used one focused browser case. Eleven phases remain (0–10); no additional phase or gate is marked complete.
