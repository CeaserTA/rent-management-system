"""Record the user's final policy acceptance and Phase 0 readiness stop."""
from pathlib import Path
import json
import sys
from model import ROOT,READY,DOCS,approval_record
from policies import policy_record,RECORDED_ON


def update_records(verified=False):
    final=policy_record()
    (ROOT/'docs/changes/final-policies.json').write_text(json.dumps(final,indent=2)+'\n',encoding='utf-8')
    approval_path=ROOT/'docs/changes/baseline-approval.json'
    approval=json.loads(approval_path.read_text(encoding='utf-8'))
    approval.update(policy_decisions='All R-01–R-10 recommendations explicitly accepted by the user; final policies applied to the Markdown baseline.',
                    policies_status='FINAL_APPROVED',policies_recorded_on=RECORDED_ON,policy_approval='docs/changes/final-policies.json')
    approval_path.write_text(json.dumps(approval,indent=2)+'\n',encoding='utf-8')
    if verified:
        report=json.loads((READY/'validation-report.json').read_text(encoding='utf-8'))
        assert report['result']=='PASS' and report.get('final_policy_checks_passed') is True
    path=ROOT/'docs/implementation/status.json'; state=json.loads(path.read_text(encoding='utf-8'))
    assert state['current_phase']==0 and not state['next_phase_started']
    state.update(recorded_on=RECORDED_ON,current_document_status='APPROVED_FINAL_POLICIES',
      policies_status='FINAL_APPROVED',policy_approval='docs/changes/final-policies.json',
      engineering_deliverables='phase_0_complete' if verified else 'final_policy_validation_pending',
      review_gate='G0_COMPLETE_READY_FOR_PHASE_1' if verified else 'final_policy_validation_pending',
      gate_note='All ten accepted policies are applied. Remaining operational values are due at affected phase gates under R-09; no application evidence asserted.',
      clarifications_pending=[],revision_items_remaining=[],
      operational_inputs_remaining='docs/implementation/phase-0/configuration-register.json',
      implementation_phase_count=11,implementation_phase_numbers=list(range(11)),
      completed_phases=[0] if verified else [],remaining_phases=list(range(1,11)),remaining_phase_count=10,
      next_phase_ready=bool(verified),
      continuation='Phase 0 policy/readiness work is complete. Report and stop; Phase 1—Technical foundation can begin when the user continues. Do not repeat accepted policy questions.')
    path.write_text(json.dumps(state,indent=2)+'\n',encoding='utf-8')
    readme=ROOT/'README.md'
    readme.write_text('''# Property Management System — finalized landlord-platform baseline

One shared application serves multiple independent landlord accounts. Optional accountants/assistants are scoped to their account. Property ownership is one owner at100% or distinct positive joint shares totaling100%, with the operating landlord among the owners. Membership permissions and economic ownership remain separate.

**Current baseline: APPROVED, all R-01–R-10 policies FINAL.** Policy finalization recorded21 November2026. [Current six-document package](Documentation_v1.1/INDEX.md) contains PRD/FRS1.2 and Architecture/Database/Phases/E2E1.1.

**Phase count:11 total(0–10). Phase0 complete;10 development/delivery phases remain(1–10). Next:Phase1—Technical foundation, not started.** Development stops and reports after each phase.

- [Final policy chart](docs/changes/POLICY_DECISIONS.md) and [approval record](docs/changes/final-policies.json)
- [Phase0 final report](docs/implementation/phase-0/REPORT.md)
- [Phase1 handoff](docs/implementation/phase-0/PHASE-1-HANDOFF.md) and [status](docs/implementation/status.json)
- [Requirement changes](docs/implementation/phase-0/requirement-change-register.csv), [current requirements](docs/implementation/phase-0/requirements.csv) and [backlog](docs/implementation/phase-0/backlog.csv)
- [Operational inputs](docs/implementation/phase-0/configuration-register.json)
- [Local fictional prototypes](docs/implementation/phase-0/prototypes/index.html)
- [Old versions preserved unchanged](Old_Versions/README.md)

Final rules include administrator-created landlord accounts; landlord-confirmed own corrections with reason/audit; landlord approval for staff requests/expenses; ownership access only by explicit invitation/property grants; finalized billing, recognition, credit/deposit and rounding rules. Password reset/PDF/CSV are included. Optional MFA, extended screening, optional email and expiry SMS are deferred; required identity verification, rent SMS and expiry visibility remain included.

Actual hosting/service/SMS credentials, account/staff/lease values, workload/service/recovery targets, retention and any opening data remain operational inputs at their affected gates. They are not unanswered product-policy questions. Readiness checks do not prove application behavior; no application services are implemented in Phase0.

```text
python scripts/phase-0/build_readiness.py
python scripts/phase-0/validate_readiness.py
node --check docs/implementation/phase-0/prototypes/prototype.js
```
''',encoding='utf-8')
    agents=ROOT/'AGENTS.md'; text=agents.read_text(encoding='utf-8')
    text=text.replace('R-01–R-10 choices remain pending.','All R-01–R-10 recommendations were subsequently accepted; final policies are applied, recorded21 November2026.')
    text=text.replace('with explicit R-01–R-10 policy/configuration gates','with final R-01–R-10 policies and later operational configuration gates')
    old='Final policy changes: the user wants remaining choices presented in the chat and applied to the current `.md` files after deciding. Use `docs/changes/POLICY_DECISIONS.md` and the explicit approval record; do not ask again for already approved baseline changes, silently choose remaining policies, or regenerate old Word documents.'
    new='Final policies: the user explicitly accepted all ten recommendations. Use `docs/changes/POLICY_DECISIONS.md` and `docs/changes/final-policies.json`; apply the final rules without asking again or regenerating old Word documents. Actual runtime values remain phase-gated inputs under R-09. Include the implementation phase count in every phase report: 11 total(0–10); update completed/remaining counts honestly.'
    text=text.replace(old,new)
    agents.write_text(text,encoding='utf-8')
    cr=ROOT/'docs/changes/CR-001-landlord-operating-model.md'; text=cr.read_text(encoding='utf-8')
    text=text.replace('Remaining policy choices are listed separately.','All ten recommended policies were subsequently accepted and finalized in Markdown on21 November2026.')
    text=text.replace('the detailed policy chart remains for explicit decisions.','the detailed policy chart now records all ten accepted final policies.')
    text=text.replace('R-01–R-10 keep undecided financial authority, provisioning, co-owner collaboration, recognition and deployment values explicit. No approval, self-approval policy, public signup or payout is invented.',
                      'R-01–R-10 are now explicitly accepted final policies. Landlord-own correction confirmation is authorized with reason/audit; staff approval rules, provisioning, co-owner access and recognition are fixed. R-09 defers actual deployment values; public signup and payouts remain excluded.')
    text=text.replace('Policy recommendations remain unanswered until the user chooses; finalization targets Markdown only.','The user accepted the recommendations; final policies are now applied to Markdown only.')
    if '## Final policy adoption — 21 November 2026' not in text:
        text+='''\n## Final policy adoption — 21 November 2026\n\nThe user explicitly accepted all recommendations and instructed final edits in Markdown. R-01–R-10 are FINAL_APPROVED; see [final chart](POLICY_DECISIONS.md) and [record](final-policies.json). Actual operational inputs remain due at affected gates under R-09. No new application evidence is asserted. Phase count:11 total(0–10); Phase0 complete after readiness verification;10 remain(1–10); next is Phase1—Technical foundation, not started.\n'''
    cr.write_text(text,encoding='utf-8')
    print('Final policy records applied. '+('Phase0 verified complete; Phase1 ready and not started.' if verified else 'Awaiting final readiness validation before marking G0 complete.'))


if __name__=='__main__': update_records(verified='--verified' in sys.argv)
