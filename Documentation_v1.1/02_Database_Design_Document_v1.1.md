# Property Management System — Database Design

**Version:** 1.1  
**Document ID:** PMS-DBD-001  
**Status:** APPROVED  
**Date:** 20 November 2026  
**Approved by:** User, explicit instruction in this conversation  
**Approval date:** 20 November 2026  
**Change:** CR-001 — shared landlord platform, optional staff, sole and joint ownership.

## Document control

The user explicitly approved this revised document on 20 November 2026. The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates. Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately. No application implementation, passed acceptance test or specialist signature is asserted.

Current package: [PRD 1.2](Property_Management_System_PRD_v1.2.md), [FRS 1.2](Property_Management_System_FRS_v1.2.md), [Architecture 1.1](01_Technical_Architecture_Document_v1.1.md), [Database 1.1](02_Database_Design_Document_v1.1.md), [Phases 1.1](03_Implementation_Phases_v1.1.md), [End-to-End Plan 1.1](04_End_to_End_Implementation_Plan_v1.1.md). [CR-001](../docs/changes/CR-001-landlord-operating-model.md) records the explicit user choices. Prior PRD/FRS 1.1 and technical/planning 1.0 remain unchanged as historical sources.

Historical files are preserved in [Old_Versions](../Old_Versions/README.md). [The policy decision chart](../docs/changes/POLICY_DECISIONS.md) records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.

## 1. Scope and design basis

PostgreSQL is authoritative; Prisma handles ordinary models/access with reviewed SQL for range exclusions, aggregate triggers, grants and constraints not fully represented by ORM metadata. This document specifies the intended schema. It is not an executable migration or a claim that a database is deployed. Phase 1 validates tooling and adds foundations; later phases add their domain migrations.

Replace the single management-company boundary with independent landlord_accounts and account_id on business records. Global login identity is separate from account membership, tenant links and property ownership. No management_agreements, agreement_fee_rules, agency fee runs, agency-owner payables or settlement/remittance tables remain. Original documents and old readiness data are historical, not migrated production records.

## 2. Key, type and lifecycle conventions

| Convention | Definition |
| --- | --- |
| Keys | UUID id PK. Global users/currencies have no account_id. Each business table has account_id UUID NOT NULL FK→landlord_accounts; add UQ(account_id,id) on parents and composite foreign keys on dependent references. A UUID alone is not an authorization grant. |
| Common mutable columns | created_at/updated_at TIMESTAMPTZ, created_by user reference, version INTEGER >0; master data adds state/archived_at. Common immutable events use actor/process, occurred_at, source and reason instead of freely editable updated fields. |
| Money | NUMERIC(20,4) with currency CHAR(3) FK currencies; rates/percentages NUMERIC(9,6); API decimal strings. Currency minor-unit checks supplement numeric scale. No floating point or implicit FX. |
| Dates | Business DATE; UTC TIMESTAMPTZ for operations; property IANA timezone; effective intervals [from,to), null end unbounded. Display inclusive end explicitly when appropriate. |
| History | Posted money/allocations/decisions/audit/issued snapshots append-only. Inverse/adjustment links preserve source. Archive referenced master records; RESTRICT contractual/financial/evidence deletes. |
| Status/JSON | Controlled text CHECK/reference codes. JSONB only for validated calculation/policy/evidence metadata; not unvalidated FK substitutes or arbitrary role grants. Nullable fields below marked ?. |

## 3. Entity relationships

```mermaid
erDiagram
  USERS ||--o{ MEMBERSHIPS : authorized_in
  LANDLORD_ACCOUNTS ||--o{ MEMBERSHIPS : grants
  LANDLORD_ACCOUNTS ||--o{ PROPERTIES : contains
  PROPERTIES ||--o{ OWNERSHIP_ARRANGEMENTS : effective_history
  OWNERSHIP_ARRANGEMENTS ||--|{ OWNERSHIP_SHARES : totals_100
  OWNERSHIP_PARTIES ||--o{ OWNERSHIP_SHARES : holds
  PROPERTIES ||--o{ UNITS : contains
  TENANTS ||--o{ LEASES : rents
  UNITS ||--o{ LEASES : over_time
  LEASES ||--o{ RENT_INVOICES : bills
  PAYMENTS ||--|{ PAYMENT_FUNDS : tags
  PAYMENT_FUNDS ||--o{ PAYMENT_ALLOCATIONS : consumes
  INVOICE_LINES ||--o{ PAYMENT_ALLOCATIONS : settles
  LEASES ||--|| DEPOSIT_ACCOUNTS : separate_ledger
  OWNERSHIP_SHARE_REPORTS ||--|{ OWNERSHIP_SHARE_LINES : snapshots
```

