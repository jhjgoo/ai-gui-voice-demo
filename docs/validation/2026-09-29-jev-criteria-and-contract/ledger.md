# Parameter 2.4 — criterion semantics

Previous goal turn: progress (menu candidate fix, live failures and PLAN evaluation changed authoritative evidence). Current goal remains active.

Hypothesis: choice descriptions are imperative action requests while none is a suitability judgment; compare a symmetric local-next-step classification, without implying guaranteed full goal success. A separate arm removes opaque execution IDs only to measure distraction, not adopted absent relationship tests. No production edits before results. Current 10 cases: two actual menu requests plus eight seen neighbors. All are development/replay, never blind.

Atomic candidate factor: change candidate_feasible descriptions only; original instructions and next_action retained. All arms keep candidates, probability .8, margin .2, two-question consistency, refusals and pagination.

Official primary source: https://docs.typesafe.ai/primitives/choice (2026-09-29): criteria describe options; distinguish alternatives. This motivates an experiment, not proof.

90-call first factor: baseline22/30 supported, criterion21/30, identities22/30; no unsafe adoption, but menu-command all fail and criterion reduces normal-input acceptance. None adopted.
15-call exploratory effect ablation: no recentAction shifts toward correct candidate but below acceptance; deleting effect or page.surface does not fix. scoped-effect used a synthetic surface_changed descriptor before tracing SDK action: actual effect is state.expanded=true. Do not treat synthetic scope as real evidence. Actual SDK execute payload independently confirms state/expanded/true; next controlled input includes exactly that observed predicate with no handle.

Actual state-effect probe 9 calls: no arm reaches adoption for menu command. Recent result scope is incomplete but adding actual expanded predicate does not solve failure; no production change. Next-step question probe explicitly matches requested operation AND object (previous broad opener instruction omitted them and accepted unrelated-create). Tests reuse seen set to falsify quickly, not claim holdout.

Combined probe was interrupted after finding heldout-8 added c1 facts but omitted c1 criteria. Preserve first dataset and all attempts; exclude malformed heldout-8 attempts as harness-invalid, not model failure, and resume missing valid trials with corrected full candidate set. Prior valid attempts retained, not reselected.

Combined valid comparison 108 requests: baseline39/54 supported, combined51/54, no wrong adopted action. Six invalid heldout-8 attempts (facts included c1 but criteria did not) retained separately; original process had already finished when TERM attempted (no such process), so not actually interrupted. Continuation ran only six corrected heldout-8 attempts.
Provisional source integrates actual state readback and new question; E2E RED absence→GREEN2. Full runtime menu still0/6 but entry6/6 accepted; two-object3/3. Actual wire contains expected state fact, so not a missing-deployment issue. Need isolate PLAN paraphrase vs opaque ID sensitivity: fixed replay3/3 did not generalize; do not close2.4.

2026-09-29 follow-up: direct criterion facts 53/72→56/72; runtime menu failures persist, not adopted. Readback Langfuse2/2 and4/4 actual generation inputs match, outputs/endTime present. Next bounded counterfactual removes only one existing host-derived surface field per arm (objectBinding or goalFieldsOnActiveSurface), six runtime requests × three repeats. Hypothesis: binding-status none or empty goal-field summary is being read as an action refusal even for a navigation entry. No source change; no semantic relation invented.

Surface ablation completed54calls: baseline2/18, no objectBinding3/18, no goalFieldsOnActiveSurface3/18. Does not repair runtime inputs; neither omission adopted. Numeric oracle review fixed with RED1/17→GREEN18; production unchanged by review. Langfuse remote2/2 and4/4 requests matched, all generations have output/endTime; not full branch acceptance.
