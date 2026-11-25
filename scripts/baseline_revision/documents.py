from model import *


def cell(value):
    return policy_text(value).replace('|',r'\|').replace('\n','<br>')


class Doc:
    def __init__(self,title,version,id,filename):
        self.filename=filename
        self.approval=approval_record()
        status='APPROVED' if self.approval else 'REVISED FOR REVIEW'
        approval_line='  \n**Approved by:** User, explicit instruction in this conversation  \n**Approval date:** 20 November 2026' if self.approval else ''
        self.parts=[f'# {title}\n\n**Version:** {version}  \n**Document ID:** {id}  \n**Status:** {status}  \n**Date:** 20 November 2026{approval_line}  \n**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.']
        self.h('Document control',2)
        self.p(('The user explicitly approved this revised document on 20 November 2026. R-01–R-10 remain individually pending decisions/configuration inputs as requested; document approval does not answer them. ' if self.approval else 'The user has authorized this revision, which remains for review. ')+ 'Confirmed requirements, retained rental rules, proposed design choices and unresolved policy/configuration inputs are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.')
        self.p(f'Current package: [PRD 1.2]({PRD_NAME}), [FRS 1.2]({FRS_NAME}), [Architecture 1.1]({TAD_NAME}), [Database 1.1]({DBD_NAME}), [Phases 1.1]({PHS_NAME}), [End-to-End Plan 1.1]({E2E_NAME}). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.')
        self.p('Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) lists the exact remaining choices; recommendations in that chart are not yet user decisions.')
    def h(self,t,level=2): self.parts.append('#'*level+' '+policy_text(t))
    def p(self,t): self.parts.append(policy_text(t.strip()))
    def table(self,headers,rows):
        self.parts.append('\n'.join(['| '+' | '.join(map(cell,headers))+' |','| '+' | '.join('---' for _ in headers)+' |']+['| '+' | '.join(map(cell,row))+' |' for row in rows]))
    def code(self,t,lang='text'): self.parts.append(f'```{lang}\n{t.strip()}\n```')
    def save(self):
        self.h('Final policy adoption')
        self.p('R-01–R-10 were accepted by the user and finalized in Markdown on 21 November 2026. The original baseline approval date remains 20 November 2026. There are no unanswered product-policy choices in this set. Actual lease/portfolio values, hosting, credentials, service targets and retention periods remain operational inputs under final R-09, to be supplied and validated at their affected phase gates.')
        self.p('Launch scope is fixed: password reset and authorized PDF/CSV exports included; optional MFA, extended tenant screening/profile capture, optional email messaging and lease-expiry SMS deferred. Mandatory tenant identity verification, rent SMS reminders/receipts, private files and lease-expiry visibility remain included.')
        self.h('Revision and review record')
        self.table(['Record','Status'],[
            ['Change authority','User explicitly confirmed multiple independent landlord accounts, optional accountant/assistant, jointly owned percentages and sole ownership.'],
            ['This document revision','APPROVED by the user on 20 November 2026; no individual specialist signature asserted.' if self.approval else 'Prepared for review; no approval asserted.'],
            ['Unanswered details','R-01–R-10 in the decision register distinguish design recommendations from policy/configuration gates.'],
            ['Implementation','Phase 1 not started. Continue one phase at a time only after the baseline handoff.'],
        ])
        (DOCS/self.filename).write_text('\n\n'.join(self.parts)+'\n',encoding='utf-8')


def decisions(d):
    d.table(['ID','Topic','Status','Final accepted policy'],DECISIONS)


