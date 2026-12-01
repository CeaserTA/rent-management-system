# CR-004 — Buildings and tenant details at onboarding

Recorded 26 November 2026. Authority: the user's current request to rename Property to Building throughout the application, capture the total floors and parking slots when adding buildings, and replace the separate tenant identity-verification workflow with TIN, NIN and an optional national ID copy on the tenant form.

This is an explicit overlay on the approved six source specifications. Those specifications, their approval records, prior policy decisions and Old_Versions remain unchanged. This request authorizes the described local software changes; it does not approve their delivery or pass hosting/release gates.

## User requirements and implementation choices

- Visible Property/Properties terminology becomes Building/Buildings, including navigation, filters, forms, help and new export headings. Existing resource IDs, API paths, permissions, audit codes and saved report snapshots retain their original contracts and meaning.
- Buildings capture total floors and total parking slots. The form requires positive whole-number floors and nonnegative whole-number parking slots, including zero parking. Floors include the ground floor. Existing records have unknown capacity until edited; zero is not fabricated for historical records. Older API clients may omit capacity fields and preserve saved values.
- Tenant creation and profile editing capture TIN and NIN alongside existing contact fields. The user explicitly made the national ID copy optional. Whether the identifiers themselves must be mandatory was asked separately and is **not confirmed**. They are optional in this delivery as an announced implementation assumption, not an approved stakeholder policy. Existing contact-channel validation remains in force.
- The separate Identity tab, manual verification/exception controls and new verifier-grant selection are removed from the normal interface. Tenant status changes and lease activation no longer depend on verification or an exception, in either application or database guards. Unarchived, nonblacklisted tenant eligibility, current authority, approved ownership, committed terms, currency, physical occupancy and financial closure safeguards remain enforced.
- TIN/NIN remain sensitive data: encrypted immutable revisions, existing private-details permission, audited explicit reveal, account isolation and no plaintext identifiers in audit, idempotency results, list/detail responses or financial exports. Prior national ID identifiers remain readable through the new private-details view. Historical verification/exception records and their compatibility APIs are retained; they no longer determine activation eligibility.
- The ID copy can be selected on the tenant form or uploaded later from the profile. Saving the profile precedes the file upload. An upload failure reports that the tenant was saved and offers a retry from that profile, avoiding a second tenant creation. Quarantined/infected files remain unavailable for download. No scanner acceptance is invented.

## Conflicts and disposition

| Existing requirement/policy | Disposition under this user request |
| --- | --- |
| PROP-001, PROP-002; LP-16 | Building presentation terminology and added capacity fields. The internal property resource continues to identify the same account-owned asset. |
| TEN-001, TEN-004; LP-18 | Inline sensitive NIN/TIN capture replaces the additional identity-recording step in the normal interface. TIN is newly requested scope; optionality is an implementation assumption pending clarification. |
| TEN-013, TEN-008, LEASE-001; LP-19, LP-22; R-10 identity-verification inclusion | Superseded for the active onboarding/activation workflow by this later user instruction. Historical evidence is retained; no verification or exception is required to activate. |
| TEN-014, TEN-012, FILE-003; LP-18 | Optional national ID copy collected on the tenant form, with existing private parent/file boundaries and malware quarantine retained. |
| PROP-011, LEASE-004, MOVE-008; LP-22, LP-32 | Preserved. Regression uncovered that migration 0012's replacement lease guard had omitted the physical-possession check from 0009; the new forward migration restores that check without changing applied migration files. |

All other R-01–R-10 policies remain applicable. No maintenance, public signup, online collections or deployment is added. Eleven phases remain (0–10): phases 0–9 and Phase 10 LP-40 local delivery were previously recorded complete; LP-41–LP-44 operational/release work remains unpassed. This follow-up changes no original acceptance state.