Diagram shows logical cardinality; composite account-safe keys apply everywhere. One operational property belongs to one account context. Joint economic ownership is recorded within that property’s arrangements; it does not create duplicate cash or automatic cross-account property sharing. Tenant login identity can have explicitly bound tenancy contexts in different accounts without sharing one account’s tenant profile with another.

## 4. Account, identity and permission dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| users (global) | id UUID; normalized_login VARCHAR(254); password_hash TEXT; display_name VARCHAR(200); status VARCHAR(20); auth_version INTEGER | UQ normalized login; no customer identity document or account-specific balance in this global identity record. |
| platform_operator_grants (global) | user_id UUID FK users; permission_code VARCHAR(80); state VARCHAR(20); granted_at TIMESTAMPTZ; granted_by UUID | Final R-01: explicit platform account-provisioning grant; no automatic access to landlord business/identity records. Bootstrap and grant changes are auditable. |
| currencies (global) | code CHAR(3) PK; name VARCHAR(80); minor_units SMALLINT; enabled BOOLEAN | minor_units0–4; reviewed currency settings. UGX example uses0; not a universal fixed currency. |
| landlord_accounts | id UUID; principal_user_id UUID FK users; landlord_party_id UUID?; name VARCHAR(200); status VARCHAR(20); default_currency CHAR(3); timezone TEXT; locale VARCHAR(20) | Account root has no self account_id. One recorded principal and authorized landlord membership; landlord_party_id references the same account ownership party and must be set before operational property activation. Add scoped FK after party table exists. Account currency is a default, not FX. |
| memberships | user_id UUID FK users; role_code VARCHAR(30); state VARCHAR(20); grant_version INTEGER; invited_at/accepted_at/revoked_at TIMESTAMPTZ? | UQ(account_id,user_id) for staff membership; landlord/accountant/assistant role allowlist; principal membership valid before account activates. |
| membership_grants | membership_id UUID; permission_code VARCHAR(100); property_id UUID? | Composite FK same account; property null means authorized account scope for that permission; property grant must point inside account. No client-self-issued grants. |
| account_invitations | email_or_phone_ciphertext BYTEA; recipient_lookup BYTEA; role_code VARCHAR(30); token_hash BYTEA; expires_at/accepted_at TIMESTAMPTZ?; invited_by UUID; accepted_user_id UUID? | Single-use token, intended recipient and membership bound atomically. Duplicate invitation handling scoped per account; no account-existence enumeration. |
| tenant_links | user_id UUID FK users; tenant_id UUID; state VARCHAR(20); linked_by UUID; revoked_at TIMESTAMPTZ? | UQ(account_id,user_id,tenant_id); composite tenant FK; does not grant staff membership. Exact tenant contexts are explicit. |
| refresh_sessions (global identity) | user_id UUID; token_hash BYTEA; family_id UUID; expires_at/last_used_at TIMESTAMPTZ; revoked_at TIMESTAMPTZ?; replaced_by_id UUID? | No business data stored here. Refresh alone cannot select any account; current membership/tenant link required for scoped access token. Global session revocation differs from one-account membership revocation. |
| account_tokens | purpose VARCHAR(30); user_id UUID?; token_hash BYTEA; expires_at/consumed_at TIMESTAMPTZ? | Account-bound invitation/recovery metadata as appropriate; separate global identity recovery if included. No raw credentials. |
| account_policy_versions | policy_key VARCHAR(80); value JSONB; effective_from/effective_to TIMESTAMPTZ?; state VARCHAR(20); authorized_by UUID? | Schema validated; versioned finance/approval/settings; Seed the accepted R-02/R-04 rules; validate the actual role, account, request and source version on every controlled posting. Secret reference only, not credential payload. |

