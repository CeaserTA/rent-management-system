"""Verify Phase 3 local evidence and write traceability overlays, without changing approved sources."""
from pathlib import Path
import csv
import hashlib
import json
import re

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/phase-3'
def read(p):return (ROOT/p).read_text(encoding='utf-8-sig')
def hashed(p):return hashlib.sha256((ROOT/p).read_bytes()).hexdigest()
checks=[]
for x in json.loads(read('docs/implementation/phase-0/source-manifest.json'))['sources']:
    checks.append({'path':x['path'],'matches':hashed(x['path'])==x['sha256']})
for x in json.loads(read('Old_Versions/archive-manifest.json'))['entries']:
    checks.append({'path':x['archived_path'],'matches':hashed(x['archived_path'])==x['sha256']})
assert len(checks)==53 and all(x['matches'] for x in checks),'Approved source/archive changed'
(OUT/'source-integrity.json').write_text(json.dumps({'total':53,'all_unchanged':True,'checks':checks},indent=2)+'\n',encoding='utf-8')

notes={
'PROP-001':('local_software_verified','Actual account-scoped create/read/edit/activate/archive, strict body, idempotency, version and permission checks.'),
'PROP-002':('local_software_verified','Name/type/address/country; currency/timezone defaults inherited from account and validated.'),
'PROP-003':('local_software_verified','Apartment building, single-family, commercial, compound and other.'),
'PROP-004':('local_software_verified','Configured currency precision; unit/committed history locks currency/timezone; property-local activation date tested across opposite timezones.'),
'PROP-005':('local_software_verified','Actual scoped unit CRUD/archive and reservation controls.'),
'PROP-006':('local_software_verified','Same-account property/currency composite FK; unit cannot be moved.'),
'PROP-007':('local_software_verified','Unique normalized name; optional floor/wing, bedrooms and decimal bathrooms.'),
'PROP-008':('local_defaults_verified','Nonnegative decimal-string base rent/deposit defaults; configured precision checked without binary floating-point calculations. No financial posting.'),
'PROP-009':('reservation_projection_verified_leases_later','Current date/expiry reservation projection; no editable occupancy input. Real occupied/physical lease projection is Phase 5.'),
'PROP-010':('future_optional_state_not_implemented','No maintenance module or maintenance state added.'),
'PROP-011':('reservation_exclusion_verified_leases_later','Actual database overlap exclusion for reservation blocks, including concurrent requests; actual lease source/exclusion integration remains Phase 5.'),
'PROP-012':('local_property_filters_verified','Owner/location/date/occupancy/archive and account/record filtering; pages traverse beyond 100.'),
'OWN-001':('local_profile_reuse_verified','Phase 2 party profiles reused; committed ownership history now prevents invalid archival.'),
'OWN-002':('local_identity_boundary_verified','Arrangement/options expose IDs/names, not contact directory; profile access remains separately granted.'),
'OWN-003':('local_property_association_verified','A party is reused on multiple properties under the same account; composite references reject foreign scope.'),
'OWN-008':('partial_cross_phase','No ownership-derived login; explicit property/co-owner read grants. Later financial visibility/reporting remains open.'),
'OWN-009':('local_ownership_verified_reporting_later','Draft/activation, exact positive 100 including landlord, independent aggregate guard, concurrent exclusion, successor and immutable committed history. Source/report snapshots remain Phase 9.'),
'ACC-001':('local_regression_verified','Independent actual account provisioning regresses; each property has one operational account.'),
'ACC-002':('partial_cross_phase','Properties/units/arrangements/reservations/private parent registry isolated; future tenant/lease/financial/export domains remain later.'),
'ACC-005':('partial_cross_phase','Forced RLS, typed composite references, runtime privileges and file-parent scope verified; live jobs/exports/providers remain deferred.'),
'ACC-006':('local_context_regression_verified','Authorized switching and full account/type/context refresh guard; actual landlord response delayed to prove same-account tenant state cannot be overwritten.'),
'ACC-007':('local_property_ownership_verified','Account-bound property with sole 100 or distinct positive joint shares totaling 100.'),
'ACC-008':('local_property_access_verified','No percentage grants access or cross-account sharing; property and file read permissions explicit.'),
'ACC-009':('local_ownership_history_verified','Linked prospective successor keeps original shares/start and closes prior interval; immutable audit records exact shares.'),
'ACC-011':('local_operating_landlord_verified','Activation aggregate requires landlord party positive share; committed history protects its account binding.'),
'AUTH-004':('partial_cross_phase','New domain routes enforce current property grants; write/ownership authority separate; later domain permissions remain open.'),
'AUTH-005':('local_identity_separation_verified','Principal/member/party distinction retained; percentages do not create identity or membership.'),
'AUTH-006':('synthetic_foundation_only','Same-account synthetic tenant context used solely for security regression; actual tenant entity/invitation workflow is Phase 4.'),
'AUTH-007':('partial_cross_phase','New property/unit/history/reservation boundaries and delayed-context UI regression verified; future domains remain open.'),
'AUTH-008':('local_domain_audit_verified','Actor/request/target/time and relevant reason/field/share metadata on mutations.'),
'AUD-001':('partial_cross_phase','Current domain actions audited; expiry has explicit process identity; later business actions remain open.'),
'AUD-002':('later_financial_phases','No financial posting or correction module delivered by Phase 3.'),
'AUD-003':('partial_cross_phase','Ownership drafts/activation/linked history audited; lease/financial corrections remain later.'),
'AUD-004':('local_domain_audit_verified','Exact effective share snapshots and reservation reasons preserved, no secret tokens/passwords.'),
'AUD-005':('local_regression_verified','Runtime role/audit erasure escalation remains denied; database append-only enforcement exercised.'),
'FILE-003':('local_parent_boundary_verified','Actual property parent registration, prefiltered cursor pages, separate file grants, tenant/co-owner isolation; live storage/scanning remains deferred.'),
}
for n in range(1,12):
    rid=f'REP-{n:03d}'
    notes[rid]=('later_reporting_phases','No financial/tenant/lease/PDF/CSV report is delivered by Phase 3.')
