# Support replies — local delivery

Recorded 26 November 2026. Status: **local software complete for user review**. Authority: [CR-006](../../changes/CR-006-support-replies.md). User acceptance is pending.

Platform administrators can now select **Reply** under a support message and send a saved response. Landlords can read their original messages and admin replies on the existing sidebar Support page. Conversations show author/time, retain the original text and survive page refresh. Refresh controls load new replies; older messages/replies are paginated. The landlord history opens its most recent message by default. Support remains off the dashboard.

Replies use current platform admin/session authority and are bound to the original message/account. Landlord reads require the current account principal; staff, tenants and other landlords are denied. Concurrent retries append one response, stale sessions cannot replay one, and reply bodies are excluded from generic audit/idempotency output. Both sides see safe text rendering. The reply draft is retained when sending fails.

New migrations **0021** and **0022** preserve earlier applied migrations. Testing found that an invoker trigger could not lock the privileged admin grant with the account role's read-only permissions; 0022 performs the narrowly scoped authority lock under a controlled trigger function instead of granting the account role permission to update admin grants. It also adds the index used for landlord history pagination.

Validation details and evidence hashes: [support-replies-validation.json](support-replies-validation.json). Requirement mapping: [support-replies-coverage.csv](support-replies-coverage.csv).

- Account/platform API integration: **25 passed**, including the three new reply/access/pagination cases.
- Frontend typecheck, API compilation and optimized frontend production build: **passed**.
- Frontend unit/domain checks: **30 passed**.
- Focused end-to-end browser case: **1 passed** in its final execution.
- Approved source/archive integrity: **47 unique manifest hashes unchanged**.
- Browser verification covers admin sending/retry, landlord visibility, safe text, reload persistence, sidebar placement and selected mobile accessibility.
- Existing message submission, admin inbox access and private-data boundaries remain covered by the account suite. Test accounts/messages/replies are explicitly synthetic.

**11 original phases (0–10); zero additional original phases or operational gates completed by this follow-up.** The current LP-40 report records phases 0–9 local software and Phase 10 LP-40 delivered; Phase 10 release packages LP-41–LP-44 remain unpassed. The earlier legacy-counter discrepancy and original acceptance fields are preserved. No deployment, provider setup or external message delivery was performed.

No additional configuration input is needed for in-app replies. The 24-hour text remains the user's service wording, without claiming an actual response SLA or automated delivery. Stop for user review.
