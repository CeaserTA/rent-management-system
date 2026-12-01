# Phase 3 handoff — not started

Phase 2 (LP-13–LP-15) is delivered for user review. Begin Phase 3 only when the user continues. The current instruction permits local software development before hosting; Docker must not be installed or run on this laptop. Original live G1 operational checks remain deferred and unpassed in the final release checklist.

Read the current status, Phase 2 report/validation, CR-001/002/003 and final R-01–R-10 policies. Preserve the six approved specifications and Old_Versions. Use the source IDs and work packages in the Phase 0 requirements/backlog registers; add Phase 3 evidence as an overlay.

The next phase is account-scoped properties, units and sole/joint ownership, LP-16–LP-17. Reuse ownership_parties and landlord_accounts.landlord_party_id. Each property belongs to one operational account. The operating landlord must be an active party: sole ownership is 100%; joint arrangements have distinct positive shares totaling exactly 100%, with a positive operating-landlord share. Preserve effective dates and history, enforce same-account references, reject archived parties, and do not infer login or staff permissions from shares.

Build actual property/unit records before exposing property selection in staff/co-owner grants. Phase 2 test parent records are synthetic authorization fixtures, not a property registry. Register each actual authorized domain parent with the existing protected_resources policy mechanism and protect its lifecycle. Extend permissions explicitly for the new domain; current file/ownership grants do not imply financial authority.

Keep these Phase 2 guarantees: operator-only provisioning, intended-principal acceptance before activation, separate identity/party/membership records, fresh authorization before mutations and idempotent replay, version conflicts, immediate membership revocation and immutable audit. The accounts runtime has restricted column privileges; add new reviewed grants/migrations rather than using migration credentials in the API. Do not edit applied migrations 0001–0004.

Run native PostgreSQL, API and web locally using the Phase 2 README. Invitation links are in the ignored development inbox; they are not sent emails. Production SMTP, Redis/BullMQ, private S3/ClamAV, staging, clean dependency/audit/CI and hosting/image packaging remain final-phase evidence. Synthetic credentials, raw links, database dumps and traces stay outside tracked delivery records.

Validate Phase 3 positive and negative paths with real PostgreSQL/API tests and connected UI tests. Recheck account boundaries, precision/exact-total share rules, effective-date overlap/history, concurrency/idempotency, operating-landlord inclusion and sole ownership; do not accept cross-phase financial/reporting requirements from this phase alone.

**11 phases total (0–10); 3 software phases delivered (0–2); 8 remain (3–10).** Integrated operational gates remain separate and unpassed. Stop after the Phase 3 report.
