"""Current document/readiness checks; not executed application acceptance."""
from pathlib import Path
from decimal import Decimal, ROUND_DOWN
from calendar import monthrange
from datetime import date,timedelta
from html.parser import HTMLParser
import csv, hashlib, json, re
from model import *
from policies import LAUNCH_SCOPE,CONFIG_VALUES

checks=[]
def record(name,count=None): checks.append({'check':name,'result':'PASS',**({'count':count} if count is not None else {})})
def js(path): return json.loads(path.read_text(encoding='utf-8'))
def cs(path):
    with path.open(encoding='utf-8-sig',newline='') as f: return list(csv.DictReader(f))

archive=ARCHIVED_READINESS
old=js(archive/'source-manifest.json')
for row in old['sources']:
    assert hashlib.sha256(historical_path(row['path']).read_bytes()).hexdigest()==row['sha256'],row['path']
for row in js(archive/'archive-manifest.json')['files']:
    assert hashlib.sha256((archive/row['path']).read_bytes()).hexdigest()==row['sha256'],row['path']
record('Seven original sources and archived readiness bytes unchanged',7)
manifest=js(READY/'source-manifest.json'); assert len(manifest['sources'])==13
for row in manifest['sources']:
    assert hashlib.sha256((ROOT/row['path']).read_bytes()).hexdigest()==row['sha256'],row['path']
current=[DOCS/name for name in [PRD_NAME,FRS_NAME,TAD_NAME,DBD_NAME,PHS_NAME,E2E_NAME]]
for file in current:
    text=file.read_text(encoding='utf-8')
    assert '**Status:** APPROVED' in text and '**Approval date:** 20 November 2026' in text and 'CR-001' in text and '100%' in text and 'R-02' in text,file
record('Six complete revision documents have current source hashes and honest review status',6)

source=OLD_PRD.read_text(encoding='utf-8').splitlines()
original={m.group(1):(n,m.group(2),m.group(3)) for n,line in enumerate(source,1) if (m:=re.match(r'^\| ([A-Z]+-\d{3}) \| (Must|Should|Future) \| (.*?) \|$',line))}
change=cs(READY/'requirement-change-register.csv'); active=cs(READY/'requirements.csv'); legacy=[r for r in change if r['change']!='new']
assert len(legacy)==len(original)==175 and {r['requirement_id'] for r in legacy}==set(original)
for row in legacy:
    n,priority,text=original[row['requirement_id']]
    assert int(row['source_line'])==n and row['old_statement']==text and row['source_priority']==priority
assert len(change)==len({r['requirement_id'] for r in change})==190
assert {r['requirement_id'] for r in change if r['change']=='retired'}==set(RETIRED)
ids={r['requirement_id'] for r in active}
assert len(active)==len(ids)==169 and ids=={r['requirement_id'] for r in change if r['change']!='retired'}
prd_ids=re.findall(r'^\| ([A-Z]+-\d{3}) \| (?:Must|Should|Future) \|',(DOCS/PRD_NAME).read_text(encoding='utf-8'),re.M)
frs_ids=re.findall(r'^\| ([A-Z]+-\d{3}) \|',(DOCS/FRS_NAME).read_text(encoding='utf-8'),re.M)
assert len(prd_ids)==len(frs_ids)==169 and set(prd_ids)==set(frs_ids)==ids
assert 'ACC-011' in ids
record('All legacy statements/priorities and current PRD/FRS IDs reconcile without repurposed retired IDs',190)

packages=cs(READY/'backlog.csv'); package_ids={r['work_package'] for r in packages}; assert len(packages)==len(package_ids)==44
graph={r['work_package']:set(filter(None,r['dependencies'].split(';'))) for r in packages}
for id,deps in graph.items(): assert deps<=package_ids,(id,deps)
visited=set()
def visit(id,path):
    assert id not in path,(id,path)
    if id in visited: return
    for dep in graph[id]: visit(dep,path+[id])
    visited.add(id)