def write_prd(rows,nfr):
    d=Doc('Property Management System — Product Requirements Document','1.2','PMS-PRD-001',PRD_NAME)
    d.h('1. Product purpose and confirmed operating model')
    d.p('One shared web application serves multiple independent landlord accounts. Each landlord manages their own rental portfolio and may invite an accountant or assistant with account-scoped permissions. A property may be solely owned (one owner at 100%) or jointly owned (positive ownership percentages totaling 100%). Ownership arrangements are effective-dated and historical shares are preserved.')
    d.p('A landlord account is an operational portfolio and authorization boundary, not a property-management agency or a claim that the principal owns 100% of every property. An ownership party is a person/entity with an economic share of a property; a platform user is a login identity. These concepts must remain separate. User identity can have explicitly granted access in more than one account, but no account membership or ownership percentage grants unrelated portfolio access.')
    d.h('2. Objectives and boundaries')
    d.p('Centralize properties, units, tenants and leases; automate correct billing and SMS reminders; record cash receipts and allocations; preserve ordinary credit, designated advance and deposit separation; manage expenses; provide account-scoped rental and ownership-share visibility; protect identity documents and preserve a complete audit trail. Initial context remains Uganda, with configurable currency, timezone and regional formats.')
    d.table(['Included','Excluded / not inferred'],[
      ['Independent landlord accounts and optional staff','Agency services to unrelated owner clients; management agreements and management commissions.'],
      ['Landlord workspace and tenant portal','Separate external owner-client portal; agency-to-owner settlements/remittances.'],
      ['Sole and joint ownership records and share summaries','Cross-account synchronized co-owned assets or joint-owner payout workflow without an explicit decision.'],
      ['Cash receipts, billing, deposits, expenses and SMS','Live online collection, automated payouts, maintenance workflows, FX, native apps, full general ledger and tax accounting.'],
      ['Account provisioning needed for independent landlords','Public self-service signup, subscription billing and provider charges are not implied by shared deployment.'],
    ])
    d.h('3. Actors, access and interfaces')
    d.table(['Actor','Responsibility / access boundary'],[
      ['Landlord principal','Operates own account; manages properties, tenants and authorized staff. Sole/joint property ownership is recorded separately from this administrative authority.'],
      ['Optional accountant','Financial work explicitly granted by the landlord; no account administration or unrelated-account access by default.'],
      ['Optional assistant','Operational work explicitly granted by the landlord; no unrestricted financial corrections or identity-file access by default.'],
      ['Tenant','Own tenancy, invoices, receipts, deposit history and permitted contact/preferences; no landlord/staff or other-tenant records.'],
      ['Ownership party / co-owner','Economic ownership record. A login, membership or property access grant is explicit and distinct; R-03 governs unresolved shared-property collaboration.'],
      ['Platform provisioning operator (design role)','Creates account/invitation bindings if controlled provisioning is selected. It is not an agency role and does not automatically receive unrestricted customer financial/identity access.'],
    ])
    d.p('Landlord and invited staff use one account workspace with permission-based navigation. Tenants use their own tenancy portal. The active landlord account is visible on authenticated workspace screens. Changing account context must not leave another account’s records in a table, export, document link, cached response or background job.')
    d.h('4. Governing financial and lifecycle rules')
    d.p('Retained rules: one tenant and one unit per lease; no occupancy overlap; versioned lease renewal; weekly/monthly/quarterly/semi-annual/annual billing; invoice issue normally seven calendar days before period start; due days 29–31 clamp to month end; grace expiry precedes a single fixed/percentage fee on unpaid rent; oldest-outstanding-first allocations with authorized, reasoned override; excess ordinary funds become credit; advance stays assigned to future periods; deposits remain separate; financial corrections preserve original records.')
    d.p('Property and lease currencies match. Every monetary record has an explicit currency and decimal-safe values. Never combine unlike currencies or automatically move funds between independent accounts. Unit vacancy follows actual move-out review/closure, not notice or contractual expiry alone. All record relationships, documents, reports and notifications inherit the landlord-account boundary.')
    d.p('Ownership activation: one owner at exactly 100%, or two or more distinct ownership parties each greater than 0%, with total exactly 100%. The operating landlord must be represented with a positive ownership share; administrative staff membership does not make an unrelated client property part of the landlord’s own portfolio. Reject zero/negative shares, incomplete/over-allocated totals, duplicate parties, missing landlord ownership and overlapping effective arrangements. Historical source calculations retain the share version used. A sole owner uses the same workflow and database structure as joint owners; no duplicate special accounting model is required.')
    d.p('Rental reporting shows different measures separately: invoices raised; physical rent receipts; rent allocated to invoice components; ordinary unused credit; designated future advance; held deposits; recorded/authorized operating expenses. A collection-less-expense summary is not asserted to be taxable or accrual profit. No management commission is deducted. Informational owner-share summaries do not create transfers, payables to agency clients or payout instructions.')
    d.p('Optional staff must not approve their own controlled refund/reversal/write-off requests. The solo-landlord correction policy is explicitly unresolved (R-02); the revision does not silently retain a mandatory two-person staffing requirement or grant an unrestricted self-approval bypass. Expense authorization also requires an account policy (R-04). These gates must be resolved before the affected financial workflow, not by invented default approver names or thresholds.')
    d.h('5. Requirement identity and change control')
    d.p('Legacy identifiers are retained where their capability remains applicable. Revised rows explicitly change the landlord/account context. Retired agency IDs are not reassigned to new features. ACC-* and SHR-* are new revision identifiers derived from CR-001 and the necessary account/reporting behavior, not identifiers from the client Word document. See [requirement-change-register.csv](../docs/implementation/phase-0/requirement-change-register.csv) for every old/new statement and disposition.')
    d.h('6. Functional requirements')
    for prefix,group in GROUPS.items():
        items=[r for r in rows if r['change']!='retired' and r['requirement_id'].startswith(prefix+'-')]
        if not items: continue
        d.h(group[1]+' '+group[0],3)
        d.table(['ID','Source priority','Requirement','Revision origin'],[(r['requirement_id'],r['source_priority'],r['statement'],r['change']) for r in items])
    d.h('7. Non-functional requirements')
    d.p('The original security, money integrity, asynchronous processing, backup/restore, accessibility, localization and maintainability requirements remain. Add independent landlord-account isolation to all relevant layers. Numeric workload, capacity, latency, retention, RPO and RTO values still require deployment confirmation; no contractual target or measured result is invented.')
    d.table(['Planning ID / original section','Requirement'],[(r['planning_id']+' / '+r['section'],r['statement']) for r in nfr])
    d.p('Additional boundary requirement ACC-005 covers account scope in workers, exports, file retrieval, callback matching and recovery. Multi-account workloads and fair job scheduling must be evaluated alongside ordinary response time. Account deletion/export/retention procedures must not affect unrelated accounts or erase protected financial history.')
    d.h('8. Retired agency requirements')
    d.table(['ID','Reason / replacement context'],[(r['requirement_id'],r['change_reason']) for r in rows if r['change']=='retired'])
    d.p('Retiring agency requirements does not remove lease agreements, property expenses, landlord financial reports or joint ownership shares. OQ-001 agency deployment, OQ-003 agency settlements, OQ-005/006 commissions, OQ-007 agency agreement deductions, OQ-016 manager-only staffing and OQ-017 remittances require CR-001 dispositions; unaffected rental rules remain. The original register is historical, not silently relabelled as newly approved.')
    d.h('9. Open policy and configuration register'); decisions(d)
    d.h('10. Acceptance and delivery')
    d.p('Acceptance requires all active Must capabilities and retained explicit policy overrides, including advance rent, plus account-isolation and sole/joint ownership evidence. Should items need recorded include/defer disposition; Future items remain excluded. The revised phase plan retains 0–10 with account/membership/ownership foundations in Phase 2 and rental/expense/share reporting in Phase 9. There is no automatic carryover of the old 32-week estimate. See the Architecture testing catalogue and E2E plan for observable results and evidence gates.')
    d.save()


