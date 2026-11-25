# Property Management System — Product Requirements Document

**Version:** 1.2  
**Document ID:** PMS-PRD-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Product purpose and confirmed operating model

One shared web application serves multiple independent landlord accounts. Each landlord manages their own rental portfolio and may invite an accountant or assistant with account-scoped permissions. A property may be solely owned (one owner at 100%) or jointly owned (positive ownership percentages totaling 100%). Ownership arrangements are effective-dated and historical shares are preserved.

A landlord account is an operational portfolio and authorization boundary, not a property-management agency or a claim that the principal owns 100% of every property. An ownership party is a person/entity with an economic share of a property; a platform user is a login identity. These concepts must remain separate. User identity can have explicitly granted access in more than one account, but no account membership or ownership percentage grants unrelated portfolio access.

## 2. Objectives and boundaries

Centralize properties, units, tenants and leases; automate correct billing and SMS reminders; record cash receipts and allocations; preserve ordinary credit, designated advance and deposit separation; manage expenses; provide account-scoped rental and ownership-share visibility; protect identity documents and preserve a complete audit trail. Initial context remains Uganda, with configurable currency, timezone and regional formats.

| Included | Excluded / not inferred |
| --- | --- |
| Independent landlord accounts and optional staff | Agency services to unrelated owner clients; management agreements and management commissions. |
| Landlord workspace and tenant portal | Separate external owner-client portal; agency-to-owner settlements/remittances. |
| Sole and joint ownership records and share summaries | Cross-account synchronized co-owned assets or joint-owner payout workflow without an explicit decision. |
| Cash receipts, billing, deposits, expenses and SMS | Live online collection, automated payouts, maintenance workflows, FX, native apps, full general ledger and tax accounting. |
| Account provisioning needed for independent landlords | Public self-service signup, subscription billing and provider charges are not implied by shared deployment. |

## 3. Actors, access and interfaces

| Actor | Responsibility / access boundary |
| --- | --- |
| Landlord principal | Operates own account; manages properties, tenants and authorized staff. Sole/joint property ownership is recorded separately from this administrative authority. |
| Optional accountant | Financial work explicitly granted by the landlord; no account administration or unrelated-account access by default. |
| Optional assistant | Operational work explicitly granted by the landlord; no unrestricted financial corrections or identity-file access by default. |
| Tenant | Own tenancy, invoices, receipts, deposit history and permitted contact/preferences; no landlord/staff or other-tenant records. |
| Ownership party / co-owner | Economic ownership record. A login, membership or property access grant is explicit and distinct; R-03 requires explicit invitation/property permissions and excludes automatic cross-account sharing or payouts. |
| Platform provisioning operator (design role) | Creates account/invitation bindings if controlled provisioning is selected. It is not an agency role and does not automatically receive unrestricted customer financial/identity access. |

Landlord and invited staff use one account workspace with permission-based navigation. Tenants use their own tenancy portal. The active landlord account is visible on authenticated workspace screens. Changing account context must not leave another account’s records in a table, export, document link, cached response or background job.

## 4. Governing financial and lifecycle rules

Retained rules: one tenant and one unit per lease; no occupancy overlap; versioned lease renewal; weekly/monthly/quarterly/semi-annual/annual billing; invoice issue normally seven calendar days before period start; due days 29–31 clamp to month end; grace expiry precedes a single fixed/percentage fee on unpaid rent; oldest-outstanding-first allocations with authorized, reasoned override; excess ordinary funds become credit; advance stays assigned to future periods; deposits remain separate; financial corrections preserve original records.

Property and lease currencies match. Every monetary record has an explicit currency and decimal-safe values. Never combine unlike currencies or automatically move funds between independent accounts. Unit vacancy follows actual move-out review/closure, not notice or contractual expiry alone. All record relationships, documents, reports and notifications inherit the landlord-account boundary.

Ownership activation: one owner at exactly 100%, or two or more distinct ownership parties each greater than 0%, with total exactly 100%. The operating landlord must be represented with a positive ownership share; administrative staff membership does not make an unrelated client property part of the landlord’s own portfolio. Reject zero/negative shares, incomplete/over-allocated totals, duplicate parties, missing landlord ownership and overlapping effective arrangements. Historical source calculations retain the share version used. A sole owner uses the same workflow and database structure as joint owners; no duplicate special accounting model is required.

Rental reporting shows different measures separately: invoices raised; physical rent receipts; rent allocated to invoice components; ordinary unused credit; designated future advance; held deposits; recorded/authorized operating expenses. A collection-less-expense summary is not asserted to be taxable or accrual profit. No management commission is deducted. Informational owner-share summaries do not create transfers, payables to agency clients or payout instructions.

