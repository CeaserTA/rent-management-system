"""Verify Phase 4 evidence and write traceability overlays without rewriting approved sources."""
from pathlib import Path
import csv
import hashlib
import json
import re

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/implementation/phase-4'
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
'TEN-001':('local_software_verified','Actual scoped CRUD/archive, permission filtering before pagination, strict input, idempotency and version conflicts.'),
'TEN-002':('local_software_verified','Name and at least one usable contact; preferred channel requires corresponding contact.'),
'TEN-003':('local_software_verified','International phone/email normalization and tenant self-contact edits; contact change does not transfer login.'),
'TEN-004':('local_software_verified','Encrypted immutable national ID/passport revisions, scoped keyed duplicate index, audited uncached reveal and redacted DTO/cache/audit.'),
'TEN-005':('deferred_after_launch_R10','Optional birth date/photo rejected by launch DTO; no screening feature introduced.'),
'TEN-006':('deferred_after_launch_R10','Optional emergency contact/employment deferred by approved policy; strict launch DTO.'),
'TEN-007':('deferred_after_launch_R10','Optional income deferred; no financial screening fields.'),
'TEN-008':('local_software_verified','Prospect/active/notice_given/past/blacklisted; active/notice_given gate verified in HTTP and DB; archive retains records.'),
'TEN-009':('later_lease_financial_phases','Lease/invoice/payment history requires its actual modules; UI states availability and exposes no invented balance/history.'),
'TEN-010':('local_profile_portal_verified_later_histories_open','Actual recipient acceptance and own context/profile; own contact/preferences only; later lease/financial portal content open.'),
'TEN-011':('profile_identity_history_verified_closure_later','Immutable identity/verification/exception/access history preserved through archive/revocation; actual tenancy closure is later.'),
'TEN-012':('local_tenant_boundaries_verified_financial_later','Forced account RLS, scoped grants, current tenant identity binding, no co-owner/sibling/foreign-account identifier or copy access.'),
'TEN-013':('local_verification_verified','Current revision verification/result/date/actor, protected notes, principal-only exception reason/expiry/revoke and execution-time expiry after lock contention.'),
'TEN-014':('local_contract_verified_live_scanning_deferred','Optional same-account/tenant/document clean-copy guard; explicit clean/infected scanner double; native browser quarantine retained without ClamAV.'),
'AUTH-001':('local_regression_verified','Existing secure login reused for real invited tenant identity.'),
'AUTH-002':('local_regression_verified','Existing token/session pipeline reused; context grants checked fresh.'),
'AUTH-003':('local_regression_verified','Existing optional staff invitation and immediate revocation regress; new tenant permissions explicitly granted.'),
'AUTH-004':('local_tenant_permissions_verified','Separate read/manage/identity/verify/invite grants, global or actual-record scope; principal exception authority and co-owner hard denial.'),
'AUTH-005':('local_identity_separation_verified','Tenant link does not create landlord membership/ownership; login identity separate from profile contacts.'),
'AUTH-006':('local_actual_tenant_link_verified','Intended-recipient consent binds actual tenant/account; existing identity password cannot be reset; one-account revoke preserves another link.'),
'AUTH-007':('local_context_boundary_verified','Self edits include explicit tenant target/context/version; delayed protected reveal cannot overwrite another tenant selection.'),
'AUTH-008':('local_tenant_audit_verified','Tenant/profile/identity/access mutations and reveal audited without raw sensitive values.'),
'AUTH-009':('local_regression_live_delivery_deferred','Recovery core regresses; no live SMTP acceptance claimed.'),
'AUTH-010':('deferred_after_launch_R10','Optional MFA remains deferred by approved launch policy; no MFA implementation claimed.'),
'ACC-001':('local_regression_verified','Multiple independent actual accounts remain supported.'),
'ACC-002':('partial_cross_phase','Actual tenant/profile/identity/invitation/copy/reservation references account-bound; later lease/financial/export domains remain open.'),
'ACC-005':('partial_cross_phase','Seven new forced-RLS tables and restricted runtime grants; global tenant identity map resolved using current validated context; live jobs/exports later.'),
'ACC-006':('local_context_regression_verified','Account and tenant context switching retain complete guarded UI state.'),
'OWN-008':('local_identity_boundary_verified','Ownership percentage/co-owner membership never grants protected tenant or identity visibility.'),
'PROP-009':('reservation_binding_only_leases_later','Reservation can reference an immutable actual same-account tenant; real lease occupancy remains Phase 5.'),
'AUD-001':('partial_cross_phase','New tenant/identity/access commands and reveal audited; later business actions open.'),
'AUD-002':('later_financial_phases','No financial posting or corrections introduced.'),
'AUD-003':('partial_cross_phase','Identity revisions/verification/exception history immutable; financial corrections remain later.'),
'AUD-004':('local_sensitive_audit_verified','Actor/target/time/version and safe digests; raw identifiers/private notes never appear in audit or command result cache.'),
'AUD-005':('local_regression_verified','Existing append-only database audit enforcement regresses.'),
'FILE-001':('partial_cross_phase','Private tenant identity-copy pipeline integrated; actual lease documents remain Phase 5.'),
'FILE-002':('later_financial_phases','Payment/expense evidence belongs to later modules.'),
'FILE-003':('local_sensitive_parent_verified','Actual tenant copies require tenants.identity plus current parent/account scope; generic file grants insufficient.'),
'FILE-004':('local_adapter_verified_live_S3_deferred','Existing local private storage abstraction reused; actual S3 acceptance deferred.'),
'FILE-005':('local_metadata_verified','Identity copy file metadata, creator/time, quarantine/clean status, immutable attachment and document link retained.'),
}
source=list(csv.DictReader(read('docs/implementation/phase-0/requirements.csv').splitlines()))
backlog=list(csv.DictReader(read('docs/implementation/phase-0/backlog.csv').splitlines()))
required={r['requirement_id'] for r in source if {'LP-18','LP-19','LP-20'} & set(r['work_packages'].split(';'))}
assert required<=notes.keys(),required-notes.keys()
tests=[]
for p in ['apps/api/tests/tenants.cjs','apps/api/tests/accounts.cjs','apps/api/tests/integration.cjs','apps/web/e2e-foundation/tenants.spec.ts','apps/web/e2e-foundation/foundation.spec.ts']:
    tests.extend({'file':p,'title':m.group(1)} for m in re.finditer(r"test\(\s*'([^']+)'",read(p)))