## 5. Properties and sole/joint ownership dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| properties | name VARCHAR(200); type VARCHAR(30); address_line1 VARCHAR(255); city VARCHAR(120); district VARCHAR(120)?; country_code CHAR(2); currency CHAR(3); timezone TEXT; state VARCHAR(20) | UQ(account_id,id,currency); currency cannot silently reinterpret existing leases/payments. |
| ownership_parties | party_type VARCHAR(20); legal_name VARCHAR(200); phone/email/address TEXT?; identity_ciphertext BYTEA?; encryption_key_version INTEGER?; state VARCHAR(20) | Account-scoped owner/co-owner identity; no automatic user_id or membership. Any explicitly linked access is separate and reviewed under R-03. |
| ownership_arrangements | property_id UUID; effective_from DATE; effective_to DATE?; state VARCHAR(20); activated_by UUID?; activated_at TIMESTAMPTZ? | Nonoverlapping active/retired committed ranges per account/property; state draft until shares valid. |
| ownership_shares | arrangement_id UUID; party_id UUID; percentage NUMERIC(9,6) | UQ(account_id,arrangement_id,party_id); 0<percentage≤100; active arrangement sum exactly100. Sole one row100; joint distinct positive rows total100. |
| units | property_id UUID; name VARCHAR(100); floor_wing VARCHAR(100)?; bedrooms INTEGER?; bathrooms NUMERIC(4,1)?; base_rent/default_deposit NUMERIC(20,4); currency CHAR(3); occupancy_state VARCHAR(20); availability_hold_reason TEXT? | UQ account/property/normalized name; composite property/currency match; no free client update of occupied/vacant projection. |
| unit_reservations | unit_id UUID; tenant_id UUID?; start_on/end_exclusive DATE; expires_at TIMESTAMPTZ; state VARCHAR(20); reason TEXT? | Scope and expiry policy; active blocking intervals use occupancy_blocks. |

Activation locks the property, validates same-account parties, dates, distinct positive shares, exact100 total and the operating landlord party’s positive participation, closes previous interval if applicable, activates arrangement and writes audit/outbox atomically. A mere staff or principal login grant does not establish economic ownership. Deferred aggregate checks and range exclusions guard concurrency. Preserve committed share history; later arrangements never rewrite old source snapshots. A property cannot become lease-eligible without valid ownership coverage under its configured operational policy.

