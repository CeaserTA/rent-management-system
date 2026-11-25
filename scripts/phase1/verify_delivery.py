"""Validate Phase 1 evidence and source preservation without rewriting approved baselines."""
from pathlib import Path
import csv,hashlib,json,re
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/phase-1'
def read(p):return (ROOT/p).read_text(encoding='utf-8-sig')
checks=[]
for x in json.loads(read('docs/implementation/phase-0/source-manifest.json'))['sources']:
 checks.append({'path':x['path'],'matches':hashlib.sha256((ROOT/x['path']).read_bytes()).hexdigest()==x['sha256']})
for x in json.loads(read('Old_Versions/archive-manifest.json'))['entries']:
 checks.append({'path':x['archived_path'],'matches':hashlib.sha256((ROOT/x['archived_path']).read_bytes()).hexdigest()==x['sha256']})
assert len(checks)==53 and all(x['matches'] for x in checks),'Source/archive changed'
source=list(csv.DictReader(read('docs/implementation/phase-0/requirements.csv').splitlines()))
backlog=list(csv.DictReader(read('docs/implementation/phase-0/backlog.csv').splitlines()))
notes={
'AUTH-001':('local_foundation_verified','Login, rate limit and user/session disablement. Provisioning/invitations in later phases.'),
'AUTH-002':('local_foundation_verified','JWT, refresh rotation/reuse, CSRF/origin and revocation; browser restoration.'),
'AUTH-003':('schema_only_later_workflow','Seeded staff contexts only; invitation/manage APIs remain Phase 2.'),
'AUTH-004':('local_foundation_verified','Current membership/grant/parent/sensitivity policy on foundation routes.'),
'AUTH-005':('partial_foundation','Explicit account membership selection; ownership parties remain later.'),
'AUTH-006':('synthetic_relationship_verified','Synthetic tenant links tested; real tenant invitation/record workflow is Phase 4.'),
'AUTH-007':('partial_foundation','Tenant/staff file parents isolated; rental domain routes remain later.'),
'AUTH-008':('partial_foundation','Identity/session/context events recorded; future permission changes still require audit.'),
'AUTH-009':('local_core_verified_live_delivery_pending','Generic recovery, expiry/single use/session revocation; injected test delivery, live SMTP pending.'),
'AUTH-010':('deferred_by_final_R10','No MFA implemented; approved source disposition retained.'),
'AUD-001':('partial_foundation','Foundation mutation, audit, outbox and replay in a real transaction.'),
'AUD-002':('later_financial_phases','No financial posting or correction backend exists yet.'),
'AUD-003':('partial_foundation','Account-scoped command substrate only; listed domain operations remain later.'),
'AUD-004':('partial_foundation','Actor/action/target/time/request/process fields provided; domain safe change details remain later.'),
'AUD-005':('local_foundation_verified','Runtime cannot update audit or assume migration role; database append-only protection.'),
'FILE-001':('partial_foundation_live_scan_pending','Synthetic PDF/local store flow; test scanner; lease linkage remains later.'),
'FILE-002':('later_financial_phases','Generic infrastructure only; payment/expense evidence integration remains later.'),
'FILE-003':('local_foundation_verified','Actual HTTP account/parent/sensitivity/ticket checks; revoked/stale contexts fail closed.'),
'FILE-004':('adapter_implemented_live_S3_pending','Real private local adapter; S3 SDK adapter not tested against a real provider.'),
'FILE-005':('local_metadata_foundation','Metadata/version/uploader/time persisted; final domain presentation remains later.'),
'ACC-001':('partial_foundation','Two independently isolated synthetic accounts; real provisioning remains Phase 2.'),
'ACC-002':('partial_foundation','Files, audit, idempotency and job event scope tested; other listed domains remain later.'),
'ACC-003':('schema_foundation','Principal/member constraints and synthetic optional staff; management later.'),
'ACC-004':('partial_foundation','Revocation enforced on existing tokens/replays; invitation/revocation workflow later.'),
'ACC-005':('partial_foundation','RLS/composite FKs, account-aware consumer and HTTP guards; broker/exports remain open.'),
'ACC-006':('local_foundation_verified','Authorized context selection and clearing browser scoped state.'),
'ACC-007':('later_ownership_phase','No property/ownership backend in Phase 1.'),
'ACC-008':('later_ownership_phase','No ownership-derived access exists; explicit grants are the foundation.'),
'ACC-009':('later_membership_ownership_phases','Audit infrastructure present, change workflows not implemented.'),
'ACC-010':('partial_foundation','Operator grant separated from portfolio access; no signup; provisioning Phase 2.'),
'ACC-011':('later_ownership_phase','Operating landlord ownership/share enforcement belongs to property/ownership phase.')
}
tests=[]
for p in ['apps/api/tests/unit.cjs','apps/api/tests/integration.cjs','apps/api/tests/adapters.cjs','apps/web/e2e-foundation/foundation.spec.ts']:
 tests += [{'file':p,'title':m.group(1)} for m in re.finditer(r"test\(\s*'([^']+)'",read(p))]
rows=[]
for r in source:
 rid=r['requirement_id']
 if rid not in notes:continue
 state,note=notes[rid]
 tagged=[t for t in tests if rid in t['title']]
 rows.append({'requirement_id':rid,'source_file':r['source_file'],'source_statement':r['source_statement'],'source_work_packages':r['work_packages'],'phase_1_work_packages':';'.join(w for w in r['work_packages'].split(';') if w in {'LP-06','LP-07','LP-08','LP-09','LP-10','LP-11','LP-12'}),'foundation_status':state,'implementation_note':note,'directly_tagged_tests':';'.join(t['file']+' :: '+t['title'] for t in tagged),'source_requirement_accepted':False})
assert len(rows)==31
with (OUT/'requirements-coverage.csv').open('w',newline='',encoding='utf-8') as f:
 w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
wp=[]
for b in backlog:
 if b['work_package'] not in {'LP-06','LP-07','LP-08','LP-09','LP-10','LP-11','LP-12'}:continue
 wp.append({**b,'phase_1_status':'local_foundation_delivered_integrated_gate_open','current_evidence':'docs/implementation/phase-1/validation.json;REPORT.md;GATES.md'})
with (OUT/'work-packages.csv').open('w',newline='',encoding='utf-8') as f:
 w=csv.DictWriter(f,fieldnames=wp[0].keys());w.writeheader();w.writerows(wp)
assert len(wp)==7
v=json.loads((OUT/'validation.json').read_text())
assert v['gate']=='G1_INCOMPLETE' and v['phase_2_started'] is False
for item in v['automated_checks']:
 if item.get('node_test_log'):
  log=read(item['node_test_log']);passed=re.search(r'pass (\d+)',log);failed=re.search(r'fail (\d+)',log)
  assert passed and failed and int(passed.group(1))==item['passed'] and int(failed.group(1))==0,item['name']
 if item.get('python_test_log'):
  log=read(item['python_test_log']);assert f"Ran {item['passed']} tests" in log and re.search(r'\nOK\s*$',log),item['name']
 if item.get('playwright_result'):
  result=json.loads(read(item['playwright_result']));assert result['stats']['expected']==item['passed'] and result['stats']['unexpected']==0 and result['stats']['flaky']==0,item['name']
(OUT/'source-integrity.json').write_text(json.dumps({'checks':checks,'total':len(checks),'all_unchanged':True},indent=2)+'\n')
print('PASS: 53 unchanged source/archive hashes; 31 requirement overlays; 7 work packages; declared test evidence verified. No source requirement accepted by foundation-only evidence.')
