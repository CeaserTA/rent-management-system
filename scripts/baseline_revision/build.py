"""Generate CR-001 Markdown specifications and current Phase 0 records.

Historical source files are read, never overwritten. No application is built.
"""
from pathlib import Path
from collections import Counter
import csv
import hashlib
import html
import json
import re
import shutil

from model import *
from documents import write_prd, write_frs, write_architecture
from database import write_database
from plans import write_phases, write_e2e
from prototypes import write_prototypes
from final_readiness import write_readiness
from policies import CONFIG_VALUES, LAUNCH_SCOPE, policy_record, RECORDED_ON


def write_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')


def write_csv(path,rows):
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0])); writer.writeheader(); writer.writerows(rows)


def old_table(pattern):
    file=OLD_TAD
    for line in file.read_text(encoding='utf-8').splitlines():
        if re.match(pattern,line):
            yield [html.unescape(re.sub(r'\\([_\[\]*|`])',r'\1',x.strip())) for x in re.split(r'(?<!\\)\|',line)[1:-1]]


def archive_original_readiness():
    archive=ARCHIVED_READINESS
    if not (archive/'archive-manifest.json').exists():
        raise RuntimeError('Verified historical readiness archive is required; do not snapshot the current landlord baseline as agency history.')
    if not archive.exists():
        shutil.copytree(READY,archive)
        old_scripts=archive/'historical-scripts'; old_scripts.mkdir()
        for file in (ROOT/'scripts/phase-0').glob('*.py'):
            shutil.copy2(file,old_scripts/file.name)
        write_json(archive/'archive-manifest.json',{'scope':'Historical agency-model Phase 0; relative links/scripts retain their original context and are not the current baseline.',
            'files':[{'path':file.relative_to(archive).as_posix(),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()} for file in sorted(archive.rglob('*')) if file.is_file()]})