for id in graph: visit(id,[])
scenarios=js(READY/'acceptance-scenarios.json'); scenario_ids={r['id'] for r in scenarios}; assert len(scenarios)==len(scenario_ids)==38
cases=js(READY/'requirement-acceptance-cases.json'); assert len(cases)==169 and {r['requirement_id'] for r in cases}==ids
for row in active:
    assert set(row['work_packages'].split(';'))<=package_ids and set(row['acceptance_scenarios'].split(';'))<=scenario_ids
    assert row['implementation_status']=='not_started' and row['test_execution_status']=='not_run'
for row in scenarios+cases: assert row['execution_status']=='not_run'
for row in packages:
    if int(row['phase'])>0: assert row['engineering_status']=='not_started'
record('Work graph and requirement/test references resolve; no application completion fabricated',44+38+169)
nf=cs(READY/'nonfunctional-requirements.csv'); assert len(nf)==46
for row in nf: assert source[int(row['source_line'])-1]=='- '+row['old_statement']
record('All nonfunctional original bullets retain lineage',46)
register=js(READY/'decision-register.json'); assert len(register['final_policies'])==10
assert register['confirmed_choices']['sole_ownership']=='one_owner_100_percent'
assert register['confirmed_choices']['joint_ownership']=='positive_distinct_shares_total_100_percent'
assert len(js(READY/'configuration-register.json'))==19
record('Confirmed choices and final policy values separated from later operational inputs',29)

fixtures=js(READY/'acceptance-fixtures.json'); assert len(fixtures['cases'])==17
for case in fixtures['cases']:
    assert case['scenario'] in scenario_ids
    kind=case['kind']
    if kind in {'ownership','invalid_ownership'}:
        shares=list(map(Decimal,case['shares'])); total=sum(shares)
        assert total==Decimal(case['expected_total'])
        assert (all(x>0 for x in shares) and total==100)==(kind=='ownership')
    elif kind=='due_date':
        due=date(case['year'],case['month'],min(case['due_day'],monthrange(case['year'],case['month'])[1]))
        assert due.isoformat()==case['expected_due'] and (due+timedelta(days=case['grace_days'])).isoformat()==case['expected_grace_end']
    elif kind=='late_fee':
        base=Decimal(case['rent'])-Decimal(case['paid_rent'])
        assert base==Decimal(case['expected_base']) and base*Decimal(case['rate_percent'])/100==Decimal(case['expected_fee']) and case['maximum_assessments']==1
    elif kind=='partial_payment': assert Decimal(case['invoice'])-Decimal(case['allocation'])==Decimal(case['expected_balance'])
    elif kind=='oldest_first':
        remaining=Decimal(case['receipt']); values=[]
        for balance in case['ordered_invoices']:
            used=min(Decimal(balance),remaining); values.append(used); remaining-=used
        assert values==list(map(Decimal,case['expected_allocations'])) and remaining==Decimal(case['expected_credit'])
    elif kind=='credit_application':
        used=min(Decimal(case['invoice']),Decimal(case['credit']))
        assert Decimal(case['invoice'])-used==Decimal(case['expected_balance']) and Decimal(case['credit'])-used==Decimal(case['expected_credit']) and Decimal(case['new_cash'])==0
    elif kind=='advance': assert sum(map(Decimal,case['reserved_periods']))==Decimal(case['receipt']) and Decimal(case['expected_general_credit'])==0
    elif kind=='deposit': assert sum(map(Decimal,case['receipts']))-Decimal(case['deduction'])-Decimal(case['refund'])==Decimal(case['expected_held']) and Decimal(case['rent_income'])==0
    elif kind in {'rental_share','sole_share'}:
        net=Decimal(case['rent_allocated'])-Decimal(case['authorized_expenses']); values=[net*Decimal(s)/100 for s in case['shares']]
        assert net==Decimal(case['expected_net']) and values==list(map(Decimal,case['expected_owner_net'])) and sum(values)==net
        assert not case['creates_payout'] and 'fee_percent' not in case
        if kind=='sole_share': assert case['shares']==['100'] and values==[net]
    elif kind=='proration': assert Decimal(case['rent'])*case['covered_days']/case['full_period_days']==Decimal(case['expected_amount'])
    elif kind=='rounding':
        total=Decimal(case['total_minor_units']); raw=[total*Decimal(s)/100 for s in case['shares']]; values=[x.to_integral_value(rounding=ROUND_DOWN) for x in raw]
        order=sorted(range(len(raw)),key=lambda i:(-(raw[i]-values[i]),i))
        for i in order[:int(total-sum(values))]: values[i]+=1
        assert values==list(map(Decimal,case['expected_allocations_minor_units'])) and sum(values)==total
    else: raise AssertionError(kind)
