# Property Management System — Functional Requirements Specification

**Version:** 1.2  
**Document ID:** PMS-FRS-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Functional authority

This revision implements the confirmed CR-001 model in the PRD 1.2 working revision. PRD/FRS 1.1 are historical input; this FRS does not claim their draft approval status changed. Existing IDs retain their lineage; new account/report IDs are explicitly introduced by the revision. No agency agreement, management commission, agency-owner payable or remittance workflow is included.

## 2. Common interactions and scope

The backend validates authentication, active landlord account, current membership or tenant link, granular action permission, property/record relationship, field sensitivity, lifecycle and required authorization. A denied command makes no partial state changes. Query filters, direct IDs, aggregate counters, exports, uploaded parent links, callback lookups and jobs obey the same boundary. Identical human names or contacts in different accounts do not authorize cross-linking.

Forms identify required fields, validate type/length/relationships, preserve safe input and show field errors plus summary. Lists are bounded/paginated with scoped search and stable sort. Archive referenced master records; preserve contractual/financial history. Monetary inputs use decimal strings and explicit currencies; dates use local calendar dates with timezone-aware scheduling. Server-calculated balances and states cannot be overwritten by clients.

## 3. Authorization and approvals

The landlord is account principal; accountant and assistant permissions are explicit and independently revocable. Tenant permission is own-tenancy only. Ownership-party data is not a login account. A user authorized in multiple portfolios explicitly switches context; background work retains and revalidates the relevant context. Platform provisioning powers do not grant default document/finance browsing. Proposed detailed grants appear in TAD section 4 and require review.

Staff-prepared high-impact corrections require the landlord authority selected by account policy, with reason/evidence and immutable approval/decision trail. Final R-02 permits landlord own confirmation with reason/audit, and requires landlord approval for staff requests. Final R-04 authorizes landlord expenses on explicit confirmation and requires landlord approval for staff expenses; role/account/source validation remains mandatory. Invalid/stale/foreign-account approval targets are rejected.

## 4. Data and timing

Property currency controls lease/invoice/payment/deposit/expense context. Business dates are local DATE values; operations use timezone-aware timestamps. Scope is an independent landlord account plus authorized property/tenant relationships. Soft archival and linked adjustments preserve contractual and financial records. Extended optional screening/profile fields are deferred by R-10; required identity verification and usable contacts remain.

## 5. Workflow gate interpretation

The approved final policy baseline is not completed application acceptance. R-01–R-10 are resolved; actual operational values and observed implementation evidence are still required at their affected gates. Phase 0 is ready for the Phase 1 foundation handoff. No placeholder principal, approval or provider credential is manufactured.

## 6. Detailed domain behavior

### 6.1 Landlord accounts and memberships

**Behavior:** Provision a separate account and bind the correct landlord principal. Invited staff accept a membership scoped to that account. Every request verifies user status, active account and current membership; revocation takes effect on subsequent requests. Final R-01 uses administrator-created landlord accounts and landlord-invited staff.

**Validation and failure:** Reject arbitrary account IDs, expired/wrong-person invitations and inactive memberships. Account context is established by authenticated authorization, not a trusted URL/header alone.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| ACC-001 | The platform shall support multiple independent landlord accounts on one shared application. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-002 | Each landlord account shall isolate its properties, units, tenants, leases, financial records, files, notifications and reporting from unrelated accounts. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-003 | Each landlord account shall have a landlord principal and may have optional accountant or assistant memberships. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-004 | Staff membership shall be explicitly granted and revocable within a landlord account; it shall not grant access to other landlord accounts. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-005 | Backend operations, asynchronous work, exports and file retrieval shall enforce the active landlord-account boundary. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-006 | A user authorized in more than one landlord account shall select an active account context; each request and resulting data shall be scoped to that authorized context. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-007 | A property shall belong to one operational landlord-account context and shall support both sole ownership at 100% and joint ownership totaling 100%. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-008 | Property ownership percentages shall not be treated as staff permissions or automatic access to an unrelated landlord account. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-009 | The system shall preserve membership and ownership changes in the audit history, including revocation and effective dates. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-010 | A platform administrator shall provision each landlord account and its correct principal/context; landlords shall invite their own staff. Public landlord self-registration is excluded from launch under R-01. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |
| ACC-011 | The operating landlord shall be represented among each property's active ownership parties, holding 100% for sole ownership or a positive share for joint ownership; optional staff access shall not substitute for landlord ownership. | AT-01;AT-02;AT-33;AT-34;AT-35;AT-37 |

