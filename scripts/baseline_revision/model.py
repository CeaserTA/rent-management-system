"""CR-001 revision data. New policies remain explicitly labelled for review."""
from pathlib import Path
import json
import re
from policies import POLICIES, LAUNCH_SCOPE, policy_text

ROOT=Path(__file__).resolve().parents[2]
DOCS=ROOT/'Documentation_v1.1'
READY=ROOT/'docs/implementation/phase-0'
OLD=ROOT/'Old_Versions'
OLD_PRD=OLD/'requirements/Property_Management_System_PRD_v1.1_APPROVED.md'
OLD_FRS=OLD/'requirements/Property_Management_System_FRS_v1.1.md'
OLD_TAD=OLD/'Documentation_v1.0/01_Technical_Architecture_Document_v1.0_APPROVED.md'
ARCHIVED_READINESS=OLD/'phase-0-agency-v1.0'
APPROVAL_PATH=ROOT/'docs/changes/baseline-approval.json'

def approval_record():
    return json.loads(APPROVAL_PATH.read_text(encoding='utf-8')) if APPROVAL_PATH.exists() else None

def historical_path(relative):
    """Resolve immutable manifests that retain a file's original location."""
    relative=str(relative).replace('\\','/')
    if relative=='Property_Management_System_PRD_v1.1_APPROVED.md': return OLD_PRD
    if relative=='Property_Management_System_FRS_v1.1.md': return OLD_FRS
    if relative.startswith('Documentation_v1.0/'): return OLD/relative
    prefix='docs/implementation/archive/phase-0-agency-v1.0/'
    if relative.startswith(prefix): return ARCHIVED_READINESS/relative[len(prefix):]
    return ROOT/relative
PRD_NAME='Property_Management_System_PRD_v1.2.md'
FRS_NAME='Property_Management_System_FRS_v1.2.md'
TAD_NAME='01_Technical_Architecture_Document_v1.1.md'
DBD_NAME='02_Database_Design_Document_v1.1.md'
PHS_NAME='03_Implementation_Phases_v1.1.md'
E2E_NAME='04_End_to_End_Implementation_Plan_v1.1.md'

GROUPS={
 'ACC':('Landlord accounts and memberships','6.1','4;5','4','1;2','LP-06;LP-08;LP-11;LP-13;LP-14','AT-01;AT-02;AT-33;AT-34;AT-35;AT-37'),
 'AUTH':('Authentication and users','6.2','4;5','4','1;2;4','LP-08;LP-13;LP-14;LP-19','AT-01;AT-02;AT-34;AT-35;AT-37'),
 'OWN':('Sole and joint ownership','6.3','3;6','5','2;3;9','LP-15;LP-17;LP-37;LP-38','AT-03;AT-22;AT-31;AT-36'),
 'PROP':('Properties and units','6.4','6','5;6','3;5','LP-16;LP-17;LP-22','AT-03;AT-05;AT-18;AT-33;AT-36'),
 'TEN':('Tenants and identity','6.5','4;6','6','4','LP-18;LP-19;LP-20','AT-02;AT-04;AT-25;AT-33'),
 'LEASE':('Leases and terms','6.6','6','6','5;6;7','LP-21;LP-22;LP-23;LP-25;LP-31','AT-04;AT-05;AT-06;AT-19'),
 'BILL':('Billing and invoices','6.7','6','7','6','LP-25;LP-26;LP-27','AT-06;AT-07;AT-08;AT-09;AT-30;AT-33'),
 'PAY':('Cash, allocations, credit and advance','6.8','6','8','7','LP-28;LP-29;LP-30;LP-33','AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32'),
 'DEP':('Security deposits','6.9','6','9','5;7','LP-24;LP-31;LP-32','AT-17;AT-18;AT-19'),
 'MOVE':('Move-out','6.10','6','6;9','5;7','LP-24;LP-32','AT-18'),
 'REN':('Renewal and amendments','6.11','6','6;9','5;7','LP-23;LP-31','AT-19'),
 'EXP':('Property expenses','6.12','6','10','9','LP-36;LP-37','AT-20;AT-21;AT-23'),
 'SHR':('Landlord reports and ownership share summaries','6.13','6','10','9','LP-37;LP-38;LP-39','AT-21;AT-22;AT-26;AT-31;AT-36'),
 'NOT':('Notifications','6.14','7','11','8','LP-34;LP-35','AT-24;AT-32;AT-33;AT-38'),
 'REP':('Dashboards and reports','6.15','5;6','10;12','3;6;9','LP-17;LP-27;LP-38;LP-39','AT-02;AT-26;AT-29;AT-33'),
 'AUD':('Audit','6.16','4;7','11','1;2;3;4;5;6;7;8;9','LP-09;LP-40','AT-16;AT-25;AT-32;AT-33'),
 'FILE':('Private documents','6.17','4;5','11','1;4;5;7;9','LP-10;LP-18;LP-23;LP-31;LP-36','AT-02;AT-25;AT-33'),
}