for case in fixtures['clock_cases']:
    start=date.fromisoformat(case['anchor'])
    if case['cycle']=='weekly': end=start+timedelta(days=7)
    else:
        index=start.year*12+start.month-1+{'monthly':1,'quarterly':3,'semi_annual':6,'annual':12}[case['cycle']]
        year,zero=divmod(index,12); month=zero+1; end=date(year,month,min(start.day,monthrange(year,month)[1]))
    assert end.isoformat()==case['period_end_exclusive'] and (start-timedelta(days=7)).isoformat()==case['normal_issue']
record('Sole/joint, invalid shares, rental-source and retained financial/date fixtures independently recomputed',22)

final=js(ROOT/'docs/changes/final-policies.json')
assert final['status']=='FINAL_APPROVED' and len(final['policies'])==10
assert {p['id'] for p in final['policies']}=={f'R-{i:02}' for i in range(1,11)}
assert all(p['status']=='FINAL_APPROVED' for p in final['policies'])
assert all(p['state']=='FINAL_APPROVED' for p in register['final_policies'])
for file in current:
    text=file.read_text(encoding='utf-8')
    assert 'finalized in Markdown on 21 November 2026' in text
    assert all(re.search(r'^\| '+re.escape(p['id'])+r' \|',text,re.M) for p in final['policies'])
    for stale in ['remain individually pending','solo-landlord correction policy is explicitly unresolved','must settle the landlord-only','until decisions are recorded','recommendations in that chart are not yet user decisions']:
        assert stale not in text,(file,stale)
record('All ten user-accepted policies are final in every current Markdown specification',10)
by_id={r['requirement_id']:r for r in active}
for id,value in LAUNCH_SCOPE.items():
    assert by_id[id]['launch_disposition']==value,(id,value)
assert all(r['launch_disposition']!='include_defer_decision' for r in active)
for id in ['AUTH-009','REP-010']: assert by_id[id]['launch_disposition'].startswith('included_at_launch')
for id in ['AUTH-010','TEN-005','TEN-006','TEN-007','NOT-003','NOT-010']: assert by_id[id]['launch_disposition']=='deferred_after_launch_R10'
for row in scenarios:
    if row['id'] in {'AT-16','AT-20','AT-22','AT-23'}: assert row['gate'] is None
config_by_id={r['id']:r for r in js(READY/'configuration-register.json')}
for id,value in CONFIG_VALUES.items(): assert config_by_id[id]['value']==value
record('Password reset/PDF/CSV launch inclusion and optional-feature deferrals propagated consistently',len(LAUNCH_SCOPE))
examples=fixtures['policy_examples']; assert len(examples)==8
for ex in examples:
    if ex['kind']=='correction':
        allowed=ex['actor']=='landlord' and ex['confirmation'] and ex['reason'] and ex['audit']
        assert ('allow' if allowed else 'deny')==ex['expected_authority']
    elif ex['kind']=='expense':
        authorized=(ex['recorder']=='landlord' and ex['explicit_save_confirmation']) or ex['landlord_approved']
        assert ('authorized' if authorized else 'pending_landlord_approval')==ex['expected_state']
    elif ex['kind']=='rent_recognition': assert max(date.fromisoformat(ex['received_on']),date.fromisoformat(ex['allocated_on'])).isoformat()==ex['expected_ownership_on']
    else: raise AssertionError(ex)