### 6.2 Authentication and users

**Behavior:** Sign-in establishes global identity and an authorized account/tenant context. Rotate refresh tokens, revoke session families on reuse, invalidate deactivated users and recheck grants on sensitive operations. Landlord/staff identities cannot self-link to another account.

**Validation and failure:** Wrong credentials have generic failure responses; sign-out/revocation denies continuation. Account switch reloads permitted context and clears previous private client state.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| AUTH-001 | The system shall allow authorized users to sign in securely. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-002 | The system shall support access tokens and refresh-token sessions. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-003 | The landlord shall be able to invite, manage and revoke optional accountant or assistant memberships within the landlord account. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-004 | The system shall enforce role-based permissions on backend operations. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-005 | Landlord users shall be linked to the landlord accounts they are authorized to operate; property ownership and staff membership shall be represented separately. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-006 | Tenant accounts shall be associated with the relevant tenant record. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-007 | Landlords, invited staff and tenants shall access only records permitted by their active landlord account, role and record-level relationships. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-008 | Sensitive account and permission changes shall be auditable. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-009 | The system shall provide secure password reset and account recovery at launch under final policy R-10. | AT-01;AT-02;AT-34;AT-35;AT-37 |
| AUTH-010 | The system should support optional multi-factor authentication if approved for the release. | AT-01;AT-02;AT-34;AT-35;AT-37 |

### 6.3 Sole and joint ownership

**Behavior:** Create ownership parties, draft an effective arrangement and activate it atomically against a property. Sole: one distinct party 100%. Joint: multiple distinct positive shares summing 100%. Preserve earlier arrangements and source snapshots.

**Validation and failure:** Reject 0%, negative, total 90%/110%, duplicate parties, foreign-account parties and overlapping committed intervals. A share itself grants no authentication permission.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| OWN-001 | The landlord and authorized staff shall maintain property ownership-party profiles for solely and jointly owned properties within the landlord account. | AT-03;AT-22;AT-31;AT-36 |
| OWN-002 | Ownership-party profiles shall contain relevant identity, contact and communication details, with sensitive information restricted. | AT-03;AT-22;AT-31;AT-36 |
| OWN-003 | An ownership party may be associated with multiple properties within the relevant landlord-account scope. | AT-03;AT-22;AT-31;AT-36 |
| OWN-008 | Property and financial visibility shall follow the landlord account and granted record permissions; ownership percentages alone shall not grant login or cross-account access. | AT-03;AT-22;AT-31;AT-36 |
| OWN-009 | Each active property ownership arrangement shall contain either one owner at 100% or multiple owners with positive effective-dated percentages totaling exactly 100%; historical arrangements shall be preserved. | AT-03;AT-22;AT-31;AT-36 |

### 6.4 Properties and units

**Behavior:** Create property currency/timezone/address and unit rent/deposit defaults within active account. Derive occupancy from commitments and actual closure. Property filters cannot search another landlord account.

