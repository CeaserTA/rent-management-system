"""Verify Phase 6 local evidence and regenerate delivery traceability overlays."""
from pathlib import Path
import csv, hashlib, json, re
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/phase-6'
def read(p):return (ROOT/p).read_text(encoding='utf-8-sig')
def hashed(p):return hashlib.sha256((ROOT/p).read_bytes()).hexdigest()
checks=[]
for x in json.loads(read('docs/implementation/phase-0/source-manifest.json'))['sources']:
    checks.append({'path':x['path'],'matches':hashed(x['path'])==x['sha256']})
for x in json.loads(read('Old_Versions/archive-manifest.json'))['entries']:
    checks.append({'path':x['archived_path'],'matches':hashed(x['archived_path'])==x['sha256']})
assert len(checks)==53 and all(x['matches'] for x in checks),'Approved source/archive changed'
(OUT/'source-integrity.json').write_text(json.dumps({'total':53,'all_unchanged':True,'checks':checks},indent=2)+'\n',encoding='utf-8')
notes={}
def note(rid,state,text):notes[rid]=(state,text)
for n in range(1,18):
    note(f'LEASE-{n:03d}','local_regression_verified_cross_phase','Existing scoped lease/terms/occupancy/identity/document/amendment/renewal/move-out checks regress. Actual invoice posting consumes committed effective terms; payment/deposit/financial closure remains Phase 7.')
note('LEASE-007','local_billing_verified','Original-anchor five-cycle calculator plus actual canonical posting, calendar/leap/clamp/proration/half-up evidence.')
note('LEASE-009','local_fee_assessment_verified_allocations_later','Fixed/percentage one-time fee after grace on current unpaid rent; permanent marker including waiver and zero rounding. Real allocations arrive in Phase 7.')
note('LEASE-010','expected_deposit_only','Contractual expectation unchanged; actual held/received/refund ledger remains Phase 7.')
note('LEASE-011','metadata_only_advance_funds_later','No actual advance receipt or reservation fabricated from contract metadata.')
for n in range(1,17):
    note(f'BILL-{n:03d}','local_software_verified_live_operations_deferred','Committed actual lease invoices; original calculation snapshots/lines; immutable signed approved adjustments; property-local date filters, scope, idempotency and durable catch-up. See individually tagged tests and API contract.')
note('BILL-002','native_scheduler_verified_live_queue_deferred','Actual running API timer observed persisted work completion. Native worker replacement, outbox duplicates/rollback and >100-period/>20-lease continuations verified locally; queue transport fixture is not live Redis acceptance.')
note('BILL-006','charges_adjustments_verified_payment_integration_phase_7','Rent/additional/late charges, approved corrections and collectible balance persisted. net_allocated=0 until actual Phase 7 ledger; amountPaid is not editable and no cash received is asserted.')
note('BILL-009','dimensions_verified_paid_integration_phase_7','Independent document/payment/delinquency dimensions; zero collectible settled rather than cash paid. Partial+overdue pure calculator tests pass; persisted partial/paid allocation behavior remains Phase 7.')
note('BILL-015','approved_adjustments_verified_allocations_phase_7','Immutable original lines plus approved adjustment projection. Valid payment allocation/reversal lineage is intentionally not implemented until LP-28.')
note('BILL-016','filters_verified_payment_populations_phase_7','Current property/tenant/lease/document/payment/due-date filters and complete authorized pagination verified. Real paid/part-paid populations depend on Phase 7 allocations.')
for n in range(1,12):
    note(f'REP-{n:03d}','partial_view_only_reports_phase_9','Scoped invoice list/history/calculation and existing lease/property visibility; actual collections/expense/ownership financial summaries, issued PDF/CSV and complete reports remain later financial/reporting phases.')
note('REP-009','partial_invoice_filters_verified','Invoice account/property/lease/tenant/document/payment/due range filters verified; ownership-party report filters and exported reports remain Phase 9.')
for rid in ['AUTH-004','AUTH-007','ACC-002','ACC-005','ACC-006','TEN-009','TEN-012','OWN-008','AUD-001','AUD-003','AUD-005']:
    note(rid,'local_invoice_boundary_verified_cross_phase','Tagged billing tests cover account/tenant/co-owner/current-grant/context/audit boundaries; unchanged broader requirements keep prior/later evidence separately.')
source=list(csv.DictReader(read('docs/implementation/phase-0/requirements.csv').splitlines()))
backlog=list(csv.DictReader(read('docs/implementation/phase-0/backlog.csv').splitlines()))
packages={'LP-25','LP-26','LP-27'}
required={r['requirement_id'] for r in source if packages & set(r['work_packages'].split(';'))}
assert required<=notes.keys(),required-notes.keys()
tests=[]
for p in ['apps/api/tests/billing-calculator.cjs','apps/api/tests/billing.cjs','apps/web/e2e-foundation/invoices.spec.ts','apps/api/tests/leases.cjs']:
    tests.extend({'file':p,'title':m.group(1)} for m in re.finditer(r"test\(\s*'([^']+)'",read(p)))