Optional staff must not approve their own controlled refund/reversal/write-off requests. Under final R-02, the landlord may initiate and confirm their own refund/reversal/write-off with explicit confirmation, reason and audit; staff requests need landlord approval and staff cannot self-approve. Under final R-04, landlord-entered expenses are authorized on explicit save/confirmation; staff expenses await landlord approval unless later delegated limits are configured. No extra employee is required for a solo landlord.

## 5. Requirement identity and change control

Legacy identifiers are retained where their capability remains applicable. Revised rows explicitly change the landlord/account context. Retired agency IDs are not reassigned to new features. ACC-* and SHR-* are new revision identifiers derived from CR-001 and the necessary account/reporting behavior, not identifiers from the client Word document. See [requirement-change-register.csv](../docs/implementation/phase-0/requirement-change-register.csv) for every old/new statement and disposition.

## 6. Functional requirements

### 6.1 Landlord accounts and memberships

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| ACC-001 | Must | The platform shall support multiple independent landlord accounts on one shared application. | new |
| ACC-002 | Must | Each landlord account shall isolate its properties, units, tenants, leases, financial records, files, notifications and reporting from unrelated accounts. | new |
| ACC-003 | Must | Each landlord account shall have a landlord principal and may have optional accountant or assistant memberships. | new |
| ACC-004 | Must | Staff membership shall be explicitly granted and revocable within a landlord account; it shall not grant access to other landlord accounts. | new |
| ACC-005 | Must | Backend operations, asynchronous work, exports and file retrieval shall enforce the active landlord-account boundary. | new |
| ACC-006 | Must | A user authorized in more than one landlord account shall select an active account context; each request and resulting data shall be scoped to that authorized context. | new |
| ACC-007 | Must | A property shall belong to one operational landlord-account context and shall support both sole ownership at 100% and joint ownership totaling 100%. | new |
| ACC-008 | Must | Property ownership percentages shall not be treated as staff permissions or automatic access to an unrelated landlord account. | new |
| ACC-009 | Must | The system shall preserve membership and ownership changes in the audit history, including revocation and effective dates. | new |
| ACC-010 | Must | A platform administrator shall provision each landlord account and its correct principal/context; landlords shall invite their own staff. Public landlord self-registration is excluded from launch under R-01. | new |
| ACC-011 | Must | The operating landlord shall be represented among each property's active ownership parties, holding 100% for sole ownership or a positive share for joint ownership; optional staff access shall not substitute for landlord ownership. | new |

### 6.2 Authentication and users

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| AUTH-001 | Must | The system shall allow authorized users to sign in securely. | retained |
| AUTH-002 | Must | The system shall support access tokens and refresh-token sessions. | retained |
| AUTH-003 | Must | The landlord shall be able to invite, manage and revoke optional accountant or assistant memberships within the landlord account. | revised |
| AUTH-004 | Must | The system shall enforce role-based permissions on backend operations. | retained |
| AUTH-005 | Must | Landlord users shall be linked to the landlord accounts they are authorized to operate; property ownership and staff membership shall be represented separately. | revised |
| AUTH-006 | Must | Tenant accounts shall be associated with the relevant tenant record. | retained |
| AUTH-007 | Must | Landlords, invited staff and tenants shall access only records permitted by their active landlord account, role and record-level relationships. | revised |
| AUTH-008 | Must | Sensitive account and permission changes shall be auditable. | retained |
| AUTH-009 | Should | The system shall provide secure password reset and account recovery at launch under final policy R-10. | revised |
| AUTH-010 | Should | The system should support optional multi-factor authentication if approved for the release. | retained |

### 6.3 Sole and joint ownership

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| OWN-001 | Must | The landlord and authorized staff shall maintain property ownership-party profiles for solely and jointly owned properties within the landlord account. | revised |
| OWN-002 | Must | Ownership-party profiles shall contain relevant identity, contact and communication details, with sensitive information restricted. | revised |
| OWN-003 | Must | An ownership party may be associated with multiple properties within the relevant landlord-account scope. | revised |
| OWN-008 | Must | Property and financial visibility shall follow the landlord account and granted record permissions; ownership percentages alone shall not grant login or cross-account access. | revised |
| OWN-009 | Must | Each active property ownership arrangement shall contain either one owner at 100% or multiple owners with positive effective-dated percentages totaling exactly 100%; historical arrangements shall be preserved. | revised |