rows=[]
for r in source:
    rid=r['requirement_id']
    if rid not in notes:continue
    state,note=notes[rid]
    tagged=[t for t in tests if re.search(r'(?<![A-Z0-9-])'+re.escape(rid)+r'(?![A-Z0-9])',t['title'])]
    rows.append({'requirement_id':rid,'source_file':r['source_file'],'source_statement':r['source_statement'],'source_work_packages':r['work_packages'],'phase_4_source_work_packages':';'.join(p for p in r['work_packages'].split(';') if p in {'LP-18','LP-19','LP-20'}),'affected_phase_4_work_packages':'LP-18;LP-19;LP-20','phase_4_status':state,'implementation_note':note,'directly_tagged_tests':';'.join(t['file']+' :: '+t['title'] for t in tagged),'source_requirement_accepted':False})
assert len(rows)==len(notes)
with (OUT/'requirements-coverage.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
packages=[{**r,'phase_4_status':'local_software_complete_for_review_live_operations_deferred','current_evidence':'docs/implementation/phase-4/validation.json;REPORT.md;API_CONTRACT.md','delivery_accepted':False} for r in backlog if r['work_package'] in {'LP-18','LP-19','LP-20'}]
assert len(packages)==3
with (OUT/'work-packages.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=packages[0].keys());w.writeheader();w.writerows(packages)

v=json.loads(read('docs/implementation/phase-4/validation.json'))
assert v['phase']==4 and v['status']=='LOCAL_SOFTWARE_COMPLETE_FOR_REVIEW'
assert not v['phase_5_started'] and not v['production_deployed'] and not v['docker_executed']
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
assert total==v['automated_cases_passed']==173
for item in v['evidence_artifacts']+v['implementation_artifacts']:
    assert hashed(item['path'])==item['sha256'],item['path']
restore=v['restore_verification']
assert restore['status']=='PASS_LOCAL_DEVELOPMENT_ONLY' and restore['originalDatabaseUnmodified']
assert restore['identityRowsDecrypted']>0 and restore['cleanFilesVerified']>0 and not restore['coldKeyRecovery']
for table in ['tenants','tenant_identity_documents','identity_verifications','identity_exceptions','tenant_identity_attachments','tenant_portal_invitations','tenant_portal_deliveries']:
    assert restore['rowCounts'][table]>0,table
assert v['runtime']['apiLive']['status']==200 and v['runtime']['readiness']['status']==503
assert len(v['runtime']['tenantPaths'])==17 and v['runtime']['tenantOperationCount']==21
assert len(v['runtime']['rls'])==13 and all(x['relforcerowsecurity'] and x['relrowsecurity'] for x in v['runtime']['rls'])
previous=json.loads(read('docs/implementation/phase-3/validation.json'))['runtime']['migrations']
for item in previous:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
assert len(v['runtime']['migrations'])==8
for item in v['runtime']['migrations']:
    assert hashed('apps/api/prisma/migrations/'+item['name']+'/migration.sql')==item['sha256']
status=json.loads(read('docs/implementation/status.json'))
assert status['current_phase']==4 and not status['next_phase_started']
assert status['software_completed_phases']==list(range(5)) and status['remaining_phases']==list(range(5,11))
assert status['remaining_phase_count']==6 and status['implementation_phase_count']==11
assert status['account_milestone']['acceptance']=='approved_by_user'
assert status['property_milestone']['acceptance']=='awaiting_user_review'
assert status['integrated_gates_passed']==[0] and not status['development_constraints']['local_docker_allowed']
release=json.loads(read('docs/implementation/release/deferred-checks.json'))
assert release['execution_phase']==10 and all(x['state'] in {'not_run','not_passed'} for x in release['items'])
print('PASS: 53 source/archive hashes; '+str(len(rows))+' requirement overlays; LP-18–LP-20; 173 local cases/evidence hashes; eight migrations; 11 phases, 5 local software deliveries, 6 remaining. Phase 5 not started; live gates unpassed.')