def tests():
    result=[]
    for id,refs,scenario,expected in old_table(r'^\| AT-\d{2} \|'):
        result.append({'id':id,'source_references':refs,'scenario':scenario,'expected_result':expected,
                       'execution_status':'not_run','classification':'retained_rental_test_with_account_scope',
                       'original_source':'Architecture1.0, same ID; this revision supersedes agency-specific wording.','gate':None})
    updates={
     'AT-01':('AUTH-001–008; ACC-003/004/006','Login, rotate/reuse/revoke, deactivate and revoke one-account membership while another remains valid.','Reject invalid identity/session/context; correct membership revocation enforced on next request; no unintended cross-account logout/data.'),
     'AT-02':('ACC-002/005; TEN-012; FILE-003','Substitute account, property, tenant, invoice, report/export and file IDs across unrelated landlords and tenants.','No content, counts, metadata or signed URLs leak; absent/out-of-scope response indistinguishable.'),
     'AT-03':('OWN-009; ACC-007/011','Activate one100% and joint60/40; reject90/110 totals, duplicate/zero/negative parties, arrangements omitting landlord ownership and concurrent overlapping intervals.','Sole and joint success through same model with landlord participation; invalid arrangements roll back; no committed overlap.'),
     'AT-15':('PAY-009/010/015; ACC-005','Future fake provider receives repeated verified event and invalid signature/amount/currency/account mapping.','One valid posting in bound account; invalid/foreign event never posts; live-provider acceptance deferred.'),
     'AT-16':('PAY-013; final R-02','Landlord initiates and confirms own refund/reversal/write-off with reason/audit; try missing confirmation, staff self-approval and stale/foreign-account targets.','Authorized landlord own confirmation and landlord-approved staff request may proceed subject to standard source/fund checks. Missing confirmation/reason, staff self-approval and stale/foreign targets fail; inverse history and balances preserved.'),
     'AT-20':('EXP-001–007; final R-04','Compare landlord expense with explicit save/confirmation against staff expense before and after landlord approval; test rejected/reversed expense.','Landlord-confirmed expense authorized; staff expense awaits landlord approval by default; no implicit unlimited delegation. Only authorized eligible expenses enter the report measure.'),
     'AT-21':('REP-007/008; SHR-001–004','Allocated rent10,000,000; authorized expenses500,000; compare sole100% and joint60/40 summaries.','Declared collected-less-expense amount9,500,000; sole9,500,000; joint5,700,000+3,800,000; no commission or payout.'),
     'AT-22':('OWN-009; SHR-002/003; R-06','Change effective ownership midmonth and correct a source after an issued report.','Use each source’s historical arrangement; issued report immutable; linked corrected/reissued output and no duplicate source value.'),
     'AT-23':('AUTH-004; ACC-003/004; EXP-004; final R-02/R-04','Exercise final landlord-own-confirmation and staff-request/landlord-approval modes; change target amount/version or revoke authority before consumption.','Same-requester confirmation allowed only to the active account landlord with explicit confirmation/reason/audit; staff self-approval and stale/revoked/foreign authority rejected. Expense routes obey R-04.'),
     'AT-26':('REP-001–011; SHR-001–004; ACC-005','Compare landlord dashboard, report, export, source register and sole/joint share report per account/currency/basis.','Totals reconcile with identical filters/source cut-off; no cross-currency/account sum; ownership summaries are informational.'),
     'AT-28':('PRD9.4; ACC-002/005','Restore DB/private object versions/keys in isolated environment; validate two accounts and rebuild jobs.','Measured recovery meets accepted targets; memberships/scope/source balances match; outbound suppressed and retries deduplicated.'),
     'AT-31':('OWN-009; SHR-002/003; R-08','Split101 minor units60/40 and then sole100.','Joint61+40=101 deterministically; sole101; no value lost.'),
    }
    for row in result:
        if row['id'] in updates:
            row['source_references'],row['scenario'],row['expected_result']=updates[row['id']]
            row['classification']='revised_for_CR_001'
        if row['id'] in {'AT-16','AT-20','AT-22','AT-23'}:
            row['gate']=None
            row['policy_status']='FINAL_APPROVED; application execution still not_run'
        if row['id']=='AT-01':
            row['scenario']+=' Exercise included password reset: generic request, single-use expiring token and session revocation.'
            row['expected_result']+=' Recovery is rate-limited, non-enumerating and rejects expired/reused tokens; successful reset revokes old sessions.'
    additions=[
     ('AT-33','ACC-001/002/005','Two independent accounts with valid users and intentionally similar references; test API/DB aggregate/cache/export/file/job boundaries.','Every source and output stays in its account; explicit cross-account composite references and tampered job scopes fail.'),
     ('AT-34','ACC-003/004; AUTH-003/004','Landlord runs alone, then invites optional accountant/assistant with limited grants and revokes one.','No mandatory staff account for ordinary operation; staff functions follow grants; no privilege escalation or access after revoke.'),
     ('AT-35','ACC-003/004/010','Wrong-person/expired/used invitation, foreign-account invitation link and principal-binding manipulation.','Only intended authorized acceptance creates correct membership; account provisioning never binds unrelated identity.'),
     ('AT-36','ACC-007; OWN-009; SHR-003','Sole-owned property one100%: onboard, activate lease, collect cash, record eligible expense and generate share summary.','All ordinary flows supported with no second owner; sole source/share total exactly equal and no ownership split rounding.'),
     ('AT-37','ACC-006; AUTH-007','One user explicitly authorized across two accounts switches context, opens cached report and then loses one membership.','Visible data/query keys/exports and scoped session reflect current authorized account; stale/private results from previous context are unavailable.'),
     ('AT-38','ACC-005; NOT-011/012/014','SMS configurations/messages across accounts use similar provider references; tampered callback account ID and unknown outcome retry.','Verified provider config/message selects exact account; no unrelated notification mutation/delivery or duplicate business event.'),
    ]
    for id,refs,scenario,expected in additions:
        result.append({'id':id,'source_references':refs,'scenario':scenario,'expected_result':expected,'execution_status':'not_run',
                       'classification':'new_CR_001_derived_test','original_source':'CR-001 and revised design','gate':None})
    return result


def nfr_rows():
    rows=[]; current=None; n=0
    path=OLD_PRD
    for index,line in enumerate(path.read_text(encoding='utf-8').splitlines(),1):
        heading=re.match(r'^### (9\.\d+) (.+)$',line)
        if heading: current=heading.groups(); n=0
        elif line.startswith('## 10.'): current=None
        elif current and line.startswith('- '):
            n+=1; old=line[2:]
            new=old.replace('Common management screens','Landlord workspace screens').replace('The management portal','The landlord workspace').replace('Owner and tenant portals','Landlord and tenant portals').replace('owners, properties','landlord accounts, properties')
            rows.append({'planning_id':f'NFR-{current[0]}-{n:02}','section':current[0],'category':current[1],
                         'source_file':path.name,'source_line':index,'old_statement':old,'statement':new,
                         'change':'revised_context' if old!=new else 'retained','execution_status':'not_run'})
    return rows