### 6.4 Properties and units

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| PROP-001 | Must | The landlord or authorized staff shall be able to create, view, update and archive property records. | revised |
| PROP-002 | Must | A property shall have a name, type and address details. | retained |
| PROP-003 | Must | Property types shall include apartment building, single-family, commercial, compound and other, or an equivalent configurable set. | retained |
| PROP-004 | Must | Property records shall support a default currency. | retained |
| PROP-005 | Must | The landlord or authorized staff shall be able to create and manage units within a property. | revised |
| PROP-006 | Must | A unit shall belong to one property. | retained |
| PROP-007 | Must | Unit records shall support unit name/number, optional floor/wing, bedrooms and bathrooms. | retained |
| PROP-008 | Must | Unit records shall support base rent and default security deposit amounts. | retained |
| PROP-009 | Must | Units shall have occupancy states such as vacant, occupied and reserved. | retained |
| PROP-010 | Should | A maintenance-related unit state may be supported as a future operational state, but no maintenance module is required initially. | retained |
| PROP-011 | Must | The system shall prevent a unit from having overlapping active occupancy leases. | retained |
| PROP-012 | Must | The landlord or authorized staff shall be able to view properties and units by owner, location and occupancy status. | revised |

### 6.5 Tenants and identity

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| TEN-001 | Must | The landlord or authorized staff shall be able to create and maintain tenant profiles. | revised |
| TEN-002 | Must | A tenant profile shall support full name and at least one usable contact method. | retained |
| TEN-003 | Must | Tenant profiles shall support phone number and email address. | retained |
| TEN-004 | Must | Tenant profiles shall capture a national ID or passport identifier, protected as sensitive personal information. | retained |
| TEN-013 | Must | The system shall record tenant identity-verification status, verification date and the staff member who performed the verification. | retained |
| TEN-014 | Must | The landlord or authorized staff shall be able to securely attach an identity-document copy where collected and permitted by policy. | revised |
| TEN-005 | Should | Tenant profiles may include date of birth and profile photo. | retained |
| TEN-006 | Should | Tenant profiles may include emergency contact and employment/occupation details. | retained |
| TEN-007 | Should | Monthly income may be recorded where there is a legitimate business need and appropriate access controls. | retained |
| TEN-008 | Must | Tenant status shall support prospect, active, notice given, past and blacklisted, or equivalent states. | retained |
| TEN-009 | Must | The landlord or authorized staff shall be able to view a tenant's lease, invoice and payment history. | revised |
| TEN-010 | Must | Tenants shall be able to access their own portal information. | retained |
| TEN-011 | Must | The system shall preserve tenant history when a tenancy ends. | retained |
| TEN-012 | Must | The system shall not expose a tenant's sensitive identity or financial details to other tenants or unrelated owners. | retained |

### 6.6 Leases and terms

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| LEASE-001 | Must | The landlord or authorized staff shall be able to create, view, update and manage lease records. | revised |
| LEASE-002 | Must | Each lease shall belong to exactly one tenant and one unit. | retained |
| LEASE-003 | Must | A tenant may have multiple leases over time. | retained |
| LEASE-004 | Must | A unit may have multiple leases over time, but must not have overlapping active occupancy arrangements. | retained |
| LEASE-005 | Must | A lease shall record start date and optional end date. | retained |
| LEASE-006 | Must | A lease shall record rent amount, billing cycle and rent due-day rules. | retained |
| LEASE-007 | Must | Billing cycles shall support weekly, monthly, quarterly, semi-annual and annual periods, subject to the billing rules in Section 7.2. | retained |
| LEASE-008 | Must | A lease shall support a grace period in days. | retained |
| LEASE-009 | Must | A lease shall support a one-time late fee configured as a fixed amount or percentage of unpaid rent after grace; recurring daily fees shall not be supported. | revised |
| LEASE-010 | Must | A lease shall record the agreed security deposit amount and deposit status through the deposit module. | retained |
| LEASE-011 | Should | A lease may record advance rent periods or advance months paid. | retained |
| LEASE-012 | Must | A lease shall support draft, active, expired and terminated states, or equivalent lifecycle states. | retained |
| LEASE-013 | Must | Lease documents shall be attachable and securely stored. | retained |
| LEASE-014 | Must | Renewals shall create a new lease record/version linked to the previous lease; the original lease terms shall not be overwritten. | retained |
| LEASE-015 | Must | Lease termination shall trigger a controlled move-out workflow. | retained |
| LEASE-016 | Must | The system shall preserve historical lease terms and status changes. | retained |
| LEASE-017 | Should | The landlord or authorized staff should receive visibility of leases approaching expiry. | revised |

