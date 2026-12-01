# CR-001 — Individual landlord operating model

Recorded: 20 November 2026. Requested by: user in this conversation.

**Confirmed change:** The system is for individual landlords managing their own rental properties. It is not an agency managing properties on behalf of unrelated owners.

**Status:** Shared platform, optional staff, joint ownership and sole ownership at 100% confirmed by the user. The user explicitly APPROVED the six revised Markdown specifications on 20 November 2026: [Documentation_v1.1/INDEX.md](../../Documentation_v1.1/INDEX.md). All ten recommended policies were subsequently accepted and finalized in Markdown on21 November2026. Phase 1 has not started.

## Authority and previous baseline

This instruction overrides the previous PRD's management-company operating assumption. The original client document and existing PRD/FRS/technical documents remain preserved as historical evidence. Their historical approvals do not authorize continuing the agency model after this correction.

The completed Phase 0 readiness artifacts describe the earlier model. They require revision before implementation resumes. Do not run their generation scripts and present the old model as the current baseline.

## Confirmed product direction

- The landlord is the primary property-owning operator and decision maker.
- Landlords manage their own rental properties, units, tenants, leases and rent records.
- Multiple independent landlord accounts use one shared application, with each account's portfolio and authorized users separated from other accounts.
- A landlord may optionally have an accountant or assistant; these roles are scoped to the landlord account and its granted permissions.
- Properties support sole ownership at 100% and jointly owned positive shares totaling 100%, with effective ownership history. The operating landlord is among the property owners.
- Agency services supplied to unrelated owners are outside the corrected purpose.
- Implementation remains phased and must stop after each phase report.
- No application feature, production database or deployment exists to migrate at this point.

## Changes to make in the revised baseline

| Area | Required adjustment / impact |
| --- | --- |
| Product definition | Replace the agency business model with a landlord managing their own portfolio. |
| Roles and navigation | A landlord workspace replaces the distinction between a management-company portal and an external owner portal. Keep the tenant portal and optional, permission-scoped assistants/accountants. |
| Owners and profiles | Model the operating landlord/account explicitly; property ownership scope must follow the selected deployment model. Do not keep an unrelated-owner customer directory merely by renaming it. |
| Management agreements and fees | Remove the agency management-agreement and management-commission workflows. Lease agreements and property operating expenses remain separate concepts. |
| Owner settlements | Remove remittances from a management company to client owners. Retain rent, expense, arrears, joint ownership percentages and portfolio financial visibility. Joint-owner distributions and cross-account collaboration are not specified by merely retaining percentages. |
| Income reporting | Replace agency fee-income and owner-payable calculations with landlord rental income, property expenses and clearly defined portfolio totals. Do not introduce tax accounting, a general ledger or profit conventions not specified by the user. |
| Approvals | Revisit agency Finance/manager approval rules for a landlord working alone or with assistants. Do not silently carry forward a rule requiring two different staff members when only one operator exists. Preserve audit, explicit reasons and controlled corrections. |
| Database | Introduce explicit independent landlord-account scope, account memberships and property ownership records; revise companies, owner links and agency fee/remittance tables. Shared storage must enforce account isolation throughout relationships and queries. |
| API | Replace agency/owner/fee/remittance routes and scoped DTOs with the corrected landlord model. Keep tenant/lease/billing/payment/deposit routes where their business behavior remains valid. |
| UI/UX | Revise account onboarding, landlord dashboard, roles, financial reports and workflow prototypes. Remove agency fee and remittance actions. |
| Testing | Replace agency accounting fixtures and company/owner isolation cases; retain money, date, tenancy, document and audit invariants. Account-isolation tests across APIs, files, exports, jobs, staff and tenant access are required for the shared platform. |
| Delivery plans | Revise Phases 2 and 9 substantially, and revisit foundation/auth scope, other phase dependencies and work-package estimates. Do not assume the old 32-week planning envelope remains applicable. |

## Capabilities preserved unless the user changes them

Property/unit records, tenant identity verification, one tenant and one unit per lease, overlap prevention, lease history, five billing cycles, due-date/grace rules, one-time late fees, manual cash receipts, partial allocations, tenant credit, designated advance rent, separate deposits, controlled move-out, SMS, private documents and audit remain in scope as previously specified. Their actor names and record scope will be adjusted to the corrected model.

No instruction has added online payments, maintenance workflows, automated payouts, native applications, subscriptions or currency conversion. The confirmed shared platform requires deliberate account isolation and account provisioning design; public self-service signup and subscription billing are not implied by that choice.

## User-confirmed choices

1. **Multiple independent landlord accounts on one shared platform.** A single-landlord installation would instead mean a separate deployed application for each landlord, even though each copy could have staff and tenant users. That is not the selected model.
2. **Landlord with optional accountant or assistant.**
3. **Keep jointly owned properties/percentages and support a landlord owning the property alone at 100%.**

These are explicit user choices, not implementation assumptions. Exact assistant/accountant powers, financial approval behavior for a landlord acting alone, joint-owner distribution workflows and cross-account collaboration require explicit treatment in the revised specifications. The user subsequently authorized the baseline revision with these choices and explicitly included sole ownership. The six revised documents are approved by the user; the detailed policy chart now records all ten accepted final policies. Phase 1 has not started.

## Affected deliverables

- PRD and FRS: new revisions describing the corrected operating model.
- Technical architecture (API, UI/UX and tests), database design, implementation phases and end-to-end plan: new versions aligned to those revisions.
- Phase 0 requirement traceability, nonfunctional scope, backlog, permission/configuration/decision registers, acceptance scenarios/fixtures, prototypes and handoff: regenerated against the corrected baseline.
- Project status and instructions: implementation remains stopped while this baseline change is reconciled.

New revisions must distinguish confirmed user requirements from implementation recommendations and actual configuration inputs. Keep the previous versions for history. Do not label revised specifications approved merely because their previous versions were approved.

## Revision outcome

- Current documents: PRD/FRS1.2, Architecture/Database/Phases/E2E1.1, APPROVED by the user on 20 November 2026.
- Legacy functional IDs: 123 retained, 31 revised, 21 retired; 15 new CR-001-derived ACC/SHR rows; 169 current active requirements. Every old statement remains in the change register.
- Account isolation, optional staff and sole/joint ownership flow through APIs, schema, tests, plans, fixtures and local prototypes. Agency agreements/commissions/remittances are removed.
- Previous source documents and Phase 0 readiness are preserved unchanged in history. The current working pointers and generation/validation entry points use the new baseline.
- R-01–R-10 are now explicitly accepted final policies. Landlord-own correction confirmation is authorized with reason/audit; staff approval rules, provisioning, co-owner access and recognition are fixed. R-09 defers actual deployment values; public signup and payouts remain excluded.

## Archive and approval update

The user requested preservation of old versions and explicitly approved the current revisions. Superseded files are now in [Old_Versions](../../Old_Versions/README.md); checksum validation preserves their contents. See [baseline approval](baseline-approval.json) and [policy decision chart](POLICY_DECISIONS.md). The user accepted the recommendations; final policies are now applied to Markdown only.

## Final policy adoption — 21 November 2026

The user explicitly accepted all recommendations and instructed final edits in Markdown. R-01–R-10 are FINAL_APPROVED; see [final chart](POLICY_DECISIONS.md) and [record](final-policies.json). Actual operational inputs remain due at affected gates under R-09. No new application evidence is asserted. Phase count:11 total(0–10); Phase0 complete after readiness verification;10 remain(1–10); next is Phase1—Technical foundation, not started.
