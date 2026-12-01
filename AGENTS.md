# Project delivery instructions

Later local overlay CR-010: read `docs/changes/CR-010-plan-features-trials.md`. The user now requires administrator-configurable plan feature access and a finite Starter trial, initially one calendar month, replacing CR-009's permanently free Starter policy. Preserve existing authority/isolation, applied migrations and historical records. Automatic collection remains excluded.

Later local overlay CR-009: read `docs/changes/CR-009-public-signup-billing.md`. The user now authorizes real free landlord signup and landing/backend integration. Landing account links use the dashboard's shared login/signup pages. Current platform administrators configure published pricing; existing provisioning remains. Preserve session checks, isolation, retry safety and applied migrations. Paid collection/automatic subscription activation is not included.

Later local overlay CR-006: read `docs/changes/CR-006-support-replies.md` and `docs/implementation/phase-10/SUPPORT_REPLIES_REPORT.md`. Current platform administrators can reply to support messages; landlords read their account's saved messages and replies on the sidebar Support page. Preserve current authority/session checks, original-message/account binding, immutable replies, bounded history and idempotent retries. Replies are in-app; email delivery is not implied. Applied migrations through 0022 are immutable.

Later local overlay CR-005: see `docs/changes/CR-005-landlord-support.md` and `docs/implementation/phase-10/SUPPORT_REPORT.md`. National ID uploads belong in Add/Edit tenant; the overview only reviews existing copies. Support has its own landlord sidebar page at `/connected#support` and is removed from the dashboard. Messages are stored in-app and read by current platform administrators in Support messages. Keep sender/account/session authorization, bounded inbox reads, immutable messages and retry idempotency. No external email delivery is implied.

Later local product overlay: read `docs/changes/CR-004-buildings-tenant-details.md` and the `buildings_tenant_onboarding_update` record in status.json. Visible Property terminology is now Building; buildings capture floors and parking slots. Tenant onboarding captures private TIN/NIN and an optional national ID copy. Separate manual verification/exception UI and verification-based activation gates are superseded by this later user instruction; existing private-data, file, authority, ownership and physical-occupancy safeguards remain. TIN/NIN are currently optional under an announced implementation assumption, not a confirmed mandatory-field policy. Preserve historical verification evidence and applied migrations.

The user requires implementation one phase at a time. The current approved package is `Documentation_v1.1/INDEX.md` (PRD/FRS1.2; technical/planning1.1). Previous agency documents and readiness records are preserved in `Old_Versions/`.

**Current user correction:** This is one shared application for multiple independent landlord accounts, each managing its own rental portfolio. Optional accountants/assistants, sole ownership at 100%, and joint positive ownership shares totaling 100% are confirmed. It is not a property management company serving unrelated owners. Read `docs/changes/CR-001-landlord-operating-model.md` before further work. The user explicitly approved the CR-001 revisions on 20 November 2026; All R-01–R-10 recommendations were subsequently accepted; final policies are applied, recorded21 November2026. The user has now authorized frontend-first implementation under CR-002; use the current package rather than the historical agency model.

- Complete only the current authorized phase, report the delivered work, validation and remaining inputs, then stop. Do not start the next phase until the user continues.
- Read `docs/implementation/status.json` and the current phase report before implementing anything. Phase 0 is requirements/readiness; Phase 1 is application and infrastructure foundation.
- The user's CR-001 correction takes precedence over conflicting agency assumptions in PRD/FRS v1.1 and the technical/planning documents. Use the current PRD/FRS1.2 and technical/planning1.1 working revisions with final R-01–R-10 policies and later operational configuration gates; unchanged rental requirements retain lineage. Preserve actual source approval states and do not carry old approvals onto new revisions automatically.
- Keep source requirements separate from design recommendations, configuration inputs and illustrative test data. Do not introduce features or fabricate stakeholder approvals, test results, provider accounts or production data.
- Trace implementation and tests to individual source requirement IDs and work-package IDs in `docs/implementation/phase-0/requirements.csv` and `backlog.csv`.
- Do not edit original client or approved source documents silently. Record conflicts and approved dispositions in the readiness register.
- Cash recording is the initial collection method. Maintenance, automated collections/payouts and currency conversion remain excluded. The confirmed shared platform requires landlord-account isolation and provisioning; public self-service signup and subscription billing are not implied or approved.
- Phase 0 workflow prototypes are disposable local review artifacts. They provide no authentication, persistence or financial posting and must not be presented as working application features.
- Never commit secrets, real identity documents, environment credentials, database files or generated caches. External deployment belongs to its agreed phase and concrete release gate.

- Current phase-0 scripts redirect to `scripts/baseline_revision/`. Old agency readiness/scripts are preserved in `Old_Versions/phase-0-agency-v1.0/`; do not regenerate them as the active model. `.cache/document-generation/` tools write historical Word files and are not the current revision generator.

- Final policies: the user explicitly accepted all ten recommendations. Use `docs/changes/POLICY_DECISIONS.md` and `docs/changes/final-policies.json`; apply the final rules without asking again or regenerating old Word documents. Actual runtime values remain phase-gated inputs under R-09. Include the implementation phase count in every phase report: 11 total(0–10); update completed/remaining counts honestly.

## Current delivery order — CR-002

The user explicitly requested the entire frontend first, with backend development later. Read `docs/changes/CR-002-frontend-first.md` and the current `docs/implementation/frontend/REPORT.md`. The application is `apps/web`, separate from the disposable Phase 0 prototypes. Complete and verify this frontend milestone, then stop for user review. Do not start backend, databases, real authentication, provider integrations or deployment in this milestone.

Preview account/role switching and localStorage contain fictional data only and provide no actual authentication or security. Do not mark original integrated work packages or phase gates complete from frontend-only checks. Track original eleven phases and frontend milestone separately in status.json. Preserve the six approved source specifications and all Old_Versions files unchanged; delivery-order amendments are explicit overlays.

## Backend authorization and current delivery order

The user explicitly approved Phase 5 and authorized Phase 6 LP-25–LP-27. Phase 6 billing/invoices/corrections/local schedules are delivered for review. Read status.json, phase-6/REPORT.md, validation.json and HANDOFF.md. Stop before Phase 7 until the user continues. Payments/allocations/deposit transactions and financial move-out closure remain Phase 7.

Use committed base terms and effective amendments, never abandoned draft terms or a merely prospective current pointer. Preserve original anchors, property-local dates, seven-day lead, explicit proration, one-time fee marker and immutable posted snapshots. Corrections require current authority/version/reason and principal approval for staff requests. Phase 6 net_allocated=0 is a preparation boundary, not actual payment evidence; Phase 7 must derive balances from valid ledger/allocation lineage.

Docker stays off this laptop. Hosting/live SMTP/Redis/S3/ClamAV/staging/remote CI/image packaging remain unpassed final-phase checks under CR-003. Preserve approved sources/archives; applied migrations 0001–0011 are immutable.

11 phases total (0–10); 7 software deliveries complete locally (0–6); 4 remain (7–10). Retain current identity/account/tenant/file/invoice boundaries and do not introduce maintenance, public signup or online collection.
