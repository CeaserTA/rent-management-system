"""Apply the user's explicit baseline approval without answering policy choices."""
from pathlib import Path
import json
from model import ROOT,READY,approval_record,ARCHIVED_READINESS

if (ROOT/'docs/changes/final-policies.json').exists():
    from finalize_records import update_records
    report_path=READY/'validation-report.json'
    report=json.loads(report_path.read_text(encoding='utf-8')) if report_path.exists() else {}
    update_records(verified=report.get('final_policy_checks_passed') is True and report.get('result')=='PASS')
    raise SystemExit(0)

approval=approval_record()
assert approval and approval['status']=='APPROVED'
status_path=ROOT/'docs/implementation/status.json'
state=json.loads(status_path.read_text(encoding='utf-8'))
assert not state['next_phase_started']
state.update(current_document_status='APPROVED',review_gate='approved_baseline_policy_choices_pending',
             baseline_approval='docs/changes/baseline-approval.json',historical_readiness='Old_Versions/phase-0-agency-v1.0',
             archive_index='Old_Versions/README.md',policy_chart='docs/changes/POLICY_DECISIONS.md',
             gate_note='The user approved PRD/FRS1.2 and technical/planning1.1. Remaining R-01–R-10 choices are awaiting explicit decisions; no application evidence asserted.',
             revision_items_remaining=['Decide R-01–R-10 policy choices in docs/changes/POLICY_DECISIONS.md; supply deployment inputs at affected phase gates'],
             continuation='Wait for the user policy choices, apply them to final Markdown specifications, report and stop. Phase 1 has not started.')
status_path.write_text(json.dumps(state,indent=2)+'\n',encoding='utf-8')

readme=ROOT/'README.md'; text=readme.read_text(encoding='utf-8')
text=text.replace('CR-001 baseline revision prepared for review','Approved landlord-platform baseline; detailed policy choices pending')
text=text.replace('The new Markdown package is current for review. Older Word/Markdown documents remain unchanged as history; previous approvals are not automatically transferred. Previous Phase 0 readiness is preserved in [archive](docs/implementation/archive/phase-0-agency-v1.0/).',
                  'The current Markdown revisions were APPROVED by the user on 20 November 2026. Old documents and historical readiness are preserved in [Old_Versions](Old_Versions/README.md), with verified checksums. Remaining [policy choices](docs/changes/POLICY_DECISIONS.md) will be finalized in Markdown after the user decides.')
readme.write_text(text,encoding='utf-8')
agents=ROOT/'AGENTS.md'; text=agents.read_text(encoding='utf-8')
text=text.replace('current working review package','current approved package')
text=text.replace('The previous agency plans and root PRD/FRS1.1 remain historical.','Previous agency documents and readiness records are preserved in `Old_Versions/`.')
text=text.replace('CR-001 revisions are prepared for review.','The user explicitly approved the CR-001 revisions on 20 November 2026; R-01–R-10 choices remain pending.')
text=text.replace('docs/implementation/archive/phase-0-agency-v1.0/','Old_Versions/phase-0-agency-v1.0/')
if 'Final policy changes' not in text:
    text+='\n- Final policy changes: the user wants remaining choices presented in the chat and applied to the current `.md` files after deciding. Use `docs/changes/POLICY_DECISIONS.md` and the explicit approval record; do not ask again for already approved baseline changes, silently choose remaining policies, or regenerate old Word documents.\n'
agents.write_text(text,encoding='utf-8')
cr=ROOT/'docs/changes/CR-001-landlord-operating-model.md'; text=cr.read_text(encoding='utf-8')
text=text.replace('Six revised Markdown specifications are issued for review at [Documentation_v1.1/INDEX.md](../../Documentation_v1.1/INDEX.md); no revised approval is inferred.',
                  'The user explicitly APPROVED the six revised Markdown specifications on 20 November 2026: [Documentation_v1.1/INDEX.md](../../Documentation_v1.1/INDEX.md). Remaining policy choices are listed separately.')
text=text.replace('The six revised documents and refreshed readiness records are now prepared for review; Phase 1 has not started.',
                  'The six revised documents are approved by the user; the detailed policy chart remains for explicit decisions. Phase 1 has not started.')
text=text.replace('technical/planning1.1, revised for review.','technical/planning1.1, APPROVED by the user on 20 November 2026.')
text=text.replace('Architecture/Database/Phases/E2E1.1, revised for review.','Architecture/Database/Phases/E2E1.1, APPROVED by the user on 20 November 2026.')
text+='\n## Archive and approval update\n\nThe user requested preservation of old versions and explicitly approved the current revisions. Superseded files are now in [Old_Versions](../../Old_Versions/README.md); checksum validation preserves their contents. See [baseline approval](baseline-approval.json) and [policy decision chart](POLICY_DECISIONS.md). Policy recommendations remain unanswered until the user chooses; finalization targets Markdown only.\n' if '## Archive and approval update' not in text else ''
cr.write_text(text,encoding='utf-8')
print('User approval recorded for all six current Markdown documents; policy choices remain unanswered and Phase 1 remains stopped.')
