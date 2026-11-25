"""Final R-01–R-10 policies accepted explicitly by the user.

Recorded 2026-11-21. Policy approval is not application implementation evidence.
"""
from pathlib import Path
import json

RECORDED_ON='2026-11-21'
POLICIES=[
 ('R-01','Account provisioning','FINAL — approved policy','A platform administrator creates independent landlord accounts initially. Each landlord invites their own accountant/assistant. Public landlord self-registration and subscription billing are excluded from launch.'),
 ('R-02','Landlord acting alone','FINAL — approved policy','The landlord may initiate and confirm their own refunds, reversals and debt write-offs with explicit confirmation, a reason and immutable audit. Accountant/assistant requests require landlord approval; staff cannot approve their own requests. Authority, account, target version and available funds are checked on execution.'),
 ('R-03','Joint ownership versus access','FINAL — approved policy','Co-owners are ownership-party records with effective percentages by default. Login access requires explicit invitation and property-scoped permissions; a percentage alone grants no access. No automatic cross-account sharing, shared-property synchronization or co-owner payouts are included.'),
 ('R-04','Expense authorization','FINAL — approved policy','Landlord-entered expenses are authorized when explicitly saved/confirmed. Accountant/assistant expenses require landlord approval. Delegated spending authority is inactive unless configured later with explicit limits; an absent limit is not unlimited authority.'),
 ('R-05','Billing detail','FINAL — approved policy','Weekly rent is due at period start (offset zero). Monthly/quarterly/semi-annual/annual cycles use the configured due day in the period-start month, clamped to month end. Default line allocation is rent, then other charges, then late fees. Actual-days proration is used only when explicitly selected in the lease; no silent universal proration default.'),
 ('R-06','Recognition and ownership changes','FINAL — approved policy','Attribute rent to the effective ownership arrangement on the later of cash receipt and invoice allocation date, interpreted in the property timezone. Authorized expenses use their effective expense date. Preserve source/share history and issued reports; corrections use linked new revisions rather than silent rewrites.'),
 ('R-07','Credit and renewal deposits','FINAL — approved policy','Ordinary credit stays within the same landlord account, tenant, property and currency. Designated advance remains bound to its future periods. Renewal deposit carryover uses a linked same-account/currency transfer with no new cash receipt; no automatic cross-property/account credit transfer.'),
 ('R-08','Rounding and currency','FINAL — approved policy','Follow configured currency precision, round each posted line half-up and allocate joint-share residuals deterministically using largest remainders and stable ownership-party ID tie-breaks. Shares must equal the posted source total; a sole owner receives exactly 100%.'),
 ('R-09','Performance, recovery and retention','FINAL — approved deferral','Actual hosting capacity, workload, response/recovery targets and retention durations are deployment inputs. Supply and validate them before their affected phase/release gates. No numeric SLA, credential, retention period or measured result is invented; these later inputs do not block completion of the Phase 0 policy baseline.'),
 ('R-10','Launch scope','FINAL — approved policy','Include secure password reset and PDF/CSV exports at launch. Defer optional MFA, extra tenant screening/profile fields, optional email messaging and lease-expiry SMS. Required rent SMS reminders/receipts, identity verification and lease-expiry visibility remain included.'),
]

LAUNCH_SCOPE={
 'AUTH-009':'included_at_launch_R10', 'AUTH-010':'deferred_after_launch_R10',
 'TEN-005':'deferred_after_launch_R10', 'TEN-006':'deferred_after_launch_R10', 'TEN-007':'deferred_after_launch_R10',
 'NOT-003':'deferred_after_launch_R10', 'NOT-010':'deferred_after_launch_R10',
 'REP-010':'included_at_launch_PDF_and_CSV_R10',
 'LEASE-017':'included_lease_expiry_visibility', 'REN-005':'included_history_support',
 'EXP-007':'included_expense_category_support', 'REP-009':'included_scoped_report_filters',
 'FILE-005':'included_private_file_metadata',
 'MOVE-009':'included_availability_hold_only_no_maintenance_workflow',
 'PAY-014':'external_reconciliation_import_deferred_cash_launch',
}

