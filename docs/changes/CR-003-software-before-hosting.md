# CR-003 â€” Software first; hosting last

Authority: the user's direct instructions that this laptop cannot handle Docker and that hosting and anything requiring a server shall be done last, while the complete software is built.

## Confirmed delivery constraints

- Do not install or run Docker or a heavy local service stack on this laptop.
- Continue software implementation with the existing lightweight local frontend/API/PostgreSQL setup.
- Defer hosting, external Redis/storage/scanning/email setup, live-provider acceptance, staging and production deployment to the final release work.
- Preserve all existing software tests and service adapters. Deferred live checks remain unexecuted, not passed.
- No provider signup, cloud spending, remote deployment or messages to real recipients are authorized by this sequencing change.

This is a delivery-order overlay. It does not revise the six approved PRD/FRS/architecture/database/planning sources or change final R-01â€“R-10 product policies.

## Explicit phase-boundary authorization

The user explicitly confirmed: proceed with Phase 2 software development; Docker and hosting belong in the last phase; Docker will not be installed on this laptop. A VPS/container image may be considered during eventual hosting. Develop and test the application locally now.

This direct authorization supersedes the earlier AGENTS.md requirement to finish live G1 service/staging checks before Phase 2. It does not mark those checks passed. They remain in docs/implementation/release/deferred-checks.json and must pass before release. No Docker image/archive, VPS, provider account or deployment exists by implication.

Continue one software phase at a time, with a report and stop after each phase. Phase 2 is now authorized; Phase 3 is not started.

Phase count: **11 total (0–10); software phases 0 and 1 delivered; 9 software phases remain (2–10)**. The original G1 operational checks remain deferred and unpassed.