**Validation and failure:** Require unique unit name per property, valid defaults and currency. Block direct vacancy override and currency reinterpretation of historical financial records.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| PROP-001 | The landlord or authorized staff shall be able to create, view, update and archive property records. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-002 | A property shall have a name, type and address details. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-003 | Property types shall include apartment building, single-family, commercial, compound and other, or an equivalent configurable set. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-004 | Property records shall support a default currency. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-005 | The landlord or authorized staff shall be able to create and manage units within a property. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-006 | A unit shall belong to one property. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-007 | Unit records shall support unit name/number, optional floor/wing, bedrooms and bathrooms. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-008 | Unit records shall support base rent and default security deposit amounts. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-009 | Units shall have occupancy states such as vacant, occupied and reserved. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-010 | A maintenance-related unit state may be supported as a future operational state, but no maintenance module is required initially. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-011 | The system shall prevent a unit from having overlapping active occupancy leases. | AT-03;AT-05;AT-18;AT-33;AT-36 |
| PROP-012 | The landlord or authorized staff shall be able to view properties and units by owner, location and occupancy status. | AT-03;AT-05;AT-18;AT-33;AT-36 |

### 6.5 Tenants and identity

**Behavior:** Maintain tenant contact/status and protected identity; record verifier/time/status and optional private copy. Identity verified or an authorized recorded exception gates activation. Tenant edits are contact/preferences only.

**Validation and failure:** Require usable contact and correct landlord/tenant binding. Duplicate checks and identity files never disclose other accounts or raw identifiers in ordinary lists/logs.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| TEN-001 | The landlord or authorized staff shall be able to create and maintain tenant profiles. | AT-02;AT-04;AT-25;AT-33 |
| TEN-002 | A tenant profile shall support full name and at least one usable contact method. | AT-02;AT-04;AT-25;AT-33 |
| TEN-003 | Tenant profiles shall support phone number and email address. | AT-02;AT-04;AT-25;AT-33 |
| TEN-004 | Tenant profiles shall capture a national ID or passport identifier, protected as sensitive personal information. | AT-02;AT-04;AT-25;AT-33 |
| TEN-013 | The system shall record tenant identity-verification status, verification date and the staff member who performed the verification. | AT-02;AT-04;AT-25;AT-33 |
| TEN-014 | The landlord or authorized staff shall be able to securely attach an identity-document copy where collected and permitted by policy. | AT-02;AT-04;AT-25;AT-33 |
| TEN-005 | Tenant profiles may include date of birth and profile photo. | AT-02;AT-04;AT-25;AT-33 |
| TEN-006 | Tenant profiles may include emergency contact and employment/occupation details. | AT-02;AT-04;AT-25;AT-33 |
| TEN-007 | Monthly income may be recorded where there is a legitimate business need and appropriate access controls. | AT-02;AT-04;AT-25;AT-33 |
| TEN-008 | Tenant status shall support prospect, active, notice given, past and blacklisted, or equivalent states. | AT-02;AT-04;AT-25;AT-33 |
| TEN-009 | The landlord or authorized staff shall be able to view a tenant's lease, invoice and payment history. | AT-02;AT-04;AT-25;AT-33 |
| TEN-010 | Tenants shall be able to access their own portal information. | AT-02;AT-04;AT-25;AT-33 |
| TEN-011 | The system shall preserve tenant history when a tenancy ends. | AT-02;AT-04;AT-25;AT-33 |
| TEN-012 | The system shall not expose a tenant's sensitive identity or financial details to other tenants or unrelated owners. | AT-02;AT-04;AT-25;AT-33 |

### 6.6 Leases and terms

**Behavior:** Draft one tenant/unit lease; review term/currency/date/schedule/identity and activate a scheduled/active commitment. Material changes are versioned; renewal creates a linked new lease.

