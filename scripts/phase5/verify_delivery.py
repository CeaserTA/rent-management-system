"""Verify Phase 5 evidence and write traceability overlays without rewriting approved sources."""
from pathlib import Path
import csv
import hashlib
import json
import re

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/phase-5'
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
for n in range(1,13):
 note(f'PROP-{n:03d}','local_regression_verified','Existing property/unit/sole-joint ownership/reservation checks regress; actual lease occupancy now appears in unit lists, counts and filters. Open physical possession remains occupied after contractual expiry.')
note('PROP-010','future_excluded','No maintenance module; only the approved operational move-out inspection/repair readiness flag.')
for n in range(1,18):
 note(f'LEASE-{n:03d}','local_software_verified','Scoped actual lease drafts, immutable saved revisions, current authorization/version/idempotency, one tenant/unit/account/currency, five-cycle terms and schedule preview. Individual tagged checks identify direct evidence.')
note('LEASE-007','terms_preview_verified_posting_phase_6','Five anchored weekly/calendar cycles, due-day clamp, grace, explicit actual-days/no-proration and decimal-string previews; actual billing posting/catch-up remains Phase 6.')
note('LEASE-009','configuration_verified_assessment_phase_6','Strict disabled/fixed/percentage one-time late-fee configuration; recurring daily fees rejected. Invoice/grace assessment remains Phase 6.')
note('LEASE-010','expected_deposit_verified_ledger_phase_7','Separate contractual expectation account/current effective terms; held/outstanding null, not fabricated zero receipts.')
note('LEASE-011','agreement_metadata_verified_cash_later','Advance periods recorded as contract metadata only; actual cash/designated future funds remain Phase 7.')
note('LEASE-012','local_projection_verified_financial_closure_later','Draft/cancelled plus calendar-derived scheduled/active/expired; committed termination requires later financial closure and is blocked now.')
note('LEASE-013','local_private_document_contract_verified','Actual standard lease parent, clean attachment and current own-tenant/explicit documents grants; test scanner double distinct from native unavailable-scanner quarantine.')
note('LEASE-014','linked_terms_renewal_verified_deposit_movement_later','Adjacent same-tenant/unit/account/currency successor, unique committed predecessor and unchanged old terms. No cash or deposit transfer invented; transfer ledger is LP-31.')
note('LEASE-015','moveout_framework_verified_final_closure_later','Operational process/evidence/checklist initiated for a committed lease; final termination/closure intentionally blocked until LP-31/LP-32.')
note('LEASE-017','local_expiry_visibility_verified','Property-calendar expiry/scheduled/expired projection and explicit expiry-on-or-before filtering; SMS is not added.')
for n in range(1,9):
 note(f'DEP-{n:03d}','later_financial_phase_7','Deposit receipts/deductions/refunds/transfers/held reconciliation and final financial settlement remain LP-31/LP-32.')
note('DEP-001','local_expected_deposit_verified','Initial contractual deposit account and current effective expected amount derived from immutable terms.')
note('DEP-006','expected_account_separation_verified_ledger_later','Expected deposits are separate from rent; no received deposit is treated as income or posted by renewal.')
note('DEP-007','expected_only_ledger_phase_7','Shows contractual expectation; actual received/held/outstanding/transaction history remains unimplemented and null.')
note('DEP-008','closure_block_verified_settlement_later','Deposit check cannot be marked passed or release occupancy without actual financial ledger/review.')
for n in range(1,10):
 note(f'MOVE-{n:03d}','framework_only_final_closure_phase_7','Notice/actual vacating/inspection/keys/notes and versioned checks prepared. Financial checks stay blocked; actual closure/vacancy depends on LP-31/LP-32.')
note('MOVE-001','local_operational_framework_verified','Authorized move-out initiation/upsert for a committed lease; no lifecycle or financial shortcut.')
note('MOVE-002','local_operational_dates_verified','Notice/intended/actual dates validated against start, order and property-local today; future actual vacating rejected.')
note('MOVE-006','partial_operational_notes_verified','Operational actual-vacating/inspection/keys/notes retained with event/audit. Final outcome/completion and financial evidence remain later; lease document boundary available.')
note('MOVE-008','local_false_vacancy_guard_verified','Expiry/notice/operational readiness cannot release the occupied unit; HTTP and independent database completion/block guards tested.')
note('MOVE-009','local_readiness_flag_verified','Records inspection/repair-required or reviewed-ready operational flag; no maintenance module.')
for n in range(1,6):
 note(f'REN-{n:03d}','local_linked_history_verified','Renewal creates adjacent same-tenant/unit/account/currency draft; activation excludes duplicate/overlapping successors and preserves original terms/events. Actual deposit carryover remains Phase 7.')
