# 5. Forms and fields — source register

This register lists visible-control declarations from the connected application and public-site components. A field can occur more than once if forms render alternatives. A binding such as `value` points to screen state or an existing record. Read the section 5 guide for defaults, steps, role restrictions and submit-time rules. A control with no required flag can still be required by the form or API. Line numbers refer to the reviewed revision.

### Public sign-in preview dialog — account-dialog.tsx

[Source](../../../apps/landing/src/components/account-dialog.tsx)

#### AccountDialog form (line 72)

5 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Full name | text | Yes (control) | — | minLength `2`, maxLength `120` | 74 |
| Email address | email | Yes (control) | — | maxLength `254` | 75 |
| Phone number | tel | Yes (control) | — | minLength `7`, maxLength `32` | 77 |
| plan | dropdown | No control-level flag | `plan` | options supplied by screen data or state | 79 |
| Your password | passwordVisible ? 'text' : 'password' | Yes (control) | — | maxLength `256` | 83 |

### Public website — contact-section.tsx

[Source](../../../apps/landing/src/components/contact-section.tsx)

#### ContactSection form (line 156)

7 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Website | text | No control-level flag | `website` | — | 178 |
| Full name | text | Yes (control) | `name` | minLength `2`, maxLength `200` | 192 |
| Email address | email | Yes (control) | `email` | maxLength `254` | 206 |
| Phone (optional) | tel | No control-level flag | `phone` | maxLength `40` | 223 |
| Company or property (optional) | text | No control-level flag | `company` | maxLength `200` | 236 |
| Number of units (optional) | number | No control-level flag | `unitCount` | min `0`, max `1000000` | 249 |
| Message | multiline text | Yes (control) | `message` | minLength `10`, maxLength `4000` | 263 |

### Settings, Team & access and account administration — account-administration.tsx

[Source](../../../apps/web/src/components/account-administration.tsx)

#### `'Account setup link: ' + setup.name` (line 134)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Landlord setup link | text | No control-level flag | `setup.setupUrl` | readOnly | 136 |

#### Create landlord account → Create account and invitation (line 384)

5 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Account name | text | Yes (control) | — | maxLength `200` | 405 |
| Principal name | text | Yes (control) | — | maxLength `200` | 408 |
| Principal email | email | Yes (control) | — | maxLength `254` | 411 |
| Landlord legal name | text | Yes (control) | — | maxLength `200` | 414 |
| Landlord party type | dropdown | No control-level flag | — | Person; Organization | 417 |

#### Edit landlord profile (line 433)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Account name | text | Yes (control) | `profile.name` | maxLength `200` | 450 |

#### Revoke member access → Confirm revocation (line 473)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Revocation reason | text | Yes (control) | — | minLength `3`, maxLength `500` | 488 |

#### `selectedParty ? 'Edit ownership party' : 'Add ownership party'` (line 499)

7 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Legal name | text | Yes (control) | `selectedParty?.legalName` | maxLength `200` | 520 |
| Party type | dropdown | No control-level flag | `selectedParty?.partyType ?? 'person'` | Person; Organization | 528 |
| Email | email | No control-level flag | `selectedParty?.email ?? ''` | maxLength `254` | 534 |
| Phone | text | No control-level flag | `selectedParty?.phone ?? ''` | maxLength `40` | 542 |
| Address | text | No control-level flag | `selectedParty?.address ?? ''` | maxLength `500` | 545 |
| This is the operating landlord's ownership-party record. | checkbox | No control-level flag | — | — | 549 |
| Party status | dropdown | No control-level flag | `selectedParty.state` | Active; Archived | 555 |

#### AccountDefaults (line 571)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Default currency | dropdown | No control-level flag | `profile?.defaultCurrency ?? 'UGX'` | UGX; USD; RWF | 571 |

#### AccountDefaults (line 578)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Timezone | text | Yes (control) | `profile?.timezone ?? 'Africa/Nairobi'` | — | 578 |

#### AccountDefaults (line 581)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Locale | text | Yes (control) | `profile?.locale ?? 'en-UG'` | — | 581 |

#### `member ? 'Edit member permissions' : 'Invite member'` → `member ? 'Save permissions' : 'Create invitation'` (line 624)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Member name | text | Yes (control) | — | maxLength `200` | 653 |
| Member email | email | Yes (control) | — | maxLength `254` | 656 |
| Member role | dropdown | No control-level flag | `role` | Assistant; Accountant; Co-owner | 661 |
| Ownership-party profile | dropdown | Yes (control) | `partyId` | Choose a party; options supplied by screen data or state | 683 |
| (label supplied by surrounding UI) | checkbox | No control-level flag | `checked(code, null)` | — | 721 |
| `parent.name + ': ' + label` | checkbox | No control-level flag | `checked(code, parent.id)` | — | 805 |

