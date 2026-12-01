# Phase 3 API — properties, units and ownership

Base: /api/v1/accounts/:accountId/properties. Work packages LP-16–LP-17. Every route requires a fresh authenticated membership in the selected account. Platform provisioning authority, tenant links and ownership percentages grant no portfolio permission.

| Method / suffix | Behavior |
| --- | --- |
| GET /capabilities | Current read/create capability, configured currencies and permitted owner-filter names; no contact details |
| GET / | Property page: items and nextAfter. Filters: after UUID, ownerId UUID, literal location text, occupancy (vacant/reserved/occupied), includeArchived true/false, asOf local calendar date |
| POST / | Create a draft property and its actual typed private-file parent; principal or explicit account-wide properties.manage |
| GET /:propertyId | Account-bound property metadata and current management capabilities |
| POST /:propertyId | Versioned metadata update; currency/timezone history protected |
| POST /:propertyId/activate | Empty strict body; current valid ownership required in property timezone |
| POST /:propertyId/archive | Reason required; live reservations block archival; data retained |
| GET /:propertyId/units | Units with derived occupancy; optional asOf date |
| POST /:propertyId/units | Create defaults in property currency |
| POST /:propertyId/units/:unitId | Versioned unit defaults update; no currency/property/occupancy override |
| POST /:propertyId/units/:unitId/archive | Reason/version; live holds block archival |
| GET /:propertyId/ownership | Draft and committed arrangements with party names and exact percentages; no contact directory |
| GET /:propertyId/ownership-options | Active party IDs/names and operating-landlord binding; requires ownership.activate |
| POST /:propertyId/ownership | Save draft interval and positive distinct shares |
| POST /:propertyId/ownership/:arrangementId | Edit draft only, with version |
| POST /:propertyId/ownership/:arrangementId/activate | Validate exact 100% and operating-landlord share; optionally close previousId with previousVersion atomically |
| GET /:propertyId/units/:unitId/reservations | Management permission required; dates, expiry, reason and projected state |
| POST /:propertyId/units/:unitId/reservations | Explicit startOn, endExclusive, expiresAt and reason; active property/unit and ownership at start required |
| POST /:propertyId/units/:unitId/reservations/:reservationId/cancel | Version/reason; preserve original source and release its block |

All mutations require Idempotency-Key. Existing-record changes require If-Match. New IDs are server generated. Inputs are strict; unknown fields fail. IDs in new route handlers are canonicalized. Lists have bounded pages; the client follows every page rather than treating 100 as a total limit. Domain units/ownership histories are returned for the authorized selected property.

Property fields: name, propertyType (apartment_building, single_family, commercial, compound, other), addressLine1, city, optional district, countryCode, currency and timezone. The UI inherits account currency/timezone and lists configured currencies; country/address are entered by the user.

Unit fields: name, optional floorWing/bedrooms/bathrooms, baseRent/defaultDeposit decimal strings. Currency is inherited. Names are unique after trim/case normalization within a property, including archived records. Nonnegative amounts follow configured minor units; decimal strings and integer-scaled validation avoid binary floating-point money calculations. Units cannot be moved or assigned an occupancy state by input.

Ownership draft fields: effectiveFrom, optional effectiveTo, shares of partyId and percentage strings (up to six decimals). Each share must be positive and at most 100%; a draft may have an incomplete total. Activation requires an exact sum of 100 and a positive share for the operating-landlord party. A sole owner has one 100% row. Same-account active parties are required.

Committed intervals use [start, end) and cannot overlap, including retired history. Committed shares/start/scope are immutable. A linked successor may prospectively close an active earlier interval at its new start, preserving the prior shares and requiring both versions. This workflow does not silently rewrite backdated ownership or issued reports. Future financial/report correction workflows must preserve R-06 snapshots.

Currency/timezone changes are conservatively blocked once a property has any units or committed ownership. No currency conversion or redenomination workflow is added. This technical guard prevents reinterpretation of later financial records.

Read permission is properties.read, properties.manage or ownership.activate for the specific property or explicitly for all properties. Properties.manage controls metadata, units and reservations; account-wide form permits property creation. Ownership.activate separately controls ownership drafts/activation. The principal has their account's authority. Optional staff receive only chosen grants. Co-owners accept explicit property-scoped properties.read/files.read only. Existing ownership.read/manage remain party-profile permissions and do not imply arrangement activation.

The foundation resource endpoint now supports validated after pages and marks actual property parents with propertyRecord. Permission filtering occurs before pagination. The staff UI offers domain-property permissions only for actual records, while historical synthetic file-parent fixtures remain explicitly test-only.

Occupancy currently derives from live, unexpired reservations on the selected business date. An occupied lease projection is not fabricated; real lease integration is Phase 5. Reads project an expired hold as expired/vacant immediately. Before a new hold is committed, expired sources and blocks are updated atomically with an expiry audit event. No external queue is required for hold correctness. Cancellation preserves source dates/reasons. Database exclusion prevents concurrent overlaps.

Soft archival retains properties, units, arrangements, reservations and audit. Archiving a property marks its file parent archived; existing private-file policy denies new access through an inactive parent. Stored private objects are not deleted. Lifecycle and read-history behavior must remain explicit in later file/report work.

Typical errors: 400 invalid input/total/date/precision; 401 stale or absent identity/session; 403 missing permission; 404 wrong account/unknown record; 409 interval/uniqueness/history or concurrent conflict; 412 stale version. No raw database error or secret is returned.

Source scope: PROP-001–012, OWN-001/002/003/008/009, ACC/AUTH/AUD controls and the property/occupancy portions of REP-001/004/009/011. Actual leasing, tenant business records, financial measures, reports/exports and maintenance are not delivered by this phase.