**Validation and failure:** Reject overlap under concurrency, mismatched account/property/currency and invalid identity state without exception. Terms cannot silently rewrite old invoices.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| LEASE-001 | The landlord or authorized staff shall be able to create, view, update and manage lease records. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-002 | Each lease shall belong to exactly one tenant and one unit. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-003 | A tenant may have multiple leases over time. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-004 | A unit may have multiple leases over time, but must not have overlapping active occupancy arrangements. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-005 | A lease shall record start date and optional end date. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-006 | A lease shall record rent amount, billing cycle and rent due-day rules. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-007 | Billing cycles shall support weekly, monthly, quarterly, semi-annual and annual periods, subject to the billing rules in Section 7.2. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-008 | A lease shall support a grace period in days. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-009 | A lease shall support a one-time late fee configured as a fixed amount or percentage of unpaid rent after grace; recurring daily fees shall not be supported. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-010 | A lease shall record the agreed security deposit amount and deposit status through the deposit module. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-011 | A lease may record advance rent periods or advance months paid. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-012 | A lease shall support draft, active, expired and terminated states, or equivalent lifecycle states. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-013 | Lease documents shall be attachable and securely stored. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-014 | Renewals shall create a new lease record/version linked to the previous lease; the original lease terms shall not be overwritten. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-015 | Lease termination shall trigger a controlled move-out workflow. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-016 | The system shall preserve historical lease terms and status changes. | AT-04;AT-05;AT-06;AT-19 |
| LEASE-017 | The landlord or authorized staff should receive visibility of leases approaching expiry. | AT-04;AT-05;AT-06;AT-19 |

### 6.7 Billing and invoices

**Behavior:** Generate canonical anchored periods by five cycles with seven-day lead and catch-up. Snapshot terms/lines/due/grace/proration. A single late fee applies after grace on unpaid rent; statuses expose both partial payment and delinquency.

**Validation and failure:** Use local DATE and property timezone; clamp unavailable due day. Duplicate jobs/manual runs return one invoice. Missing proration/due configuration blocks affected generation; recurring daily fees are rejected.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| BILL-001 | The system shall generate rent invoices from active lease billing terms. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-002 | Invoice generation shall support scheduled background processing and authorized manual generation where needed. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-003 | Each invoice shall have a unique invoice number. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-004 | Each invoice shall identify its lease, tenant and unit. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-005 | Each invoice shall record its billing period, issue date, due date and grace-end date. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-006 | Each invoice shall record rent due, additional charges, late fees, total due, amount paid and balance due. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-007 | The system shall prevent duplicate invoices for the same lease and billing period. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-008 | The system shall calculate invoice due dates using the lease billing cycle and due-date rules. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-009 | Invoice status shall reflect whether it is upcoming, due today, paid in full, partially paid, within grace period, overdue, void or waived. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-010 | Authorized users shall be able to review invoices and their calculation details. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-011 | Authorized users shall be able to void or waive an invoice with a reason and audit record. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-012 | The system shall support additional charges, with itemized line items recommended for traceability. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-013 | The system shall calculate late fees according to the lease's configured rule and applicable policy. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-014 | The system shall not apply late fees before the configured grace period ends. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-015 | Invoice balances shall be updated from valid payment allocations and approved adjustments. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |
| BILL-016 | The system shall provide lists and filters for paid, unpaid, partially paid, due and overdue invoices. | AT-06;AT-07;AT-08;AT-09;AT-30;AT-33 |

### 6.8 Cash, allocations, credit and advance

**Behavior:** Record cash and tagged funds; allocate ordinary available funds oldest first, then carry unused value as credit. Advance reservations consume only their future period. Receipt, allocation, credit and refund history retain original sources.

**Validation and failure:** Reject wrong account/tenant/property/currency and allocations/refunds exceeding net available source or invoice collectible amount. Overrides need permission/reason; controlled corrections require R-02 authorization. Live provider route remains disabled.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| PAY-001 | The landlord or authorized staff shall be able to record payments manually. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-002 | Cash shall be supported for the initial release. The payment model shall be extensible to bank transfer, mobile money, card, cheque and other methods for later rollout. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-003 | A payment shall record tenant, lease, amount, date, method and recorder/source. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-004 | Payments shall support transaction references where available. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-005 | The system shall generate a unique receipt number for each accepted payment. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-006 | Payments shall be allocated to one or more invoices through allocation records. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-007 | The system shall support partial invoice payments. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-008 | The system shall support an overpayment/tenant credit balance rather than silently losing or misallocating excess funds. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-009 | The system shall prevent duplicate provider transactions from creating duplicate payment records. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-010 | Provider callbacks shall be verified before a payment is treated as received. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-011 | The system shall maintain a clear payment and allocation history. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-012 | Authorized users shall be able to issue or resend payment receipts. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-013 | Financial transactions shall not be permanently deleted as a normal correction method. Reversals or corrections shall preserve the original transaction and audit history. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-014 | The system should provide payment reconciliation tools for imported or provider-supplied transaction records. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |
| PAY-015 | The payment integration layer shall be provider-independent so that a payment provider can be selected or changed without rewriting core rent accounting logic. | AT-10;AT-11;AT-12;AT-13;AT-14;AT-15;AT-16;AT-32 |