CONFIG_VALUES={
 'CFG-L02':{'account_creation':'platform_administrator','staff_invitation':'landlord','public_self_signup':False},
 'CFG-L03':{'staff_roles':['accountant','assistant'],'invite_required':True,'property_scope_required':True},
 'CFG-L05':{'landlord_own_confirmation':True,'confirmation_required':True,'reason_required':True,'audit_required':True,'staff_self_approval':False,'staff_request_approver':'landlord'},
 'CFG-L06':{'landlord_expense':'authorized_on_explicit_save_confirmation','staff_expense':'landlord_approval_required','delegation_enabled_by_default':False},
 'CFG-L07':{'weekly_due_offset':0,'long_cycle_due_month':'period_start_month','short_month':'last_day','line_order':['rent','additional_charge','late_fee'],'proration':'actual_days_only_when_explicitly_selected','actual_lease_amount_due_day_grace_fee_values':'supplied_per_lease'},
 'CFG-L08':{'rent_ownership_date':'later_of_receipt_and_allocation_property_local_date','expense_ownership_date':'expense_effective_date','issued_reports':'immutable_linked_correction'},
 'CFG-L13':{'coowner_default':'ownership_record_only','login':'explicit_invitation_and_property_permissions','automatic_cross_account_sharing':False,'payouts':False},
 'CFG-L14':{'password_reset':True,'optional_MFA':False},
 'CFG-L15':{'extended_tenant_profile_screening_fields':False,'required_identity_verification':True},
 'CFG-L16':{'optional_email':False,'lease_expiry_SMS':False,'rent_SMS_and_receipts':True,'lease_expiry_visibility':True},
 'CFG-L17':{'export_formats':['pdf','csv']},
}