## 6. Tenants, leases and move-out dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| tenants | Launch: full_name VARCHAR(200); normalized_phone VARCHAR(30)?; normalized_email VARCHAR(254)?; preferred_channel/language VARCHAR(20); state VARCHAR(20). Future-reserved optional extension: birth_date, photo, emergency/employment/income fields. | At least one nonblank usable contact. Extended screening/profile capture is deferred under final R-10; launch write DTOs reject those extra fields. Required protected identity verification remains. Same person can have distinct private profiles in different accounts. |
| tenant_identity_documents | tenant_id UUID; document_type VARCHAR(20); issuing_country CHAR(2); identifier_ciphertext BYTEA; blind_index BYTEA; key_version INTEGER; file_id UUID?; state VARCHAR(20) | UQ account/type/country/blind_index for configured exact duplicate prevention; no plaintext searchable national ID. |
| identity_verifications | tenant_id/identity_document_id UUID; result VARCHAR(20); verified_by UUID; verified_at TIMESTAMPTZ; notes_ciphertext BYTEA? | Append verifier/result history; current valid verification or authorized exception gates activation. |
| identity_exceptions | tenant_id UUID; lease_id UUID?; reason TEXT; authorized_by UUID; authorized_at TIMESTAMPTZ; expires_at/revoked_at TIMESTAMPTZ? | Landlord authority and scope; cannot be self-selected by tenant. |
| leases | tenant_id/unit_id/property_id UUID; currency CHAR(3); start_on DATE; end_exclusive DATE?; state VARCHAR(20); previous_lease_id UUID?; activated_by UUID?; activated_at/closed_at TIMESTAMPTZ? | Exactly one tenant/unit in same account/property/currency. Scheduled/active/history; no co-tenant junction. |
| lease_terms_versions | lease_id UUID; version_number INTEGER; effective_from/effective_to DATE?; original_anchor DATE; billing_cycle VARCHAR(20); rent/deposit NUMERIC(20,4); currency CHAR(3); due_day SMALLINT?; due_offset SMALLINT?; grace_days INTEGER; fee_enabled BOOLEAN; fee_type VARCHAR(20)?; fee_value NUMERIC(20,4); proration_rule VARCHAR(40); parameters JSONB | Unique lease/version and nonconflicting ranges; five cycles; one-time fixed/percentage fees only. Final R-05: weekly due_offset=0; longer-cycle due month=period-start month; explicit proration selection; rent-first line allocation. |
| lease_events | lease_id UUID; event_type VARCHAR(40); terms_version_id UUID?; actor UUID; occurred_at TIMESTAMPTZ; reason TEXT? | Append lifecycle/terms/renewal history with account and source. |
| occupancy_blocks | unit_id UUID; lease_id UUID?; reservation_id UUID?; start_on DATE; end_exclusive DATE?; block_state VARCHAR(20) | Exactly one lease/reservation source; noncancelled committed/historical ranges cannot overlap for account/unit. Actual physical occupancy still blocks false vacancy at expiry. |
| move_outs | lease_id UUID; notice_on/intended_vacating_on DATE; actual_vacating_on DATE?; state VARCHAR(30); final_review JSONB?; completed_by UUID?; completed_at TIMESTAMPTZ?; outcome TEXT? | One noncancelled process per lease; gated financial review and actual vacancy; remaining debt explicit. |
| move_out_checks | move_out_id UUID; check_code VARCHAR(60); state VARCHAR(20); reviewed_by UUID?; reviewed_at TIMESTAMPTZ?; evidence_file_id UUID?; notes TEXT? | Unique moveout/check. Charge/credit/advance/deposit/authorization/debt/availability checks retain reviewed source version. |

## 7. Billing and invoice dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| billing_periods | lease_id/terms_version_id UUID; period_start/end_exclusive DATE; scheduled_issue_on/due_on/grace_end_on DATE | Unique account/lease/canonical period. Terms and schedule immutable once used by invoice. |
| rent_invoices | billing_period_id/lease_id/tenant_id/unit_id/property_id UUID; currency CHAR(3); invoice_number VARCHAR(60); issue_on/due_on/grace_end_on DATE; document_state VARCHAR(20); calculation_snapshot JSONB; paid_in_full_at TIMESTAMPTZ? | Unique account/number and account/billing_period. Redundant scope references checked against lease context. |
| invoice_lines | invoice_id UUID; line_number INTEGER; component VARCHAR(30); description VARCHAR(255); amount NUMERIC(20,4); currency CHAR(3); source_type/id optional | Unique invoice/line; rent/additional_charge/late_fee; amount≥0; typed source validated. |
| invoice_adjustments | invoice_id/line_id? UUID; signed_amount NUMERIC(20,4); currency CHAR(3); type VARCHAR(30); reason TEXT; authorization_request_id UUID; posting_date DATE; reversal_of_id UUID? | Nonzero signed amount; reductions cannot produce invalid negative collectible balance; approved inverse/replacement, no silent line deletion. |
| late_fee_assessments | invoice_id/line_id/terms_version_id UUID; applied_on DATE; rule_type/value; unpaid_rent_base/fee_amount NUMERIC(20,4); job_run_id UUID? | Permanent UQ(account_id,invoice_id), including reversed fee history; after grace only. |
| invoice_balance_projection | invoice_id UUID; net_charges/net_allocated/balance NUMERIC(20,4); payment_state VARCHAR(20); computed_at TIMESTAMPTZ | Rebuildable cache: original lines + signed effective adjustments − net allocations. Payment and delinquency dimensions are separate. |

Unique period/fee/receipt keys include account_id. Different independent accounts may legitimately have equal invoice/receipt references; a global unscoped uniqueness rule must not reveal the other account. Reproducible calculation snapshots retain source terms, anchor, due/grace rule, proration and rounding. Overdue/partial filters are dimensions rather than mutually exclusive single statuses.

