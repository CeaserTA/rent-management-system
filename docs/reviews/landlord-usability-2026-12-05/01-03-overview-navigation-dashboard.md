# 1. System overview

This is a shared rental application for independent landlord accounts. Each account manages its own buildings, units, tenants, leases and financial records. A signed-in identity can have more than one authorized account or role. The connected workspace selects an authorized account context before loading the account’s data. Ownership of a building and permission to operate an account are recorded separately.

| Role | What the connected application permits |
| --- | --- |
| Landlord | Account principal. Manages the landlord profile, portfolio, buildings, unit and parking records, ownership arrangements, tenants, leases, billing, recorded cash, deposits, expenses, reports, notices, support and staff where enabled. Direct approvals and sensitive operations still depend on the record and its state. |
| Accountant | Optional invited membership. Performs the explicitly granted operations within permitted buildings. A staff request that needs landlord approval follows the relevant approval workflow. The role does not make the user the account principal. |
| Assistant | Optional invited membership with explicit grants and scope. Permissions can cover specific building, tenant, lease, finance, notification or report operations where applicable. The menu and action availability are different from the principal’s. |
| Co-owner | Separate ownership party and, if authorized, a separate sign-in context. Explicit building access governs visibility. A share alone does not give tenant, lease, cash or document access. |
| Tenant | Invited access linked to their own tenant profile. Can see their applicable contact details, leases, invoices, receipts, deposit information, notices and parking. Can edit allowed personal contact/preferences and book parking if the building makes it available. |
| Platform administrator | Separate console authorized by platform permissions. Can provision and manage landlord accounts, manage plans/subscriptions, inspect billing and public enquiries, and respond to support. Administrator management and account/security settings appear where permitted. Platform authority alone does not grant landlord- or tenant-portfolio context. |

There is no separate connected role called “Property manager.” An optional member operates under the Accountant or Assistant role and its assigned permissions. Sources for the role switch, visible areas, grants and principal checks. [Connected workspace](../../../apps/web/src/components/connected.tsx), [account administration](../../../apps/web/src/components/account-administration.tsx), [API account service](../../../apps/api/src/accounts.ts).

| Area | Purpose |
| --- | --- |
| Public account access | Public plan catalog, landlord signup, shared sign-in, password recovery and invitation acceptance. |
| Dashboard | Currency- and month-specific cash, occupancy, outstanding balances, expenses and links to key work areas. |
| Portfolio | Buildings, rental units, effective ownership shares, temporary unit reservations and parking. |
| People and contracts | Tenant profiles and private identifiers, tenant portal invitations, lease terms, amendments, renewals, attachments and move-out review. |
| Finance | Invoice documents and line items, manual cash recording and allocation, ordinary credit, designated advance rent, separate deposit ledger, expenses and approvals. |
| Reporting and operations | Rental accounting, tax preparation, ownership attribution, report exports, SMS attempt history, support tickets, team, activity and settings. |

# 2. Navigation structure

This tree is for an account principal with the corresponding plan capabilities. Brackets describe an icon or dynamic row. Sidebar sections are links. A row action appears when the record and the user permit it. Exact labels for the remaining controls, including conditional buttons and messages tied to individual forms, are in sections 4–6.

