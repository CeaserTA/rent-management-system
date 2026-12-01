# Handoff to Phase 5 — not started

Phase 4 LP-18–LP-20 local software is complete for review. Stop here until the user continues. No Phase 5 approval or implementation is inferred. Read status.json, Phase 4 REPORT.md/validation.json, current PRD/FRS and final policies before starting.

**11 phases total (0–10): 5 software deliveries complete locally (0–4), 6 remain (5–10).** Integrated live operational gates remain separate and unpassed.

The next authorized package, once requested, is:

| Order | Work package | Scope |
| --- | --- | --- |
| 1 | LP-21 | Lease draft, terms and schedule preview; one account/unit/tenant/currency, date rules and explicit proration. |
| 2 | LP-22 | Activation, real lease occupancy and concurrent overlap constraints, using current tenant identity readiness. |
| 3 | LP-23 | Private lease documents, amendments and linked renewals; old terms immutable. |
| 4 | LP-24 | Move-out framework and expected deposit account; final financial closure waits for LP-31/LP-32. |

Reuse actual tenants and units with same-account composite references. A prospective profile is valid for a draft; activation must recheck current identity readiness and verifier/exception state inside its transaction after account locking. tenant_identity_ready uses execution time for exception expiry, including requests delayed by locks. A profile's manually selected active label is not proof of a lease, occupancy or financial entitlement.

Actual reservation tenant bindings are immutable same-account foreign keys. Extend the existing occupancy blocks/exclusion foundation for real lease activation and lifecycle changes. Do not weaken existing ownership/reservation/account/identity guards. Applied migrations 0001–0008 are immutable; add new migrations.

Retain Phase 4 identifier encryption, separate key purpose/account binding, protected history and identity file boundary. Tenant context maps to a specific actual tenant_id; portal self edits bind explicit tenant UUID and version. Lease history must use this current scope, never only a user's email or account ID. Changing contact details never transfers login identity.

TEN-009 and the tenancy-closure part of TEN-011 remain cross-phase. Do not invent payment/invoice balances before their real modules. Optional screening/photo/employment/income remain deferred under R-10.

No Docker on the laptop. Real SMTP/Redis/S3/ClamAV, staging, image packaging, offsite/key recovery and hosting remain unpassed Phase 10 checks. The local restore verifies the current available identity key, not its independent recovery. No new product-policy decisions are pending; real runtime settings remain R-09 phase-gated inputs.