### 6.7 Billing and invoices

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| BILL-001 | Must | The system shall generate rent invoices from active lease billing terms. | retained |
| BILL-002 | Must | Invoice generation shall support scheduled background processing and authorized manual generation where needed. | retained |
| BILL-003 | Must | Each invoice shall have a unique invoice number. | retained |
| BILL-004 | Must | Each invoice shall identify its lease, tenant and unit. | retained |
| BILL-005 | Must | Each invoice shall record its billing period, issue date, due date and grace-end date. | retained |
| BILL-006 | Must | Each invoice shall record rent due, additional charges, late fees, total due, amount paid and balance due. | retained |
| BILL-007 | Must | The system shall prevent duplicate invoices for the same lease and billing period. | retained |
| BILL-008 | Must | The system shall calculate invoice due dates using the lease billing cycle and due-date rules. | retained |
| BILL-009 | Must | Invoice status shall reflect whether it is upcoming, due today, paid in full, partially paid, within grace period, overdue, void or waived. | retained |
| BILL-010 | Must | Authorized users shall be able to review invoices and their calculation details. | retained |
| BILL-011 | Must | Authorized users shall be able to void or waive an invoice with a reason and audit record. | retained |
| BILL-012 | Must | The system shall support additional charges, with itemized line items recommended for traceability. | retained |
| BILL-013 | Must | The system shall calculate late fees according to the lease's configured rule and applicable policy. | retained |
| BILL-014 | Must | The system shall not apply late fees before the configured grace period ends. | retained |
| BILL-015 | Must | Invoice balances shall be updated from valid payment allocations and approved adjustments. | retained |
| BILL-016 | Must | The system shall provide lists and filters for paid, unpaid, partially paid, due and overdue invoices. | retained |

### 6.8 Cash, allocations, credit and advance

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| PAY-001 | Must | The landlord or authorized staff shall be able to record payments manually. | revised |
| PAY-002 | Must | Cash shall be supported for the initial release. The payment model shall be extensible to bank transfer, mobile money, card, cheque and other methods for later rollout. | retained |
| PAY-003 | Must | A payment shall record tenant, lease, amount, date, method and recorder/source. | retained |
| PAY-004 | Must | Payments shall support transaction references where available. | retained |
| PAY-005 | Must | The system shall generate a unique receipt number for each accepted payment. | retained |
| PAY-006 | Must | Payments shall be allocated to one or more invoices through allocation records. | retained |
| PAY-007 | Must | The system shall support partial invoice payments. | retained |
| PAY-008 | Must | The system shall support an overpayment/tenant credit balance rather than silently losing or misallocating excess funds. | retained |
| PAY-009 | Must | The system shall prevent duplicate provider transactions from creating duplicate payment records. | retained |
| PAY-010 | Must | Provider callbacks shall be verified before a payment is treated as received. | retained |
| PAY-011 | Must | The system shall maintain a clear payment and allocation history. | retained |
| PAY-012 | Must | Authorized users shall be able to issue or resend payment receipts. | retained |
| PAY-013 | Must | Financial transactions shall not be permanently deleted as a normal correction method. Reversals or corrections shall preserve the original transaction and audit history. | retained |
| PAY-014 | Should | The system should provide payment reconciliation tools for imported or provider-supplied transaction records. | retained |
| PAY-015 | Must | The payment integration layer shall be provider-independent so that a payment provider can be selected or changed without rewriting core rent accounting logic. | retained |

### 6.9 Security deposits

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| DEP-001 | Must | The system shall record the deposit amount expected under a lease. | retained |
| DEP-002 | Must | The system shall record deposit receipts, including amount, date, method, reference and receipt details. | retained |
| DEP-003 | Must | The system shall calculate the deposit amount received and outstanding. | retained |
| DEP-004 | Must | The system shall record authorized deductions from a deposit, with reasons and supporting details. | retained |
| DEP-005 | Must | The system shall record deposit refunds at move-out. | retained |
| DEP-006 | Must | Deposit transactions shall be distinguishable from rent payments and rent income. | retained |
| DEP-007 | Must | The system shall show the deposit balance and transaction history for the relevant lease. | retained |
| DEP-008 | Must | Deposit settlement shall be included in the move-out process. | retained |