## 8. Cash, credit, advance and correction dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| payments | tenant_id/lease_id/property_id UUID; amount_received NUMERIC(20,4); currency CHAR(3); received_at TIMESTAMPTZ; method VARCHAR(30); receipt_number VARCHAR(60); reference VARCHAR(150)?; provider_event_id UUID?; state VARCHAR(20); notes TEXT? | Amount>0; cash launch only; UQ account/receipt. Verified provider transaction unique within account/provider config. |
| payment_funds | payment_id/tenant_id/property_id UUID; currency CHAR(3); purpose VARCHAR(20); original_amount NUMERIC(20,4) | Ordinary/advance tags; positive sum funds=effective source receipt; no duplicate credit receipt. |
| advance_period_reservations | fund_id/lease_id UUID; period_start/end_exclusive DATE; reserved_amount NUMERIC(20,4); state VARCHAR(20); release_authorization_id UUID? | Advance funds only; future period designation before invoice; remaining reservation ≤remaining fund. |
| payment_allocations | fund_id/invoice_id/invoice_line_id UUID; reservation_id UUID?; amount NUMERIC(20,4); direction SMALLINT; allocated_at TIMESTAMPTZ; recognition_date DATE; override_reason TEXT?; authorization_request_id UUID?; reversal_of_id UUID? | Positive amount, direction ±1; one valid inverse per source; all account/tenant/property/currency/target relationships match. |
| payment_refunds | fund_id UUID; amount NUMERIC(20,4); currency CHAR(3); refunded_at TIMESTAMPTZ; method/reference TEXT?; authorization_request_id UUID; evidence_file_id UUID?; state VARCHAR(20); reversal_of_id UUID? | Actual refund distinct from reversal; cannot spend allocated or reserved money without linked release/reversal. R-02 required. |
| financial_corrections | source payment/invoice references; correction_type VARCHAR(30); authorization_request_id UUID; reason TEXT; state VARCHAR(20); posted_at TIMESTAMPTZ?; result_links JSONB | Controlled workflow, no independent money balance. Original receipt and all inverse/adjustment sources retained. |
| receipts | receipt_number VARCHAR(60); payment_id UUID?; deposit_entry_id UUID?; file_id UUID?; snapshot JSONB; issued_at TIMESTAMPTZ | Exactly one source; unique account/reference/source; current correction state available without rewriting original issued receipt. |
| provider_events (future-ready) | provider_config_id UUID; event_reference/transaction_reference VARCHAR(150); verification_state VARCHAR(30); amount/currency?; payload_hash BYTEA; protected_payload_ref TEXT?; payment_id UUID?; received_at/processed_at TIMESTAMPTZ? | Unique account/provider/event and verified transaction. Config/account binding before lookup/posting; live route disabled. |

```text
effective_fund = original_fund_amount - approved source reversals
net_allocated  = SUM(allocation.direction * allocation.amount)
fund_remaining = effective_fund - net_allocated - effective_refunds
ordinary_credit = SUM(fund_remaining WHERE purpose = 'ordinary')
advance_unconsumed = SUM(fund_remaining WHERE purpose = 'advance')
reserved_remaining = active advance reservation - net consumption
require fund_remaining >= 0 and reserved_remaining <= advance fund_remaining
require net line allocations <= line charges + effective signed adjustments
```

Available ordinary credit is a view of unconsumed original funds, never a separate amount that duplicates cash. Account/tenant/property/currency scope is fixed; no cross-account transfer. Full source reversal zeros effective source and appends inverse allocations while preserving refund/history constraints. Partial corrections use controlled inverse/replacement with R-02 authorization. Lock tenant/property fund scope and lines to prevent concurrent overspend.

## 9. Deposits dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| deposit_accounts | lease_id/tenant_id/property_id UUID; expected_amount NUMERIC(20,4); currency CHAR(3); terms_version_id UUID | Unique account/lease; expected is contractual, not cash received. |
| deposit_entries | deposit_account_id UUID; type VARCHAR(30); amount NUMERIC(20,4); direction SMALLINT; effective_at TIMESTAMPTZ; receipt_method/reference?; reason?; authorization_request_id UUID?; move_out_id UUID?; transfer_pair_id UUID?; reversal_of_id UUID?; evidence_file_id UUID? | Receipt+, deduction−, refund−, transfer in+/out−, opposite-source reversal. Held never negative. Paired transfers same account/currency. |
| deposit_balance_projection | deposit_account_id UUID; net_received/deducted/refunded/held/expected_outstanding NUMERIC(20,4); computed_at TIMESTAMPTZ | Rebuild from entry history; held differs from expected outstanding; no rent revenue entry. |

