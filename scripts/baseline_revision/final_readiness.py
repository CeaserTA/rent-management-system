"""Render the finalized Phase 0 Markdown handoff without inventing runtime inputs."""
from model import *
from policies import POLICIES,RECORDED_ON

def table(headers,rows):
    fmt=lambda row:'| '+' | '.join(str(x).replace('|',r'\|').replace('\n','<br>') for x in row)+' |'
    return '\n'.join([fmt(headers),fmt(['---']*len(headers))]+[fmt(row) for row in rows])

def write_readiness(summary):
    policies_table=table(['ID','Topic','Status','Final accepted policy'],POLICIES)
    policy_doc=f'''# Final policies — R-01 to R-10

**Status: FINAL_APPROVED**. The user explicitly agreed to all recommendations and instructed direct finalization in the Markdown files. Recorded/finalized on {RECORDED_ON}. The six-document baseline approval date remains 20 November 2026.

{policies_table}

There are no unanswered product-policy choices in R-01–R-10. R-09 approves supplying real deployment values later, at their affected gates; it does not invent hosting, SMS credentials, numerical SLAs, retention durations or customer/lease data. See [final-policies.json](final-policies.json) for the approval record and [configuration register](../implementation/phase-0/configuration-register.json) for operational values.

Launch includes secure password reset, authorized PDF/CSV exports, required rent SMS reminders/receipts, tenant identity verification and lease-expiry visibility. Optional MFA, extended tenant screening/profile capture, optional email messaging and lease-expiry SMS are deferred. Sole100%/joint positive100% ownership and optional staff remain supported. No additional employee is required for ordinary solo-landlord operation.

Phase count: **11 total phases (0–10)**. Phase 0 is the baseline/readiness stage; **10 development/delivery phases remain (1–10)**. Phase 1 has not started. Application acceptance tests remain not_run; policy acceptance is not implementation evidence.
'''
    (ROOT/'docs/changes/POLICY_DECISIONS.md').write_text(policy_doc,encoding='utf-8')
    docs={
      'BASELINE.md':f'''# Final Phase 0 baseline — shared landlord platform

The user confirmed one shared platform for multiple independent landlord accounts, optional accountants/assistants, sole ownership at100% and joint positive shares totaling100%. The operating landlord must be among each property's owners. Account membership and economic ownership remain separate.

The [six current Markdown specifications](../../../Documentation_v1.1/INDEX.md) are APPROVED: PRD/FRS1.2; Architecture/Database/Phases/E2E1.1. The user has accepted all [R-01–R-10 final policies](../../changes/POLICY_DECISIONS.md), finalized on21 November2026. No unanswered product-policy gate remains in that set. The [policy approval record](../../changes/final-policies.json) is distinct from application test evidence.

All original sources and the [archived agency readiness](../../../Old_Versions/README.md) remain unchanged. Current source hashes are in [source-manifest.json](source-manifest.json); every old/new requirement is in [requirement-change-register.csv](requirement-change-register.csv). Current active rows: {summary['current_requirement_count']}.

Agency agreements, commissions and remittances are removed. Preserved rental rules include identity verification; one tenant/unit per lease; five billing cycles; seven-day issue lead; short-month clamp; one-time late fee; cash receipts; ordinary credit/designated advance/deposit separation; historical leases; controlled closure; private documents/SMS/audit. R-05 fixes due-date/line allocation/proration behavior; R-06 fixes source/share attribution. R-02/R-04 explicitly permit solo-landlord confirmation and landlord-approved staff actions.

Phase count:11 (0–10). Phase0 readiness/policy work is complete subject to the recorded validation result; Phase1 is the next technical-foundation phase and has not started. Actual hosting, service credentials, staff/lease values and retention/recovery settings are operational inputs before their affected gates, not unresolved product decisions.
''',
      'DECISIONS.md':f'''# Final decisions and operational inputs

All ten recommendations R-01–R-10 were explicitly accepted by the user. They are final policies, not pending recommendations. See [the final chart](../../changes/POLICY_DECISIONS.md), [approval record](../../changes/final-policies.json) and [decision register](decision-register.json).

{policies_table}

[configuration-register.json](configuration-register.json) distinguishes accepted policy values from real values still due during implementation. No account/person, credential, lease amount, spending delegation, numeric SLA or retention period is invented. Missing delegated staff limits mean no delegated approval by default; staff requests go to the landlord. R-09 deliberately defers deployment measurements/values and does not prevent moving from Phase0 to Phase1.

Launch selection is final: password reset and PDF/CSV included; optional MFA, extended screening/profile fields, optional email and expiry SMS deferred. Required tenant identity, rent SMS and expiry visibility remain. Original Should priorities are retained for lineage; selected launch obligations are explicit in [requirements.csv](requirements.csv).
''',
      'UX-AND-UAT.md':'''# Workflow review and UAT handoff — final policy baseline

Open [prototypes/index.html](prototypes/index.html) locally. Six fictional screens cover sole/joint property ownership, lease activation, cash allocation, move-out, rental/share reporting and tenant receipt. The account selector compares fictional portfolios; it is not authentication or database isolation. No persistence, transaction or messaging occurs.

Final authority: landlord own corrections require explicit confirmation, reason and audit; staff requests require landlord approval. Landlord expense save/confirmation authorizes the expense; staff expenses remain pending landlord approval by default. Co-owner records do not grant login; explicit invitations/property permissions do. Current private-file/account scope remains mandatory.

The report fixture is allocated rent10,000,000 less authorized expense500,000=9,500,000. Sole100%=9,500,000; joint60/40=5,700,000+3,800,000. No commission or payout. R-06 assigns rent using later receipt/allocation date, expense by effective date and preserves issued source/share snapshots. Rounding uses final R-08.

The [requirement cases](requirement-acceptance-cases.json), [AT scenarios](acceptance-scenarios.json) and [fixtures](acceptance-fixtures.json) remain not_run for the application. Illustrative authorization/date examples verify specification consistency only. Later UAT covers provisioning/staff/revocation; sole/joint flows; billing/cash/credit/advance/deposit; final approval/expense routes; historical reports; SMS mapping; account/tenant/file/export/job isolation; password reset; PDF/CSV exports; browser/accessibility/load/restore.

Deferred MFA, screening, optional email and expiry SMS must not appear as active launch functions. Required rent SMS and lease-expiry visibility remain. Browser rendering, service integration and money/authorization behavior require actual application evidence in later phases.
''',
      'PHASE-1-HANDOFF.md':'''# Phase 1 handoff — ready to begin, not started

The user approved the current [six-document baseline](../../../Documentation_v1.1/INDEX.md) and all [final policies](../../changes/POLICY_DECISIONS.md). Phase0 requirements/readiness is complete after the recorded validation. There are11 phases total(0–10), with10 development/delivery phases remaining(1–10). The next is Phase1—Technical foundation.

Phase1 packages LP-06–LP-12: reproducible monorepo/runtime/dependency compatibility and CI; real PostgreSQL/Redis/S3 development services and safe migrations; global identity plus mandatory active-account membership/tenant scope; JWT/refresh rotation/revocation and included secure password-reset core; append-only audit/idempotency/durable outbox; private quarantine/download interfaces; landlord/tenant shells and safe account switching; actual foundation checks/backup/staging evidence.

Password reset needs generic responses, rate limits, hashed single-use expiring tokens, secure configured recovery delivery and session revocation. An adapter/fake test does not prove live delivery; actual delivery configuration is required before production acceptance. R-10 defers optional rent email messaging and MFA, not the included recovery core.

Account scope starts in the first database/auth/service design. Global users are login identities; membership/tenant links grant scope; ownership parties do not grant authentication. R-01 reserves new landlord-account provisioning for the platform administrator; landlords invite their staff. Operational provisioning UI belongs to Phase2; Phase1 may use explicitly scoped synthetic test fixtures.

Observed earlier tools were Node24.14.0, npm11.9.0, Python3.12.2 and Git; Docker was not found. Recheck actual availability and framework/runtime compatibility in Phase1. Local service strategy and exact dependency versions are implementation tasks. No real customer dataset or cloud credentials are assumed. Missing staging evidence must be reported as an unmet G1 item, not a passed deployment.

G1 requires executed build/migration/auth/recovery-token/account/file/idempotency/outbox/backup checks and actual staging evidence or an honest incomplete gate. After its report, stop before Phase2. Password-reset inclusion and final policies do not authorize skipping evidence, fabricating a service account, or building later business modules early.
''',
      'REPORT.md':f'''# Phase 0 final report — ready for Phase 1

Recorded/finalized:21 November2026. Baseline:APPROVED. All10 R policies:FINAL_APPROVED. Phase1:NOT STARTED. No application feature, database, passed application test or production deployment is asserted.

## Completed work

- Applied the user's acceptance of R-01–R-10 directly to all six [current Markdown specifications](../../../Documentation_v1.1/INDEX.md) and matching registers, fixtures, permissions, scope selections and handoff. Original approval date20 November2026 is preserved; policy finalization is recorded separately on21 November2026.
- Finalized administrator provisioning; explicit co-owner invitations/property permissions; solo-landlord correction confirmation with reason/audit; landlord approval for staff actions; landlord-confirmed versus staff-submitted expense routes; billing/recognition/credit/deposit/rounding rules; and launch features.
- Launch includes password reset/PDF/CSV, identity verification, required rent SMS and lease-expiry visibility. MFA, extended screening/profile capture, optional email and expiry SMS are deferred.
- Preserved all [old versions](../../../Old_Versions/README.md) unchanged. The169 active requirement IDs and old/new lineage remain traceable. Current legacy dispositions: {summary['change_counts']['retained']} retained, {summary['change_counts']['revised']} revised, {summary['change_counts']['retired']} retired; {summary['change_counts']['new']} new CR-001-derived rows. Application tests remain not_run.

## Implementation phase count

**11 phases total, numbered0–10.** Phase0 (requirements/readiness) is complete. **10 development/delivery phases remain, numbered1–10.** Next:Phase1—Technical foundation, packages LP-06–LP-12. Phase1 has not started; this report is the requested phase boundary stop.

## Verification and remaining operational values

See [validation-report.json](validation-report.json) for actual source/traceability/final-policy/scope/fixture/static-prototype checks. Commands: `python scripts/phase-0/validate_readiness.py` and `node --check docs/implementation/phase-0/prototypes/prototype.js`. These are readiness checks, not application/browser/service acceptance.

There are no unanswered product-policy choices in R-01–R-10. Real hosting/service/recovery delivery/SMS credentials, account/staff/lease values, workload/response/recovery targets, retention durations and opening data remain operational inputs due at affected gates under final R-09. Local foundation setup and compatibility verification can begin in Phase1; missing actual staging/deployment evidence cannot be marked passed.

The user may now continue with Phase1. No additional baseline policy approval is required for the accepted choices.
'''
    }
    for name,text in docs.items(): (READY/name).write_text(text.strip()+'\n',encoding='utf-8')
    links=[('Product Requirements Document',PRD_NAME,'1.2'),('Functional Requirements Specification',FRS_NAME,'1.2'),('Technical Architecture: API/UI/UX/tests',TAD_NAME,'1.1'),('Database Design',DBD_NAME,'1.1'),('Implementation Phases',PHS_NAME,'1.1'),('End-to-End Implementation Plan',E2E_NAME,'1.1')]
    index='# Current approved landlord-platform specifications\n\n**Status: APPROVED — FINAL POLICIES APPLIED**. Baseline approved20 November2026; R-01–R-10 accepted by the user and finalized21 November2026. Shared landlord accounts, optional staff, sole100% and positive joint shares100% remain the operating model.\n\n'
    index+=table(['Document','Version','Status'],[(f'[{title}]({file})',version,'APPROVED / final policies') for title,file,version in links])
    index+='\n\n[Final policy chart](../docs/changes/POLICY_DECISIONS.md) · [Phase0 final report](../docs/implementation/phase-0/REPORT.md) · [Preserved old versions](../Old_Versions/README.md).\n\n**11 phases total(0–10); Phase0 complete;10 remaining(1–10). Next:Phase1—Technical foundation.** Application implementation has not started. Actual deployment values remain inputs under R-09, not pending product policies.\n'
    (DOCS/'INDEX.md').write_text(index,encoding='utf-8')
