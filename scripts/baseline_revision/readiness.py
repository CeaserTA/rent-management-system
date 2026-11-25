from model import *


def current_text(text):
    text=text.replace('../archive/phase-0-agency-v1.0/','../../../Old_Versions/phase-0-agency-v1.0/')
    if not approval_record(): return text
    replacements={
      'all **Revised for review**.':'all **APPROVED** by the user on 20 November 2026.',
      'revised document approval is not inferred from historical approvals.':'approval of the current revisions is explicitly recorded in [the approval record](../../changes/baseline-approval.json); unanswered policy choices remain open.',
      'Review gate: ready for user review at the requested phase boundary.':'Baseline approval: recorded from the user; detailed policy choices pending.',
      'Review gate: ready for review of revised baseline.':'Baseline approval: recorded from the user; detailed policy choices pending.',
      'all **Revised for review**':'all **APPROVED**',
      'Status: Revised for review; prior approvals are historical.':'Status: APPROVED by the user on 20 November 2026; unanswered R-01–R-10 choices remain separate.',
      'It does not approve itself, mark future package evidence passed or start Phase 1.':'User approval is recorded; this does not mark future package evidence passed or start Phase 1.',
      'Revised for review |':'APPROVED |',
      'These Markdown revisions are the current working review package. Older Word/Markdown files remain unchanged as historical versions; they do not describe the corrected current operating model. A prior version\'s approval does not automatically approve these revisions.':'These Markdown revisions are APPROVED by the user on 20 November 2026. Unanswered policy choices remain explicit in [the policy chart](../docs/changes/POLICY_DECISIONS.md). Older versions are preserved in [Old_Versions](../Old_Versions/README.md); their contents are unchanged.',
    }
    for old,new in replacements.items(): text=text.replace(old,new)
    return text


