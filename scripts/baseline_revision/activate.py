"""One-time working-document pointer update for the user-authorized CR-001."""
from pathlib import Path
import json
from model import ROOT

# Preserve the user's later approval when this historical activation helper is rerun.
if (ROOT/'docs/changes/baseline-approval.json').exists():
    import runpy
    runpy.run_path(str(ROOT/'scripts/baseline_revision/update_approval_records.py'),run_name='__main__')
    raise SystemExit(0)

status=ROOT/'docs/implementation/status.json'
s=json.loads(status.read_text(encoding='utf-8'))
s.update(engineering_deliverables='CR_001_baseline_revision_prepared',review_gate='revised_baseline_ready_for_review',
         gate_note='Six revised Markdown specifications and refreshed Phase 0 records reflect confirmed choices; no new approval or application evidence asserted.',
         current_document_index='Documentation_v1.1/INDEX.md',current_versions={'PRD':'1.2','FRS':'1.2','technical_planning':'1.1'},
         current_document_status='revised_for_review',historical_readiness='docs/implementation/archive/phase-0-agency-v1.0',
         revision_items_remaining=['Review revised package in Documentation_v1.1/INDEX.md','Resolve R-01–R-10 policy/configuration inputs before affected workflows'],
         continuation='Report CR-001 document/readiness revision and stop. Phase 1 begins only when the user continues; do not fabricate approval or missing policy/configuration values.')
s['confirmed_choices'].update(ownership='sole_and_joint_ownership_supported',sole_ownership='one_owner_100_percent',joint_ownership='positive_distinct_shares_total_100_percent')
assert s['current_phase']==0 and not s['next_phase_started']
status.write_text(json.dumps(s,indent=2)+'\n',encoding='utf-8')

agents=ROOT/'AGENTS.md'; text=agents.read_text(encoding='utf-8')
text=text.replace('The previous approved plans are in `Documentation_v1.0/`, but their operating model is now subject to CR-001.',
                  'The current working review package is `Documentation_v1.1/INDEX.md` (PRD/FRS1.2; technical/planning1.1). The previous agency plans and root PRD/FRS1.1 remain historical.')
text=text.replace('Optional accountants/assistants and jointly owned properties with ownership percentages are confirmed.',
                  'Optional accountants/assistants, sole ownership at 100%, and joint positive ownership shares totaling 100% are confirmed.')
text=text.replace('Do not start Phase 1 using the previous agency model; the baseline still requires revision.',
                  'CR-001 revisions are prepared for review. Do not start Phase 1 until the user continues; use the current package rather than the historical agency model.')
text=text.replace('Preserve unchanged tenancy/billing/payment requirements where applicable, and reconcile the baseline before further implementation.',
                  'Use the current PRD/FRS1.2 and technical/planning1.1 working revisions with explicit R-01–R-10 policy/configuration gates; unchanged rental requirements retain lineage.')
if 'Old agency readiness/scripts' not in text:
    text+='\n- Current phase-0 scripts redirect to `scripts/baseline_revision/`. Old agency readiness/scripts are preserved in `docs/implementation/archive/phase-0-agency-v1.0/`; do not regenerate them as the active model. `.cache/document-generation/` tools write historical Word files and are not the current revision generator.\n'
agents.write_text(text,encoding='utf-8')

for filename,target in [('build_readiness.py','build.py'),('validate_readiness.py','validate.py')]:
    (ROOT/'scripts/phase-0'/filename).write_text('''"""Current CR-001 readiness entry point; historical agency tooling is archived."""
from pathlib import Path
import runpy
import sys
revision=Path(__file__).resolve().parents[1]/'baseline_revision'
sys.path.insert(0,str(revision))
runpy.run_path(str(revision/'''+repr(target)+'''),run_name='__main__')
''',encoding='utf-8')

