"""Record final local evidence. Run after checks with logs in .cache/."""
from pathlib import Path
import json,re,hashlib,subprocess,csv
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/frontend'
subprocess.run(['python','-X','utf8',str(ROOT/'scripts/frontend/traceability.py')],cwd=ROOT,check=True)
def log(name):return (ROOT/'.cache'/name).read_text(encoding='utf-8',errors='replace')
unit_expected=len(re.findall(r"\btest\(\s*['\"]",(ROOT/'apps/web/tests/domain.test.ts').read_text()))
browser_expected=sum(len(re.findall(r"\btest\(\s*['\"]",p.read_text())) for p in (ROOT/'apps/web/e2e').glob('*.spec.ts'))
unit=log('frontend-unit.log')
assert re.search(fr'pass\s+{unit_expected}\b',unit) and re.search(r'fail\s+0\b',unit),unit[-1000:]
types=log('frontend-typecheck.log')
assert 'tsc --noEmit' in types and 'error TS' not in types and 'npm error' not in types
build=log('frontend-build.log')
assert 'Compiled successfully' in build and 'Finished TypeScript' in build and 'Failed' not in build
dry=log('frontend-lock-dry-run.log')
assert 'npm error' not in dry and 'changed' in dry
e2e=json.loads((ROOT/'.cache/frontend-playwright-results.json').read_text())
assert e2e['stats']['expected']==browser_expected and e2e['stats']['unexpected']==0 and e2e['stats']['skipped']==0,e2e['stats']
browser_cases=[]
def visit(suites):
 for suite in suites:
  for spec in suite.get('specs',[]):
   for test in spec.get('tests',[]):
    assert test['results'][-1]['status']=='passed',spec
    browser_cases.append({'title':spec['title'],'file':spec.get('file'),'status':'passed','duration_ms':test['results'][-1]['duration']})
  visit(suite.get('suites',[]))
visit(e2e['suites'])
assert len(browser_cases)==browser_expected
capture=json.loads((ROOT/'.cache/frontend-capture.json').read_text())
assert capture['http_status']==200 and not capture['browser_errors'] and capture['print_pdf_generated']
pdf=OUT/'screenshots/sample-invoice-print.pdf'
assert pdf.read_bytes().startswith(b'%PDF') and pdf.stat().st_size>1000
trace=json.loads((OUT/'traceability-validation.json').read_text())
assert trace['all_unchanged'] and trace['requirement_rows']==169 and trace['work_package_rows']==44
cases={'unit_tests':[{'title':m,'status':'passed'} for m in re.findall(r'✔ (.+?) \(',unit)],'browser_tests':browser_cases,'browser_stats':e2e['stats']}
assert len(cases['unit_tests'])==unit_expected
(OUT/'test-results.json').write_text(json.dumps(cases,indent=2)+'\n',encoding='utf-8')
source_files=sorted([p for p in (ROOT/'apps/web/src').rglob('*') if p.is_file()]+[ROOT/'apps/web/package.json',ROOT/'package.json',ROOT/'package-lock.json'])
result={
 'recorded_on':'2026-11-21','milestone':'CR-002 frontend first','status':'PASS_FOR_FRONTEND_REVIEW',
 'checks':{'typescript':'PASS','production_build':'PASS','local_workflow_tests':{'passed':unit_expected,'failed':0},'browser_tests_against_next_start':{'passed':browser_expected,'failed':0},'automated_accessibility':'PASS on dashboard, mobile properties, login, cash-entry dialog and reports (WCAG 2 A/AA and WCAG 2.1 AA axe rules); not a full manual accessibility certification','lockfile_dry_run':'PASS; actual clean registry installation unavailable in sandbox','source_traceability':trace,'production_loopback_capture':capture,'browser_print_pdf':'PASS; sample-invoice-print.pdf'},
 'full_source_requirement_acceptance':False,'backend_development_started':False,'production_deployed':False,
 'remote_ci_executed':False,'registry_audit_pass_asserted':False,
 'original_phase_counts':{'total':11,'completed':1,'completed_numbers':[0],'remaining':10,'remaining_numbers':list(range(1,11))},
 'frontend_milestone_complete':True,'user_acceptance':'AWAITING_REVIEW',
 'source_file_hashes':{str(p.relative_to(ROOT)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in source_files}
}
(OUT/'validation.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
print(f'Frontend delivery verified: {unit_expected} unit + {browser_expected} browser tests; source/archive hashes unchanged.')