### 6.9 Security deposits

**Behavior:** Expected deposit is contractual; receipts, deductions, refunds and renewal transfers are a separate ledger. Show expected outstanding and held funds separately; include them in closure review.

**Validation and failure:** Deductions/refunds cannot exceed held funds. Paired same-currency renewal transfer creates no new cash. Deposits are not rent income or general credit.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| DEP-001 | The system shall record the deposit amount expected under a lease. | AT-17;AT-18;AT-19 |
| DEP-002 | The system shall record deposit receipts, including amount, date, method, reference and receipt details. | AT-17;AT-18;AT-19 |
| DEP-003 | The system shall calculate the deposit amount received and outstanding. | AT-17;AT-18;AT-19 |
| DEP-004 | The system shall record authorized deductions from a deposit, with reasons and supporting details. | AT-17;AT-18;AT-19 |
| DEP-005 | The system shall record deposit refunds at move-out. | AT-17;AT-18;AT-19 |
| DEP-006 | Deposit transactions shall be distinguishable from rent payments and rent income. | AT-17;AT-18;AT-19 |
| DEP-007 | The system shall show the deposit balance and transaction history for the relevant lease. | AT-17;AT-18;AT-19 |
| DEP-008 | Deposit settlement shall be included in the move-out process. | AT-17;AT-18;AT-19 |

### 6.10 Move-out

**Behavior:** Record notice/actual vacating; review final rent, credit, advance, deposit, required approvals and remaining debt outcome. Close lease and update availability in one guarded action.

**Validation and failure:** Notice/expiry alone cannot vacate. Residual debt may remain explicitly recorded; closure does not silently waive it or refund/convert funds.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| MOVE-001 | The landlord or authorized staff shall be able to initiate a move-out process for a tenant and lease. | AT-18 |
| MOVE-002 | The system shall record the notice date and intended vacating/termination date where applicable. | AT-18 |
| MOVE-003 | The system shall show unpaid invoices, credits and other outstanding tenant balances. | AT-18 |
| MOVE-004 | The system shall support final rent and charge review. | AT-18 |
| MOVE-005 | The system shall support security deposit deductions and refund settlement. | AT-18 |
| MOVE-006 | The system shall record the final move-out outcome and relevant notes/documents. | AT-18 |
| MOVE-007 | The lease shall be terminated or closed through an authorized action. | AT-18 |
| MOVE-008 | The unit shall only be marked vacant after the move-out process reaches the appropriate completion state. | AT-18 |
| MOVE-009 | The system should support recording that a unit requires repairs or inspection before it is made available again. Full maintenance management remains deferred. | AT-18 |

### 6.11 Renewal and amendments

**Behavior:** Show chronological lease/terms history; create a linked successor and maintain occupancy continuity and deposit disposition.

**Validation and failure:** Old rent/dates/invoices remain unchanged. Resolve overlap and paired deposit movement; no new cash receipt for transferred deposit.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| REN-001 | The landlord or authorized staff shall be able to initiate a renewal for an expiring lease. | AT-19 |
| REN-002 | A renewal shall create a new lease record linked to the prior lease. | AT-19 |
| REN-003 | Historical rent, dates, deposit and other terms shall remain preserved on the previous lease. | AT-19 |
| REN-004 | The new lease shall hold the newly agreed terms and dates. | AT-19 |
| REN-005 | The system should show a tenant's lease history in chronological order. | AT-19 |