def fixture_rows():
    original=ARCHIVED_READINESS/'acceptance-fixtures.json'
    value=json.loads(original.read_text(encoding='utf-8'))
    value['purpose']='CR-001 illustrative expected results only; no production configuration or passed application behavior. Financial summary measure explicitly means allocated rent less authorized property expense.'
    value['cases']=[r for r in value['cases'] if r['id']!='FX-11']
    value['cases'].extend([
      {'id':'FX-11','scenario':'AT-21','kind':'rental_share','basis':'allocated_rent_less_authorized_expense','rent_allocated':'10000000','authorized_expenses':'500000','shares':['60','40'],'expected_net':'9500000','expected_owner_net':['5700000','3800000'],'creates_payout':False},
      {'id':'FX-14','scenario':'AT-36','kind':'sole_share','basis':'allocated_rent_less_authorized_expense','rent_allocated':'10000000','authorized_expenses':'500000','shares':['100'],'expected_net':'9500000','expected_owner_net':['9500000'],'creates_payout':False},
      {'id':'FX-15','scenario':'AT-03','kind':'invalid_ownership','shares':['60','50'],'expected_total':'110','expected_activation':'reject'},
      {'id':'FX-16','scenario':'AT-03','kind':'invalid_ownership','shares':['0','100'],'expected_total':'100','expected_activation':'reject'},
      {'id':'FX-17','scenario':'AT-36','kind':'ownership','shares':['100'],'expected_total':'100'},
    ])
    value['security_fixtures']={'accounts':['sample_landlord_a','unrelated_landlord_b'],
       'roles':['landlord','optional_accountant','optional_assistant','tenant'],
       'ownership_modes':{'sole':['100'],'joint':['60','40']},'production_personal_data':False,
       'solo_financial_confirmation_policy':'FINAL R-02: landlord own explicit confirmation with reason/audit allowed; staff self-approval denied',
       'staff_self_approval_expected':'deny'}
    value['policy_examples']=[
      {'id':'POL-01','kind':'correction','actor':'landlord','requester':'landlord','confirmation':True,'reason':True,'audit':True,'expected_authority':'allow'},
      {'id':'POL-02','kind':'correction','actor':'landlord','requester':'landlord','confirmation':False,'reason':True,'audit':True,'expected_authority':'deny'},
      {'id':'POL-03','kind':'correction','actor':'staff','requester':'staff','confirmation':True,'reason':True,'audit':True,'expected_authority':'deny'},
      {'id':'POL-04','kind':'correction','actor':'landlord','requester':'staff','confirmation':True,'reason':True,'audit':True,'expected_authority':'allow'},
      {'id':'POL-05','kind':'expense','recorder':'landlord','explicit_save_confirmation':True,'landlord_approved':False,'expected_state':'authorized'},
      {'id':'POL-06','kind':'expense','recorder':'staff','explicit_save_confirmation':True,'landlord_approved':False,'expected_state':'pending_landlord_approval'},
      {'id':'POL-07','kind':'expense','recorder':'staff','explicit_save_confirmation':True,'landlord_approved':True,'expected_state':'authorized'},
      {'id':'POL-08','kind':'rent_recognition','received_on':'2026-11-30','allocated_on':'2026-12-02','expected_ownership_on':'2026-12-02'},
    ]
    return value