### Account subscription editor — account-plan-editor.tsx

[Source](../../../apps/web/src/components/account-plan-editor.tsx)

#### `'Subscription: ' + account.name` → Record payment & activate/renew (line 111)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Plan | dropdown | No control-level flag | `current.planId ?? plans[0]?.id ?? ''` | options supplied by screen data or state | 141 |
| Billing interval | dropdown | No control-level flag | `current.billingInterval ?? 'monthly'` | Monthly; Yearly | 150 |
| Payment reference | text | Yes (control) | — | minLength `2`, maxLength `160`, Bank slip, mobile money ref, or receipt ID (must be unique per account). | 156 |
| Amount (optional — uses plan price if blank) | number | No control-level flag | — | min `0`, step 1, Required for contact-only plans. | 159 |
| Unit limit override (optional) | number | No control-level flag | `current.unitLimitOverride ?? ''` | min `1`, Leave blank to keep/use plan limit. | 162 |
| Reason / note | text | No control-level flag | — | minLength `3`, maxLength `500` | 170 |

#### `'Subscription: ' + account.name` → Save plan assignment (line 174)

5 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Plan | dropdown | No control-level flag | `current.planId ?? plans[0]?.id ?? ''` | options supplied by screen data or state | 203 |
| Billing interval | dropdown | No control-level flag | `current.billingInterval === 'yearly' ? '12' : '1'` | Monthly; Yearly | 212 |
| Unit limit override (optional) | number | No control-level flag | `current.unitLimitOverride ?? ''` | min `1`, Overrides plan unit limit for this account. | 218 |
| Remove unit limit override (revert to plan limit) | checkbox | No control-level flag | — | — | 227 |
| Reason | text | Yes (control) | — | minLength `3`, maxLength `500` | 231 |

### Sign-in, signup and recovery — application.tsx

[Source](../../../apps/web/src/components/application.tsx)

#### Application (line 341)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Landlord account | dropdown | No control-level flag | `session.accountId` | options supplied by screen data or state | 341 |

#### Application (line 480)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Preview role | dropdown | No control-level flag | `session.role` | options supplied by screen data or state | 480 |

#### Search your workspace (line 524)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Find a building, tenant or record | text | No control-level flag | `query` | — | 530 |

#### `registering ? 'Create landlord account' : reset || complete ? 'Password recovery' : 'Sign in'` → `reset ? 'Request reset link' : 'Save new password'` (line 608)

3 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Email address | email | Yes (control) | — | — | 625 |
| New password | password | Yes (control) | — | minLength `12` | 628 |
| Confirm password | password | Yes (control) | — | minLength `12` | 629 |

#### `registering ? 'Create landlord account' : reset || complete ? 'Password recovery' : 'Sign in'` → Start free trial (line 639)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Plan | dropdown | No control-level flag | `selectedPlan` | options supplied by screen data or state | 647 |
| Billing preference | dropdown | No control-level flag | `selectedInterval` | Used after your free trial when an administrator activates your plan., Monthly; Yearly (2 months free) | 652 |
| Full name | text | Yes (control) | — | maxLength `200` | 657 |
| Email address | email | Yes (control) | — | maxLength `254` | 658 |
| Phone number | tel | Yes (control) | — | minLength `7`, maxLength `40`, pattern `String.raw´\+?[0-9\s\(\)\-]+´`, Include your country code, for example +256. | 659 |
| Password | password | Yes (control) | — | minLength `12`, maxLength `128`, Use at least 12 characters. | 660 |

#### `registering ? 'Create landlord account' : reset || complete ? 'Password recovery' : 'Sign in'` → Sign in (line 668)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Email address | email | Yes (control) | — | — | 677 |
| Password | password | Yes (control) | — | — | 678 |

### Accept invitation — connected-invitation.tsx

[Source](../../../apps/web/src/components/connected-invitation.tsx)

#### `details.accountName` → Accept invitation (line 121)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| New account password | password | Yes (control) | — | minLength `12`, maxLength `128` | 131 |
| Confirm account password | password | Yes (control) | — | minLength `12`, maxLength `128` | 141 |

### Connected workspace and Settings — connected.tsx

[Source](../../../apps/web/src/components/connected.tsx)

#### ConnectedWorkspace (line 321)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Authorized landlord account | dropdown | No control-level flag | `active?.contextId ?? ''` | disabled `busy`, Choose an account; options supplied by screen data or state | 321 |