### 6.12 Property expenses

**Behavior:** Record property/date/category/amount/currency/vendor/evidence and review state. Landlord-account authorization replaces agency agreement limits. Approved report eligibility is distinct from mere capture.

**Validation and failure:** Require account/property match, positive amount, evidence where policy requires and R-04 authorization. Rejected/reversed/unreviewed expenses are explicitly labelled and excluded from authorized-summary measures.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| EXP-001 | The landlord or authorized staff shall record operating expenses against a property within their landlord account. | AT-20;AT-21;AT-23 |
| EXP-002 | Expenses shall include amount, date, category, description and recorder. | AT-20;AT-21;AT-23 |
| EXP-003 | The system shall support receipt or supporting-document attachments. | AT-20;AT-21;AT-23 |
| EXP-004 | Landlord-entered expenses shall be authorized on explicit save/confirmation; accountant or assistant expenses shall require landlord approval unless a later explicit delegated limit is configured, under final policy R-04. | AT-20;AT-21;AT-23 |
| EXP-005 | The system shall distinguish recorded expenses from authorized property expenses eligible for inclusion in landlord financial summaries; no agency agreement or owner-remittance deduction is required. | AT-20;AT-21;AT-23 |
| EXP-006 | Expenses included in financial summaries shall be traceable to their property, evidence, authorization and historical ownership share where applicable. | AT-20;AT-21;AT-23 |
| EXP-007 | The system should support expense categories and property-level expense summaries. | AT-20;AT-21;AT-23 |

### 6.13 Landlord reports and ownership share summaries

**Behavior:** Produce account/property monthly financial views with declared cash/allocated/date basis. Split eligible sources by their effective ownership arrangements and deterministic rounding; sole ownership gets 100%. Preserve issued source snapshots.

**Validation and failure:** Exclude unallocated funds, reserved future advance, deposits and non-rent charges from a rent-only allocated measure. No commission/payout is invented. Apply final R-06: rent uses the later receipt/allocation date and expenses their effective date; preserve historical source/share snapshots.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| SHR-001 | Financial summaries shall distinguish rent invoiced, rent received, rent allocated, unapplied credit, designated advance and security deposits. | AT-21;AT-22;AT-26;AT-31;AT-36 |
| SHR-002 | Ownership-share summaries shall use the applicable effective ownership arrangement and reconcile their rounded shares to the property source amount. | AT-21;AT-22;AT-26;AT-31;AT-36 |
| SHR-003 | A sole-owner summary shall attribute 100% of its applicable source amount to that owner; joint-owner summaries shall use the recorded percentages. | AT-21;AT-22;AT-26;AT-31;AT-36 |
| SHR-004 | An ownership-share summary shall be informational and shall not assert that a payout, external transfer, tax deduction or agency commission has occurred. | AT-21;AT-22;AT-26;AT-31;AT-36 |

### 6.14 Notifications

**Behavior:** Generate upcoming/due/grace/overdue/fee/receipt events with account-scoped recipients/templates/schedules and deduplication. Recheck balance before dispatch; record each send/timeout/callback attempt.