RETIRED={**{f'OWN-{i:03}':'Agency management agreement/fee terms are outside the corrected landlord model.' for i in range(4,8)},
         **{f'FEE-{i:03}':'Agency management commissions are removed; no replacement commission is introduced.' for i in range(1,8)},
         **{f'SET-{i:03}':'Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR.' for i in range(1,11)}}
REPLACEMENTS={
 'AUTH-003':'The landlord shall be able to invite, manage and revoke optional accountant or assistant memberships within the landlord account.',
 'AUTH-005':'Landlord users shall be linked to the landlord accounts they are authorized to operate; property ownership and staff membership shall be represented separately.',
 'AUTH-007':'Landlords, invited staff and tenants shall access only records permitted by their active landlord account, role and record-level relationships.',
 'AUTH-009':'The system shall provide secure password reset and account recovery at launch under final policy R-10.',
 'OWN-001':'The landlord and authorized staff shall maintain property ownership-party profiles for solely and jointly owned properties within the landlord account.',
 'OWN-002':'Ownership-party profiles shall contain relevant identity, contact and communication details, with sensitive information restricted.',
 'OWN-003':'An ownership party may be associated with multiple properties within the relevant landlord-account scope.',
 'OWN-008':'Property and financial visibility shall follow the landlord account and granted record permissions; ownership percentages alone shall not grant login or cross-account access.',
 'OWN-009':'Each active property ownership arrangement shall contain either one owner at 100% or multiple owners with positive effective-dated percentages totaling exactly 100%; historical arrangements shall be preserved.',
 'LEASE-009':'A lease shall support a one-time late fee configured as a fixed amount or percentage of unpaid rent after grace; recurring daily fees shall not be supported.',
 'EXP-001':'The landlord or authorized staff shall record operating expenses against a property within their landlord account.',
 'EXP-004':'Landlord-entered expenses shall be authorized on explicit save/confirmation; accountant or assistant expenses shall require landlord approval unless a later explicit delegated limit is configured, under final policy R-04.',
 'EXP-005':'The system shall distinguish recorded expenses from authorized property expenses eligible for inclusion in landlord financial summaries; no agency agreement or owner-remittance deduction is required.',
 'EXP-006':'Expenses included in financial summaries shall be traceable to their property, evidence, authorization and historical ownership share where applicable.',
 'REP-001':'The landlord dashboard shall summarize authorized properties, units, occupancy and vacancies within the active landlord account.',
 'REP-007':'The system shall provide landlord-account financial summaries and property ownership-share summaries using the applicable historical percentages.',
 'REP-008':'The system shall report rental collections, property expenses and ownership-share results; agency commissions and agency-to-owner settlements are excluded.',
 'REP-009':'Reports should support filters by date range, ownership party, property, unit and status within the authorized landlord account.',
 'REP-010':'Reports shall support authorized PDF and CSV exports at launch under final policy R-10, with the same account and record scope as the on-screen report.',
 'REP-011':'Reports and exports shall be restricted to the active landlord account and the user\'s authorized property and tenant relationships.',
 'AUD-003':'Changes to ownership arrangements, lease terms, expenses, invoices, payments and controlled corrections shall be auditable within their landlord account.',
 'FILE-003':'File access shall require active landlord-account authorization, parent-record permissions and additional sensitivity restrictions where applicable.',
}
NEW_REQUIREMENTS=[
 ('ACC-001','Must','The platform shall support multiple independent landlord accounts on one shared application.'),
 ('ACC-002','Must','Each landlord account shall isolate its properties, units, tenants, leases, financial records, files, notifications and reporting from unrelated accounts.'),
 ('ACC-003','Must','Each landlord account shall have a landlord principal and may have optional accountant or assistant memberships.'),
 ('ACC-004','Must','Staff membership shall be explicitly granted and revocable within a landlord account; it shall not grant access to other landlord accounts.'),
 ('ACC-005','Must','Backend operations, asynchronous work, exports and file retrieval shall enforce the active landlord-account boundary.'),
 ('ACC-006','Must','A user authorized in more than one landlord account shall select an active account context; each request and resulting data shall be scoped to that authorized context.'),
 ('ACC-007','Must','A property shall belong to one operational landlord-account context and shall support both sole ownership at 100% and joint ownership totaling 100%.'),
 ('ACC-008','Must','Property ownership percentages shall not be treated as staff permissions or automatic access to an unrelated landlord account.'),
 ('ACC-009','Must','The system shall preserve membership and ownership changes in the audit history, including revocation and effective dates.'),
 ('ACC-010','Must','A platform administrator shall provision each landlord account and its correct principal/context; landlords shall invite their own staff. Public landlord self-registration is excluded from launch under R-01.'),
 ('ACC-011','Must','The operating landlord shall be represented among each property\'s active ownership parties, holding 100% for sole ownership or a positive share for joint ownership; optional staff access shall not substitute for landlord ownership.'),
 ('SHR-001','Must','Financial summaries shall distinguish rent invoiced, rent received, rent allocated, unapplied credit, designated advance and security deposits.'),
 ('SHR-002','Must','Ownership-share summaries shall use the applicable effective ownership arrangement and reconcile their rounded shares to the property source amount.'),
 ('SHR-003','Must','A sole-owner summary shall attribute 100% of its applicable source amount to that owner; joint-owner summaries shall use the recorded percentages.'),
 ('SHR-004','Must','An ownership-share summary shall be informational and shall not assert that a payout, external transfer, tax deduction or agency commission has occurred.'),
]