```text
Public site
  Features / How it works / Pricing / FAQs / Contact
  Sign in
  Get started free [app signup link]
  [Published plan] → Start [number]-day trial or Contact sales
  Product → Features / How it works / Pricing
  Support → Help & FAQs / Contact us
  Account → Sign in / Get started free / Platform admin
Account access
  Sign in
    Email address
    Password
    Sign in
    Forgot password?
    Get started free
    Back to the website
  Start your free trial
    Plan
    Billing preference
    Full name
    Email address
    Phone number
    Password
    Start free trial
    Sign in
  Password recovery
    Request reset link
    Save new password [from recovery link]
  Accept invitation [from supplied link]
Connected landlord shell
  [Brand link to Dashboard]
  Authorized landlord account
    Choose an account
    [Account name] · [role]
  WORKSPACE
    Dashboard
      Dashboard currency
      Record cash
      Report month
      Cash collection
      Needs your attention
        Outstanding invoices
        Lease end dates
        Awaiting approval
        Message follow-up
      Building performance
        View buildings
        [Building name]
        Add building [empty state]
      Recent cash receipts
        View all receipts
        [Receipt number]
    Buildings
      Buildings & units
        Refresh buildings
        Add building
        Location / Owner / Occupancy / As of date / Show archived
      Buildings
        [Building name]
          Activate building / Edit building / Archive building [conditional]
          Rental units [count]
            Add unit
            [Unit actions]
              Edit unit / Reserve unit [direct, conditional]
              More actions for [unit] → View reservations / Archive unit / Delete
          Ownership
            Draft ownership arrangement
            [Draft actions] → Activate ownership [conditional]
            Other details
          Delete building [conditional]
    Parking
      Parking Management
        Book Parking → Book parking slot → Create booking
        Parking Bookings ([count]) → Parking bookings → Pay / End / Cancel
          Pay → Record parking payment → Record payment
        Parking Payments ([count]) → Parking payments
        Building Slots & Rates ([count]) → Building parking slots & default monthly rates
          Configure → Parking settings: [building] → Save parking settings
    Tenants
      Add tenant
      [Tenant name]
        Overview
        Portal access → Tenant portal access / Invitations
        Edit tenant / Change tenant status / Archive tenant [conditional]
    Leases
      Lease list
        Create lease → Create lease draft → Save lease draft
        Open lease
          Summary
          Rent schedule
          Documents
          History
          Move-out [conditional]
          Activate lease / Edit draft terms [draft, when permitted]
          Create linked renewal / Amend future terms / Record move-out review [active, when permitted]
          More lease actions
            Other details
            Cancel draft [conditional]
  FINANCES
    Invoices
      Rent invoices / Refresh invoices
        Document / Payment status / Due status / Due from / Due to
        Export → Export register CSV / Export register PDF [conditional]
      [Invoice number]
        Summary / Line items / Calculation / History
        Download invoice PDF
        Other details
        Add invoice charge / Correct invoice / Request invoice correction [conditional]
      Billing runs
        Run eligible billing → Run contractual billing [conditional]
        Run lease billing / Retry billing [conditional row actions]
    Cash records
      Record cash payment
        Lease / Cash amount / Received date / Reference / Notes
        Record cash payment / Apply ordinary credit
      Cash records
        Refresh payments / Lease / Payment status / Received from / Received to
        Export → Export payments CSV / Export payments PDF
        [Existing receipt] → Download receipt PDF
    Deposits
      Security deposits
        Lease / Deposit entry / Amount / Reason / Record deposit entry
        Deposit ledger entries [when lease ledger loads]
    Expenses
      Building operating expenses
        Building / Amount / Effective date / Category / Vendor / Description
        Confirm & authorize expense [landlord] / Submit for approval [staff]
    Approvals
      Expense approvals
        Authorize / Reject [eligible expense]
  MANAGEMENT
    Move-outs
      Move-out financial closure
        Lease / Actual vacating date / Residual debt disposition / Closure reason
        Complete financial move-out
    Reports
      Accounting, tax & ownership reports
        Period start / Period end / Building
        Export → Export Summary CSV / Export Tax PDF / Export Shares CSV
        Issue immutable snapshot / Copy checksum [when shown]
    Notifications
      Notifications & reminders
        SMS Provider Driver / Sender ID / Approved test numbers / Status
        Save SMS config / Run due reminders now [when configuration is available]
        Recipient phone / Manual SMS message / Send manual SMS
        Retry [failed row]
    Support
      Contact support
        Subject / Your message / Send message
      Your tickets
        Refresh messages / View replies / Close conversation / Load more messages
    Team & access
      Team & access
        Invite member / Edit member permissions / Revoke access
      Ownership parties
        Add ownership party / [party row edit action]
    Activity & audit
      Recent activity
        Refresh activity
    Settings
      Your plan
      Landlord profile
        Edit landlord profile [drawer]
      Connection status
      Private files
      Your sessions
        Revoke
  Platform administration [when explicitly authorized]
  A little guidance?
    Workspace guidance
      Your rental workspace
  Sign out
    Sign out of your account? → Sign out
  Header
    Open navigation / Close navigation [mobile]
    Dashboard [home icon]
    Search workspace
      Search your workspace
        Find a workspace page
        [Matching menu pages]
    View notifications [bell]
```

Where a user also has platform authority, its separate sidebar tree is below.

```text
PLATFORM
  Overview
  Landlord accounts
    Create landlord account / Copy setup link [after provisioning]
    [Account] → Subscription: [account name]
  Billing & pricing
    Plans / Landlord Subscriptions / Card Preview / Settings / Audit Log
    New Plan [where shown]
    [Plan] → Edit plan: [name]
    Threshold, trial & grace period
  Enquiries
    Enquiry queue → [sender] → Message / Audit history
  Support messages
    Support tickets → Reply / Ticket actions
    Ticket details → Ticket status
    Your reply → Send reply
  System users
    Platform administrators → Add Platform Administrator
  Account settings
    Profile details / Change password / Active & recent sessions
```