**Validation and failure:** Wrong-account contacts never receive messages. SMS unknown outcome is reconciled before resending. Provider credential/sender scope must be configured and tested; no global tenant lookup.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| NOT-001 | The system shall provide a notification service for automated and manually triggered messages. | AT-24;AT-32;AT-33;AT-38 |
| NOT-002 | SMS shall be the primary notification channel for the initial release. | AT-24;AT-32;AT-33;AT-38 |
| NOT-003 | Email may be supported as an additional channel. | AT-24;AT-32;AT-33;AT-38 |
| NOT-004 | WhatsApp messaging may be added after provider and business requirements are confirmed. | AT-24;AT-32;AT-33;AT-38 |
| NOT-005 | The system shall support upcoming rent reminders. | AT-24;AT-32;AT-33;AT-38 |
| NOT-006 | The system shall support due-date reminders. | AT-24;AT-32;AT-33;AT-38 |
| NOT-007 | The system shall support grace-period and overdue notices. | AT-24;AT-32;AT-33;AT-38 |
| NOT-008 | The system shall support late-fee notices. | AT-24;AT-32;AT-33;AT-38 |
| NOT-009 | The system shall support payment confirmation/receipt notifications. | AT-24;AT-32;AT-33;AT-38 |
| NOT-010 | The system should support lease-expiry reminders. | AT-24;AT-32;AT-33;AT-38 |
| NOT-011 | Each notification attempt shall be logged with type, recipient, channel, scheduled time, sent time, status and provider reference where available. | AT-24;AT-32;AT-33;AT-38 |
| NOT-012 | The system shall prevent duplicate reminders for the same defined event and schedule. | AT-24;AT-32;AT-33;AT-38 |
| NOT-013 | Failed notifications shall be visible to authorized staff and eligible for controlled retry. | AT-24;AT-32;AT-33;AT-38 |
| NOT-014 | The notification provider shall be replaceable without rewriting business workflows. | AT-24;AT-32;AT-33;AT-38 |
| NOT-015 | The system shall respect stored contact details and notification preferences where configured. | AT-24;AT-32;AT-33;AT-38 |

### 6.15 Dashboards and reports

**Behavior:** Landlord dashboards expose authorized assets, arrears, collection/expense measures and ownership shares; tenant dashboards expose own records. Reports state period/date basis and currency.

**Validation and failure:** Apply identical scope to lists/totals/exports/downloads. Check current membership again for async outputs. Protect formulas in CSV if export is included; no cross-currency aggregation.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| REP-001 | The landlord dashboard shall summarize authorized properties, units, occupancy and vacancies within the active landlord account. | AT-02;AT-26;AT-29;AT-33 |
| REP-002 | The system shall report rent invoiced, collected and outstanding for a selected period. | AT-02;AT-26;AT-29;AT-33 |
| REP-003 | The system shall report overdue invoices and balances. | AT-02;AT-26;AT-29;AT-33 |
| REP-004 | The system shall provide property-level collection and occupancy reports. | AT-02;AT-26;AT-29;AT-33 |
| REP-005 | The system shall provide tenant lists and tenant balance/history views. | AT-02;AT-26;AT-29;AT-33 |
| REP-006 | The system shall provide lease expiry and renewal visibility. | AT-02;AT-26;AT-29;AT-33 |
| REP-007 | The system shall provide landlord-account financial summaries and property ownership-share summaries using the applicable historical percentages. | AT-02;AT-26;AT-29;AT-33 |
| REP-008 | The system shall report rental collections, property expenses and ownership-share results; agency commissions and agency-to-owner settlements are excluded. | AT-02;AT-26;AT-29;AT-33 |
| REP-009 | Reports should support filters by date range, ownership party, property, unit and status within the authorized landlord account. | AT-02;AT-26;AT-29;AT-33 |
| REP-010 | Reports shall support authorized PDF and CSV exports at launch under final policy R-10, with the same account and record scope as the on-screen report. | AT-02;AT-26;AT-29;AT-33 |
| REP-011 | Reports and exports shall be restricted to the active landlord account and the user's authorized property and tenant relationships. | AT-02;AT-26;AT-29;AT-33 |

### 6.16 Audit

**Behavior:** Append sensitive account/membership/ownership/financial/configuration activity with actor, account, target, time, reason and safe summary.

**Validation and failure:** Runtime cannot erase/alter audit history. Redact identifiers, tokens and provider secrets; retain actual initiating actor for worker events.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| AUD-001 | The system shall record who performed important create, update, approve, reverse and delete/archive actions. | AT-16;AT-25;AT-32;AT-33 |
| AUD-002 | Financial records and their corrections shall be traceable. | AT-16;AT-25;AT-32;AT-33 |
| AUD-003 | Changes to ownership arrangements, lease terms, expenses, invoices, payments and controlled corrections shall be auditable within their landlord account. | AT-16;AT-25;AT-32;AT-33 |
| AUD-004 | Audit records shall include timestamp, actor, action, affected record and relevant change details where appropriate. | AT-16;AT-25;AT-32;AT-33 |
| AUD-005 | Ordinary users shall not be able to alter or erase audit history. | AT-16;AT-25;AT-32;AT-33 |

