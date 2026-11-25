"""Verify Phase 2 local evidence and produce traceability overlays; never rewrite sources."""
from pathlib import Path
import csv
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/implementation/phase-2"
PACKAGES = {"LP-13", "LP-14", "LP-15"}

def read(path):
    return (ROOT / path).read_text(encoding="utf-8-sig")

def digest(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()

checks = []
for item in json.loads(read("docs/implementation/phase-0/source-manifest.json"))["sources"]:
    checks.append({"path": item["path"], "matches": digest(item["path"]) == item["sha256"]})
for item in json.loads(read("Old_Versions/archive-manifest.json"))["entries"]:
    checks.append({"path": item["archived_path"], "matches": digest(item["archived_path"]) == item["sha256"]})
assert len(checks) == 53 and all(c["matches"] for c in checks), "Source/archive changed"
(OUT / "source-integrity.json").write_text(json.dumps({"total": 53, "all_unchanged": True, "checks": checks}, indent=2) + "\n")

notes = {
    "AUTH-001": ("local_account_workflow_verified", "Invitation-created identities cannot sign in until intended-recipient acceptance; original real login regression passes."),
    "AUTH-002": ("local_regression_verified", "Existing real refresh/session/context controls regress successfully; live release checks remain deferred."),
    "AUTH-003": ("local_phase_2_verified", "Principal invites optional staff, sets explicit grants, reissues and revokes; backend and connected browser checks."),
    "AUTH-004": ("partial_cross_phase", "Current account/party/file routes recheck actual permissions; later domain permissions are not implemented."),
    "AUTH-005": ("local_phase_2_verified", "Correct principal acceptance; identities, memberships and parties separate; existing identities must authenticate."),
    "AUTH-006": ("partial_later_tenant_workflow", "Tenant context profile/capability regression uses synthetic linked records; real tenant record/invitation remains Phase 4."),
    "AUTH-007": ("partial_cross_phase", "Account/member/party routes and current file parents scoped; future rental-domain records remain later."),
    "AUTH-008": ("local_phase_2_verified", "Account/member/party/invitation changes are audited with safe exact prior/new grants."),
    "AUTH-009": ("earlier_local_core_live_delivery_deferred", "Foundation recovery regression passes with test transport; real recovery/invitation SMTP remains final release evidence."),
    "AUTH-010": ("deferred_by_approved_R10", "Optional MFA remains deferred by the existing final policy; no MFA claimed."),
    "OWN-001": ("local_profile_scope_verified", "Principal or explicitly authorized staff create/edit/archive ownership-party profiles; actual property arrangements remain Phase 3."),
    "OWN-002": ("local_profile_scope_verified", "Person/organization legal name, contact and address under explicit party permissions; no government documents collected."),
    "OWN-003": ("later_phase_3", "Parties are account-scoped; association with actual properties is not implemented in Phase 2."),
    "OWN-008": ("partial_cross_phase", "Party creation grants no login; explicit same-account party and property-parent read scope required for co-owner access. Financial visibility remains later."),
    "OWN-009": ("later_phase_3", "Positive exact-total effective-dated sole/joint share arrangements are Phase 3; no actual percentage backend claimed."),
    "ACC-001": ("local_phase_2_verified", "Actual operator provisioning and intended-principal activation create independent landlord accounts."),
    "ACC-002": ("partial_cross_phase", "New scoped tables and current HTTP/file routes isolate accounts; later rental/financial/reporting modules remain open."),
    "ACC-003": ("local_phase_2_verified", "Single bound principal plus optional staff; staff endpoints cannot create landlord/platform privileges."),
    "ACC-004": ("local_phase_2_verified", "Principal-only invitations/management; fresh grant version invalidates old access; unrelated memberships unaffected."),
    "ACC-005": ("partial_cross_phase", "Forced RLS, composite FKs and bounded invitation delivery role/helpers; actual broker/exports/release remain deferred."),
    "ACC-006": ("local_regression_verified", "Real context selection/switching; UUID normalization; browser clears scoped state and ignores stale profile refresh."),
    "ACC-007": ("later_phase_3", "Actual property account ownership and share arrangements remain Phase 3."),
    "ACC-008": ("partial_cross_phase", "Ownership-party metadata creates no login or automatic permissions; real percentage arrangements remain Phase 3."),
    "ACC-009": ("partial_cross_phase", "Membership role/grant/revocation history audited now; effective-dated ownership history remains Phase 3."),
    "ACC-010": ("local_phase_2_live_delivery_deferred", "Operator-only provisioning, single-use principal invitation, correct identity binding and no public signup; SMTP acceptance deferred."),
    "ACC-011": ("partial_phase_3_invariant_pending", "Principal party bound/protected now; operating-landlord positive share in each actual property is Phase 3."),
    "AUD-001": ("partial_cross_phase", "Current account administration commands write immutable audit in the same transaction; later business actions remain open."),
    "AUD-002": ("later_financial_phases", "No financial posting or correction backend implemented by Phase 2."),
    "AUD-003": ("partial_cross_phase", "Versioned/idempotent account administration and exact safe grants; listed ownership/financial domain changes remain later."),
    "AUD-004": ("partial_cross_phase", "Actor/target/request/time/safe-change data for new mutations; later-domain details remain open."),
    "AUD-005": ("local_regression_verified", "Restricted accounts/API roles cannot alter audit history; database append-only checks run."),
    "FILE-003": ("local_phase_2_boundary_verified", "Co-owner read-only explicit property file scope; upload/identity and foreign context denied; actual property record lifecycle is Phase 3."),
}
source = list(csv.DictReader(read("docs/implementation/phase-0/requirements.csv").splitlines()))
backlog = list(csv.DictReader(read("docs/implementation/phase-0/backlog.csv").splitlines()))
test_files = [
    "apps/api/tests/accounts.cjs", "apps/api/tests/integration.cjs",
    "apps/web/e2e-foundation/accounts.spec.ts", "apps/web/e2e-foundation/foundation.spec.ts",
]
tests = []
for file in test_files:
    tests.extend({"file": file, "title": match.group(1)} for match in re.finditer(r"test\(\s*'([^']+)'", read(file)))
rows = []
for item in source:
    rid = item["requirement_id"]
    if rid not in notes:
        continue
    state, note = notes[rid]
    tagged = [t for t in tests if re.search(r"(?<![A-Z0-9-])" + re.escape(rid) + r"(?![A-Z0-9])", t["title"])]
    rows.append({
        "requirement_id": rid, "source_file": item["source_file"],
        "source_statement": item["source_statement"], "source_work_packages": item["work_packages"],
        "phase_2_work_packages": ";".join(p for p in item["work_packages"].split(";") if p in PACKAGES),
        "phase_2_status": state, "implementation_note": note,
        "directly_tagged_tests": ";".join(t["file"] + " :: " + t["title"] for t in tagged),
        "source_requirement_accepted": False,
    })
assert len(rows) == len(notes) == 32
with (OUT / "requirements-coverage.csv").open("w", newline="", encoding="utf-8") as stream:
    writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
packages = [
    {**b, "phase_2_status": "local_software_complete_for_review_live_operations_deferred",
     "current_evidence": "docs/implementation/phase-2/validation.json;REPORT.md;API_CONTRACT.md",
     "delivery_accepted": False}
    for b in backlog if b["work_package"] in PACKAGES
]
assert len(packages) == 3
with (OUT / "work-packages.csv").open("w", newline="", encoding="utf-8") as stream:
    writer = csv.DictWriter(stream, fieldnames=packages[0].keys())
    writer.writeheader()
    writer.writerows(packages)

validation = json.loads(read("docs/implementation/phase-2/validation.json"))
assert validation["status"] == "LOCAL_SOFTWARE_COMPLETE_FOR_REVIEW"
assert validation["phase"] == 2 and validation["phase_3_started"] is False
assert validation["production_deployed"] is False and validation["docker_executed"] is False
assert validation["real_service_acceptance"] == "DEFERRED_BY_USER_NOT_PASSED"
assert validation["source_requirements_accepted"] is False
total = 0
for item in validation["automated_checks"]:
    total += item["passed"]
    if item.get("node_test_log"):
        log = read(item["node_test_log"])
        assert re.search(r"pass " + str(item["passed"]) + r"\s", log), item["name"]
        assert re.search(r"fail 0\s", log), item["name"]
    if item.get("playwright_result"):
        stats = json.loads(read(item["playwright_result"]))["stats"]
        assert stats["expected"] == item["passed"] and stats["unexpected"] == 0 and stats["flaky"] == 0 and stats["skipped"] == 0, item["name"]
assert total == validation["automated_cases_passed"] == 114
for item in validation["evidence_artifacts"] + validation["implementation_artifacts"]:
    assert digest(item["path"]) == item["sha256"], item["path"]
assert validation["restore_verification"]["status"] == "PASS_LOCAL_DEVELOPMENT_ONLY"
assert validation["restore_verification"]["originalDatabaseUnmodified"] is True
assert validation["runtime"]["apiLive"]["status"] == 200
assert validation["runtime"]["readiness"]["status"] == 503
status = json.loads(read("docs/implementation/status.json"))
assert status["current_phase"] == 2 and status["next_phase_started"] is False
assert status["software_completed_phases"] == [0, 1, 2]
assert status["remaining_phases"] == list(range(3, 11)) and status["remaining_phase_count"] == 8
assert status["implementation_phase_count"] == 11 and status["integrated_gates_passed"] == [0]
assert not status["development_constraints"]["local_docker_allowed"]
release = json.loads(read("docs/implementation/release/deferred-checks.json"))
assert release["execution_phase"] == 10 and all(i["state"] in {"not_run", "not_passed"} for i in release["items"])
assert "invitation" in next(i["check"] for i in release["items"] if i["id"] == "REL-04").lower()
print("PASS: 53 preserved hashes; 32 requirement overlays; LP-13–LP-15; 114 local cases and evidence hashes; 11 phases, 3 software deliveries, 8 remaining. Live operational gates unpassed; Phase 3 not started.")