## 10. Expenses, authorization and informational financial reports

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| expense_categories | code VARCHAR(60); name VARCHAR(100); active BOOLEAN | Account/code unique; repairs/plumbing/electrical/cleaning/security/utilities/grounds/painting/other remain examples. No maintenance work-order module. |
| expenses | property_id/category_id UUID; amount NUMERIC(20,4); currency CHAR(3); expense_on DATE; payee TEXT?; description TEXT; state VARCHAR(30); summary_eligibility VARCHAR(30); authorization_request_id UUID?; reversal_of_id UUID? | Positive same-account/currency expense; R-04 review state separate from recording; no agreement_version/commission/deduction-to-owner field. |
| authorization_requests | requester_user_id UUID; action_code VARCHAR(100); confirmation_mode VARCHAR(40); target_type/id; target_version INTEGER; payload_hash BYTEA; amount/currency?; policy_version_id UUID; reason TEXT; state VARCHAR(20); submitted_at/expires_at? | Final R-02 modes: landlord_own_confirmation or staff_request_landlord_approval. Same requester/approver permitted only for the authorized landlord with explicit confirmation, reason and audit; staff self-approval denied. Target/source/account/version/fund checks still apply. |
| authorization_decisions | request_id UUID; actor_user_id UUID; decision VARCHAR(20); explicit_confirmation BOOLEAN; decided_at TIMESTAMPTZ; reason TEXT; approved_target_version INTEGER | Immutable final R-02/R-04 record. Landlord may confirm own controlled correction with reason/audit; staff requests require landlord approval, staff self-approval denied. Landlord expense confirmation authorizes that expense; staff expenses start pending. |
| rental_report_runs | period_start/end_exclusive DATE; basis VARCHAR(40); currency CHAR(3); source_as_of TIMESTAMPTZ; state VARCHAR(20); calculation_version INTEGER | Basis explicitly names invoiced, received, allocated-rent or authorized expense measures; no second money ledger. |
| rental_source_lines | run_id UUID; property_id UUID; source_type/id; measure VARCHAR(40); effective_date DATE; signed_amount NUMERIC(20,4); source_snapshot JSONB | Typed original source validation, unique run/source/component; snapshot is report evidence, not another cash receipt. |
| ownership_share_reports | run_id UUID; property_id UUID; period_start/end_exclusive DATE; currency CHAR(3); state VARCHAR(20); issued_at TIMESTAMPTZ?; replaces_report_id UUID?; file_id UUID? | Draft/issued/corrected; issued snapshots immutable. Shares may use multiple historical intervals within period. No paid/processing/settlement status. |
| ownership_share_lines | report_id/source_line_id/ownership_share_id UUID; party_id UUID; percentage NUMERIC(9,6); source_amount/share_amount NUMERIC(20,4); residual_units INTEGER; calculation_snapshot JSONB | Unique report/source/party/share interval. Sum shares=source for each currency/measure, including one100%=source. No payout or client-owner payable. |

Recognition uses final R-06; late backdated corrections produce a linked new report revision/current-period disclosure rather than silently changing an issued source snapshot. Rental totals are declared measures: receipt date, invoice period, allocation recognition and expense effective date are not interchangeable. Negative collection-less-expense results are informational, not negative payout instructions. Deposit/credit/advance source classification survives into every report.

## 11. Files, messaging, audit and infrastructure dictionary