DOMAIN_BEHAVIOR={
 'ACC':('Provision a separate account and bind the correct landlord principal. Invited staff accept a membership scoped to that account. Every request verifies user status, active account and current membership; revocation takes effect on subsequent requests. The actual provisioning route is R-01.','Reject arbitrary account IDs, expired/wrong-person invitations and inactive memberships. Account context is established by authenticated authorization, not a trusted URL/header alone.'),
 'AUTH':('Sign-in establishes global identity and an authorized account/tenant context. Rotate refresh tokens, revoke session families on reuse, invalidate deactivated users and recheck grants on sensitive operations. Landlord/staff identities cannot self-link to another account.','Wrong credentials have generic failure responses; sign-out/revocation denies continuation. Account switch reloads permitted context and clears previous private client state.'),
 'OWN':('Create ownership parties, draft an effective arrangement and activate it atomically against a property. Sole: one distinct party 100%. Joint: multiple distinct positive shares summing 100%. Preserve earlier arrangements and source snapshots.','Reject 0%, negative, total 90%/110%, duplicate parties, foreign-account parties and overlapping committed intervals. A share itself grants no authentication permission.'),
 'PROP':('Create property currency/timezone/address and unit rent/deposit defaults within active account. Derive occupancy from commitments and actual closure. Property filters cannot search another landlord account.','Require unique unit name per property, valid defaults and currency. Block direct vacancy override and currency reinterpretation of historical financial records.'),
 'TEN':('Maintain tenant contact/status and protected identity; record verifier/time/status and optional private copy. Identity verified or an authorized recorded exception gates activation. Tenant edits are contact/preferences only.','Require usable contact and correct landlord/tenant binding. Duplicate checks and identity files never disclose other accounts or raw identifiers in ordinary lists/logs.'),
 'LEASE':('Draft one tenant/unit lease; review term/currency/date/schedule/identity and activate a scheduled/active commitment. Material changes are versioned; renewal creates a linked new lease.','Reject overlap under concurrency, mismatched account/property/currency and invalid identity state without exception. Terms cannot silently rewrite old invoices.'),
 'BILL':('Generate canonical anchored periods by five cycles with seven-day lead and catch-up. Snapshot terms/lines/due/grace/proration. A single late fee applies after grace on unpaid rent; statuses expose both partial payment and delinquency.','Use local DATE and property timezone; clamp unavailable due day. Duplicate jobs/manual runs return one invoice. Missing proration/due configuration blocks affected generation; recurring daily fees are rejected.'),
 'PAY':('Record cash and tagged funds; allocate ordinary available funds oldest first, then carry unused value as credit. Advance reservations consume only their future period. Receipt, allocation, credit and refund history retain original sources.','Reject wrong account/tenant/property/currency and allocations/refunds exceeding net available source or invoice collectible amount. Overrides need permission/reason; controlled corrections require R-02 authorization. Live provider route remains disabled.'),
 'DEP':('Expected deposit is contractual; receipts, deductions, refunds and renewal transfers are a separate ledger. Show expected outstanding and held funds separately; include them in closure review.','Deductions/refunds cannot exceed held funds. Paired same-currency renewal transfer creates no new cash. Deposits are not rent income or general credit.'),
 'MOVE':('Record notice/actual vacating; review final rent, credit, advance, deposit, required approvals and remaining debt outcome. Close lease and update availability in one guarded action.','Notice/expiry alone cannot vacate. Residual debt may remain explicitly recorded; closure does not silently waive it or refund/convert funds.'),
 'REN':('Show chronological lease/terms history; create a linked successor and maintain occupancy continuity and deposit disposition.','Old rent/dates/invoices remain unchanged. Resolve overlap and paired deposit movement; no new cash receipt for transferred deposit.'),
 'EXP':('Record property/date/category/amount/currency/vendor/evidence and review state. Landlord-account authorization replaces agency agreement limits. Approved report eligibility is distinct from mere capture.','Require account/property match, positive amount, evidence where policy requires and R-04 authorization. Rejected/reversed/unreviewed expenses are explicitly labelled and excluded from authorized-summary measures.'),
 'SHR':('Produce account/property monthly financial views with declared cash/allocated/date basis. Split eligible sources by their effective ownership arrangements and deterministic rounding; sole ownership gets 100%. Preserve issued source snapshots.','Exclude unallocated funds, reserved future advance, deposits and non-rent charges from a rent-only allocated measure. No commission/payout is invented. Resolve R-06 recognition before final historical close behavior.'),
 'NOT':('Generate upcoming/due/grace/overdue/fee/receipt events with account-scoped recipients/templates/schedules and deduplication. Recheck balance before dispatch; record each send/timeout/callback attempt.','Wrong-account contacts never receive messages. SMS unknown outcome is reconciled before resending. Provider credential/sender scope must be configured and tested; no global tenant lookup.'),
 'REP':('Landlord dashboards expose authorized assets, arrears, collection/expense measures and ownership shares; tenant dashboards expose own records. Reports state period/date basis and currency.','Apply identical scope to lists/totals/exports/downloads. Check current membership again for async outputs. Protect formulas in CSV if export is included; no cross-currency aggregation.'),
 'AUD':('Append sensitive account/membership/ownership/financial/configuration activity with actor, account, target, time, reason and safe summary.','Runtime cannot erase/alter audit history. Redact identifiers, tokens and provider secrets; retain actual initiating actor for worker events.'),
 'FILE':('Authorize parent/account and sensitivity, create opaque upload key, quarantine/scan, attach clean file and issue short-lived private download only after a fresh check.','Wrong type/size/scan or foreign-account parent is denied; file replacement preserves financial/identity evidence history. Public object access and cross-account signed URLs are prohibited.'),
}