| Destination or operation | Other entrances |
| --- | --- |
| Dashboard | Sidebar label, branding link, top-bar home icon, and connected page search. |
| Buildings | Sidebar, connected page search, “View buildings,” and empty-state “Add building” on Dashboard. The Dashboard building card selects that particular building. |
| Invoices | Sidebar, connected page search, and Dashboard “Outstanding invoices.” |
| Leases | Sidebar, connected page search, Dashboard “Lease end dates,” and tenant detail’s lease action when available. |
| Cash records | Sidebar, connected page search, Dashboard “Record cash,” “View all receipts,” and Dashboard receipt-number links. The dashboard links open the cash workspace. |
| Approvals | Sidebar, connected page search, and Dashboard “Awaiting approval.” |
| Notifications | Sidebar, connected page search, top-bar “View notifications,” and Dashboard “Message follow-up.” |
| Create a landlord account | Public pricing trial links, authentication links, and an administrator’s separate provisioning workflow. The paths create different invitations or sessions. |
| Move-out work | Leases records the operational review. The dedicated “Move-outs” area displays financial closure for eligible reviews. |

Search in the connected header finds page names. It says “Find a workspace page. Search its records after opening it.” Search and filters within a workspace operate on that area’s records. Desktop navigation starts with the sidebar already visible. Mobile opens the drawer with “Open navigation.” Sources. [Connected navigation](../../../apps/web/src/components/landlord-layout.tsx), [dashboard shortcuts](../../../apps/web/src/components/landlord-dashboard.tsx), [connected area routing](../../../apps/web/src/components/connected.tsx), [literal control register](06-label-register.md).

# 3. Landing screen / dashboard

The normal landlord sign-in and successful public signup open `/connected`. If an authorized landlord context is active and its plan permits the dashboard, the main content is the standard Dashboard. The shell shows the account selector, grouped sidebar, brand, workspace guidance, profile/sign-out control, breadcrumb, home icon, search, notification bell and initials. The footer reads “Rental workspace” and “[account name] · Cash recording.” Where a usable context is unavailable the account/session page asks the user to sign in or select an authorized account. The first-screen paths for tenant and platform administrator use their respective connected views.

| Position | Label or text | What the user sees or can do |
| --- | --- | --- |
| Plan banner, when applicable | “[Plan] free trial ends [date]. A platform administrator can activate a plan. No payment is collected automatically.” | “Dismiss trial banner” closes this banner for its current notice in the workspace. An expired plan has a different warning about continued, read-only or blocked access. The banner lives in the connected shell. |
| Heading | “Good morning, [first name].”, “Good afternoon, [first name].” or “Good evening, [first name].” | Greeting uses the account time zone. Subtitle is “Here’s what’s happening across your rental buildings.” |
| Heading actions | “Dashboard currency”, “Record cash” | The currency defaults to the account default, with other currencies derived from loaded buildings and summary rows. “Record cash” opens Cash records. |
| Reporting period | “Report month” | Defaults to the current account-local month. A past month uses the full month. The current month stops at the current local day. |
| Metric row | “Cash received” | Posted cash receipts in the selected period, in the selected currency. |
| Metric row | “Outstanding rent & charges” | Amount outstanding and a count of issued invoices with a positive balance in the selected currency. |
| Metric row | “Occupancy” | Rounded percentage and “[occupied] of [units] units occupied,” for non-archived buildings in the selected currency. |
| Metric row | “Authorized expenses” | Authorized expenses. The card states “Pending expenses excluded.” |
| Chart | “Cash collection” | “Cumulative posted cash · [month]”, currency badge, cumulative cash total and sampled points within the month. |
| Attention | “Needs your attention” | “Outstanding invoices” gives the count. “Lease end dates” gives the upcoming lease count. “Awaiting approval” and “Message follow-up” are shortcuts with fixed explanatory copy. |
| Portfolio | “Building performance” | Building name, address, occupancy bar and fraction, and each building’s selected-currency cash. “View buildings” opens the list. Selecting the card opens that record. |
| Receipts | “Recent cash receipts” | Up to four posted receipts for the selected currency with “Receipt”, “Tenant”, “Building”, “Date received”, “Amount” and “Method.” “View all receipts” and a receipt-number click open Cash records. |

For a newly created account, successful empty responses show zero values, `0%` occupancy, a flat cash chart, zero-valued attention counts, and no receipt rows. The building block says “No buildings in this currency” and “Add your first building to start building your portfolio.” Its “Add building” button opens Buildings. Empty and populated dashboards use the same page. No separate introductory wizard is launched from signup. “Workspace guidance” opens “Your rental workspace,” outlining the order in which to add buildings, units, ownership, tenants and leases, and pointing to team and settings.

While data loads the dashboard reads “Loading your portfolio…”. If its combined data load fails, the page can display a returned error with “Retry dashboard.” The cards depend on the combined response, so an error can leave the heading and reporting controls visible with no metric grid. Sources. [Dashboard implementation](../../../apps/web/src/components/landlord-dashboard.tsx), [workspace guidance](../../../apps/web/src/components/landlord-layout.tsx), [connected plan banners](../../../apps/web/src/components/connected.tsx), [screenshots](screenshots.md).
