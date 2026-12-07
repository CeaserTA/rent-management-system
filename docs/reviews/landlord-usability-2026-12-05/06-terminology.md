# 6. Terminology

The [literal label register](06-label-register.md) indexes buttons, field labels, menu items, table headings, empty states and accessible icon labels by source component. The [form guide](05-forms.md) identifies the settings and labels in context. The following terms are assembled from status and event data, or carry a meaning that depends on the current record type.

| Context | Labels and statuses |
| --- | --- |
| Building and unit | “Draft,” “Active,” “Archived.” Occupancy “Vacant,” “Reserved,” “Occupied.” Property types “Apartment building,” “Single-family home,” “Commercial,” “Compound,” “Other.” Ownership “Sole ownership,” “Joint ownership.” |
| Tenant | “Prospect,” “Active,” “Notice given,” “Past,” “Blacklisted,” and “Archived.” Portal/history has “Invited,” “Active,” “Revoked” and invitation outcomes such as “Pending” or “Expired,” as applicable. |
| Lease | “Draft,” “Scheduled,” “Active,” “Expired,” “Cancelled,” and derived termination labels where present. The form uses “Open-ended” for a missing end date. History can show “Draft created,” “Draft updated,” “Lease activated,” “Draft cancelled,” “Future terms amended,” “Linked renewal created,” “Document attached,” “Move-out review recorded,” and “Move-out completed.” |
| Lease terms | “Weekly,” “Monthly,” “Quarterly,” “Semi-annual,” “Annual.” “Initial committed terms,” “Draft terms,” “Future amendment,” “Renewal terms,” “Terms revision.” |
| Invoice document | “Issued,” “Void,” “Waived.” |
| Invoice payment and due state | “Unpaid,” “Partly paid,” “Paid,” “Settled (no payment),” “Upcoming,” “Due today,” “In grace period,” “Overdue,” “No balance due.” Composite badges include “Partly paid · Overdue,” “Partly paid · Due today,” “Partly paid · In grace.” |
| Invoice line and history | “Rent,” “Additional charge,” “Late fee.” Events “Issued,” “Additional charge added,” “Late fee assessed,” “Correction requested,” “Correction applied,” “Correction rejected.” Correction history types “Line adjustment,” “Void invoice,” “Waive balance,” “Waive late fee.” |
| Billing run | “Idle,” “Scheduled,” “Running,” “Failed.” |
| Rent cash and deposit | “Cash,” “Posted,” “Reversed,” “Unallocated credit,” “Designated advance rent,” “Receipt (cash),” “Authorized deduction,” “Refund,” “Renewal carryover in,” “Renewal carryover out.” |
| Move-out | “Building inspection,” “Keys returned,” “Final rent & charges,” “Security deposit settlement,” “Residual balance review.” Form readiness uses “Inspection or repairs required” or “Reviewed and ready.” Financial disposition offers “None (fully settled),” “Carry as residual debt,” and “Write off (landlord approved).” |
| Expenses | “Pending approval,” “Authorized,” “Rejected,” “Reversed.” Categories “Utilities,” “General repairs,” “Cleaning,” “Security,” “Building tax,” “Insurance,” “Supplies,” “Professional fees,” “Other.” |
| Report names | “Monthly landlord summary,” “Ownership share summary,” “Tax summary,” “Building performance,” “Issued invoice PDF,” “Invoice register,” “Payment receipt PDF,” “Payment register.” |
| Notifications | “Queued,” “Sent,” “Delivered,” “Failed,” “Suppressed.” Event labels “Manual SMS notice,” “Upcoming rent reminder,” “Rent due today reminder,” “Overdue rent reminder,” “Payment receipt notice.” Other event names can be formatted from their stored code, for example the grace-period event. |
| Private files | “Clean,” “Quarantined,” “Blocked,” and error/unavailable scan outcomes. “Blocked” is the formatter label for an infected-file result. |
| Support | “Pending,” “In progress,” “Solved.” The admin menu uses “Support messages,” the landlord menu “Support.” |
| Parking | “Active,” “Ended,” “Cancelled”; “Self-booked” and “Landlord-booked”; payment methods “Cash,” “Mobile money,” “Bank transfer.” |
| Account and plan | “Landlord,” “Accountant,” “Assistant,” “Co-owner,” “Tenant,” “Platform administrator,” “Trial,” “Active,” “Past due,” “Expired,” “Cancelled,” “Suspended,” or “Revoked” by context. |