#### Private files (line 383)

2 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Authorized parent record | dropdown | No control-level flag | `parent` | disabled `busy`, options supplied by screen data or state | 389 |
| Choose a test document | file | No control-level flag | — | — | 405 |

### Cash records, deposits and move-outs — finance-workspace.tsx

[Source](../../../apps/web/src/components/finance-workspace.tsx)

#### Record cash payment (line 352)

5 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Lease | dropdown | No control-level flag | `leaseId` | disabled `busy`, Select lease…; options supplied by screen data or state | 358 |
| Cash amount | number | No control-level flag | `cashAmount` | min 0, step any, disabled `busy` | 372 |
| Received date | date | No control-level flag | `cashDate` | disabled `busy` | 382 |
| Reference | text | No control-level flag | `cashRef` | disabled `busy` | 389 |
| Notes | text | No control-level flag | `cashNotes` | disabled `busy` | 397 |

#### Cash records (line 429)

4 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Lease | dropdown | No control-level flag | `filterLeaseId` | disabled `busy`, All leases; options supplied by screen data or state | 475 |
| Payment status | dropdown | No control-level flag | `filterState` | disabled `busy`, All statuses; Posted; Reversed | 498 |
| Received from | date | No control-level flag | `filterFrom` | disabled `busy` | 517 |
| Received to | date | No control-level flag | `filterTo` | disabled `busy` | 517 |

#### Security deposits (line 650)

4 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Lease | dropdown | No control-level flag | `leaseId` | disabled `busy`, Select lease…; options supplied by screen data or state | 656 |
| Deposit entry | dropdown | No control-level flag | `depType` | disabled `busy`, Receipt (cash); Authorized deduction; Refund | 670 |
| Amount | number | No control-level flag | `depAmount` | min 0, step any, disabled `busy`, `deposit ? ´In ${deposit.summary.currency}´ : undefined` | 683 |
| Reason | text | No control-level flag | `depReason` | disabled `busy` | 694 |

#### Move-out financial closure (line 787)

4 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Lease | dropdown | No control-level flag | `leaseId` | disabled `busy`, `leases.find((l) => l.id === leaseId) ? formatLeaseResourceName(leases.find((l) => l.id === leaseId)!, leaseMetaRef.current.get(leaseId)) : undefined`, Select lease…; options supplied by screen data or state | 799 |
| Actual vacating date | date | No control-level flag | `vacateDate` | disabled `busy` | 812 |
| Residual debt disposition | dropdown | No control-level flag | `debtDisposition` | disabled `busy`, None (fully settled); Carry as residual debt; Write off (landlord approved) | 819 |
| Closure reason | multiline text | No control-level flag | `moveOutReason` | disabled `busy` | 833 |

### Invoices — invoice-workspace.tsx

[Source](../../../apps/web/src/components/invoice-workspace.tsx)

#### `tenantView ? 'My invoices' : 'Invoices workspace'` (line 327)

5 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Document | dropdown | No control-level flag | `doc` | All documents; Issued; Void; Waived | 448 |
| Payment status | dropdown | No control-level flag | `paid` | All payment statuses; Unpaid; Partly paid; Paid; Settled (no payment) | 470 |
| Due status | dropdown | No control-level flag | `debt` | All due statuses; Upcoming; Due today; In grace period; Overdue; No balance due | 493 |
| Due from | date | No control-level flag | `from` | — | 516 |
| Due to | date | No control-level flag | `to` | — | 516 |

#### Add invoice charge → Confirm invoice charge (line 1406)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Charge description | text | Yes (control) | — | maxLength `255` | 1420 |
| `'Charge amount in ' + selected.currency` | text | Yes (control) | — | — | 1423 |

#### Run contractual billing → Confirm billing run (line 1483)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Continue with the next lease batch | checkbox | No control-level flag | — | — | 1512 |

#### `invoice.permissions.approve ? 'Correct invoice' : 'Request invoice correction'` → Confirm invoice correction (line 1551)

3 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Correction type | dropdown | No control-level flag | `kind` | Adjust a collectible line; Void invoice; Waive invoice balance; options supplied by screen data or state | 1564 |
| Invoice line to adjust | dropdown | Yes (control) | — | Choose a line; options supplied by screen data or state | 1574 |
| `'Signed adjustment in ' + invoice.currency` | text | Yes (control) | — | Use a minus sign for a reduction. The collectible line cannot become negative. | 1588 |

#### Reason (line 1602)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| `label` | text | Yes (control) | — | minLength `3`, maxLength `1000` | 1602 |