notes.update({
'REP-001':('local_asset_projection_only','Actual authorized property/unit/vacant/reserved counts; no invented occupied leases or financial dashboard.'),
'REP-004':('local_occupancy_portion_only','Property/unit/reservation occupancy projection; collection reports remain later.'),
'REP-009':('local_asset_filters_only','Date/owner/location/occupancy filtering for assets; full report filters remain later.'),
'REP-011':('partial_cross_phase','Current asset/history data restricted by account/record; actual reports and exports remain later.'),
})
source=list(csv.DictReader(read('docs/implementation/phase-0/requirements.csv').splitlines()))
backlog=list(csv.DictReader(read('docs/implementation/phase-0/backlog.csv').splitlines()))
tests=[]
for p in ['apps/api/tests/properties.cjs','apps/api/tests/accounts.cjs','apps/api/tests/integration.cjs','apps/web/e2e-foundation/properties.spec.ts','apps/web/e2e-foundation/foundation.spec.ts']:
    tests.extend({'file':p,'title':m.group(1)} for m in re.finditer(r"test\(\s*'([^']+)'",read(p)))
rows=[]
for r in source:
    rid=r['requirement_id']
    if rid not in notes:continue
    state,note=notes[rid]
    tagged=[t for t in tests if re.search(r'(?<![A-Z0-9-])'+re.escape(rid)+r'(?![A-Z0-9])',t['title'])]
    rows.append({'requirement_id':rid,'source_file':r['source_file'],'source_statement':r['source_statement'],'source_work_packages':r['work_packages'],'phase_3_source_work_packages':';'.join(p for p in r['work_packages'].split(';') if p in {'LP-16','LP-17'}),'affected_phase_3_work_packages':'LP-16;LP-17','phase_3_status':state,'implementation_note':note,'directly_tagged_tests':';'.join(t['file']+' :: '+t['title'] for t in tagged),'source_requirement_accepted':False})
assert len(rows)==len(notes)==47
with (OUT/'requirements-coverage.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
packages=[{**r,'phase_3_status':'local_software_complete_for_review_live_operations_deferred','current_evidence':'docs/implementation/phase-3/validation.json;REPORT.md;API_CONTRACT.md','delivery_accepted':False} for r in backlog if r['work_package'] in {'LP-16','LP-17'}]
assert len(packages)==2
with (OUT/'work-packages.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=packages[0].keys());w.writeheader();w.writerows(packages)

v=json.loads(read('docs/implementation/phase-3/validation.json'))
assert v['phase']==3 and v['status']=='LOCAL_SOFTWARE_COMPLETE_FOR_REVIEW'
assert not v['phase_4_started'] and not v['production_deployed'] and not v['docker_executed']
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
assert total==v['automated_cases_passed']==140
for item in v['evidence_artifacts']+v['implementation_artifacts']:
    assert hashed(item['path'])==item['sha256'],item['path']
assert v['restore_verification']['status']=='PASS_LOCAL_DEVELOPMENT_ONLY'
assert v['restore_verification']['originalDatabaseUnmodified']
for table in ['properties','units','ownership_arrangements','ownership_shares','unit_reservations','occupancy_blocks']:
    assert v['restore_verification']['rowCounts'][table]>0,table
assert v['runtime']['apiLive']['status']==200 and v['runtime']['readiness']['status']==503
previous=json.loads(read('docs/implementation/phase-2/validation.json'))['runtime']['migrations']
for item in previous:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
assert len(v['runtime']['migrations'])==6
for item in v['runtime']['migrations']:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
status=json.loads(read('docs/implementation/status.json'))
assert status['current_phase']==3 and not status['next_phase_started']
assert status['software_completed_phases']==[0,1,2,3] and status['remaining_phases']==list(range(4,11))
assert status['remaining_phase_count']==7 and status['implementation_phase_count']==11
assert status['account_milestone']['acceptance']=='approved_by_user'
assert status['integrated_gates_passed']==[0] and not status['development_constraints']['local_docker_allowed']
assert 'i approve the work done for phase 2 proceed with phase 3 implementation' in read('docs/implementation/phase-2/APPROVAL.md')
release=json.loads(read('docs/implementation/release/deferred-checks.json'))
assert release['execution_phase']==10 and all(x['state'] in {'not_run','not_passed'} for x in release['items'])
print('PASS: 53 preserved source/archive hashes; 47 requirement overlays; LP-16–LP-17; 140 local cases/evidence hashes; six migrations; 11 phases, 4 software deliveries, 7 remaining. Phase 4 not started; live operational gates unpassed.')
