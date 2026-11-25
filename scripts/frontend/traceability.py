"""Produce a frontend evidence overlay without rewriting approved baseline records."""
from pathlib import Path
import csv,json,re,hashlib
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/frontend'
OUT.mkdir(exist_ok=True)
def read_csv(name):
 with (ROOT/name).open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
requirements=read_csv('docs/implementation/phase-0/requirements.csv')
backlog=read_csv('docs/implementation/phase-0/backlog.csv')
mapping={
 'AUTH':('login;forgot-password;reset-password;invitation;team','components/application.tsx;components/store.tsx;components/operations.tsx'),
 'OWN':('properties/:id','components/editors.tsx;components/portfolio.tsx;lib/domain.ts'),
 'PROP':('properties;properties/:id','components/portfolio.tsx;components/editors.tsx;lib/adapter.ts'),
 'TEN':('tenants;tenants/:id;profile;dashboard','components/portfolio.tsx;components/editors.tsx;components/operations.tsx'),
 'LEASE':('leases;leases/:id','components/portfolio.tsx;components/editors.tsx;lib/domain.ts'),
 'BILL':('invoices;invoices/:id','components/finance.tsx;components/editors.tsx;lib/domain.ts;lib/adapter.ts'),
 'PAY':('payments;payments/:id','components/finance.tsx;components/editors.tsx;lib/adapter.ts'),
 'DEP':('deposits','components/finance.tsx;components/editors.tsx;lib/adapter.ts'),
 'MOVE':('move-outs','components/finance.tsx;components/editors.tsx;lib/adapter.ts'),
 'REN':('leases/:id;deposits','components/portfolio.tsx;components/editors.tsx;lib/adapter.ts'),
 'EXP':('expenses;approvals','components/finance.tsx;components/editors.tsx;lib/adapter.ts'),
 'NOT':('notifications','components/operations.tsx;lib/adapter.ts'),
 'REP':('dashboard;reports','components/portfolio.tsx;components/operations.tsx;lib/reports.ts'),
 'AUD':('audit','components/operations.tsx;lib/adapter.ts'),
 'FILE':('leases;tenants;expenses;move-outs','components/ui.tsx;components/editors.tsx'),
 'ACC':('accounts;team;dashboard','components/application.tsx;components/store.tsx;lib/domain.ts;lib/adapter.ts'),
 'SHR':('reports','components/operations.tsx;lib/reports.ts;lib/domain.ts')
}
backend_only={'AUTH-002','AUTH-004','AUD-005','FILE-004','ACC-005','PAY-015','NOT-012','NOT-014'}
tests={}
for path in ['apps/web/tests/domain.test.ts','apps/web/e2e/frontend.spec.ts','apps/web/e2e/workflows.spec.ts']:
 text=(ROOT/path).read_text(encoding='utf-8')
 for match in re.finditer(r"test\(\s*['\"]([^'\"]+)['\"]",text):
  title=match.group(1)
  for prefix,numbers in re.findall(r'([A-Z]+)-(\d{3}(?:/\d{3})*)',title):
   for number in numbers.split('/'):tests.setdefault(prefix+'-'+number,[]).append(path+' :: '+title)
rows=[]
for req in requirements:
 rid=req['requirement_id'];prefix=rid.split('-')[0]
 routes,code=mapping[prefix]
 disposition=req['launch_disposition']
 deferred='deferred' in disposition or disposition=='future_excluded'
 status='DEFERRED_BY_APPROVED_BASELINE' if deferred else 'BACKEND_ONLY_PENDING' if rid in backend_only else 'FRONTEND_IMPLEMENTED_BACKEND_PENDING'
 note='Frontend view and local sample interaction only; full requirement acceptance requires backend/integration evidence.'
 if deferred:note='No launch feature asserted; approved disposition retained: '+disposition
 if rid in backend_only:note='Server/provider enforcement is outside this milestone; handoff documented. No implementation acceptance claimed.'
 if prefix=='FILE' or rid=='TEN-014':note='File selection and filename metadata UI only. No actual upload, quarantine, secure storage or protected retrieval.'
 if rid=='REP-010':note='CSV download and browser Print / Save as PDF for scoped on-screen sample data. No server PDF service.'
 if rid=='AUTH-009':note='Recovery and password validation UI only. No reset token, email or password storage.'
 rows.append({'requirement_id':rid,'source_statement':req['source_statement'],'work_packages':req['work_packages'],'baseline_launch_disposition':disposition,'frontend_status':status,'routes':routes,'source_files':';'.join('apps/web/src/'+x for x in code.split(';')),'test_references':';'.join(tests.get(rid,[])),'full_requirement_acceptance':'PENDING_BACKEND_AND_INTEGRATION','scope_note':note})
with (OUT/'requirements-coverage.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
ui_packages={'LP-06','LP-11','LP-13','LP-14','LP-15','LP-16','LP-17','LP-18','LP-19','LP-20','LP-21','LP-23','LP-24','LP-27','LP-29','LP-30','LP-32','LP-35','LP-36','LP-37','LP-38','LP-39','LP-40'}
wp=[]
for b in backlog:
 n=b['work_package']
 wp.append({'work_package':n,'original_phase':b['phase'],'title':b['title'],'frontend_delivery':'UI_PORTION_DELIVERED' if n in ui_packages else 'LOCAL_PREVIEW_RULE_ONLY' if n in {'LP-22','LP-25','LP-26','LP-28','LP-31'} else 'PHASE_0_BASELINE_COMPLETE' if b['phase']=='0' else 'DEFERRED_BACKEND_OR_RELEASE','integrated_work_package_acceptance':'BASELINE_COMPLETED' if b['phase']=='0' else 'NOT_COMPLETE_BACKEND_EVIDENCE_REQUIRED','requirements':b['requirements']})
with (OUT/'work-packages.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(wp[0]));w.writeheader();w.writerows(wp)
assert len({r['requirement_id'] for r in rows})==len(requirements)
manifest=json.loads((ROOT/'docs/implementation/phase-0/source-manifest.json').read_text())
archive=json.loads((ROOT/'Old_Versions/archive-manifest.json').read_text())
checks=[]
for item in manifest['sources']:
 p=ROOT/item['path'];checks.append({'path':item['path'],'matches':hashlib.sha256(p.read_bytes()).hexdigest()==item['sha256']})
for item in archive['entries']:
 p=ROOT/item['archived_path'];checks.append({'path':item['archived_path'],'matches':hashlib.sha256(p.read_bytes()).hexdigest()==item['sha256']})
assert all(x['matches'] for x in checks),[x for x in checks if not x['matches']]
result={'requirement_rows':len(rows),'work_package_rows':len(wp),'source_and_archive_hash_checks':len(checks),'all_unchanged':True,'frontend_status_counts':{status:sum(r['frontend_status']==status for r in rows) for status in sorted({r['frontend_status'] for r in rows})},'full_requirement_acceptance':'No source requirement marked accepted by frontend-only evidence.'}
(OUT/'traceability-validation.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result,indent=2))