#### Confirm (line 1610)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| I confirm this invoice action. | checkbox | Yes (control) | — | — | 1610 |

### Dashboard — landlord-dashboard.tsx

[Source](../../../apps/web/src/components/landlord-dashboard.tsx)

#### `´${greeting}, ${name.split(' ')[0]}.´` (line 87)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Dashboard currency | dropdown | No control-level flag | `currency` | options supplied by screen data or state | 89 |

#### LandlordDashboard (line 93)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Report month | month | Yes (control) | `month` | max `today.slice(0, 7)` | 93 |

### Navigation — landlord-layout.tsx

[Source](../../../apps/web/src/components/landlord-layout.tsx)

#### LandlordLayout (line 91)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Authorized landlord account | dropdown | No control-level flag | `active?.contextId ?? ''` | disabled `busy`, Choose an account; options supplied by screen data or state | 91 |

#### Search your workspace (line 129)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Find a workspace page | text | No control-level flag | `query` | — | 130 |

### Leases — lease-workspace.tsx

[Source](../../../apps/web/src/components/lease-workspace.tsx)

#### `tenantView ? 'My leases' : 'Leases workspace'` (line 264)

3 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Status | dropdown | No control-level flag | `state` | All statuses; options supplied by screen data or state | 276 |
| Ends on or before | date | No control-level flag | `expiry` | — | 290 |
| Private lease document | file | No control-level flag | — | — | 544 |

#### Review lease activation → Confirm lease activation (line 890)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Reservation to convert | dropdown | No control-level flag | — | Do not convert a reservation; options supplied by screen data or state | 910 |

#### Record move-out review → Save move-out review (line 973)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Notice date | date | Yes (control) | `moveout?.noticeOn ?? selected.today` | min `selected.startOn`, max `selected.today` | 990 |
| Intended vacating date | date | Yes (control) | `moveout?.intendedVacatingOn` | — | 998 |
| Actual vacating date | date | No control-level flag | `moveout?.actualVacatingOn ?? ''` | min `selected.startOn`, max `selected.today` | 1004 |
| Inspection / repairs readiness | dropdown | No control-level flag | `moveout?.inspectionState ?? 'required'` | Inspection or repairs required; Reviewed and ready | 1013 |
| Keys returned | checkbox | No control-level flag | `moveout?.keysReturned` | — | 1019 |
| Operational notes | text | No control-level flag | `moveout?.notes` | maxLength `1000` | 1023 |

#### `mode === 'create' ? 'Create lease draft' : mode === 'edit' ? 'Edit lease draft' : mode === 'amend' ? 'Amend future lease terms' : 'Create linked lease renewal'` → `mode === 'amend' ? 'Save future amendment' : mode === 'renew' ? 'Save renewal draft' : 'Save lease draft'` (line 1072)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Lease tenant | dropdown | Yes (control) | — | Choose an authorized tenant; options supplied by screen data or state | 1098 |
| Building | dropdown | Yes (control) | `buildingId` | Choose a building; options supplied by screen data or state | 1109 |
| Lease unit | dropdown | Yes (control) | `unit` | disabled `!buildingId`, ; options supplied by screen data or state | 1127 |
| Amendment effective date | date | Yes (control) | — | min `lease?.today` | 1155 |
| Lease start date | date | Yes (control) | `mode === 'renew' ? (lease?.endExclusive ?? '') : lease?.startOn` | readOnly `mode === 'renew'` | 1169 |
| Lease end date (exclusive) | date | No control-level flag | `mode === 'renew' ? '' : (lease?.endExclusive ?? '')` | — | 1176 |

#### TermsFields (line 1215)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Billing cycle | dropdown | Yes (control) | `cycle` | disabled `stableCycle`, Choose a billing cycle; options supplied by screen data or state | 1215 |

#### TermsFields (line 1233)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Rent per billing period | text | Yes (control) | `initial?.rent` | `currency ? ´Amount in ${currency}´ : undefined` | 1233 |

#### TermsFields (line 1236)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Agreed security deposit | text | Yes (control) | `initial?.deposit` | `currency ? ´Amount in ${currency}´ : undefined` | 1236 |

#### TermsFields (line 1244)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Due day in period-start month | number | Yes (control) | `initial?.dueDay ?? undefined` | min `1`, max `31` | 1244 |

#### TermsFields (line 1254)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Grace days | number | Yes (control) | `initial?.graceDays` | min `0`, max `365` | 1254 |

#### TermsFields (line 1267)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Grace days | number | Yes (control) | `initial?.graceDays` | min `0`, max `365` | 1267 |