| Table | Specific fields | Keys / invariant |
| --- | --- | --- |
| files | opaque_object_key TEXT; object_version TEXT?; original_name VARCHAR(255); content_type VARCHAR(100); byte_size BIGINT; sha256 BYTEA; sensitivity VARCHAR(30); scan_state VARCHAR(20); uploader UUID; supersedes_file_id UUID?; retention_class VARCHAR(50) | Unique account/key/version; private quarantine/clean/infected/rejected states; no public URL. |
| document_links | file_id UUID; parent_type/id; category VARCHAR(40); access_class VARCHAR(30) | Explicit typed parent or validated registry with same account. No arbitrary orphan/cross-account FK substitute. |
| provider_configs | adapter_code VARCHAR(50); channel VARCHAR(20); credential_secret_ref TEXT; sender_ref TEXT?; state VARCHAR(20) | Account-specific or explicit verified binding to a platform-managed config; callbacks resolve exact authorized account. Raw secrets outside DB/source. |
| notification_templates | event_type/channel/language VARCHAR; template_version INTEGER; body TEXT; effective_from/to TIMESTAMPTZ? | Scoped template version; allowlisted placeholders and approved recipient data. |
| notifications | tenant_id/lease_id/invoice_id/payment_id? UUID; logical_event_key TEXT; channel VARCHAR(20); scheduled_for TIMESTAMPTZ; recipient_ciphertext BYTEA; template_id UUID; provider_config_id UUID; state VARCHAR(20) | Unique account/logical-event/channel/recipient; invoice optional for receipt/expiry. Stale balance/contact recheck. |
| notification_attempts | notification_id UUID; attempt_number INTEGER; provider_message_id TEXT?; attempted_at/delivered_at? TIMESTAMPTZ; state VARCHAR(20); safe_failure_code TEXT? | Unique notification/attempt; provider config/message maps callback to account. Unknown outcome preserved. |
| audit_events | actor_user_id UUID?; process_identity TEXT?; action_code TEXT; target_type/id; occurred_at TIMESTAMPTZ; request_id UUID; reason TEXT?; safe_change JSONB | Append-only application grants; same account and safe redaction. Global identity/provisioning audit separate from unrestricted business audit browsing. |
| outbox_events | event_id UUID; aggregate_type/id; event_type VARCHAR(100); payload JSONB; occurred_at/published_at? TIMESTAMPTZ; attempt_count INTEGER; next_attempt_at TIMESTAMPTZ? | Unique account/event; insert with business commit; publisher may mutate delivery state, not source event identity/content. |
| processed_events | consumer_code VARCHAR(100); event_id UUID; processed_at TIMESTAMPTZ; result_ref UUID? | PK account/consumer/event; insert with consumer outcome. |
| job_runs; job_run_attempts | Job type/dedup key/state/requester/times/safe metrics; attempts hold run_id/number/state/times/error | Account-prefixed uniqueness; bounded per-account processing and retry history. No financial authority from untrusted job payload. |
| idempotency_requests | principal_id UUID; route_key/client_key TEXT; request_hash BYTEA; state/status; protected_result JSONB?; business_record_id UUID?; expires_at TIMESTAMPTZ | Unique account/principal/route/key; scope check before replay. Business unique constraints outlive cache record expiry. |
| report_exports | requester UUID; persona TEXT; report_key TEXT; filter_snapshot/authorization_snapshot JSONB; state VARCHAR(20); file_id UUID?; expires_at TIMESTAMPTZ?; source_as_of TIMESTAMPTZ? | Revalidate membership/property/tenant access at execution and download. Snapshot is evidence, not a permanent access grant. |

## 12. Critical physical constraints and read models

```sql
-- Illustrative templates; integrate into reviewed ordered migrations.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE properties ADD CONSTRAINT property_account_identity
  UNIQUE(account_id, id, currency);
ALTER TABLE units ADD CONSTRAINT unit_property_currency
  FOREIGN KEY(account_id, property_id, currency)
  REFERENCES properties(account_id, id, currency) ON DELETE RESTRICT;

ALTER TABLE ownership_shares ADD CONSTRAINT positive_share
  CHECK (percentage > 0 AND percentage <= 100);
ALTER TABLE ownership_shares ADD CONSTRAINT unique_party_per_arrangement
  UNIQUE(account_id, arrangement_id, party_id);
ALTER TABLE ownership_arrangements ADD CONSTRAINT no_overlap_ownership
  EXCLUDE USING gist (
    account_id WITH =, property_id WITH =,
    daterange(effective_from,effective_to,'[)') WITH &&
  ) WHERE (state IN ('active','retired')) DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE occupancy_blocks ADD CONSTRAINT no_overlap_occupancy
  EXCLUDE USING gist (
    account_id WITH =, unit_id WITH =,
    daterange(start_on,end_exclusive,'[)') WITH &&
  ) WHERE (block_state IN ('committed','historical'));
CREATE UNIQUE INDEX late_fee_once
  ON late_fee_assessments(account_id,invoice_id);
```