for n in range(1,6):
 note(f'FILE-{n:03d}','local_regression_verified_live_services_deferred','Existing local private metadata/storage abstraction and account/parent checks regress; actual S3/ClamAV acceptance remains final phase.')
note('FILE-001','local_lease_copy_contract_verified','Clean/infected/unavailable scanner contracts and actual lease-parent copy attachment; native browser stays quarantined, can retry scanning and cannot share/download until clean.')
note('FILE-002','later_financial_phases','Payment receipt/expense evidence belongs to its actual financial modules.')
note('FILE-003','local_lease_copy_boundary_verified','Own tenant only attached clean standard lease files; explicit member documents grants; generic files/co-owner/foreign account grants insufficient. Ticket revoked by context-version change.')
for rid in ['AUTH-004','AUTH-005','AUTH-006','AUTH-007','AUTH-008','ACC-002','ACC-005','ACC-006','TEN-009','TEN-011','TEN-012','TEN-013','OWN-008','AUD-001','AUD-002','AUD-003','AUD-004','AUD-005','REP-001','REP-006','REP-011']:
 note(rid,'partial_cross_phase','Current lease/portal/identity/permission/history/audit/physical-occupancy boundaries verified by tagged tests; later invoice/funds/closure/reports and live operations remain open.')
note('TEN-009','lease_history_verified_invoice_payment_later','Actual own/staff-authorized lease history now connected; invoice/payment history waits for Phases 6/7.')
note('TEN-013','local_activation_recheck_verified','Current-document identity/exception checked after account locking; actual expiry during lock wait and replacement of verified revision both deny lease activation.')
note('OWN-008','local_sensitive_lease_denial_verified','Co-owner property access/percentage or injected bad lease grant cannot read private leases/documents.')
note('AUD-002','later_financial_phases','No financial posting, refund, reversal, write-off or deposit transfer introduced.')
note('REP-001','local_occupancy_projection_verified','Property/unit occupied/vacant/reserved counts include committed physical holds and approved filters; no financial dashboard invented.')
note('REP-006','local_expiry_portion_verified','Actual lease expiry filtering and linked renewal/history visibility; issued report/PDF/CSV remains Phase 9.')
source=list(csv.DictReader(read('docs/implementation/phase-0/requirements.csv').splitlines()))
backlog=list(csv.DictReader(read('docs/implementation/phase-0/backlog.csv').splitlines()))
required={r['requirement_id'] for r in source if {'LP-21','LP-22','LP-23','LP-24'} & set(r['work_packages'].split(';'))}
assert required<=notes.keys(),required-notes.keys()
tests=[]
for p in ['apps/api/tests/leases.cjs','apps/web/e2e-foundation/leases.spec.ts','apps/api/tests/properties.cjs','apps/api/tests/tenants.cjs','apps/api/tests/accounts.cjs','apps/api/tests/integration.cjs','apps/web/e2e-foundation/tenants.spec.ts','apps/web/e2e-foundation/foundation.spec.ts']:
    tests.extend({'file':p,'title':m.group(1)} for m in re.finditer(r"test\(\s*'([^']+)'",read(p)))
rows=[]
for r in source:
    rid=r['requirement_id']
    if rid not in notes:continue
    state,note=notes[rid]
    tagged=[t for t in tests if re.search(r'(?<![A-Z0-9-])'+re.escape(rid)+r'(?![A-Z0-9])',t['title'])]
    rows.append({'requirement_id':rid,'source_file':r['source_file'],'source_statement':r['source_statement'],'source_work_packages':r['work_packages'],'phase_5_source_work_packages':';'.join(p for p in r['work_packages'].split(';') if p in {'LP-21','LP-22','LP-23','LP-24'}),'affected_phase_5_work_packages':'LP-21;LP-22;LP-23;LP-24','phase_5_status':state,'implementation_note':note,'directly_tagged_tests':';'.join(t['file']+' :: '+t['title'] for t in tagged),'source_requirement_accepted':False})