def write_readiness(summary):
    notes={
 'BASELINE.md':f'''# Current Phase 0 baseline — CR-001

The user confirmed one shared platform for multiple independent landlord accounts, optional accountants/assistants, and both sole ownership at 100% and joint ownership with positive shares totaling 100%.

Current specifications are in [Documentation_v1.1](../../../Documentation_v1.1/INDEX.md): PRD/FRS1.2, Architecture/Database/Phases/E2E1.1, all **Revised for review**. Confirmed user choices govern the operating model. Unchanged rental requirements retain their lineage. New account/reporting requirements and proposed design/policy refinements are labelled separately; revised document approval is not inferred from historical approvals.

The original seven source/reference files remain unchanged. The previous agency-model Phase 0 artifacts are preserved at [archive/phase-0-agency-v1.0](../archive/phase-0-agency-v1.0/). They are historical; their original relative links/scripts retain their former directory context and must not be used as the active baseline.

The current [source manifest](source-manifest.json) distinguishes historical unchanged sources from six current revisions. The [change register](requirement-change-register.csv) accounts for all 175 legacy IDs and every new ACC/SHR row. Current active requirements: {summary['current_requirement_count']}; no retired ID was repurposed.

Agency management agreements, commissions and agency-owner remittances are retired. Landlord account membership, property economic ownership and login identity are separate. A sole owner has one100% share; a joint property has distinct positive shares totaling100%; the operating landlord owns a positive share. A staff account or ownership percentage does not confer access to unrelated accounts.

Retained rules include cash launch, five billing cycles, seven-day issue lead, short-month due clamp, one-time late fee, oldest allocations, ordinary credit, designated advance, separate deposits, verified identity, historical leases, controlled closure, SMS/private documents/audit. No live collection, automated payouts, maintenance workflow, FX or subscription billing is introduced. Public signup and cross-account synchronized jointly owned assets are not assumed.

Implementation remains at Phase 0 baseline revision. Phase 1 has not started. R-01–R-10 preserve unanswered design/policy/configuration gates; no stakeholder signature, real dataset, provider setup or passed application test is invented.
''',
 'DECISIONS.md':'''# CR-001 decisions and unresolved inputs

Confirmed by the user: multiple independent landlord accounts on one platform; optional accountant/assistant; sole100% and joint positive100% ownership arrangements. The landlord manages their own property/portfolio, not unrelated agency clients.

[decision-register.json](decision-register.json) records these confirmations separately from R-01–R-10 technical/policy/configuration entries. [configuration-register.json](configuration-register.json) lists real values/decisions still required, with responsible role and first affected phase. Values are null when not supplied; illustrative amounts are not production settings.

| Review input | Handling |
| --- | --- |
| R-01 account provisioning | Controlled provisioning/invitation is a recommendation, not a user decision about public self-registration. Set before Phase 2 account provisioning. |
| R-02 solo financial authority | Optional staffing does not by itself authorize self-approved refunds/reversals/write-offs or mandate a second employee. Set the solo-landlord confirmation and staff-request authorization route before Phase 7. |
| R-03 co-owner access | Ownership percentages describe economic shares; login/membership/property grants are explicit. Cross-account collaboration/synchronized assets and joint-owner payouts are not inferred. |
| R-04 expenses | Landlord-account review replaces agency agreements; actual spending/authorization limits and routes remain inputs before Phase 9. |
| R-05–R-08 dates/source/credit/rounding | Existing proposals are retained where consistent, with actual lease/currency settings and recognition examples required before affected workflows. |
| R-09–R-10 operations/optional scope | Workload/recovery/retention need values and evidence. Recovery/MFA, screening, extra channels/expiry SMS and export formats have explicit include/defer disposition. |

Current architecture/permission defaults are recommendations for this revision, not claims that the original client specified every endpoint/table/grant. The source PRD daily-fee wording is explicitly corrected to its one-time policy; source FRS approval ambiguity is preserved historically; future payment verification stays contract-only; identity verification/copy requirements remain active.
''',
 'UX-AND-UAT.md':'''# Current workflow review and UAT handoff

Open [prototypes/index.html](prototypes/index.html) locally. Six fictional screens cover property sole/joint ownership, lease activation, cash allocation, move-out, rental/share reporting and tenant receipt. Use the sample landlord-account selector to compare independent portfolios, and the ownership/report controls to compare sole100% with joint60/40. These interactions are layout/workflow examples, not authentication or database isolation.

The operating landlord is included in every example ownership arrangement. Accountant/assistant selection illustrates a role label only; real permissions are not implemented in the prototype. Account change clears prior result/confirmation/identity inputs. No persistence, network request, real receipt or notification is created. Live financial authority remains a reviewed R-02/R-04 policy, not a prototype success state.

The rental report example is allocated rent10,000,000 minus authorized expense500,000=9,500,000. Sole owner100%=9,500,000; joint60/40=5,700,000+3,800,000. No agency fee or transfer is included. This is an illustrative collection-less-expense measure, not tax/accrual profit.

Current acceptance files: [requirement cases](requirement-acceptance-cases.json), [AT scenarios](acceptance-scenarios.json), [fixtures](acceptance-fixtures.json), [functional traceability](requirements.csv) and [nonfunctional requirements](nonfunctional-requirements.csv). All application cases are not_run. Readiness checks only verify source consistency and expected arithmetic.

Later UAT: independent accounts/optional staff and revocation; sole-property full flow; joint effective shares; lease/invoice/cash; credit/advance/deposit separation; landlord expense and financial authority; historical source/share report; SMS callback/recipient account binding; cross-account/tenant/file/export/job denial; mobile/accessibility/load/restore. Browser rendering and interactive access controls require later real application evidence.
''',
 'PHASE-1-HANDOFF.md':'''# Phase 1 handoff — not started

Use the current [six-document index](../../../Documentation_v1.1/INDEX.md), CR-001 and the revised LP packages. Phase 1 is LP-06–LP-12: monorepo/runtime compatibility/CI; PostgreSQL/Redis/S3 development services and safe migrations; global identity with mandatory active-account membership/tenant scope; audit/idempotency/outbox; private quarantine/download interfaces; landlord/tenant shells and safe account context switching; actual foundation verification/backup/staging evidence.

Account boundaries must exist from the first database/auth/service design. Do not implement a single company_id and plan to add landlord isolation later. Global users identify logins; memberships/tenant links grant scoped access; economic ownership parties do not grant authentication.

Observed Phase 0 tools were Node24.14.0, npm11.9.0, Python3.12.2 and Git; no Docker command was found. Recheck actual tool/service availability in Phase 1 and verify exact framework/runtime compatibility before locking versions. Hosting/staging and provider credentials have not been supplied; no real customer dataset is assumed. Local service/build evidence does not by itself pass a staging gate.

G1 needs actual reproducible installs/builds/migrations and session rotation/reuse/revocation/inactive-user checks; cross-account identity/scope/file/idempotency/outbox failures; correct grants; crash/retry recovery; baseline backup/restore and real staging evidence or an honest incomplete gate. Do not call document or syntax checks successful application acceptance.

Stop after the Phase 1 report. Phase 2 introduces operational account provisioning, optional staff administration and ownership-party profiles; later phases introduce properties, billing, cash/deposits, SMS and expense/share reporting. No agency fee, agreement or remittance module belongs to the new plan.
''',
 'REPORT.md':f'''# Phase 0 revision report — shared landlord platform

Change: CR-001. Engineering revision artifacts: prepared. Review gate: ready for review of revised baseline. Phase 1: not started. No application feature, database or production deployment is asserted.

## Delivered

- Six complete revised Markdown documents: PRD/FRS1.2, Architecture/Database/Phases/E2E1.1. Current links: [Documentation_v1.1/INDEX.md](../../../Documentation_v1.1/INDEX.md). Status: Revised for review; prior approvals are historical.
- All175 legacy functional IDs accounted for: {summary['change_counts']['retained']} retained, {summary['change_counts']['revised']} revised, {summary['change_counts']['retired']} retired. {summary['change_counts']['new']} new ACC/SHR requirements are labelled CR-001-derived. Current active rows: {summary['current_requirement_count']}. See [change register](requirement-change-register.csv) and [active requirements](requirements.csv).
- {summary['nonfunctional_bullets']} nonfunctional source bullets with retained lineage; {summary['work_packages']} revised LP work packages; {summary['requirement_acceptance_cases']} requirement acceptance cases; {summary['acceptance_scenarios']} detailed scenarios; {summary['numeric_fixtures']} numeric fixtures and5 cycle examples. All application test statuses remain not_run.
- Account-scoped roles/data/API/files/jobs/exports/provider bindings; optional accountant/assistant; one100% owner or joint positive shares totaling100% with landlord participation. Ownership access is separate from membership.
- Agency agreements/commissions/remittances removed. Reports use declared rental/expense measures and informational historical share summaries, without inventing payouts or tax profit.
- Six updated [local workflow screens](prototypes/index.html), including sole/joint comparison and two fictional independent account contexts. Original readiness preserved in [archive](../archive/phase-0-agency-v1.0/).

## Validation and practical limits

Run `python scripts/baseline_revision/validate.py` and `node --check docs/implementation/phase-0/prototypes/prototype.js`. The [validation report](validation-report.json) records actual source/document/traceability/fixture/static-prototype checks. These are readiness evidence only; browser rendering, real DB/API tests, provider integration, load and recovery have not been executed.

R-01–R-10 clearly separate confirmed choices from unresolved policy/configuration. In particular, solo-landlord financial confirmation (R-02), expense authority (R-04), joint-owner access/collaboration (R-03), and historical recognition (R-06) require explicit treatment before affected workflows. No new self-approval rule, public signup, subscription, cross-account property synchronization or payout is silently implemented. No second owner or accountant is required for ordinary sole-landlord property workflows.

## Stop boundary

This revision ends with a reviewable current baseline and refreshed Phase 0 records. It does not approve itself, mark future package evidence passed or start Phase 1. The next implementation report must follow the revised technical-foundation gate when the user continues.
'''
    }
    for name,text in notes.items():
        (READY/name).write_text(current_text(text.strip())+'\n',encoding='utf-8')
    index=f'''# Current landlord-platform document package

CR-001 choices confirmed: multiple independent landlord accounts on one shared platform; optional accountant/assistant; solely owned property100% and jointly owned positive shares totaling100%. The landlord owns all or a positive share of each operational property.

| Document | Version | Status |
| --- | --- | --- |
| [Product Requirements Document]({PRD_NAME}) | 1.2 | Revised for review |
| [Functional Requirements Specification]({FRS_NAME}) | 1.2 | Revised for review |
| [Technical Architecture: API, UI/UX and tests]({TAD_NAME}) | 1.1 | Revised for review |
| [Database Design]({DBD_NAME}) | 1.1 | Revised for review |
| [Implementation Phases]({PHS_NAME}) | 1.1 | Revised for review |
| [End-to-End Implementation Plan]({E2E_NAME}) | 1.1 | Revised for review |

These Markdown revisions are the current working review package. Older Word/Markdown files remain unchanged as historical versions; they do not describe the corrected current operating model. A prior version's approval does not automatically approve these revisions.

[Change request](../docs/changes/CR-001-landlord-operating-model.md) · [Phase 0 revision report](../docs/implementation/phase-0/REPORT.md) · [Requirement change register](../docs/implementation/phase-0/requirement-change-register.csv) · [Local workflow prototypes](../docs/implementation/phase-0/prototypes/index.html).

Agency agreements, commissions and remittances are retired; core tenancy/billing/cash/deposit/SMS functionality remains. No Phase 1 application implementation has begun.
'''
    (DOCS/'INDEX.md').write_text(current_text(index),encoding='utf-8')