def requirements():
    rows=[]
    for line_number,line in enumerate(OLD_PRD.read_text(encoding='utf-8').splitlines(),1):
        m=re.match(r'^\| ([A-Z]+-\d{3}) \| (Must|Should|Future) \| (.*?) \|$',line)
        if not m: continue
        id,priority,original=m.groups()
        revised=REPLACEMENTS.get(id,original)
        # Only actor/context substitutions for retained functional behavior.
        revised=revised.replace('Staff shall','The landlord or authorized staff shall').replace('Authorized staff shall','The landlord or authorized staff shall')
        revised=revised.replace('Staff should','The landlord or authorized staff should')
        rows.append({'requirement_id':id,'source_priority':priority,'old_statement':original,
                     'statement':revised,'source_file':OLD_PRD.relative_to(ROOT).as_posix(),'source_line':line_number,
                     'change':'retired' if id in RETIRED else ('revised' if revised!=original else 'retained'),
                     'change_reason':RETIRED.get(id,'CR-001 account/role/ownership alignment.' if revised!=original else 'Original rental requirement remains applicable.'),
                     'authority':'legacy PRD; CR-001 where revised'})
    for id,priority,text in NEW_REQUIREMENTS:
        rows.append({'requirement_id':id,'source_priority':priority,'old_statement':'','statement':text,
                     'source_file':'docs/changes/CR-001-landlord-operating-model.md','source_line':'',
                     'change':'new','change_reason':'Explicit shared-account/optional-staff/sole-and-joint ownership choices, or necessary boundary/reporting elaboration.',
                     'authority':'CR-001-derived requirement in the user-approved finalized baseline; not an original client requirement'})
    return rows