rows=[]
for r in source:
    rid=r['requirement_id']
    if rid not in notes:continue
    state,explanation=notes[rid]
    tagged=[t for t in tests if re.search(r'(?<![A-Z0-9-])'+re.escape(rid)+r'(?![A-Z0-9])',t['title'])]
    rows.append({'requirement_id':rid,'source_file':r['source_file'],'source_statement':r['source_statement'],'source_work_packages':r['work_packages'],'phase_6_source_work_packages':';'.join(p for p in r['work_packages'].split(';') if p in packages),'affected_phase_6_work_packages':'LP-25;LP-26;LP-27','phase_6_status':state,'implementation_note':explanation,'directly_tagged_tests':';'.join(t['file']+' :: '+t['title'] for t in tagged),'source_requirement_accepted':False})
assert len(rows)==len(notes)
with (OUT/'requirements-coverage.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
work=[{**r,'phase_6_status':'local_software_complete_for_review_live_operations_deferred','current_evidence':'docs/implementation/phase-6/validation.json;REPORT.md;API_CONTRACT.md','delivery_accepted':False} for r in backlog if r['work_package'] in packages]
assert len(work)==3
with (OUT/'work-packages.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=work[0].keys());w.writeheader();w.writerows(work)
v=json.loads(read('docs/implementation/phase-6/validation.json'))
assert v['phase']==6 and v['status']=='LOCAL_SOFTWARE_COMPLETE_FOR_REVIEW'
assert not v['phase_7_started'] and not v['production_deployed'] and not v['docker_executed']
assert not v['source_requirements_accepted'] and v['user_acceptance']=='pending_user_review'
assert not v['payments_implemented'] and v['real_service_acceptance']=='DEFERRED_BY_USER_NOT_PASSED'
total=0
for item in v['automated_checks']:
    total+=item['passed']
    if item.get('node_test_log'):
        log=read(item['node_test_log'])
        assert re.search(r'pass '+str(item['passed'])+r'\s',log) and re.search(r'fail 0\s',log),item['name']
    else:
        stats=json.loads(read(item['playwright_result']))['stats']
        assert stats['expected']==item['passed'] and stats['unexpected']==stats['flaky']==stats['skipped']==0,item['name']
assert total==v['automated_cases_passed']==262
for item in v['evidence_artifacts']+v['implementation_artifacts']:
    assert hashed(item['path'])==item['sha256'],item['path']
restore=v['restore_verification']
assert restore['status']=='PASS_LOCAL_DEVELOPMENT_ONLY' and restore['originalDatabaseUnmodified'] and restore['snapshotConsistent']
assert len(restore['rowCounts'])==42 and restore['identityRowsDecrypted']>0 and restore['cleanFilesVerified']>0 and not restore['coldKeyRecovery']
for table in ['billing_periods','rent_invoices','invoice_lines','invoice_adjustments','invoice_correction_requests','late_fee_assessments','invoice_events','billing_work']:
    assert restore['rowCounts'][table]>0,table
assert v['restore_concurrency']['writesObservedDuringDump']>0
rt=v['runtime']
assert rt['apiLive']['status']==200 and rt['readiness']['status']==503
assert len(rt['billingPaths'])==rt['billingOperationCount']==10
assert len(rt['leasePaths'])==13 and rt['leaseOperationCount']==17
assert len(rt['rls'])==29 and all(x['relforcerowsecurity'] and x['relrowsecurity'] for x in rt['rls'])
assert v['native_timer']['observedRunningApiTimer'] and v['native_timer']['canonicalInvoiceCountUnchanged']
assert not v['native_timer']['queueTransportAcceptance']
previous=json.loads(read('docs/implementation/phase-5/validation.json'))['runtime']['migrations']
for item in previous+rt['migrations']:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
assert len(rt['migrations'])==11
status=json.loads(read('docs/implementation/status.json'))
assert status['current_phase']==6 and not status['next_phase_started']
assert status['software_completed_phases']==list(range(7)) and status['remaining_phases']==list(range(7,11))
assert status['remaining_phase_count']==4 and status['implementation_phase_count']==11
assert status['lease_milestone']['acceptance']=='approved_by_user'
assert status['billing_milestone']['acceptance']=='awaiting_user_review'
assert status['integrated_gates_passed']==[0] and not status['development_constraints']['local_docker_allowed']
release=json.loads(read('docs/implementation/release/deferred-checks.json'))
assert release['execution_phase']==10 and all(x['state'] in {'not_run','not_passed'} for x in release['items'])
print('PASS: 53 source/archive hashes; '+str(len(rows))+' requirement overlays; LP-25–LP-27; 262 local cases/evidence hashes; eleven migrations; 11 phases, 7 local software deliveries, 4 remaining. Phase 7 not started; live gates unpassed.')
