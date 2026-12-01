# Phase 4 handoff — not started

Start only after the user continues. Next: LP-18 tenant records/protected identity evidence, LP-19 identity exceptions/invitations, LP-20 tenant self-profile/responsive portal. Read status, this phase's report/validation, the six approved specifications, CR-001/002/003 and final policies.

Preserve Phase 3 property account/currency/timezone, unit identity/defaults and ownership invariants. Actual property parents are registered internally; no public registry-creation API exists. Staff/co-owner file and domain permissions are distinct. A percentage is not an access grant.

The additional same-account tenant link in Phase 3 tests is a disposable foundation fixture only. Phase 4 must implement actual tenant business records and record/identity workflows with explicit same-account references and consent/invitation rules. Reuse expiring invitation patterns without weakening existing-identity authentication or fabricating SMTP delivery.

Reservations are immutable sources with explicit expiry/cancellation and matching blocking intervals. Read projection excludes expired holds; new holds sweep expired sources under lock. Do not claim a tenant or lease exists because a hold exists. Add a tenant FK to reservations only when the actual tenant entity/workflow is implemented.

Actual leases and overlapping lease/physical-occupancy behavior remain Phase 5. That migration must extend occupancy_blocks with strict exactly-one lease/reservation source and real composite FKs, keeping database exclusion and historical closure. Do not replace the current projection with an editable vacant/occupied flag. Adapt unit/property archival guards to actual lease commitments before enabling leases.

Ownership arrays are exact positive six-decimal shares. Active/retired ranges exclude overlap; operating landlord is included. Prospective successor activation preserves earlier shares. Committed currency/timezone history cannot be reinterpreted. Future financial/reporting work must use the effective arrangement and immutable source/name/percentage snapshots under R-06/R-08; no financial or PDF/CSV report is implemented by Phase 3.

The new ordinary API privileges permit reviewed property-domain writes, not membership modification, migration-role escalation or audit erasure. The accounts runtime reads domain history to prevent invalid party archival. Applied migrations 0001–0006 are checksummed: add migrations instead of editing them.

The connected frontend keys state and delayed refreshes by full account/type/context identity. Recheck the same-account tenant-context regression when adding real tenant UI. Preserve metadata/identity boundaries in private files, exports and background work.

Docker remains prohibited on this laptop. SMTP, Redis/BullMQ, S3/ClamAV, hosting/image packaging, clean install/audit/CI and staging/recovery acceptance remain final-phase checks, unpassed. No cloud signup/spend/deployment or real-recipient messages are authorized.

11 phases total (0–10); 4 software phases delivered (0–3), 7 remain (4–10) after Phase 3 verification. Original integrated operational gates remain separate. Stop after the Phase 4 report.