# All ten choices were explicitly accepted by the user; runtime values are separate.
DECISIONS=POLICIES

# Phase numbering retained, package IDs deliberately new to avoid repurposing agency work IDs.
PACKAGES=[
 (0,'LP-01','Record CR-001 and preserve historical baseline','PO / TL','', 'User choices, version manifest and requirement change register.'),
 (0,'LP-02','Revise PRD and FRS','PO / TL','LP-01','Sole/joint ownership, accounts, roles and retained rental rules; R-01–R-10 visible.'),
 (0,'LP-03','Revise architecture and database design','TL','LP-02','API/UI/tests and account-safe schema with agency modules removed.'),
 (0,'LP-04','Revise delivery plans and requirement backlog','TL / QA','LP-02;LP-03','All active requirements mapped to packages and tests; old IDs explicitly retired.'),
 (0,'LP-05','Refresh fixtures, prototypes and readiness validation','FE / QA','LP-04','Sole and joint examples; independent-account previews; no agency fee/remittance; review report.'),
 (1,'LP-06','Monorepo, compatible dependencies and CI','TL / DO','LP-03','Exact runtime/lockfile/image manifest and reproducible checks/build.'),
 (1,'LP-07','Database, queue, storage and environment baseline','BE / DO','LP-06','Real PostgreSQL/Redis/S3 dev services, grants and migrations; staging target recorded.'),
 (1,'LP-08','Authentication and account-scoped session context','BE / QA','LP-07','JWT/refresh rotation; active account membership checked on every protected operation.'),
 (1,'LP-09','Audit, idempotency and transactional outbox','BE / QA','LP-08','Keys and consumers scoped per account; crash/retry with one financial effect.'),
 (1,'LP-10','Private file/quarantine interfaces and tests','BE / DO','LP-08','Parent record and account checks, scan state, signed downloads, isolated test buckets.'),
 (1,'LP-11','Landlord/tenant shells and safe account switching','FE / BE','LP-08','Clear account context; no stale cross-account cache or role UI leakage.'),
 (1,'LP-12','Foundation verification, backup and staging evidence','TL / QA / DO','LP-09;LP-10;LP-11','Build/migration/auth/file/outbox/account isolation and actual staging evidence or honest blocked gate.'),
 (2,'LP-13','Landlord account provisioning and principal profile','BE / FE','LP-12','Accepted R-01 route, one authorized principal and isolated account context.'),
 (2,'LP-14','Optional staff invitations, permissions and revocation','BE / FE / QA','LP-13','Accountant/assistant roles, correct invitations, revoked access denied next request.'),
 (2,'LP-15','Ownership party records and authority settings','BE / FE','LP-13','Owner/co-owner profiles; staff permissions and R-02/R-04 decision records; no management agreements.'),
 (3,'LP-16','Account-scoped properties and units','BE / FE','LP-15','Currency/timezone/defaults, unique unit names per property, filters and private data.'),
 (3,'LP-17','Sole/joint ownership activation and occupancy views','BE / FE / QA','LP-16','One 100% or positive joint shares totaling 100%; historical intervals and account-safe reporting.'),
 (4,'LP-18','Tenant records and protected identity evidence','BE / FE','LP-10;LP-16','Usable contacts, encrypted identity, restricted optional copies and verification history.'),
 (4,'LP-19','Identity exceptions and tenant invitations','BE / QA','LP-14;LP-18','Landlord-authorized exception and account/tenant-linked portal access.'),
 (4,'LP-20','Tenant self-profile and responsive portal','FE / BE','LP-19','Own contact allowlist; landlord account scope; no financial edits.'),
 (5,'LP-21','Lease draft/terms and schedule preview','BE / FE','LP-17;LP-19','One tenant/unit/account/currency, date rules, explicit proration setting.'),
 (5,'LP-22','Activation, occupancy and overlap constraints','BE / QA','LP-21','Identity gate, actual occupancy checks and concurrent range exclusion.'),
 (5,'LP-23','Private documents, amendments and linked renewals','BE / FE','LP-22','Old terms immutable; authorized attachments; no overlap at continuation.'),
 (5,'LP-24','Move-out framework and expected deposit account','BE / FE','LP-22','Notice/checklist, expected deposit; final closure deferred until LP-31/32.'),
 (6,'LP-25','Five-cycle billing calculator','BE / QA','LP-21','Anchor/calendar/leap/short-month/proration examples and seven-day lead.'),
 (6,'LP-26','Invoice posting, line charges and one-time fees','BE / QA','LP-25;LP-09','Canonical uniqueness, calculation snapshot, grace gate and permanent fee marker.'),
 (6,'LP-27','Invoice UI, corrections and scheduled runs','BE / FE','LP-26','Account-safe filters, tenant views, controlled adjustments and idempotent catch-up.'),
 (7,'LP-28','Cash receipts, funds and allocations','BE / QA','LP-27','Oldest-first partial/multi-invoice line allocations; no cross-account funds.'),
 (7,'LP-29','Cash wizard, receipt and credit automation','FE / BE','LP-28','Retry key, authorized override, credit carryforward and no extra cash.'),
 (7,'LP-30','Designated future advance rent','BE / FE','LP-28','Reservations and consumption stay separate from ordinary credit/deposit.'),
 (7,'LP-31','Refund/reversal/write-off and deposit ledger','BE / QA','LP-24;LP-28;LP-30','Accepted R-02 policy; inverse history; held deposit bounds; paired renewal transfer.'),
 (7,'LP-32','Move-out financial closure and vacancy gate','BE / FE','LP-29;LP-30;LP-31','Final charges/credit/advance/deposit reviewed, residual debt recorded, actual closure.'),
 (7,'LP-33','Disabled future payment adapter contract','BE / QA','LP-28','Fake callback verification/uniqueness; live provider explicitly deferred.'),
 (8,'LP-34','SMS account credentials/sender and adapter','BE / DO / PO','LP-27;LP-29','Chosen provider, test allowlist and callback verification; sender/credential scope resolved.'),
 (8,'LP-35','Reminder schedules, delivery attempts and retries','BE / FE / QA','LP-34;LP-09','Account-scoped events, balance recheck, unknown outcome handling and controlled retry.'),
 (9,'LP-36','Property expense evidence and landlord authorization','BE / FE','LP-15;LP-17;LP-31','Accepted R-04 route; expense categories and source evidence; no management-agreement prerequisite.'),
 (9,'LP-37','Rental source summaries and historical ownership shares','BE / QA','LP-28;LP-36','Separate invoiced/received/allocated/deposit/advance values; no commission or remittance.'),
 (9,'LP-38','Monthly landlord and sole/joint share reports','BE / FE','LP-37','100% sole allocation, reconciled joint rounding and preserved source/share snapshots.'),
 (9,'LP-39','Complete dashboards, scoped exports and history','FE / BE','LP-20;LP-27;LP-32;LP-35;LP-38','Account- and property-scoped totals; consistent dates/currency and authorized downloads.'),
 (10,'LP-40','Integrated regression, isolation and accessibility','QA / TL','LP-39','All launch Must tests and cross-account staff/tenant/file/export/job checks; browser evidence.'),
 (10,'LP-41','Multi-account load, capacity and recovery validation','QA / DO','LP-40','Measured workload/RPO/RTO, no noisy-account starvation and safe restored scope.'),
 (10,'LP-42','Conditional data import and opening control totals','BE / FIN','LP-38','Actual source mapping per account or signed fresh state; no invented balances.'),
 (10,'LP-43','UAT, operational training and release decision','PO / OPS / QA','LP-40;LP-41;LP-42','Observed UAT, configuration/decision completion and concrete go/no-go record.'),
 (10,'LP-44','Controlled deployment, rollback and hypercare handoff','DO / TL / OPS','LP-43','Actual artifact and migration IDs, reconciliation, alerts, tested restore and support ownership.'),
]