(ROOT/'README.md').write_text('''# Property Management System — shared landlord platform

One shared application serves multiple independent landlord accounts. Accountants/assistants are optional. Properties support sole ownership (one owner at 100%) and joint ownership (positive distinct shares totaling 100%). The operating landlord owns all or a positive share of each property; login membership and economic ownership remain separate.

Current work: **CR-001 baseline revision prepared for review**. Phase 1 has not started. Development proceeds one phase at a time, with a report and stop at each phase boundary.

- [Current six-document package](Documentation_v1.1/INDEX.md): PRD/FRS1.2; Architecture/Database/Phases/E2E1.1.
- [Phase 0 revision report](docs/implementation/phase-0/REPORT.md)
- [Change record](docs/changes/CR-001-landlord-operating-model.md)
- [Requirement change register](docs/implementation/phase-0/requirement-change-register.csv)
- [Active requirements](docs/implementation/phase-0/requirements.csv) and [backlog](docs/implementation/phase-0/backlog.csv)
- [Decisions and configuration](docs/implementation/phase-0/DECISIONS.md)
- [Six local workflow prototypes](docs/implementation/phase-0/prototypes/index.html)
- [Phase 1 handoff](docs/implementation/phase-0/PHASE-1-HANDOFF.md) and [project status](docs/implementation/status.json)

Agency agreements, commissions and remittances are retired. Core tenancy, cash, billing, deposits, SMS, expenses and rental/share reports remain. Public signup/subscriptions, online collection, automated payouts, maintenance workflow and FX are not implied.

The new Markdown package is current for review. Older Word/Markdown documents remain unchanged as history; previous approvals are not automatically transferred. Previous Phase 0 readiness is preserved in [archive](docs/implementation/archive/phase-0-agency-v1.0/).

Regenerate and validate current readiness:

```text
python scripts/phase-0/build_readiness.py
python scripts/phase-0/validate_readiness.py
node --check docs/implementation/phase-0/prototypes/prototype.js
```

The prototypes open locally and use fictional in-memory examples. No authentication, persistence, financial posting or provider send occurs. Readiness validation is not a passed application or browser test.
''',encoding='utf-8')

cr=ROOT/'docs/changes/CR-001-landlord-operating-model.md'; text=cr.read_text(encoding='utf-8')
text=text.replace('**Status:** Operating model, shared-platform deployment, optional staff and joint ownership confirmed by the user. Revised specifications have not yet been approved or issued. Phase 1 has not started.',
                  '**Status:** Shared platform, optional staff, joint ownership and sole ownership at 100% confirmed by the user. Six revised Markdown specifications are issued for review at [Documentation_v1.1/INDEX.md](../../Documentation_v1.1/INDEX.md); no revised approval is inferred. Phase 1 has not started.')
text=text.replace('- Jointly owned properties and effective ownership percentages remain supported.',
                  '- Properties support sole ownership at 100% and jointly owned positive shares totaling 100%, with effective ownership history. The operating landlord is among the property owners.')
text=text.replace('3. **Keep jointly owned properties and ownership percentages.**',
                  '3. **Keep jointly owned properties/percentages and support a landlord owning the property alone at 100%.**')
text=text.replace('The user has requested an explanation of the deployment distinction before continuing; this update records the answers without starting Phase 1 or asserting that revised documents have been issued.',
                  'The user subsequently authorized the baseline revision with these choices and explicitly included sole ownership. The six revised documents and refreshed readiness records are now prepared for review; Phase 1 has not started.')
if '## Revision outcome' not in text:
    text+='''\n## Revision outcome\n\n- Current documents: PRD/FRS1.2, Architecture/Database/Phases/E2E1.1, revised for review.\n- Legacy functional IDs: 123 retained, 31 revised, 21 retired; 15 new CR-001-derived ACC/SHR rows; 169 current active requirements. Every old statement remains in the change register.\n- Account isolation, optional staff and sole/joint ownership flow through APIs, schema, tests, plans, fixtures and local prototypes. Agency agreements/commissions/remittances are removed.\n- Previous source documents and Phase 0 readiness are preserved unchanged in history. The current working pointers and generation/validation entry points use the new baseline.\n- R-01–R-10 keep undecided financial authority, provisioning, co-owner collaboration, recognition and deployment values explicit. No approval, self-approval policy, public signup or payout is invented.\n'''
cr.write_text(text,encoding='utf-8')
print('Current document pointers and sole/joint choices updated; Phase 1 remains stopped.')