### 6.10 Move-out

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| MOVE-001 | Must | The landlord or authorized staff shall be able to initiate a move-out process for a tenant and lease. | revised |
| MOVE-002 | Must | The system shall record the notice date and intended vacating/termination date where applicable. | retained |
| MOVE-003 | Must | The system shall show unpaid invoices, credits and other outstanding tenant balances. | retained |
| MOVE-004 | Must | The system shall support final rent and charge review. | retained |
| MOVE-005 | Must | The system shall support security deposit deductions and refund settlement. | retained |
| MOVE-006 | Must | The system shall record the final move-out outcome and relevant notes/documents. | retained |
| MOVE-007 | Must | The lease shall be terminated or closed through an authorized action. | retained |
| MOVE-008 | Must | The unit shall only be marked vacant after the move-out process reaches the appropriate completion state. | retained |
| MOVE-009 | Should | The system should support recording that a unit requires repairs or inspection before it is made available again. Full maintenance management remains deferred. | retained |

### 6.11 Renewal and amendments

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| REN-001 | Must | The landlord or authorized staff shall be able to initiate a renewal for an expiring lease. | revised |
| REN-002 | Must | A renewal shall create a new lease record linked to the prior lease. | retained |
| REN-003 | Must | Historical rent, dates, deposit and other terms shall remain preserved on the previous lease. | retained |
| REN-004 | Must | The new lease shall hold the newly agreed terms and dates. | retained |
| REN-005 | Should | The system should show a tenant's lease history in chronological order. | retained |

### 6.12 Property expenses

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| EXP-001 | Must | The landlord or authorized staff shall record operating expenses against a property within their landlord account. | revised |
| EXP-002 | Must | Expenses shall include amount, date, category, description and recorder. | retained |
| EXP-003 | Must | The system shall support receipt or supporting-document attachments. | retained |
| EXP-004 | Must | Landlord-entered expenses shall be authorized on explicit save/confirmation; accountant or assistant expenses shall require landlord approval unless a later explicit delegated limit is configured, under final policy R-04. | revised |
| EXP-005 | Must | The system shall distinguish recorded expenses from authorized property expenses eligible for inclusion in landlord financial summaries; no agency agreement or owner-remittance deduction is required. | revised |
| EXP-006 | Must | Expenses included in financial summaries shall be traceable to their property, evidence, authorization and historical ownership share where applicable. | revised |
| EXP-007 | Should | The system should support expense categories and property-level expense summaries. | retained |

### 6.13 Landlord reports and ownership share summaries

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| SHR-001 | Must | Financial summaries shall distinguish rent invoiced, rent received, rent allocated, unapplied credit, designated advance and security deposits. | new |
| SHR-002 | Must | Ownership-share summaries shall use the applicable effective ownership arrangement and reconcile their rounded shares to the property source amount. | new |
| SHR-003 | Must | A sole-owner summary shall attribute 100% of its applicable source amount to that owner; joint-owner summaries shall use the recorded percentages. | new |
| SHR-004 | Must | An ownership-share summary shall be informational and shall not assert that a payout, external transfer, tax deduction or agency commission has occurred. | new |

### 6.14 Notifications

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| NOT-001 | Must | The system shall provide a notification service for automated and manually triggered messages. | retained |
| NOT-002 | Must | SMS shall be the primary notification channel for the initial release. | retained |
| NOT-003 | Should | Email may be supported as an additional channel. | retained |
| NOT-004 | Future | WhatsApp messaging may be added after provider and business requirements are confirmed. | retained |
| NOT-005 | Must | The system shall support upcoming rent reminders. | retained |
| NOT-006 | Must | The system shall support due-date reminders. | retained |
| NOT-007 | Must | The system shall support grace-period and overdue notices. | retained |
| NOT-008 | Must | The system shall support late-fee notices. | retained |
| NOT-009 | Must | The system shall support payment confirmation/receipt notifications. | retained |
| NOT-010 | Should | The system should support lease-expiry reminders. | retained |
| NOT-011 | Must | Each notification attempt shall be logged with type, recipient, channel, scheduled time, sent time, status and provider reference where available. | retained |
| NOT-012 | Must | The system shall prevent duplicate reminders for the same defined event and schedule. | retained |
| NOT-013 | Must | Failed notifications shall be visible to authorized staff and eligible for controlled retry. | retained |
| NOT-014 | Must | The notification provider shall be replaceable without rewriting business workflows. | retained |
| NOT-015 | Must | The system shall respect stored contact details and notification preferences where configured. | retained |