## Different wording or shared wording

| Wording | Where and how it differs |
| --- | --- |
| Building / property | “Buildings,” “Building name,” “Building currency” are prominent UI labels. “Properties” remains in the route and some activity/report text. Reports can display “[number] properties” within the “Buildings / Units” count. Certain API errors also use “property.” |
| Lease / tenancy / agreement | “Leases” is the land­lord menu, “Lease list” the register title, “Tenancy” a column, and “Your lease agreements” a tenant heading. All can reference the contract record. |
| Create lease / Create lease draft | The list button says “Create lease”; the drawer says “Create lease draft”; its submit says “Save lease draft.” Activation is a further action. |
| Activate | There are separate building, ownership, lease and subscription activations. An active tenant, active parking booking, and active SMS configuration are also independent states. |
| More actions / Other details | “More lease actions” opens a menu. “Other details” can open lease reference/calendar or summarize building, account or invoice information depending on the screen. |
| Record cash / Record cash payment / Cash records / receipt | First is a dashboard navigation control. Second is both an inline card heading and submit action. Third is the navigation/register. A receipt is the recorded document, not the whole workspace. |
| Payment and parking payment | Rent Cash records records the rental receipt method as Cash. “Payment method” in parking offers three recorded methods. A subscription payment reference is an administrator record with a separate purpose. |
| Settled, paid, waived and deposit refund | “Paid” describes invoice allocation. “Settled (no payment)” indicates no financial amount to collect without a payment settlement state. “Waived” is a document state and a deposit refund changes held funds. |
| Expense approval / Invoice correction approval | The “Approvals” menu shows expense requests. Invoice decisions occur in the selected invoice’s history. The shared formatter can label an `applied` state “Approved.” |
| Support message / ticket / reply | The landlord sends “Your message,” sees it listed in “Your tickets,” and reads “Admin replies.” The platform console calls its inbox “Support messages.” |
| Review / ready / passed | Lease move-out uses “Record move-out review.” The readiness dropdown uses “Reviewed and ready.” Financial checklist and upload/billing outcomes use their own statuses. |
| Dashboard / Overview | The landlord’s main page is “Dashboard.” “Overview” is a tenant detail tab and the platform administrator’s home item. |

## Specialized terms visible in the interface

| Term | Meaning in this application |
| --- | --- |
| “Due day in period-start month,” “Grace days,” “Proration rule,” “Actual days,” “exclusive” | Contractual due-date rules, extra days before overdue handling, and whether rent is proportioned for a partial period. Exclusive end is the first day outside the prior interval. |
| “Agreed advance periods,” “Designated advance rent,” “ordinary credit carryforward” | A contractual advance count, payment funds tied to a future billing period, and ordinary unapplied money available in the matching scope. They are distinct records or calculations. |
| “Collectible,” “Signed adjustment,” “Void invoice,” “Waive remaining late fee” | Amount still collectible or a controlled adjustment, void or waiver. A negative signed amount reduces the chosen line. |
| “Authorized deduction,” “Held balance,” “Residual debt disposition,” “Write off (landlord approved)” | Deposit ledger and final lease closure vocabulary. |
| “Ownership-Share Attribution (R-06 / R-08),” “Attributed net measure,” “Recognized income,” “Deductible expenses,” “Net before tax” | Reporting measures, not automatic disbursement or a submitted tax filing. |
| “Issue immutable snapshot,” “revision,” “Checksum,” “SHA-256” | A stored report version and its integrity fingerprint. “Copy checksum” copies that value. |
| “SMS Provider Driver,” “Sender ID,” “Approved test numbers,” “Suppressed” | Delivery connection selection, configured sender/text test scope and a deliberate dispatch skip. |
| “Scan state,” “Quarantined,” “Authorized parent record,” “Connection status” | Private-file safety/access controls and service connection indicators. |
| “TIN,” “NIN,” “Locale,” “Timezone,” “Activity & audit” | Taxpayer Identification Number, National Identification Number, account formatting zone/region settings, and event history. |
| “R-04,” “R-06,” “R-08” | Internal policy references exposed in some expense/report text. |

Sources for the status mappings and exact wording. [Display formatter](../../../apps/web/src/lib/display.ts), [support statuses](../../../apps/web/src/components/support.tsx), [cash and deposit vocabulary](../../../apps/web/src/components/finance-workspace.tsx), [lease action wording](../../../apps/web/src/components/leases/lease-actions-menu.tsx).