#### TermsFields (line 1278)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| One-time late fee rule | dropdown | Yes (control) | `fee` | Choose a rule; No late fee; Fixed amount once after grace; Percentage of unpaid rent once after grace | 1278 |

#### TermsFields (line 1287)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| `fee === 'percentage' ? 'Late fee percentage' : 'Late fee fixed amount'` | text | Yes (control) | `initial?.feeValue` | — | 1287 |

#### TermsFields (line 1292)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Proration rule | dropdown | Yes (control) | `initial?.prorationRule ?? ''` | Choose whether partial periods are prorated by days., Choose a proration rule; No proration; Actual days | 1292 |

#### TermsFields (line 1302)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Agreed advance periods | number | Yes (control) | `initial?.advancePeriods ?? 0` | min `0`, max `120`, Contract term only; record cash separately in Cash records. | 1302 |

#### Reason (line 1337)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Reason for lease change | text | Yes (control) | — | minLength `3`, maxLength `500` | 1337 |

#### Confirmation (line 1345)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| I confirm these lease details. | checkbox | Yes (control) | — | — | 1345 |

### Notifications — notifications-workspace.tsx

[Source](../../../apps/web/src/components/notifications-workspace.tsx)

#### `tenantView ? 'Your notifications' : 'Notifications & reminders'` (line 140)

6 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| SMS Provider Driver | dropdown | No control-level flag | `driver` | disabled `busy`, Test mode (approved numbers only); Web service connection; Disabled | 154 |
| Sender ID | text | No control-level flag | `senderId` | disabled `busy` | 161 |
| Approved test numbers | text | No control-level flag | `allowlistText` | disabled `busy`, Separate numbers with commas. | 169 |
| Status | dropdown | No control-level flag | `isActive ? 'active' : 'inactive'` | disabled `busy`, Active; Disabled | 177 |
| Recipient phone | text | No control-level flag | `phone` | disabled `busy` | 198 |
| Manual SMS message | text | No control-level flag | `body` | disabled `busy` | 206 |

### Parking — parking-workspace.tsx

[Source](../../../apps/web/src/components/parking-workspace.tsx)

#### Book parking slot (line 479)

7 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Building | dropdown | No control-level flag | `bookPropId` | options supplied by screen data or state | 487 |
| Tenant | dropdown | No control-level flag | `bookTenantId` | options supplied by screen data or state | 504 |
| Parking slots to book | number | Yes (control) | `bookSlots` | min `1`, max `100` | 513 |
| `´Monthly rate per slot (${selectedBookBuilding?.currency ?? 'UGX'})´` | number | Yes (control) | `bookRate` | min `0` | 516 |
| Booking start date | date | Yes (control) | `bookStart` | — | 527 |
| Booking end date (optional) | date | No control-level flag | `bookEnd` | Leave blank for an ongoing monthly booking. | 530 |
| Remarks (optional) | text | No control-level flag | `bookRemarks` | maxLength `500`, e.g. Bay P-12, vehicle registration plate | 533 |

#### Record parking payment (line 549)

6 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| `´Amount (${payBooking.currency})´` | number | Yes (control) | `payAmount` | min `1` | 557 |
| Payment date | date | Yes (control) | `payDate` | — | 560 |
| Billing period | text | Yes (control) | `payPeriod` | maxLength `40`, e.g. 2026-12 or December 2026 | 563 |
| Payment method | dropdown | No control-level flag | `payMethod` | Cash; Mobile money; Bank transfer | 566 |
| Reference (optional) | text | No control-level flag | `payRef` | maxLength `120` | 573 |
| Remarks (optional) | text | No control-level flag | `payRemarks` | maxLength `500` | 576 |

#### `´Parking settings: ${configBuilding.name}´` (line 592)

2 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Total parking slots | number | No control-level flag | `cfgSlots` | min `0` | 600 |
| `´Default monthly rate per slot (${configBuilding.currency})´` | number | No control-level flag | `cfgRate` | min `0`, Required for tenant self-booking. | 603 |

#### Book a parking slot (line 726)

5 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Building | dropdown | No control-level flag | `propId` | options supplied by screen data or state | 734 |
| Number of slots | number | Yes (control) | `slots` | min `1`, max `selected?.availableSlots ?? 1` | 743 |
| Start date | date | Yes (control) | `startDate` | — | 754 |
| End date (optional) | date | No control-level flag | `endDate` | — | 757 |
| Remarks (optional) | text | No control-level flag | `remarks` | maxLength `500`, e.g. Vehicle registration number | 760 |