def write_frs(rows):
    d=Doc('Property Management System — Functional Requirements Specification','1.2','PMS-FRS-001',FRS_NAME)
    d.h('1. Functional authority')
    d.p('This revision implements the confirmed CR-001 model in the PRD 1.2 working revision. PRD/FRS 1.1 are historical input; this FRS does not claim their draft approval status changed. Existing IDs retain their lineage; new account/report IDs are explicitly introduced by the revision. No agency agreement, management commission, agency-owner payable or remittance workflow is included.')
    d.h('2. Common interactions and scope')
    d.p('The backend validates authentication, active landlord account, current membership or tenant link, granular action permission, property/record relationship, field sensitivity, lifecycle and required authorization. A denied command makes no partial state changes. Query filters, direct IDs, aggregate counters, exports, uploaded parent links, callback lookups and jobs obey the same boundary. Identical human names or contacts in different accounts do not authorize cross-linking.')
    d.p('Forms identify required fields, validate type/length/relationships, preserve safe input and show field errors plus summary. Lists are bounded/paginated with scoped search and stable sort. Archive referenced master records; preserve contractual/financial history. Monetary inputs use decimal strings and explicit currencies; dates use local calendar dates with timezone-aware scheduling. Server-calculated balances and states cannot be overwritten by clients.')
    d.h('3. Authorization and approvals')
    d.p('The landlord is account principal; accountant and assistant permissions are explicit and independently revocable. Tenant permission is own-tenancy only. Ownership-party data is not a login account. A user authorized in multiple portfolios explicitly switches context; background work retains and revalidates the relevant context. Platform provisioning powers do not grant default document/finance browsing. Proposed detailed grants appear in TAD section 4 and require review.')
    d.p('Staff-prepared high-impact corrections require the landlord authority selected by account policy, with reason/evidence and immutable approval/decision trail. R-02 must settle the landlord-only confirmation route before refunds/reversals/write-offs can be enabled. R-04 defines expenses. Neither optional staffing nor a 100% property share silently resolves these policy questions. Invalid/stale/foreign-account approval targets are rejected.')
    d.h('4. Data and timing')
    d.p('Property currency controls lease/invoice/payment/deposit/expense context. Business dates are local DATE values; operations use timezone-aware timestamps. Scope is an independent landlord account plus authorized property/tenant relationships. Soft archival and linked adjustments preserve contractual and financial records. Optional screening data is collected only where configured and authorized.')
    d.h('5. Workflow gate interpretation')
    d.p('Ready-for-review design is not completed application acceptance. An unresolved policy/configuration input gates the affected action, not every independent foundation task. R-02/R-04 financial authority, R-03 shared-property access and R-06 historical reporting require explicit decisions before the corresponding live workflow. No placeholder principal, approval or provider credential is manufactured.')
    d.h('6. Detailed domain behavior')
    for prefix,group in GROUPS.items():
        active=[r for r in rows if r['change']!='retired' and r['requirement_id'].startswith(prefix+'-')]
        if not active: continue
        d.h(group[1]+' '+group[0],3)
        behavior,validation=DOMAIN_BEHAVIOR[prefix]
        d.p('**Behavior:** '+behavior+'\n\n**Validation and failure:** '+validation)
        d.table(['Requirement','Observable acceptance obligation','Verification linkage'],[(r['requirement_id'],r['statement'],group[6]) for r in active])
    d.h('7. Critical workflows')
    d.table(['Journey','Sequence / outcome'],[
      ['Landlord account','Provision according to R-01 → bind landlord principal → optional staff invitations → explicit account context → own portfolio; unrelated account requests denied.'],
      ['Sole property','Create property and ownership party → draft one share at 100% → activate nonconflicting interval → create units → use ordinary leasing/billing/reporting.'],
      ['Joint property','Create property and distinct ownership parties in authorized account → enter positive shares totaling 100% → activate and preserve history → calculate information-only source share summaries.'],
      ['Tenant → lease','Create scoped tenant/contact → verify ID or record authorized exception → choose eligible unit → terms/document/schedule review → activate → tenant sees own lease.'],
      ['Invoice → cash','Canonical invoice once → due/grace and one-time fee → cash receipt → original tagged funds → oldest allocations/credit or designated advance → receipt/outbox/SMS.'],
      ['Renew / move out','Linked renewal and explicit deposit carryover, or actual vacating with charge/credit/advance/deposit/approval/debt review → authorized closure → availability update.'],
      ['Expense → report','Record expense/evidence → R-04 review → declared-period rental/expense report → historical source/share snapshot; no agency commission or payout action.'],
      ['Account access revocation','Revoke membership → subsequent requests and async export downloads denied; another account’s session and records remain unaffected.'],
    ])
    d.h('8. States, errors and quality expectations')
    d.p('Account/membership: invited/active/revoked/deactivated; ownership: draft/active/retired with nonoverlapping effective dates; lease: draft/scheduled/active/expired/terminated with separate move-out state; invoices: issued/void/waived plus payment and delinquency dimensions; funds: ordinary/advance tags; expenses: draft/submitted/authorized/rejected/reversed; reports: draft/issued/corrected snapshot; notifications: queued/sending/sent/delivered/failed/unknown. No lifecycle state is an editable substitute for money balances or authorization.')
    d.p('Use generic login errors; out-of-scope/unknown IDs have indistinguishable responses; visible but forbidden actions are denied. Report validation/state/idempotency/concurrency errors without secrets. Failed provider delivery cannot undo a posted receipt. Retry jobs safely after process/queue outage. Monitor capacity per account and aggregate load; backup/restore must preserve account boundaries and suppress unintended outbound sends during recovery. Accessibility, localization, document security and financial integrity remain required.')
    d.h('9. Requirement changes and review inputs')
    d.p('The change register accounts for all 175 legacy functional IDs plus new ACC/SHR IDs. Retired IDs remain historical and have no launch API, schema or UI dependency. Every active row links to a planned acceptance case and a delivery package. All implementation and test-execution statuses remain not started/not run.')
    decisions(d)
    d.save()