Also CHECK end>start, exactly-one source references and direction/type consistency. Deferred aggregate triggers under appropriate locks validate active ownership sum100, fund-source equality, allocation/refund/reservation bounds, deposit nonnegative held, same-account typed source links and report share reconciliation. Prisma-only/service-only validation is insufficient for concurrent activation or overspend. Unique scoped reference indexes and every high-volume composite FK need supporting indexes; measure query plans before speculative partitioning.

| Read model / index | Purpose |
| --- | --- |
| Invoice financial/status view | Charges + signed adjustments − net allocations; account/property/due_date/id and open-issued indexes; delinquency evaluated by requested local date. |
| Ordinary credit / designated advance | Account/tenant/property/currency/fund purpose; allocation fund index and reservation period lookup. |
| Deposit position | Account/deposit_account/effective_at/id; expected outstanding distinct from held. |
| Property/source/share reports | Account/property/period/currency/measure and arrangement ranges; source-to-share reconciliation; no cross-currency sum. |
| Membership / tenant / ownership scope | Account/user/state plus property grants, tenant links and party/arrangement indexes. |
| Outbox/notifications/export/audit | Account/state/eligible-time indexes, partial unpublished outbox index; account/time/target audit lookup. |

## 13. Transactions, isolation and database access

Use deterministic lock order: account/policy scope → property/tenant scope → funds/deposit accounts/source rows → invoice lines/arrangements → authorization/results. Ownership activation, lease activation, money posting/correction, deposit transfer and report issue each have a single database transaction. Use explicit locks with READ COMMITTED or SERIALIZABLE where aggregate predicates demand it; bounded retry and original idempotency key handle deadlocks/serialization. Never await external provider/file operation inside a financial transaction.

Separate migration owner, API runtime, worker, reporting and backup roles. Runtime cannot disable triggers, alter schema or erase posted money/audit. Account query scope is mandatory. Recommended row-level security is defense in depth only after transaction-local account context and pool reset behavior are demonstrated; merely naming account_id does not implement RLS. An unconfigured or missing scope must fail closed. Global platform identity/admin tables must not become an unguarded path into tenant/financial data.

## 14. Migration, reconciliation, backup and retention

No production application schema exists, so CR-001 is a design migration only. Preserve prior documents/readiness in history. Implement ordered schema migrations from empty foundation and prior release states: global identity/currency and account boundary → membership/policies/files → ownership/property/tenant/lease → billing/funds/deposit → expenses/reports/notifications. Add cyclic file/source FKs after their parents exist. Test composite account keys, triggers, query scope and recovery before any live data import.

If a real legacy dataset is supplied, stage separate account mapping and approved opening records. Reject unmapped landlord/tenant/property/currency, ownership totals, overlapping leases and unidentified advance/deposit sources. Preserve external IDs and file checksums; report all exceptions. Reconcile per account/currency/measure, not by a global aggregate that can hide compensating errors between landlords. Empty startup still needs reviewed opening state; never fabricate cash receipts or personal data.

Daily controls: effective receipts=funds allocations+ordinary remaining+advance remaining+refunds with source reversals; invoice/source balances; deposit held; share line sums; historical ownership/source versions; outbox/processed events; private file version checksums. Recovery covers database, object versions and key availability; isolate restored environment, disable sends, reconcile post-cutoff cash and verify account grants before requeue/opening. Retention periods and account erasure/export policy remain R-09 inputs; financial/evidence history cannot be silently deleted by account closure.

## 15. Acceptance and operational configuration inputs

Before schema acceptance, deliver the actual Prisma model, complete migrations/custom SQL/grants/seeds, representative query plans and database concurrency/isolation tests. AT-03/05/06/08/10–23/25–28/30–38 include sole/joint/account tests; R-02/R-04/R-06 policies are final; their corresponding application assertions still need actual execution evidence. This revision creates a design, not successful execution evidence.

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