### Platform administration and password — platform-admin-views.tsx

[Source](../../../apps/web/src/components/platform-admin-views.tsx)

#### Add Platform Administrator (line 391)

4 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Full name | text | Yes (control) | `displayName` | minLength `2`, maxLength `120` | 399 |
| Email address | email | Yes (control) | `email` | maxLength `254` | 402 |
| Role | text | No control-level flag | Platform Admin | disabled | 405 |
| Initial password | password | Yes (control) | `password` | minLength `12`, maxLength `128`, Minimum 12 characters. Share securely with the new admin. | 408 |

#### Profile details (line 456)

3 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Display name | text | Yes (control) | `displayName` | minLength `2`, maxLength `120` | 478 |
| Sign-in email | text | No control-level flag | `user.normalizedLogin` | disabled | 482 |
| Role | text | No control-level flag | Platform Admin | disabled | 486 |

#### Change password (line 497)

4 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Current password | password | Yes (control) | `currentPassword` | — | 529 |
| New password | password | Yes (control) | `newPassword` | minLength `12`, maxLength `128`, Minimum 12 characters. | 532 |
| Confirm new password | password | Yes (control) | `confirmPassword` | minLength `12`, maxLength `128` | 535 |
| Sign out all other sessions | checkbox | No control-level flag | `revokeOthers` | — | 538 |

### Plan billing and subscriptions — platform-billing.tsx

[Source](../../../apps/web/src/components/platform-billing.tsx)

#### Threshold, trial & grace period (line 762)

3 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Upgrade warning threshold (%) | number | Yes (control) | `settings.upgradeWarningThresholdPercent` | min `1`, max `100`, Show usage warning at or above this percentage (e.g. 90 = 27/30). | 784 |
| Default trial length (days) | number | Yes (control) | `settings.trialDays` | min `1`, max `365`, Applies to new signups only; never extends existing trials. | 794 |
| Past-due grace period (days) | number | Yes (control) | `settings.pastDueGraceDays` | min `0`, max `365`, Days after period end before workspace becomes read-only. | 804 |

#### Billing audit log (line 823)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Filter by actor | dropdown | No control-level flag | `auditActor` | All actors; Manual (admin); Migration / backfill; System; Landlord (signup / capacity block) | 827 |

#### Create subscription plan (line 887)

10 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Plan ID (slug) | text | No control-level flag | `newPlan.id` | 2-16 lowercase letters, digits, hyphens, or underscores. | 895 |
| Plan name | text | No control-level flag | `newPlan.name` | — | 898 |
| One-line description | text | No control-level flag | `newPlan.description` | — | 901 |
| Unlimited active units | checkbox | No control-level flag | `newPlan.unlimited` | — | 904 |
| Active unit limit | number | No control-level flag | `newPlan.unitLimit` | min `1` | 913 |
| Contact-only (Enterprise — no listed price) | checkbox | No control-level flag | `newPlan.isContactOnly` | — | 917 |
| Monthly price (UGX) | number | No control-level flag | `newPlan.priceMonthly` | min `0` | 927 |
| Yearly price (UGX) | number | No control-level flag | `newPlan.priceYearly` | min `0`, Recommended: 10x monthly (2 months free). | 930 |
| Featured (“Most popular”) | checkbox | No control-level flag | `newPlan.isFeatured` | — | 935 |
| Active immediately | checkbox | No control-level flag | `newPlan.isActive` | — | 943 |

#### `´Edit plan: ${editing.name}´` (line 964)

9 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Plan name | text | No control-level flag | `editing.name` | — | 991 |
| Description | text | No control-level flag | `editing.description` | — | 994 |
| Unlimited active units | checkbox | No control-level flag | `editing.unitLimit === null` | — | 997 |
| Active unit limit | number | No control-level flag | `editing.unitLimit` | min `1` | 1006 |
| Contact-only (no listed price) | checkbox | No control-level flag | `editing.isContactOnly` | — | 1015 |
| `´Monthly price (${editing.currency})´` | number | No control-level flag | `editing.priceMonthly ?? ''` | min `0` | 1032 |
| `´Yearly price (${editing.currency})´` | number | No control-level flag | `editing.priceYearly ?? ''` | min `0` | 1042 |
| Featured (“Most popular”) | checkbox | No control-level flag | `editing.isFeatured` | — | 1054 |
| Active | checkbox | No control-level flag | `editing.isActive` | — | 1062 |

### Platform enquiries — platform-enquiries.tsx

[Source](../../../apps/web/src/components/platform-enquiries.tsx)

#### Enquiry queue (line 126)

