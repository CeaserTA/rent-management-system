# Platform admin dashboard and landlord setup links

Recorded 23 November 2026. Authority: the user's local testing feedback requesting the sidebar dashboard shown in the frontend preview and a shareable landlord setup link when email is unavailable. This is a scoped correction to the existing application, within LP-40 review; no later delivery phase is started.

Signed-in platform operators now land on the connected landlord-account dashboard at `/connected`, using the application's sidebar, header, table and provisioning layout. It uses actual authorized platform account records, principal contact details, currencies and timezones. Session review/revocation remains available from the sidebar. Portfolio access continues to require a separate authorized membership; the platform role alone grants none. The fictional sample preview remains separate.

Creating an account displays a single-use principal setup link with its actual expiry and copy/open controls. An already-created account awaiting principal acceptance has a **Generate setup link** action. That action reissues the invitation, invalidates the old link and queues default email delivery as before. The link can be copied into WhatsApp or another message; no message is sent automatically. On localhost it is usable on this computer; other devices require a reachable configured application origin.

Only the authorized operator's create/reissue response reveals the link. Lists, audit events and persisted idempotency results omit it; the existing encrypted delivery payload supplies it. Replays reveal no link once the invitation is expired, revoked or accepted. The existing intended-recipient, existing-password, account-isolation and single-use acceptance rules remain enforced. Invitation pages now recheck the token when the URL fragment changes, including moving from an invalidated link to its replacement in the same tab. No migration or provider account was added.

Traceability: **ACC-001, ACC-002, ACC-003, ACC-006, ACC-010; AUTH-001, AUTH-004, AUTH-005, AUTH-008**; **LP-08, LP-11, LP-13 and LP-40**, as mapped in the original Phase 0 `requirements.csv` and `backlog.csv`. The user request explicitly authorizes the additional link-sharing delivery option; original source specifications and acceptance states remain unchanged.

Validation:

- API account integration suite: **19 passed**, including operator-only link issuance, regeneration, invalidated/expired links, idempotent replay, encrypted storage and absence of links in lists/audit/idempotency records.
- Connected account browser suite: **7 passed**, covering new-principal password setup and login, existing-principal acceptance, copying/opening/replacing links, platform dashboard/mobile accessibility and sessions, staff access/revocation, and ownership administration.
- Frontend domain tests: **27 passed**. API foundation/adapter unit tests: **20 passed**.
- API compilation, frontend production build and frontend/API typechecks passed. A clean targeted rerun of replacement-link navigation and the mobile dashboard also passed (2/2).
- Browser evidence is local and ignored: `.cache/admin-review-browser-full-results.json`, desktop/mobile captures and browser traces. Tests use marked synthetic fixtures, not user accounts or credentials.

The existing API process on port 4000 could not be restarted because Windows denied process access. Updated local review services are running at **http://127.0.0.1:3002** (web) and **http://127.0.0.1:4001** (API), using the existing local database and actual account authorization. Both returned HTTP 200 during the final health check. Sign in with the existing platform administrator credentials. Browser verification used these services with isolated Next.js build output. A configurable build directory supports this without replacing the original server's files. To return to ports 3000/4000, stop/restart the ordinary frontend/API processes with `npm run dev` and `npm run dev:api` in separate terminals. No email configuration is needed to use setup links locally; live SMTP and reachable hosting remain separate operational inputs.

Phase count: **11 original phases (0–10)**. The existing local LP-40 report records **10 phases (0–9) delivered locally**, with Phase 10 local regression completed and its hosting/release checks still outstanding. This correction closes **no additional original phase or operational gate**. External deployment, live SMTP, load/UAT/cutover and remaining release inputs retain their prior unpassed status. Stop for user review.