def build():
    archive_original_readiness()
    DOCS.mkdir(exist_ok=True); READY.mkdir(parents=True,exist_ok=True)
    rows=requirements(); active=[r for r in rows if r['change']!='retired']; nf=nfr_rows(); scenarios=tests()
    write_json(ROOT/'docs/changes/final-policies.json',policy_record())
    write_csv(READY/'requirement-change-register.csv',rows)
    write_prd(rows,nf); write_frs(rows); write_architecture(scenarios); write_database(); write_phases(); write_e2e()
    trace=[]
    for r in active:
        prefix=r['requirement_id'].split('-')[0]; group=GROUPS[prefix]
        disposition='required' if r['source_priority']=='Must' else ('include_defer_decision' if r['source_priority']=='Should' else 'future_excluded')
        if r['requirement_id']=='LEASE-011': disposition='required_by_retained_OQ_011'
        if r['requirement_id']=='PROP-010': disposition='future_excluded'
        if r['requirement_id'] in {'PAY-009','PAY-010'}: disposition='adapter_contract_only_live_deferred'
        disposition=LAUNCH_SCOPE.get(r['requirement_id'],disposition)
        trace.append({'requirement_id':r['requirement_id'],'source_priority':r['source_priority'],
          'source_file':r['source_file'],'source_line':r['source_line'],'source_statement':r['statement'],
          'change':r['change'],'authority':r['authority'],'launch_disposition':disposition,
          'current_prd':f'Documentation_v1.1/{PRD_NAME}','frs_sections':group[1],
          'architecture_sections':group[2],'database_sections':group[3],'delivery_phases':group[4],
          'work_packages':group[5],'acceptance_case_id':'AC-'+r['requirement_id'],'acceptance_scenarios':group[6],
          'implementation_status':'not_started','test_execution_status':'not_run','evidence':''})
    write_csv(READY/'requirements.csv',trace)
    write_csv(READY/'nonfunctional-requirements.csv',nf)
    write_csv(READY/'backlog.csv',[{'work_package':id,'phase':n,'title':title,'responsible_role':role,
      'dependencies':deps,'required_evidence':evidence,'person_assigned':'not_supplied','estimate':'reestimate_required',
      'requirements':';'.join(r['requirement_id'] for r in trace if id in r['work_packages'].split(';')),
      'engineering_status':'completed_readiness_artifact' if n==0 else 'not_started','approval_record':'user_baseline_and_policy_acceptance_recorded' if n==0 else 'future_implementation_evidence_required'}
      for n,id,title,role,deps,evidence in PACKAGES])
    write_json(READY/'acceptance-scenarios.json',scenarios)
    write_json(READY/'acceptance-fixtures.json',fixture_rows())
    write_json(READY/'requirement-acceptance-cases.json',[{'id':r['acceptance_case_id'],'requirement_id':r['requirement_id'],
      'expected_outcome':('Verify launch exclusion under the accepted scope policy; retain original capability for future scope.' if 'deferred' in r['launch_disposition'] or r['launch_disposition']=='future_excluded' else r['source_statement']),'launch_disposition':r['launch_disposition'],
      'related_scenarios':r['acceptance_scenarios'].split(';'),'work_packages':r['work_packages'].split(';'),
      'execution_status':'not_run','observed_result':None,'evidence':[]} for r in trace])
    write_json(READY/'decision-register.json',{'change':'CR-001','confirmed_choices':{
       'deployment':'shared_platform_multiple_independent_landlord_accounts','staff':'optional_accountant_or_assistant',
       'sole_ownership':'one_owner_100_percent','joint_ownership':'positive_distinct_shares_total_100_percent'},
       'final_policies':[{'id':id,'topic':topic,'classification':kind,'detail':detail,'state':'FINAL_APPROVED','recorded_on':RECORDED_ON} for id,topic,kind,detail in DECISIONS],
       'policy_approval':'docs/changes/final-policies.json',
       'baseline_approval':approval_record(),
       'historical_register':'../../../Old_Versions/phase-0-agency-v1.0/decision-register.json'})
    configs=[
     ('CFG-L01',1,'Runtime/dependency manifest and local/staging service strategy','TL / DO',None),
     ('CFG-L02',2,'Controlled provisioning route, operator and principal binding (R-01)','PO / TL',None),
     ('CFG-L03',2,'Accountant/assistant grants and invitation process','Landlord / PO',None),
     ('CFG-L04',3,'Property currency/timezone/locale and sole/joint parties','Landlord',None),
     ('CFG-L05',7,'Solo landlord and staff controlled-correction authority (R-02)','PO / landlord',None),
     ('CFG-L06',9,'Expense authorization and staff spending limits (R-04)','PO / landlord',None),
     ('CFG-L07',5,'Lease cycle, due/grace/proration and one-time late fee values','Landlord',None),
     ('CFG-L08',9,'Report recognition, cut-off and historical share examples (R-06)','Landlord / accountant if appointed',None),
     ('CFG-L09',8,'SMS provider/sender/test recipients and platform/account config binding','PO / DO',None),
     ('CFG-L10',4,'Identity collection/security policy and key secret references','Landlord / DO',None),
     ('CFG-L11',10,'Actual multi-account volume, load/recovery/retention targets','PO / DO',None),
     ('CFG-L12',10,'Actual legacy data or approved fresh opening state per account','Landlord',None),
     ('CFG-L13',2,'Joint-owner login grants/cross-account collaboration scope (R-03)','PO / landlord',None),
     ('CFG-L14',1,'Optional recovery/MFA include/defer','PO',None),
     ('CFG-L15',4,'Optional screening fields and legitimate need','PO / landlord',None),
     ('CFG-L16',8,'Optional email/expiry messages','PO',None),
     ('CFG-L17',9,'Optional export formats/templates','PO',None),
     ('CFG-L18',3,'Reservation expiry and availability hold procedure','Landlord',None),
     ('CFG-L19',5,'Move-out checklist and residual debt outcome authority','Landlord',None),
    ]
    write_json(READY/'configuration-register.json',[{'id':id,'required_before_phase':phase,'input':name,'responsible_role':owner,
       'value':CONFIG_VALUES.get(id,value),'state':'final_policy_runtime_values_at_affected_gate' if id in CONFIG_VALUES else 'operational_input_due_at_affected_phase_not_unresolved_policy','no_invented_credentials':True} for id,phase,name,owner,value in configs])
    write_csv(READY/'permission-matrix.csv',[
     {'capability':'Account and staff administration','landlord':'own profile and staff invitations; new accounts created by platform administrator','accountant':'no default','assistant':'no','tenant':'no','classification':'approved baseline / final R-01'},
      {'capability':'Properties, ownership and leases','landlord':'own account and explicit record scope','accountant':'financial read grant','assistant':'operational grant','tenant':'own lease read','classification':'approved baseline'},
     {'capability':'Identity documents','landlord':'sensitive permission','accountant':'no default','assistant':'verification permission only','tenant':'own permitted metadata','classification':'design recommendation for review'},
     {'capability':'Cash, allocations and deposits','landlord':'financial grant/policy','accountant':'financial grant','assistant':'no default','tenant':'own history read','classification':'design recommendation for review'},
     {'capability':'Controlled refunds/reversals/write-offs','landlord':'own confirmation with reason/audit; approve staff requests','accountant':'request only; no self-approval','assistant':'request only if explicitly granted; no self-approval','tenant':'no','classification':'FINAL_APPROVED R-02'},
     {'capability':'Expenses','landlord':'authorized on explicit save/confirmation','accountant':'prepare; landlord approval required','assistant':'record by grant; landlord approval required','tenant':'no','classification':'FINAL_APPROVED R-04; delegation disabled unless later configured'},
     {'capability':'Reports and private exports','landlord':'own scoped account/property','accountant':'finance grant','assistant':'operational subset','tenant':'own receipts','classification':'design recommendation for review'},
     {'capability':'Audit and settings','landlord':'restricted explicit grant','accountant':'restricted finance evidence','assistant':'restricted subset','tenant':'no','classification':'design recommendation for review'},
    ])
    legacy_paths=[OLD_PRD,OLD_FRS,ROOT/'rent softwqare.docx']+sorted((OLD/'Documentation_v1.0').glob('*APPROVED.md'))
    current_paths=[DOCS/name for name in [PRD_NAME,FRS_NAME,TAD_NAME,DBD_NAME,PHS_NAME,E2E_NAME]]
    write_json(READY/'source-manifest.json',{'change':'CR-001','current_status':'APPROVED' if approval_record() else 'revised_for_review',
      'sources':[{'path':p.relative_to(ROOT).as_posix(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),
          'bytes':p.stat().st_size,'role':'current_revised_baseline' if p in current_paths else 'historical_source_unchanged'} for p in legacy_paths+current_paths]})
    summary={'change':'CR-001','legacy_requirement_count':175,'current_requirement_count':len(active),
      'change_counts':dict(Counter(r['change'] for r in rows)),'current_priority_counts':dict(Counter(r['source_priority'] for r in active)),
      'nonfunctional_bullets':len(nf),'work_packages':len(PACKAGES),'acceptance_scenarios':len(scenarios),
      'requirement_acceptance_cases':len(trace),'numeric_fixtures':len(fixture_rows()['cases']),
      'billing_cycle_fixtures':5,'configuration_inputs':len(configs),'application_tests_executed':0,
      'implementation_phase_count':11,'completed_phases_at_finalization':[0],'remaining_phases_at_finalization':list(range(1,11)),
      'policy_status':'FINAL_APPROVED','final_policy_count':10}
    write_json(READY/'summary.json',summary)
    write_prototypes()
    write_readiness(summary)
    print(json.dumps(summary,indent=2))


if __name__=='__main__':
    build()