3 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Filter by status | dropdown | No control-level flag | `statusFilter` | All statuses; New; In progress; Resolved; Spam | 130 |
| Filter by source | dropdown | No control-level flag | `sourceFilter` | All sources; General; Enterprise | 141 |
| Search enquiries | text | No control-level flag | `search` | — | 150 |

#### `´${selected.name} (${selected.source === 'enterprise' ? 'Enterprise' : 'General'})´` (line 209)

2 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Status | dropdown | No control-level flag | `draftStatus` | New; In progress; Resolved; Spam | 247 |
| Internal notes | multiline text | No control-level flag | `draftNotes` | maxLength `8000` | 281 |

### Buildings — property-workspace.tsx

[Source](../../../apps/web/src/components/property-workspace.tsx)

#### Buildings & units (line 304)

5 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Location | text | No control-level flag | `filter.location` | — | 341 |
| Owner | dropdown | No control-level flag | `filter.ownerId` | All owners; options supplied by screen data or state | 350 |
| Occupancy | dropdown | No control-level flag | `filter.occupancy` | All occupancies; Vacant; Reserved; Occupied | 363 |
| As of date | date | No control-level flag | `filter.asOf` | — | 373 |
| Show archived | checkbox | No control-level flag | `filter.includeArchived === 'true'` | — | 381 |

#### Reserve unit → Create reservation (line 1201)

4 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Reservation starts | date | Yes (control) | `today(selected.timezone)` | — | 1215 |
| Reservation ends (exclusive) | date | Yes (control) | — | — | 1221 |
| Hold expires (your device time) | datetime-local | Yes (control) | — | — | 1229 |
| Reservation reason | text | Yes (control) | — | minLength `3`, maxLength `500` | 1232 |

#### `property ? 'Edit building' : 'Add building'` → Save building (line 1262)

8 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Building name | text | Yes (control) | `property?.name` | maxLength `200` | 1281 |
| Total floors | number | Yes (control) | `property?.totalFloors ?? ''` | min `1`, max `2147483647`, step `1`, Include the ground floor in the total. | 1285 |
| Total parking slots | number | Yes (control) | `property?.totalParkingSlots ?? ''` | min `0`, max `2147483647`, step `1`, Enter 0 when the building has no parking. | 1288 |
| Building type | dropdown | No control-level flag | `property?.propertyType ?? 'apartment_building'` | Apartment building; Single-family home; Commercial; Compound; Other | 1292 |
| Building currency | dropdown | Yes (control) | `currency` | options supplied by screen data or state | 1302 |
| Street address | text | Yes (control) | `property?.addressLine1` | maxLength `255` | 1308 |
| City | text | Yes (control) | `property?.city` | maxLength `120` | 1312 |
| District | text | No control-level flag | `property?.district` | maxLength `120` | 1315 |

#### `unit ? 'Edit unit' : 'Add unit'` → Save unit (line 1340)

6 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Unit name | text | Yes (control) | `unit?.name` | maxLength `100` | 1355 |
| Floor or wing | text | No control-level flag | `unit?.floorWing` | maxLength `100` | 1358 |
| Bedrooms | number | No control-level flag | `unit?.bedrooms ?? ''` | min `0`, step `1` | 1362 |
| Bathrooms | number | No control-level flag | `unit?.bathrooms ?? ''` | min `0`, max `999.9`, step 0.1 | 1371 |
| Base rent | text | Yes (control) | `unit?.baseRent ?? '0'` | `´In ${currency}´` | 1383 |
| Default security deposit | text | Yes (control) | `unit?.defaultDeposit ?? '0'` | `´In ${currency}´` | 1386 |

#### `arrangement ? 'Edit ownership draft' : 'Draft ownership arrangement'` → Save ownership draft (line 1433)

4 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Ownership starts | date | Yes (control) | `arrangement?.effectiveFrom ?? today(timezone)` | — | 1445 |
| Ownership ends (exclusive) | date | No control-level flag | `arrangement?.effectiveTo ?? ''` | — | 1451 |
| `'Ownership party ' + (index + 1)` | dropdown | Yes (control) | `s.partyId` | Choose an ownership party; options supplied by screen data or state | 1461 |
| `'Share percentage ' + (index + 1)` | text | Yes (control) | `s.percentage` | — | 1480 |

#### Activate ownership → Confirm ownership activation (line 1535)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Earlier arrangement to close | dropdown | No control-level flag | — | Keep existing intervals unchanged; options supplied by screen data or state | 1549 |
| I confirm these effective dates and ownership shares. | checkbox | Yes (control) | — | — | 1565 |