assert len(rows)==len(notes)
with (OUT/'requirements-coverage.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
packages=[{**r,'phase_5_status':'local_software_complete_for_review_live_operations_deferred','current_evidence':'docs/implementation/phase-5/validation.json;REPORT.md;API_CONTRACT.md','delivery_accepted':False} for r in backlog if r['work_package'] in {'LP-21','LP-22','LP-23','LP-24'}]
assert len(packages)==4
with (OUT/'work-packages.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=packages[0].keys());w.writeheader();w.writerows(packages)

v=json.loads(read('docs/implementation/phase-5/validation.json'))
assert v['phase']==5 and v['status']=='LOCAL_SOFTWARE_COMPLETE_FOR_REVIEW'
assert not v['phase_6_started'] and not v['production_deployed'] and not v['docker_executed']
assert not v['source_requirements_accepted'] and v['user_acceptance']=='pending_user_review'
assert v['real_service_acceptance']=='DEFERRED_BY_USER_NOT_PASSED'
total=0
for item in v['automated_checks']:
    total+=item['passed']
    if item.get('node_test_log'):
        log=read(item['node_test_log'])
        assert re.search(r'pass '+str(item['passed'])+r'\s',log) and re.search(r'fail 0\s',log),item['name']
    else:
        stats=json.loads(read(item['playwright_result']))['stats']
        assert stats['expected']==item['passed'] and stats['unexpected']==stats['flaky']==stats['skipped']==0,item['name']
assert total==v['automated_cases_passed']==210
for item in v['evidence_artifacts']+v['implementation_artifacts']:
    assert hashed(item['path'])==item['sha256'],item['path']
restore=v['restore_verification']
assert restore['status']=='PASS_LOCAL_DEVELOPMENT_ONLY' and restore['originalDatabaseUnmodified']
assert restore['identityRowsDecrypted']>0 and restore['cleanFilesVerified']>0 and not restore['coldKeyRecovery']
for table in ['leases','lease_terms_versions','lease_events','lease_attachments','deposit_accounts','move_outs','move_out_checks','tenants','tenant_identity_documents','identity_verifications','identity_exceptions','tenant_identity_attachments','tenant_portal_invitations','tenant_portal_deliveries']:
    assert restore['rowCounts'][table]>0,table
assert v['runtime']['apiLive']['status']==200 and v['runtime']['readiness']['status']==503
assert len(v['runtime']['tenantPaths'])==17 and v['runtime']['tenantOperationCount']==21
assert len(v['runtime']['leasePaths'])==12 and v['runtime']['leaseOperationCount']==16
assert len(v['runtime']['rls'])==20 and all(x['relforcerowsecurity'] and x['relrowsecurity'] for x in v['runtime']['rls'])
previous=json.loads(read('docs/implementation/phase-4/validation.json'))['runtime']['migrations']
for item in previous:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
assert len(v['runtime']['migrations'])==9
for item in v['runtime']['migrations']:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
status=json.loads(read('docs/implementation/status.json'))
assert status['current_phase']==5 and not status['next_phase_started']
assert status['software_completed_phases']==list(range(6)) and status['remaining_phases']==list(range(6,11))
assert status['remaining_phase_count']==5 and status['implementation_phase_count']==11
assert status['account_milestone']['acceptance']=='approved_by_user'
assert status['tenant_milestone']['acceptance']=='approved_by_user'
assert status['integrated_gates_passed']==[0] and not status['development_constraints']['local_docker_allowed']
release=json.loads(read('docs/implementation/release/deferred-checks.json'))
assert release['execution_phase']==10 and all(x['state'] in {'not_run','not_passed'} for x in release['items'])
print('PASS: 53 source/archive hashes; '+str(len(rows))+' requirement overlays; LP-21–LP-24; 210 local cases/evidence hashes; nine migrations; 11 phases, 6 local software deliveries, 5 remaining. Phase 6 not started; live gates unpassed.')