record('Expected landlord/staff authority, expense and recognition examples match final policies',8)
from plans import PHASES
assert len(PHASES)==11 and [p[0] for p in PHASES]==list(range(11))
assert {int(p['phase']) for p in packages}==set(range(11))
summary=js(READY/'summary.json')
assert summary['implementation_phase_count']==11 and summary['completed_phases_at_finalization']==[0]
assert summary['remaining_phases_at_finalization']==list(range(1,11))
archive_inventory=js(ROOT/'Old_Versions/archive-manifest.json')
for item in archive_inventory['entries']:
    assert hashlib.sha256((ROOT/item['archived_path']).read_bytes()).hexdigest()==item['sha256'],item['archived_path']
record('Phase count is eleven, ten development/delivery phases remain, and all archived versions stay intact',11)

class Parser(HTMLParser):
    def __init__(self): super().__init__(); self.ids=set(); self.labels=set(); self.inputs=set(); self.views=set(); self.nav=set(); self.links=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:
            assert a['id'] not in self.ids,a['id']; self.ids.add(a['id'])
        if tag=='label' and a.get('for'): self.labels.add(a['for'])
        if tag in {'input','select'} and a.get('type')!='checkbox': self.inputs.add(a['id'])
        if 'data-view' in a: self.nav.add(a['data-view'])
        if tag=='section':
            self.views.add(a['id']); assert a.get('aria-labelledby') and set(a.get('data-requirements','').split())<=ids
        if tag in {'link','script','a'} and (a.get('src') or a.get('href')): self.links.append(a.get('src') or a.get('href'))
prototype=READY/'prototypes/index.html'; parser=Parser(); parser.feed(prototype.read_text(encoding='utf-8'))
assert parser.views==parser.nav=={'ownership','lease','cash','moveout','report','receipt'} and parser.inputs<=parser.labels<=parser.ids
for link in parser.links:
    if link.startswith('#'): assert link[1:] in parser.ids
    else: assert (prototype.parent/link).is_file(),link
code=(READY/'prototypes/prototype.js').read_text(encoding='utf-8')
for id in re.findall(r'getElementById\("([^"]+)"\)',code): assert id in parser.ids,id
for token in ['fetch(', 'localStorage', 'sessionStorage', 'XMLHttpRequest','owner-fee','owner-settlement']: assert token not in code,token
record('Six local prototypes have valid labels/nav/assets/context references and no network/persistence',6)
documents=current+[DOCS/'INDEX.md',ROOT/'README.md']+list(READY.glob('*.md'))
for file in documents:
    text=file.read_text(encoding='utf-8'); assert '\ufffd' not in text,file
    for a,b in re.findall(r'\]\((?:<([^>]+)>|([^\)]+))\)',text):
        target=a or b
        if not target.startswith(('https:','http:','#')): assert (file.parent/target.split('#')[0]).exists(),(file,target)
record('Current documentation/readiness local links resolve',len(documents))
state=js(ROOT/'docs/implementation/status.json')
assert not state['next_phase_started'] and state['current_phase']==0
assert state['confirmed_choices']['sole_ownership']=='one_owner_100_percent'
assert state['confirmed_choices']['ownership']=='sole_and_joint_ownership_supported'
record('Current project state records sole/joint choices and preserves Phase 1 stop')
report={'change':'CR-001','result':'PASS','checks_passed':len(checks),'checks':checks,
        'scope':'Source/document/traceability/expected-fixture/static-prototype readiness checks only.',
        'application_tests_executed':0,'browser_qa':'not_executed_no_browser_tool_available','phase_1_started':False,
        'final_policy_checks_passed':True,'final_policy_count':10,'implementation_phase_count':11,'remaining_phase_count':10}
(READY/'validation-report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,indent=2))