### 6.15 Dashboards and reports

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| REP-001 | Must | The landlord dashboard shall summarize authorized properties, units, occupancy and vacancies within the active landlord account. | revised |
| REP-002 | Must | The system shall report rent invoiced, collected and outstanding for a selected period. | retained |
| REP-003 | Must | The system shall report overdue invoices and balances. | retained |
| REP-004 | Must | The system shall provide property-level collection and occupancy reports. | retained |
| REP-005 | Must | The system shall provide tenant lists and tenant balance/history views. | retained |
| REP-006 | Must | The system shall provide lease expiry and renewal visibility. | retained |
| REP-007 | Must | The system shall provide landlord-account financial summaries and property ownership-share summaries using the applicable historical percentages. | revised |
| REP-008 | Must | The system shall report rental collections, property expenses and ownership-share results; agency commissions and agency-to-owner settlements are excluded. | revised |
| REP-009 | Should | Reports should support filters by date range, ownership party, property, unit and status within the authorized landlord account. | revised |
| REP-010 | Should | Reports shall support authorized PDF and CSV exports at launch under final policy R-10, with the same account and record scope as the on-screen report. | revised |
| REP-011 | Must | Reports and exports shall be restricted to the active landlord account and the user's authorized property and tenant relationships. | revised |

### 6.16 Audit

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| AUD-001 | Must | The system shall record who performed important create, update, approve, reverse and delete/archive actions. | retained |
| AUD-002 | Must | Financial records and their corrections shall be traceable. | retained |
| AUD-003 | Must | Changes to ownership arrangements, lease terms, expenses, invoices, payments and controlled corrections shall be auditable within their landlord account. | revised |
| AUD-004 | Must | Audit records shall include timestamp, actor, action, affected record and relevant change details where appropriate. | retained |
| AUD-005 | Must | Ordinary users shall not be able to alter or erase audit history. | retained |

### 6.17 Private documents

| ID | Source priority | Requirement | Revision origin |
| --- | --- | --- | --- |
| FILE-001 | Must | The system shall support uploading and securely storing lease documents. | retained |
| FILE-002 | Must | The system shall support payment receipts and expense evidence where applicable. | retained |
| FILE-003 | Must | File access shall require active landlord-account authorization, parent-record permissions and additional sensitivity restrictions where applicable. | revised |
| FILE-004 | Must | The system shall use S3-compatible object storage or an equivalent storage abstraction. | retained |
| FILE-005 | Should | The system should support file metadata, upload timestamps and uploader identity. | retained |

## 7. Non-functional requirements

The original security, money integrity, asynchronous processing, backup/restore, accessibility, localization and maintainability requirements remain. Add independent landlord-account isolation to all relevant layers. Numeric workload, capacity, latency, retention, RPO and RTO values still require deployment confirmation; no contractual target or measured result is invented.

