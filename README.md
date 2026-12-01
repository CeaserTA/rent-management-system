> Current plan-access follow-up (CR-010): the landing site at http://127.0.0.1:3001 uses the dashboard login at http://127.0.0.1:3000/login and Starter trial signup at http://127.0.0.1:3000/signup. Starter is free for one calendar month by default, not forever. Platform admins configure actual included features, labels, trial length, prices, publication and expiry behavior under Billing & pricing; Landlord accounts → Manage plan activates individual account access. No automatic payment collection is connected. See [delivery and verification](docs/implementation/phase-10/PLAN_FEATURES_REPORT.md). Historical phase notes below remain preserved.

# Rental platform

One shared application serves independent landlord accounts managing their own portfolios. Optional accountants/assistants and explicitly invited co-owners have scoped permissions. Sole ownership is 100% for the operating landlord; joint ownership has distinct positive shares totaling 100%, including that landlord.

**Phase 6 local software is delivered for review.** Actual five-cycle invoices now include immutable calculations, itemized charges, one-time late fees, controlled principal/staff corrections, tenant views and native scheduled/manual catch-up. See the [Phase 6 report](docs/implementation/phase-6/REPORT.md). Phase 5 is [explicitly approved](docs/implementation/phase-5/APPROVAL.md).

## Run locally

Use the installed Node 24, Python, native PostgreSQL 18 and dependencies:

    npm run db:local -- start
    npm run db:generate
    npm run db:migrate
    npm run build:api
    npm run dev:api

Run npm run dev in a second terminal. Open http://127.0.0.1:3000/login. Sign in opens the connected application; Explore frontend is the separate fictional browser-local preview.

The isolated synthetic seed already exists. Only on a fresh intended development database, npm run db:seed creates foundation fixtures. Credentials stay in ignored .cache/phase1/fixtures.json; the billing suite provisions independent synthetic review identities in ignored .cache/phase6/fixtures.json. Passwords, identity keys and raw invitation links must stay out of source and documentation.

Configure ownership and eligible units/tenants, then create a lease with explicit billing/proration settings. Review and activate the lease; eligible invoices post immediately. Open Invoices to review calculations and request/confirm corrections. A contractual expiry does not make an occupied unit vacant. Linked renewals retain old terms; future amendments append versions. The tenant reads its own committed terms and attached clean documents.

Actual uploads remain quarantined without ClamAV, with a visible retry action. The local invitation inbox sends no email. Clean/infected automated file checks use explicit test doubles. Preserve the separate ignored apps/api/.env.identity development key for existing protected data.

**Invoice posting is implemented. Cash/payment allocations, credit/advance/deposit transactions and final financial move-out closure are Phase 7.** Expected deposits are contractual; the connected application does not fabricate receipts or zero held/outstanding balances. Financial/reporting preview screens remain separate until their real APIs are built.

API docs: http://127.0.0.1:4000/api/docs. [Local review/checks](docs/implementation/phase-6/README.md) · [Billing API contract](docs/implementation/phase-6/API_CONTRACT.md).

## Delivery records

- [Approved source package](Documentation_v1.1/INDEX.md): PRD/FRS 1.2 and technical/planning 1.1.
- [Operating model](docs/changes/CR-001-landlord-operating-model.md), [final policies](docs/changes/POLICY_DECISIONS.md), [frontend order](docs/changes/CR-002-frontend-first.md), [software before hosting](docs/changes/CR-003-software-before-hosting.md).
- [Current status](docs/implementation/status.json), [Phase 6 evidence](docs/implementation/phase-6/validation.json), [requirement coverage](docs/implementation/phase-6/requirements-coverage.csv), [Phase 7 handoff](docs/implementation/phase-6/HANDOFF.md).
- [Frontend milestone](docs/implementation/frontend/REPORT.md), [Phase 4](docs/implementation/phase-4/REPORT.md), [Phase 3](docs/implementation/phase-3/REPORT.md), [Phase 2](docs/implementation/phase-2/REPORT.md), [Phase 1](docs/implementation/phase-1/REPORT.md), [Phase 0](docs/implementation/phase-0/REPORT.md), [archives](Old_Versions/README.md).
- [Deferred release checks](docs/implementation/release/deferred-checks.json), [operational input register](docs/implementation/phase-0/configuration-register.json).

**11 phases total (0–10): 7 delivered locally (0–6), 4 remain (7–10).** Integrated live operational gates are separate and unpassed. Stop before Phase 7 until the user continues.

Docker must not be installed or run on this laptop. Hosting, live providers, staging/CI/security/load/key recovery and container-image packaging are final-phase work; no VPS or image archive has been provisioned or tested.