### 6.17 Private documents

**Behavior:** Authorize parent/account and sensitivity, create opaque upload key, quarantine/scan, attach clean file and issue short-lived private download only after a fresh check.

**Validation and failure:** Wrong type/size/scan or foreign-account parent is denied; file replacement preserves financial/identity evidence history. Public object access and cross-account signed URLs are prohibited.

| Requirement | Observable acceptance obligation | Verification linkage |
| --- | --- | --- |
| FILE-001 | The system shall support uploading and securely storing lease documents. | AT-02;AT-25;AT-33 |
| FILE-002 | The system shall support payment receipts and expense evidence where applicable. | AT-02;AT-25;AT-33 |
| FILE-003 | File access shall require active landlord-account authorization, parent-record permissions and additional sensitivity restrictions where applicable. | AT-02;AT-25;AT-33 |
| FILE-004 | The system shall use S3-compatible object storage or an equivalent storage abstraction. | AT-02;AT-25;AT-33 |
| FILE-005 | The system should support file metadata, upload timestamps and uploader identity. | AT-02;AT-25;AT-33 |

## 7. Critical workflows

| Journey | Sequence / outcome |
| --- | --- |
| Landlord account | Provision according to R-01 → bind landlord principal → optional staff invitations → explicit account context → own portfolio; unrelated account requests denied. |
| Sole property | Create property and ownership party → draft one share at 100% → activate nonconflicting interval → create units → use ordinary leasing/billing/reporting. |
| Joint property | Create property and distinct ownership parties in authorized account → enter positive shares totaling 100% → activate and preserve history → calculate information-only source share summaries. |
| Tenant → lease | Create scoped tenant/contact → verify ID or record authorized exception → choose eligible unit → terms/document/schedule review → activate → tenant sees own lease. |
| Invoice → cash | Canonical invoice once → due/grace and one-time fee → cash receipt → original tagged funds → oldest allocations/credit or designated advance → receipt/outbox/SMS. |
| Renew / move out | Linked renewal and explicit deposit carryover, or actual vacating with charge/credit/advance/deposit/approval/debt review → authorized closure → availability update. |
| Expense → report | Record expense/evidence → R-04 review → declared-period rental/expense report → historical source/share snapshot; no agency commission or payout action. |
| Account access revocation | Revoke membership → subsequent requests and async export downloads denied; another account’s session and records remain unaffected. |

## 8. States, errors and quality expectations

Account/membership: invited/active/revoked/deactivated; ownership: draft/active/retired with nonoverlapping effective dates; lease: draft/scheduled/active/expired/terminated with separate move-out state; invoices: issued/void/waived plus payment and delinquency dimensions; funds: ordinary/advance tags; expenses: draft/submitted/authorized/rejected/reversed; reports: draft/issued/corrected snapshot; notifications: queued/sending/sent/delivered/failed/unknown. No lifecycle state is an editable substitute for money balances or authorization.

Use generic login errors; out-of-scope/unknown IDs have indistinguishable responses; visible but forbidden actions are denied. Report validation/state/idempotency/concurrency errors without secrets. Failed provider delivery cannot undo a posted receipt. Retry jobs safely after process/queue outage. Monitor capacity per account and aggregate load; backup/restore must preserve account boundaries and suppress unintended outbound sends during recovery. Accessibility, localization, document security and financial integrity remain required.

## 9. Requirement changes and final policies

The change register accounts for all 175 legacy functional IDs plus new ACC/SHR IDs. Retired IDs remain historical and have no launch API, schema or UI dependency. Every active row links to a planned acceptance case and a delivery package. All implementation and test-execution statuses remain not started/not run.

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