| Planning ID / original section | Requirement |
| --- | --- |
| NFR-9.1-01 / 9.1 | Use secure password hashing and secure session/token handling. |
| NFR-9.1-02 / 9.1 | Enforce authorization on all protected backend endpoints. |
| NFR-9.1-03 / 9.1 | Protect identity documents and other sensitive personal information. |
| NFR-9.1-04 / 9.1 | Use HTTPS in production. |
| NFR-9.1-05 / 9.1 | Store secrets and provider credentials outside source control. |
| NFR-9.1-06 / 9.1 | Validate and sanitize incoming data. |
| NFR-9.1-07 / 9.1 | Apply rate limiting and protections against common web/API attacks. |
| NFR-9.1-08 / 9.1 | Keep audit records for sensitive and financial operations. |
| NFR-9.1-09 / 9.1 | Restrict access to uploaded documents. |
| NFR-9.1-10 / 9.1 | Define backup, retention and recovery procedures. |
| NFR-9.2-01 / 9.2 | Use decimal-safe monetary representations; do not use binary floating-point arithmetic for financial calculations. |
| NFR-9.2-02 / 9.2 | Store currency explicitly for monetary records. |
| NFR-9.2-03 / 9.2 | Prevent duplicate invoice generation and duplicate payment processing. |
| NFR-9.2-04 / 9.2 | Use database transactions for operations that affect payments, allocations and invoice balances. |
| NFR-9.2-05 / 9.2 | Ensure calculations are reproducible and auditable. |
| NFR-9.2-06 / 9.2 | Define rounding rules per currency. |
| NFR-9.2-07 / 9.2 | Do not treat a provider's unverified client-side success message as proof of payment. |
| NFR-9.3-01 / 9.3 | Landlord workspace screens should load efficiently under expected initial operating volumes. |
| NFR-9.3-02 / 9.3 | Large reports and exports should use background processing where appropriate. |
| NFR-9.3-03 / 9.3 | Invoice generation, notifications and other scheduled tasks should run asynchronously. |
| NFR-9.3-04 / 9.3 | Database indexes should support common searches and reporting filters. |
| NFR-9.3-05 / 9.3 | The system should be designed to scale as the number of landlord accounts, properties, units, tenants and transactions grows. |
| NFR-9.4-01 / 9.4 | Production deployment must include automated database backups. |
| NFR-9.4-02 / 9.4 | Backup restoration must be tested. |
| NFR-9.4-03 / 9.4 | Background jobs must be retryable and observable. |
| NFR-9.4-04 / 9.4 | Failed jobs and notification deliveries must be visible to authorized operators. |
| NFR-9.4-05 / 9.4 | The deployment must include application and infrastructure monitoring appropriate to the operating scale. |
| NFR-9.5-01 / 9.5 | The landlord workspace must support common desktop workflows and responsive layouts. |
| NFR-9.5-02 / 9.5 | Landlord and tenant portals must be usable on mobile browsers. |
| NFR-9.5-03 / 9.5 | Forms must provide clear validation and error messages. |
| NFR-9.5-04 / 9.5 | Financial values, dates and statuses must be presented consistently. |
| NFR-9.5-05 / 9.5 | Destructive or irreversible actions must require appropriate confirmation and authorization. |
| NFR-9.5-06 / 9.5 | Important workflows should minimize duplicate data entry. |
| NFR-9.6-01 / 9.6 | The initial operating context is Uganda. |
| NFR-9.6-02 / 9.6 | Currency must be configurable at property/financial-record level as appropriate; the product must not hard-code one currency. |
| NFR-9.6-03 / 9.6 | The system should support UGX and be able to support other ISO currency codes where required. |
| NFR-9.6-04 / 9.6 | Date, time and number formatting should be configurable. |
| NFR-9.6-05 / 9.6 | The default timezone for the initial deployment should be configurable and set to the operating location. |
| NFR-9.6-06 / 9.6 | Phone numbers should be stored in a normalized international format where possible. |
| NFR-9.7-01 / 9.7 | Frontend and backend responsibilities must remain clearly separated. |
| NFR-9.7-02 / 9.7 | The backend must expose documented REST APIs. |
| NFR-9.7-03 / 9.7 | API documentation should be generated and maintained using OpenAPI. |
| NFR-9.7-04 / 9.7 | Business rules and financial calculations must be implemented server-side. |
| NFR-9.7-05 / 9.7 | SMS and payment integrations must use provider-independent service boundaries. |
| NFR-9.7-06 / 9.7 | File storage must use an abstraction compatible with S3-compatible storage. |
| NFR-9.7-07 / 9.7 | Scheduled and asynchronous work must use a reliable background-job mechanism. |

Additional boundary requirement ACC-005 covers account scope in workers, exports, file retrieval, callback matching and recovery. Multi-account workloads and fair job scheduling must be evaluated alongside ordinary response time. Account deletion/export/retention procedures must not affect unrelated accounts or erase protected financial history.

## 8. Retired agency requirements

| ID | Reason / replacement context |
| --- | --- |
| OWN-004 | Agency management agreement/fee terms are outside the corrected landlord model. |
| OWN-005 | Agency management agreement/fee terms are outside the corrected landlord model. |
| OWN-006 | Agency management agreement/fee terms are outside the corrected landlord model. |
| OWN-007 | Agency management agreement/fee terms are outside the corrected landlord model. |
| FEE-001 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-002 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-003 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-004 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-005 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-006 | Agency management commissions are removed; no replacement commission is introduced. |
| FEE-007 | Agency management commissions are removed; no replacement commission is introduced. |
| SET-001 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-002 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-003 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-004 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-005 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-006 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-007 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-008 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-009 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |
| SET-010 | Agency-to-owner remittance/payable workflow is removed. Rental reporting and informational ownership shares are covered by REP/SHR. |

Retiring agency requirements does not remove lease agreements, property expenses, landlord financial reports or joint ownership shares. OQ-001 agency deployment, OQ-003 agency settlements, OQ-005/006 commissions, OQ-007 agency agreement deductions, OQ-016 manager-only staffing and OQ-017 remittances require CR-001 dispositions; unaffected rental rules remain. The original register is historical, not silently relabelled as newly approved.

## 9. Final policies and operational configuration