# Targeted substitutions keep generated human specifications consistent with the
# user's accepted choices; operational inputs and implementation gates remain.
TEXT_REPLACEMENTS={
 'R-01–R-10 remain individually pending decisions/configuration inputs as requested; document approval does not answer them.':'The user has now accepted R-01–R-10 as final policies; finalization was recorded on 21 November 2026. R-09 explicitly defers actual deployment values until their phase gates.',
 'Confirmed requirements, retained rental rules, proposed design choices and unresolved policy/configuration inputs are identified separately.':'Confirmed requirements, final accepted policies, retained rental rules and remaining operational configuration values are identified separately.',
 'lists the exact remaining choices; recommendations in that chart are not yet user decisions.':'records all ten final policies accepted by the user, with deployment-value deferral distinguished from undecided policy.',
 'Unanswered details':'Final policy record',
 'R-01–R-10 in the decision register distinguish design recommendations from policy/configuration gates.':'R-01–R-10 are accepted final policies; deployment values and application execution evidence remain separate.',
 'R-03 governs unresolved shared-property collaboration.':'R-03 requires explicit invitation/property permissions and excludes automatic cross-account sharing or payouts.',
 'The solo-landlord correction policy is explicitly unresolved (R-02); the revision does not silently retain a mandatory two-person staffing requirement or grant an unrestricted self-approval bypass. Expense authorization also requires an account policy (R-04). These gates must be resolved before the affected financial workflow, not by invented default approver names or thresholds.':'Under final R-02, the landlord may initiate and confirm their own refund/reversal/write-off with explicit confirmation, reason and audit; staff requests need landlord approval and staff cannot self-approve. Under final R-04, landlord-entered expenses are authorized on explicit save/confirmation; staff expenses await landlord approval unless later delegated limits are configured. No extra employee is required for a solo landlord.',
 'Resolve R-06 recognition before final historical close behavior.':'Apply final R-06: rent uses the later receipt/allocation date and expenses their effective date; preserve historical source/share snapshots.',
 'R-02 must settle the landlord-only confirmation route before refunds/reversals/write-offs can be enabled. R-04 defines expenses. Neither optional staffing nor a 100% property share silently resolves these policy questions.':'Final R-02 permits landlord own confirmation with reason/audit, and requires landlord approval for staff requests. Final R-04 authorizes landlord expenses on explicit confirmation and requires landlord approval for staff expenses; role/account/source validation remains mandatory.',
 'Ready-for-review design is not completed application acceptance. An unresolved policy/configuration input gates the affected action, not every independent foundation task. R-02/R-04 financial authority, R-03 shared-property access and R-06 historical reporting require explicit decisions before the corresponding live workflow.':'The approved final policy baseline is not completed application acceptance. R-01–R-10 are resolved; actual operational values and observed implementation evidence are still required at their affected gates. Phase 0 is ready for the Phase 1 foundation handoff.',
 'R-03 must resolve any shared-property collaboration rather than copying one physical payment into two independent accounts.':'Final R-03 excludes automatic cross-account sharing/synchronization; explicit invitations/property grants control any login access. Never duplicate one physical payment across accounts.',
 'unresolved R-02/R-04 actions unavailable rather than silently approved.':'final R-02/R-04 confirmation and landlord approval routes, with reason and audit visible; no staff self-approval.',
 'R-02/R-04 must have accepted values before enabling controlled posting.':'Seed the accepted R-02/R-04 rules; validate the actual role, account, request and source version on every controlled posting.',
 'Do not encode unconditional solo self-approval before R-02.':'Allow same-requester landlord confirmation only with explicit confirmation/reason/audit; deny staff self-approval under final R-02.',
 'scenarios with R-02/R-04/R-06 dependencies are gated until decisions are recorded.':'R-02/R-04/R-06 policies are final; their corresponding application assertions still need actual execution evidence.',
 'unresolved R inputs have explicit affected-phase gates.':'all ten R policies are accepted; later configuration values retain affected-phase gates.',
 'Record R-02/R-04 policy choices without agency agreements.':'Configure and enforce final R-02/R-04 rules without agency agreements.',
 'missing optional decisions do not justify weakening mandatory controls.':'R-10 explicitly includes password reset/PDF/CSV and defers MFA, extra screening, email and expiry SMS; mandatory controls remain required.',
 'R-02/R-04 must explicitly resolve the financial authority route.':'Final R-02 permits landlord own confirmation with reason/audit and requires landlord approval for staff requests; final R-04 defines expense confirmation/approval.',
 'No platform signup assumed':'Administrator account creation only',
 'Proposed provisioning route; not open signup by assumption.':'Final R-01: platform administrator creates landlord accounts; public self-registration is not offered.',
 'Controlled provisioning per R-01':'Platform administrator only under R-01',
 'The actual provisioning route is R-01.':'Final R-01 uses administrator-created landlord accounts and landlord-invited staff.',
 'Define the actual provisioning route':'Use the final administrator provisioning route',
 'Optional screening data is collected only where configured and authorized.':'Extended optional screening/profile fields are deferred by R-10; required identity verification and usable contacts remain.',
 'Prior suggested lifetimes remain design defaults for review, not implemented settings.':'Prior token lifetimes remain technical configuration defaults, not implemented or measured settings.',
 'This detailed permission matrix is a design recommendation for the revised model.':'This permission matrix is part of the approved baseline; final R-02/R-04 govern confirmation and landlord approval.',
 'Actual tenant values remain unconfigured':'Actual tenant values remain operational inputs',
 'due offset/longer-cycle due-month interpretations remain R-05.':'final R-05 sets weekly offset0 and longer-cycle configured due day in the period-start month, clamped at month end.',
 'before R-02':'under final R-02',
 'under reviewed R-06':'under final R-06',
 'Recognition uses reviewed R-06':'Recognition uses final R-06',
 'Optional features are explicitly included/deferred before the phase that would implement them;':'Optional launch scope is fixed by R-10;',
 'No new self-approval rule, public signup, subscription, cross-account property synchronization or payout is silently implemented.':'Final R-02 explicitly permits landlord own confirmation with reason/audit and denies staff self-approval. Public signup, subscriptions, automatic cross-account synchronization and payouts remain excluded.',
 'The user has requested an explanation of the deployment distinction before continuing':'The user has accepted the final policy baseline',
 'Solo-landlord and staff authorization policy remains R-02 for review.':'Final R-02: landlord own confirmation requires reason/audit; staff requests need landlord approval.',
 '15. Acceptance and unresolved design inputs':'15. Acceptance and operational configuration inputs',
 '9. Open policy and configuration register':'9. Final policies and operational configuration',
 '7. Requirement changes and review inputs':'7. Requirement changes and final policies',
 '9. Requirement changes and review inputs':'9. Requirement changes and final policies',
 '9. Review inputs and references':'9. Final policies and references',
 '6. Risks and residual policy/configuration gates':'6. Risks and operational configuration gates',
 '9. Unresolved detail and change control':'9. Final policies and change control',
 'Optional include/defer decisions':'Final launch scope',
 'unanswered R-01–R-10 choices remain separate.':'R-01–R-10 are accepted final policies, recorded 21 November 2026.',
 'Unanswered policy choices remain explicit in':'Final accepted policies are recorded in',
}

def policy_text(value):
    result=str(value)
    for old,new in TEXT_REPLACEMENTS.items(): result=result.replace(old,new)
    return result


def policy_record():
    return {'status':'FINAL_APPROVED','recorded_on':RECORDED_ON,'approved_by':'User, explicit acceptance of all recommendations',
            'instruction':'i agree with your recommendations. apply the decisions directly to the .md files as final policies',
            'policies':[{'id':id,'topic':topic,'status':'FINAL_APPROVED','classification':kind,'decision':text} for id,topic,kind,text in POLICIES],
            'operational_inputs':'Actual deployment/service/retention/credential/lease values remain configuration inputs under final R-09, not unanswered policy choices.',
            'phase_1_started':False}
