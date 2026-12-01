# Workflow review and UAT handoff — final policy baseline

Open [prototypes/index.html](prototypes/index.html) locally. Six fictional screens cover sole/joint property ownership, lease activation, cash allocation, move-out, rental/share reporting and tenant receipt. The account selector compares fictional portfolios; it is not authentication or database isolation. No persistence, transaction or messaging occurs.

Final authority: landlord own corrections require explicit confirmation, reason and audit; staff requests require landlord approval. Landlord expense save/confirmation authorizes the expense; staff expenses remain pending landlord approval by default. Co-owner records do not grant login; explicit invitations/property permissions do. Current private-file/account scope remains mandatory.

The report fixture is allocated rent10,000,000 less authorized expense500,000=9,500,000. Sole100%=9,500,000; joint60/40=5,700,000+3,800,000. No commission or payout. R-06 assigns rent using later receipt/allocation date, expense by effective date and preserves issued source/share snapshots. Rounding uses final R-08.

The [requirement cases](requirement-acceptance-cases.json), [AT scenarios](acceptance-scenarios.json) and [fixtures](acceptance-fixtures.json) remain not_run for the application. Illustrative authorization/date examples verify specification consistency only. Later UAT covers provisioning/staff/revocation; sole/joint flows; billing/cash/credit/advance/deposit; final approval/expense routes; historical reports; SMS mapping; account/tenant/file/export/job isolation; password reset; PDF/CSV exports; browser/accessibility/load/restore.

Deferred MFA, screening, optional email and expiry SMS must not appear as active launch functions. Required rent SMS and lease-expiry visibility remain. Browser rendering, service integration and money/authorization behavior require actual application evidence in later phases.
