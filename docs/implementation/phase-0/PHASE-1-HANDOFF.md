# Phase 1 handoff — ready to begin, not started

The user approved the current [six-document baseline](../../../Documentation_v1.1/INDEX.md) and all [final policies](../../changes/POLICY_DECISIONS.md). Phase0 requirements/readiness is complete after the recorded validation. There are11 phases total(0–10), with10 development/delivery phases remaining(1–10). The next is Phase1—Technical foundation.

Phase1 packages LP-06–LP-12: reproducible monorepo/runtime/dependency compatibility and CI; real PostgreSQL/Redis/S3 development services and safe migrations; global identity plus mandatory active-account membership/tenant scope; JWT/refresh rotation/revocation and included secure password-reset core; append-only audit/idempotency/durable outbox; private quarantine/download interfaces; landlord/tenant shells and safe account switching; actual foundation checks/backup/staging evidence.

Password reset needs generic responses, rate limits, hashed single-use expiring tokens, secure configured recovery delivery and session revocation. An adapter/fake test does not prove live delivery; actual delivery configuration is required before production acceptance. R-10 defers optional rent email messaging and MFA, not the included recovery core.

Account scope starts in the first database/auth/service design. Global users are login identities; membership/tenant links grant scope; ownership parties do not grant authentication. R-01 reserves new landlord-account provisioning for the platform administrator; landlords invite their staff. Operational provisioning UI belongs to Phase2; Phase1 may use explicitly scoped synthetic test fixtures.

Observed earlier tools were Node24.14.0, npm11.9.0, Python3.12.2 and Git; Docker was not found. Recheck actual availability and framework/runtime compatibility in Phase1. Local service strategy and exact dependency versions are implementation tasks. No real customer dataset or cloud credentials are assumed. Missing staging evidence must be reported as an unmet G1 item, not a passed deployment.

G1 requires executed build/migration/auth/recovery-token/account/file/idempotency/outbox/backup checks and actual staging evidence or an honest incomplete gate. After its report, stop before Phase2. Password-reset inclusion and final policies do not authorize skipping evidence, fabricating a service account, or building later business modules early.