#### `title` → Confirm change (line 1585)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Reason for change | text | Yes (control) | — | minLength `3`, maxLength `500` | 1591 |
| I confirm this change. | checkbox | Yes (control) | — | — | 1594 |

### Reports, expenses and approvals — reports-workspace.tsx

[Source](../../../apps/web/src/components/reports-workspace.tsx)

#### `view === 'all' ? 'Building Operating Expenses (Live)' : view === 'approvals' ? 'Expense approvals' : 'Building operating expenses'` (line 228)

6 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Building | dropdown | No control-level flag | `expPropId` | disabled `busy`, Select building…; options supplied by screen data or state | 234 |
| Amount | number | No control-level flag | `expAmount` | min 0, step any, disabled `busy` | 244 |
| Effective date | date | No control-level flag | `expDate` | disabled `busy` | 254 |
| Category | dropdown | No control-level flag | `expCategory` | disabled `busy`, options supplied by screen data or state | 261 |
| Vendor | text | No control-level flag | `expVendor` | disabled `busy` | 270 |
| Description | text | No control-level flag | `expDesc` | disabled `busy` | 278 |

#### `view === 'all' ? 'Accounting, Tax, Ownership Shares & Exports (Live)' : 'Accounting, tax & ownership reports'` (line 368)

3 controls in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Period start | date | No control-level flag | `periodStart` | disabled `busy` | 373 |
| Period end | date | No control-level flag | `periodEnd` | disabled `busy` | 373 |
| Building | dropdown | No control-level flag | `filterPropertyId` | disabled `busy`, All authorized buildings; options supplied by screen data or state | 384 |

### Support — support.tsx

[Source](../../../apps/web/src/components/support.tsx)

#### Contact support (line 38)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Subject | text | Yes (control) | `subject` | maxLength `160` | 39 |
| Your message | multiline text | Yes (control) | `message` | maxLength `4000`, We usually reply within 24 hours | 40 |

#### Ticket details (line 107)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Ticket status | dropdown | No control-level flag | `item.status` | disabled `actionBusy`, options supplied by screen data or state | 115 |

#### SupportConversation form (line 252)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Your reply | multiline text | Yes (control) | `draft` | maxLength `4000` | 254 |

### Tenants — tenant-workspace.tsx

[Source](../../../apps/web/src/components/tenant-workspace.tsx)

#### Tenant records (line 251)

2 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Name, phone or email | text | No control-level flag | `filters.search` | — | 262 |
| Show archived | checkbox | No control-level flag | `filters.includeArchived === 'true'` | — | 288 |

#### Change tenant status → Confirm tenant status (line 783)

1 control in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| New tenant status | dropdown | No control-level flag | `detail.state === 'prospect' ? 'active' : detail.state` | options supplied by screen data or state | 797 |

#### ContactFields (line 846)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Tenant phone | tel | No control-level flag | `value.phone ?? ''` | maxLength `30`, Use an international number beginning with +. | 846 |

#### ContactFields (line 849)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Tenant email | email | No control-level flag | `value.email ?? ''` | maxLength `254` | 849 |

#### ContactFields (line 852)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Preferred contact channel | dropdown | No control-level flag | `value.preferredChannel ?? 'sms'` | SMS; Email | 852 |

#### `tenant ? 'Edit tenant profile' : 'Add tenant'` → Save tenant profile (line 885)

4 controls in this source group. This group belongs to a form. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Tenant full name | text | Yes (control) | `tenant?.fullName` | maxLength `200` | 898 |
| NIN (optional) | text | No control-level flag | — | maxLength `100`, `tenant ? 'Leave blank to keep the saved NIN.' : 'National Identification Number.'` | 903 |
| TIN (optional) | text | No control-level flag | — | maxLength `100`, `tenant ? 'Leave blank to keep the saved TIN.' : 'Taxpayer Identification Number.'` | 906 |
| National ID copy (optional) | file | No control-level flag | — | accept application/pdf,image/jpeg,image/png, PDF, JPG or PNG, up to 10 MB. You can also upload a copy after saving. | 909 |

#### ReasonField (line 919)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| Reason for change | text | Yes (control) | — | minLength `3`, maxLength `500` | 919 |

#### Confirm (line 926)

1 control in this source group. These controls sit outside a form wrapper. Conditional controls can change the visible count.

| Field or meaning | Type | Required flag | Initial/default binding or source | Control validation, options and hints | Line |
| --- | --- | --- | --- | --- | --- |
| I confirm this change. | checkbox | Yes (control) | — | — | 926 |