def write_architecture(test_rows):
    d=Doc('Property Management System — Technical Architecture','1.1','PMS-TAD-001',TAD_NAME)
    d.h('1. Architecture direction and changes')
    d.p('Retain a TypeScript modular NestJS backend, Next.js/React frontend, PostgreSQL/Prisma persistence, Redis/BullMQ workers and private S3-compatible storage. One shared platform serves many isolated landlord accounts. No management-company business entity, agency fee service or agency-owner payout module remains. Exact patched versions and ESM/driver compatibility are verified and frozen in Phase 1; the prior stack direction does not mean new compatibility checks have run.')
    d.h('2. Runtime topology')
    d.code('''flowchart TD
  A[Landlord and optional staff workspace] --> E[HTTPS edge and Next.js]
  B[Tenant self-service portal] --> E
  E --> C[NestJS account-scoped API]
  C --> P[(PostgreSQL)]
  C --> S[Private object storage and quarantine]
  P --> O[Durable outbox dispatcher]
  O --> Q[Redis and BullMQ workers]
  Q --> P
  Q --> N[Account-scoped SMS adapter]
  Q --> S''','mermaid')
    d.p('Public entry is HTTPS. API, database, Redis and workers use private service connections and least-privilege credentials. Separate API/worker processes share reviewed domain services, not alternate accounting implementations. Production, staging and test have separate secrets/data and provider controls. Hosting remains VPS/cloud; this revision does not switch to a different platform runtime.')
    d.table(['Module','Responsibility'],[
      ['Identity/accounts/memberships','Global login identity, active portfolio selection, account provisioning, invitations and staff permission grants.'],
      ['Ownership/property/unit','Operational account scope, ownership-party history, sole/joint shares, units and occupancy.'],
      ['Tenant/lease','Identity verification, own-tenant links, one-tenant/unit terms, linked renewal and move-out.'],
      ['Billing/cash/deposit','Canonical periods, invoice lines, tagged funds/allocations and separate deposit entries with transactions.'],
      ['Expenses/authorization','Property expenses, evidence, landlord authority policy and immutable controlled decisions.'],
      ['Rental reporting/share calculation','Declared cash/allocated/expense measures and source-linked 100%/joint share snapshots; informational output.'],
      ['Files/notifications/audit/jobs','Private evidence, account-scoped SMS events, append-only audit, durable outbox and restricted exports.'],
    ])
    d.h('3. Account and ownership boundaries')
    d.p('Use landlord_accounts as portfolio boundaries and account_id on all business aggregates, junctions, events, idempotency records, jobs and exports. Global users contain authentication identity only; memberships and tenant_links determine business access. A signed account context is checked against current membership on every protected call. Server rejects a path/header/body account ID that does not match the authorized context. Property ownership percentages do not confer an application session or other account’s access.')
    d.p('Composite keys/FKs enforce account-safe relationships in PostgreSQL. Query repositories require a nonoptional authorized scope, and aggregate/report queries never bypass it. Every worker event carries account_id and source IDs; workers validate source/account consistency and current authorization for user-requested exports. Scheduled financial processing uses a restricted service identity and correct account policy. Cache keys, queue job IDs, provider mappings, object keys and deduplication include account scope. No in-process global “current account” variable is used.')
    d.p('Sole/joint ownership share the same versioned ownership arrangements: one row at 100%, or several distinct positive rows summing 100%. Activation locks the property and validates effective-date coverage/nonoverlap atomically. A user can be authorized across portfolios through distinct memberships; account switching clears prior private UI caches and establishes a fresh scoped access context. R-03 must resolve any shared-property collaboration rather than copying one physical payment into two independent accounts.')
    d.h('4. Authentication, permissions and private data')
    d.p('Carry forward short-lived JWT access plus hashed, rotated refresh-session records, family reuse revocation and active-user checks. Prior suggested lifetimes remain design defaults for review, not implemented settings. JWT claims include subject, session, authorized account, role/grant version and issuer/audience/expiry; no identity numbers or balances. Refresh cookies are HttpOnly/Secure with CSRF/Origin checks; private responses are no-store. Password hashing, input allowlists, rate limits and secret separation remain required.')
    d.table(['Capability','Landlord','Accountant','Assistant','Tenant'],[
      ['Account and staff administration','Own profile and staff invitations; platform administrator provisions new accounts','No by default','No','No'],
      ['Properties/units/ownership','Own account with record grants','Read for financial work','Operational grant','Own lease context only'],
      ['Tenant identity evidence','Explicit sensitive permission','No by default','Verification permission only','Own permitted metadata'],
      ['Lease/billing operations','Authorized within account','Financial grant','Operational grant','Own read'],
      ['Cash/allocations/deposits','Authorized; policy gates','Prepare/post by grant','No by default','Own read'],
      ['Refund/reversal/write-off','Own confirmation with reason/audit; approve staff requests','Request only; cannot self-approve','Request only if explicitly granted; cannot self-approve','No'],
      ['Expenses','Authorized on explicit save/confirmation','Prepare by grant; landlord approval required','Record by grant; landlord approval required','No'],
      ['Reports/share summaries','Own account/property scope','Financial grant','Operational subset','Own financial history only'],
      ['Audit/settings/exports','Restricted explicit permissions','Restricted finance evidence','Restricted subset','Own receipts/notices'],
    ])
    d.p('This detailed permission matrix is a design recommendation for the revised model. Owner percentages are never used as role grants. A platform provisioning operator cannot automatically read all portfolios; any exceptional support access requires a separate reviewed, time-limited and audited mechanism. Identity identifiers use application encryption and keyed normalized blind indexes, scoped per account; tenant profiles may legitimately recur in independent accounts without cross-account disclosure.')
    d.p('Private upload: authorize active account + parent + sensitivity → server-generated opaque key → upload quarantine → content type/size/checksum verification and scanning → mark clean → associate. Download performs a fresh account/parent/sensitivity check and returns a short-lived private URL. Reject foreign parent/file links; evidence replacement preserves prior versions. Prior PDF/JPEG/PNG and size/expiry proposals remain configurable technical defaults, not new user business requirements.')
    d.h('5. REST API and UI/UX specification')
    d.p('Base /api/v1. Money/rates are decimal strings; dates YYYY-MM-DD and timestamps UTC ISO-8601. Global auth establishes identity; account-scoped commands follow verified active account. Prefer explicit /accounts/{accountId}/... paths so the context is visible, while backend still verifies membership and ignores untrusted scope overrides. Document all DTOs, permission/precondition/status/error examples with OpenAPI and generate the typed client. Require idempotency for monetary/approval/batch commands and If-Match/version for mutable lifecycle operations.')
    d.table(['Contract','Specification'],[
      ['Response','Single {data,meta:{requestId}}; list adds nextCursor. 201 create, 200 command/query, 202 job + Location. Limit default 25/max 100; stable allowlisted filtering/sorting.'],
      ['Errors','400 malformed; 401 unauthenticated; 403 forbidden action on visible record; 404 unknown/out-of-scope; 409 conflict/idempotency/invariant; 412 stale version; 422 business validation; 429 rate limit; 503 dependency unavailable. No existence leak in another account.'],
      ['Idempotency','Unique account + principal + method/path + client key, canonical request hash and result in the same commit; a different body conflicts. Recheck authorization before replaying a private response. Business uniqueness persists after response-cache expiry.'],
      ['Concurrency','Deterministic account/property/tenant/fund/invoice lock order and bounded serialization retry. Financial checks are not UI-only; external SMS/storage calls stay outside transactions.'],
    ])
    d.p('Paths below omit /api/v1. A = /accounts/{accountId}. All A paths are account-scoped; tenant access additionally checks its own tenant/lease relationship. No route exposes a generic cross-account query. “By grant” always includes lifecycle, sensitivity and approval conditions.')
    api=[
      ['POST /auth/login; /auth/refresh; /auth/logout','Credentials/refresh cookie; current session','Identity/session rotation; no financial posting.'],
      ['GET /auth/me; GET /auth/sessions; POST /auth/sessions/{id}/revoke','Authenticated self','Authorized context list and session management.'],
      ['POST /auth/recovery/request; POST /auth/recovery/complete','Verified recovery flow; generic request response','R-10 launch scope: single-use expiring hashed recovery token, rate limits, secure configured delivery and session revocation; deferred optional rent email messaging is separate.'],
      ['GET /accounts; POST /auth/active-account','User with existing grants','List own memberships; switch only to authorized account and issue correct context.'],
      ['POST /accounts; POST /account-invitations/{token}/accept','Controlled provisioning per R-01','Proposed provisioning route; not open signup by assumption. Bind principal and actor securely.'],
      ['GET/PATCH A/profile; GET A/memberships','Landlord / own permitted profile','Profile/status and active membership list, scoped redaction.'],
      ['POST A/invitations; PATCH A/memberships/{id}; POST A/memberships/{id}/revoke','Landlord with account authority','Invite accountant/assistant, allowlisted grants/property scope, immediate revoke.'],
      ['GET/POST A/ownership-parties; GET/PATCH A/ownership-parties/{id}','Landlord or explicit grant','Owner/co-owner data inside account; no automatic login link.'],
      ['GET/POST A/properties; GET/PATCH A/properties/{id}; POST A/properties/{id}/archive','Property grant','Address/type/currency/timezone; block unsafe financial currency rewrite.'],
      ['GET/POST A/properties/{id}/ownership-arrangements; POST A/ownership-arrangements/{id}/activate','Ownership grant','Effective dates + shares[{partyId,percentage}]; one100 or joint100 and nonoverlap.'],
      ['GET/POST A/properties/{id}/units; GET/PATCH A/units/{id}','Unit grant','Defaults and details; occupied/vacant status not arbitrary input.'],
      ['POST A/units/{id}/reservations; POST A/reservations/{id}/cancel','Operational grant','Reviewed expiry/availability policy, audit.'],
      ['GET/POST A/tenants; GET/PATCH A/tenants/{id}','Tenant-record grant','Contacts/profile; restricted identity DTO separate.'],
      ['POST A/tenants/{id}/identity-verifications; /identity-exceptions','Verifier / authorized landlord exception','Status/date/verifier/document and reason; exception scope/expiry.'],
      ['GET/PATCH A/tenant/me/profile','Linked tenant','Permitted own contact/preferences fields only.'],
      ['GET/POST A/leases; GET/PATCH A/leases/{id}','Lease grant; own tenant read','Draft terms and lease context; material active changes via versions.'],
      ['POST A/leases/{id}/schedule-preview; /activate; /renewals; /amendments','Lease command grant','Identity/date/currency/occupancy checks and historical terms.'],
      ['POST A/leases/{id}/move-outs; GET/PATCH A/move-outs/{id}; POST A/move-outs/{id}/complete','Move-out grant','Actual vacating and final charge/credit/advance/deposit/approval gate.'],
      ['POST A/billing/runs; GET A/billing/runs/{id}','Billing grant','Canonical periods, async run results and safe retries.'],
      ['GET A/invoices; GET A/invoices/{id}; GET A/invoices/{id}/calculation','Invoice grant / own tenant','Lines/allocations/status dimensions and terms snapshot.'],
      ['POST A/invoices/{id}/adjustments; /void-requests; /waiver-requests','Correction request grant','Reason/evidence and R-02 authorization; never silent delete.'],
      ['GET/POST A/payments; GET A/payments/{id}; POST A/payments/{id}/allocations','Cash/allocate grant','Cash source, tagged funds and line allocations; override requires reason/grant.'],
      ['GET A/tenants/{id}/credit; POST A/payments/{id}/advance-reservations','Financial grant; own tenant read','Separate ordinary funds and designated future periods.'],
      ['POST A/payments/{id}/reversal-requests; POST A/credit/refund-requests','Controlled request grant','R-02 route; source/version/available funds, immutable inverse history.'],
      ['GET A/payments/{id}/receipt; POST A/payments/{id}/receipt/resend','Financial grant / own tenant receipt','Unique receipt; notification attempt logged, no new cash.'],
      ['GET A/leases/{id}/deposit; POST A/leases/{id}/deposit/receipts; /deduction-requests; /refund-requests; /transfer-requests','Deposit grant / own tenant read','Held balance lock, explicit authorization and paired renewal transfer.'],
      ['GET/POST A/expenses; GET/PATCH A/expenses/{id}; POST A/expenses/{id}/submit','Expense grant','Property/currency/category/date/vendor/evidence; R-04 review route.'],
      ['GET A/authorization-requests; POST A/authorization-requests/{id}/decisions','Assigned authority under accepted policy','Account/source/target-version/reason check; no staff self-approval.'],
      ['GET A/dashboard; GET A/tenant/me/dashboard','Own scoped persona','Date/currency/basis/asOf; no cached totals from another account.'],
      ['GET A/reports/{key}; POST A/reports/{key}/exports; GET A/exports/{id}','Report grant','Allowlisted report type, private job/result and current-scope recheck.'],
      ['GET/POST A/ownership-share-reports; GET A/ownership-share-reports/{id}; POST A/ownership-share-reports/{id}/issue','Financial report grant','Declared source measure and ownership versions; informational immutable issued output.'],
      ['POST A/files/upload-intents; POST A/files/{id}/complete; GET A/files/{id}/download','Parent/sensitivity grant','Quarantine and opaque keys; account-authorized private retrieval.'],
      ['GET A/notifications; POST A/notifications/{id}/retry; GET A/job-runs','Restricted operational grant','Own recipient and sanitized run/attempt details.'],
      ['GET A/audit-events; PATCH A/settings/{key}','Restricted landlord grant','Allowlisted versioned policy/settings; no raw secrets.'],
      ['POST /webhooks/sms/{adapter}','Verified provider signature/config binding','Determine account from verified message/config mapping, never arbitrary callback accountId.'],
      ['Future POST /webhooks/payments/{adapter}','Disabled until separate live rollout','Verify provider transaction plus account, amount/currency/reference and dedup before posting.'],
    ]
    d.table(['Method / route family','Permission/scope','Input / effect'],api)
    d.p('Withdrawn agency route families: /owners as external clients, /agreements, /owner-accounting/fee-runs, /owner-statements as agency remittances, /settlements and record-transfer. Ownership-party and ownership-share-report routes are distinct replacements with no payout behavior. Their machine-readable DTO/OpenAPI schemas will be implementation artifacts, not assumed to exist already.')
    d.code('''POST /api/v1/accounts/<authorized-account-UUID>/payments
Authorization: Bearer <scoped access token>
Idempotency-Key: <request key>
{
  "tenantId":"<same-account tenant UUID>",
  "leaseId":"<same-account lease UUID>",
  "amount":"800000", "currency":"UGX", "method":"cash",
  "receivedAt":"2026-11-10T09:00:00Z",
  "purpose":"ordinary", "allocationMode":"oldest_first"
}
// Server derives actor/account and returns one receipt, allocations and residual credit.
// Account IDs, balances, roles and statuses supplied by a client do not authorize writes.''')
    d.table(['UI surface','Required screen/state behavior'],[
      ['Login/account selection','Show authorized contexts only; explicit switch clears previous private state. No public signup assumed; invitation/error/expired-session states.'],
      ['Landlord workspace','Account label; assets, tenants, leases, invoices, cash, deposits, expenses, reports, notifications, staff/settings/audit by grant. No agency fee or remittance navigation.'],
      ['Property ownership editor','Sole option sets one party at 100%; joint editor validates positive distinct shares total100; date/version preview and rejected activation messages.'],
      ['Staff invitation/settings','Optional accountant/assistant, permission scope, membership state/revoke; not economic ownership editing.'],
      ['Cash/invoice workflow','Amount/date/currency, allocation/credit/advance preview, explicit confirm, same-key timeout retry, stale/permission errors and source history.'],
      ['Expenses and financial review','Visible authorization policy/status, evidence, reason and actor; unresolved R-02/R-04 actions unavailable rather than silently approved.'],
      ['Rental/share reports','Separate property totals and owner share, explicit source/date/currency; 100% sole result; no commission or transfer-confirmation action.'],
      ['Tenant portal','Own lease/invoices/payments/receipts/deposit/notices and contact edit; never another tenant’s or landlord’s financial workspace.'],
    ])
    d.p('Retain responsive desktop staff workflows and mobile tenant/landlord views. Design target remains WCAG 2.2 AA as a recommendation: semantic headings/tables, labels, visible keyboard focus, non-color status, error summary and live outcome announcements. Proposed review sizes are 360/390/768/1440 CSS pixels. Every form needs initial/loading/empty/field error/submitting/success/permission/stale/network/session-expired states. Local Phase 0 prototypes are fictional review aids and do not implement authorization.')
    d.h('6. Domain integrity and reporting specifications')
    d.p('Billing uses local DATE values, IANA property timezone and half-open [start,end) periods. Add calendar months to the original anchor rather than repeatedly clamped dates. Weekly adds seven days; due offset/longer-cycle due-month interpretations remain R-05. Eligible issue date is period start minus seven days; activate late and catch up immediately. Invoice and permanent late-fee uniqueness include account context. Store term/rule/input snapshots.')
    d.p('Payment posting transaction: authorize account/tenant/property/currency → claim idempotency → lock scoped credit/funds/invoice lines deterministically → insert receipt/funds → allocate oldest collectible invoices → retain tagged residual credit/advance → update projections → append audit/outbox/result → commit. Never perform provider send or scan inside the transaction. Available funds and invoice line balances cannot be overdrawn by concurrent allocation/refund. Reversals retain source links and append inverse entries; R-02 controls approval.')
    d.p('Deposits remain separate receipts/deductions/refunds/transfers. Renewal carryover is a paired balanced transfer between same-account deposit accounts, not a new rent receipt. Move-out must review unpaid rent, credit, designated advance, expected/held deposit, actual vacating, authorization and explicit residual debt outcome before vacancy.')
    d.p('Property report example: allocated rent 10,000,000 less authorized operating expenses 500,000 = 9,500,000 collection-less-expense amount. Sole owner100%=9,500,000. Joint60/40%=5,700,000 and3,800,000. There is no 1,000,000 agency fee. The example is a fixture and named cash/allocated view, not a universal tax/accrual-profit formula. Source rows use effective historical shares under reviewed R-06; deposits, unused credit/future advance and non-rent components are labelled separately. Issued snapshots are immutable, with linked correction/reissue rather than silent recomputation.')
    d.h('7. Jobs, provider boundaries, operations and recovery')
    d.p('Write durable outbox events with the source transaction. Dispatcher claims safely, queues with account-prefixed event/job IDs and marks delivery after acknowledgement; consumers deduplicate on account/consumer/event. Jobs are at least once. Scheduler scans eligibility per account/property timezone and catches up missed periods; bounded batches and rate limits prevent one large account from starving others. Recheck stale balances/contact/preferences before SMS. Unknown provider timeout is not proof of failure: reconcile using provider idempotency/status lookup, otherwise investigate before resend.')
    d.p('Provider configuration may be platform-managed or account-specific; this is an explicit deployment/configuration decision. Verified callback mapping binds provider configuration/message reference to account_id. Do not trust the callback’s account/user field to select customer records. Future payments remain a port/fake contract, disabled for live collection until separately approved.')
    d.p('Build pipeline: locked install → type/lint/security checks → pure/unit/API/constraint/contract tests → web/API/worker build → migration validation → immutable staging artifact → scoped smoke/load/recovery/UAT gates → concrete release authorization. Provision private services and secrets separately. Monitor latency/errors/queue/outbox/backup/DB locks with account-safe identifiers; no raw identity or tokens in telemetry. Restore database/object versions/key availability consistently in isolation, disable outbound sends, preserve/reconcile post-cutoff cash evidence, rebuild jobs with dedup and verify account isolation before reopening. Numeric SLAs/retention/capacity remain R-09 inputs.')
    d.h('8. Testing specification')
    d.p('Developers own pure domain/service tests, QA owns integration/browser/isolation evidence, the landlord/Product Owner validates observed business examples, Operations/DevOps own recovery evidence. Proposed tooling follows prior direction: Jest backend/domain, Vitest UI, Playwright browser, accessibility checks and load tool; exact versions are frozen in Phase 1. Use real PostgreSQL/Redis/private test storage for transactional constraints and cross-account evidence. Mocks cannot prove money/isolation safety.')
    d.table(['ID','Scenario / expected result','Status / classification'],[(x['id'],x['scenario']+' — '+x['expected_result'],x['execution_status']+'; '+x.get('classification','planned')) for x in test_rows])
    d.p('Layer requirements: pure date/money/share examples; database range/FK/trigger/concurrency tests; API permission/idempotency/error/DTO tests; selected-SMS adapter sandbox and unknown-outcome handling; browser/mobile/keyboard/screen-reader checks; load under real multi-account workload; restore and migration rehearsal. Include intentionally identical IDs/references where legal across different accounts to verify scoping. Application test evidence is not generated by checking document arithmetic.')
    d.p('Release blocks on financial corruption, account/tenant/file leakage, unauthorized corrections or an unmet required recovery gate. All active initial Must outcomes must pass; Should deferrals have explicit disposition. R-02/R-04 gates cannot be marked passed by a placeholder configuration. Live payment-provider acceptance is deferred even if fake contract tests pass.')
    d.h('9. Review inputs and references'); decisions(d)
    d.p('The prior architecture’s official framework, PostgreSQL range, queue and accessibility references remain reference material in the historical version. This revision changes the operating model rather than claiming updated library release facts. Recheck official compatibility/security guidance when freezing actual dependency versions. The revised Database, PRD/FRS and delivery plans define the matching account/ownership contract.')
    d.save()