| ID | Topic | Status | Final accepted policy |
| --- | --- | --- | --- |
| R-01 | Account provisioning | FINAL — approved policy | A platform administrator creates independent landlord accounts initially. Each landlord invites their own accountant/assistant. Public landlord self-registration and subscription billing are excluded from launch. |
| R-02 | Landlord acting alone | FINAL — approved policy | The landlord may initiate and confirm their own refunds, reversals and debt write-offs with explicit confirmation, a reason and immutable audit. Accountant/assistant requests require landlord approval; staff cannot approve their own requests. Authority, account, target version and available funds are checked on execution. |
| R-03 | Joint ownership versus access | FINAL — approved policy | Co-owners are ownership-party records with effective percentages by default. Login access requires explicit invitation and property-scoped permissions; a percentage alone grants no access. No automatic cross-account sharing, shared-property synchronization or co-owner payouts are included. |
| R-04 | Expense authorization | FINAL — approved policy | Landlord-entered expenses are authorized when explicitly saved/confirmed. Accountant/assistant expenses require landlord approval. Delegated spending authority is inactive unless configured later with explicit limits; an absent limit is not unlimited authority. |
| R-05 | Billing detail | FINAL — approved policy | Weekly rent is due at period start (offset zero). Monthly/quarterly/semi-annual/annual cycles use the configured due day in the period-start month, clamped to month end. Default line allocation is rent, then other charges, then late fees. Actual-days proration is used only when explicitly selected in the lease; no silent universal proration default. |
| R-06 | Recognition and ownership changes | FINAL — approved policy | Attribute rent to the effective ownership arrangement on the later of cash receipt and invoice allocation date, interpreted in the property timezone. Authorized expenses use their effective expense date. Preserve source/share history and issued reports; corrections use linked new revisions rather than silent rewrites. |
| R-07 | Credit and renewal deposits | FINAL — approved policy | Ordinary credit stays within the same landlord account, tenant, property and currency. Designated advance remains bound to its future periods. Renewal deposit carryover uses a linked same-account/currency transfer with no new cash receipt; no automatic cross-property/account credit transfer. |
| R-08 | Rounding and currency | FINAL — approved policy | Follow configured currency precision, round each posted line half-up and allocate joint-share residuals deterministically using largest remainders and stable ownership-party ID tie-breaks. Shares must equal the posted source total; a sole owner receives exactly 100%. |
| R-09 | Performance, recovery and retention | FINAL — approved deferral | Actual hosting capacity, workload, response/recovery targets and retention durations are deployment inputs. Supply and validate them before their affected phase/release gates. No numeric SLA, credential, retention period or measured result is invented; these later inputs do not block completion of the Phase 0 policy baseline. |
| R-10 | Launch scope | FINAL — approved policy | Include secure password reset and PDF/CSV exports at launch. Defer optional MFA, extra tenant screening/profile fields, optional email messaging and lease-expiry SMS. Required rent SMS reminders/receipts, identity verification and lease-expiry visibility remain included. |

## 10. Acceptance and delivery

Acceptance requires all active Must capabilities and retained explicit policy overrides, including advance rent, plus account-isolation and sole/joint ownership evidence. Should items need recorded include/defer disposition; Future items remain excluded. The revised phase plan retains 0–10 with account/membership/ownership foundations in Phase 2 and rental/expense/share reporting in Phase 9. There is no automatic carryover of the old 32-week estimate. See the Architecture testing catalogue and E2E plan for observable results and evidence gates.

## Final policy adoption

R-01–R-10 were accepted by the user and finalized in Markdown on 21 November 2026. The original baseline approval date remains 20 November 2026. There are no unanswered product-policy choices in this set. Actual lease/portfolio values, hosting, credentials, service targets and retention periods remain operational inputs under final R-09, to be supplied and validated at their affected phase gates.

Launch scope is fixed: password reset and authorized PDF/CSV exports included; optional MFA, extended tenant screening/profile capture, optional email messaging and lease-expiry SMS deferred. Mandatory tenant identity verification, rent SMS reminders/receipts, private files and lease-expiry visibility remain included.

## Revision and review record

| Record | Status |
| --- | --- |
| Change authority | User explicitly confirmed multiple independent landlord accounts, optional accountant/assistant, jointly owned percentages and sole ownership. |
| This document revision | APPROVED by the user on 20 November 2026; no individual specialist signature asserted. |
| Final policy record | R-01–R-10 are accepted final policies; deployment values and application execution evidence remain separate. |
| Implementation | Phase 1 not started. Continue one phase at a time only after the baseline handoff. |
