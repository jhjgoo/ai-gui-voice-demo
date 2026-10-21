# Staged Dispatch review — 2026-09-30

Scope: current source versus `.logs/jev-staged-20260929/before`, limited to the staged Dispatch change, observer integration, PLAN schema descriptions, and affected controller/agent tests. Read AGENTS.md, RTK.md, active `jev-dispatch/spec.md`, design implementation decision, project SDD workflow; used Superpowers review and checking-solutions contract-chain guidance. Graph discovery found current symbols but coverage reported `metadata_changed`; current local source was authoritative. No production source edited.

## Finding

### [P2] Carry the actual rank acceptance contract into the final selection event

Location: `src/server/jev-fill-controller.ts:2154-2157`, `2178-2179`; downstream `dispatchMaterialCandidate` at `1508`, `choiceEvidence` at `818-832`.

The new rank request accepts a chosen applicable candidate at `p >= .5` with no additional margin, but only passes its raw answer into `dispatchMaterialCandidate`. The final `jev.selection` spreads `choiceEvidence(answer)`, which always reports `threshold: .8` and `requiredMargin: .2`. A legitimate rank answer `{c0:.55,c1:.45}` therefore produces an adopted final selection whose own logged contract says it should fail. The generation output has `.5/0`, so the two records disagree. This breaks the design's requirement to record each stage's actual threshold and final adoption reason; it affects evidence interpretation, not execution acceptance.

Reproduced against the current controller with `node --import tsx .logs/jev-staged-20260929/review-probe.mjs`; raw output is `review-probe.json`. Actual result: `actions`, rank generation `.5/0`, final selection `.8/.2` at probability `.55` and margin `.10`.

Minimal fix: carry the effective stage/contract along with the selected answer into final selection diagnostics; preserve `.8/.2` for independent applicability and normal A/B decisions. Do not globally change `choiceEvidence` to `.5`.

Direct regression: two independent high-confidence yes answers followed by rank `.55/.45`; assert action is selected and both rank generation and final `jev.selection` report `.5/0`, with `decisionStage: rank_applicable`. Include the unique-yes path asserting its final evidence stays `.8/.2` and retains candidate reference separately from the binary answer.

## Observability note (not graded as an execution or metrics defect)

`src/server/agent.ts:467-486` labels every high-confidence feasibility yes as `status: adopted`, although ranking may select only one or ultimately produce no action. The probe records two adopted eligibility selections plus one adopted rank selection for one dispatched action. Consumer tracing found the internal `metrics.jevAccepted` counter reads only `jev.selection` events (`agent.ts:2257-2264`), so no acceptance-counter inflation is demonstrated. Generation records do carry `decisionStage` and `adoption: accepted_by_probability_contract`. Prefer `eligible`/`accepted` (pending controller validation) for stage answers and reserve final adoption for the existing controller event; add a regression with three yes answers and a below-.5 rank, or a stale rank, asserting zero final adopted actions. This is a clarity/contract recommendation, not evidence that the SDK dispatched the wrong action.

## Verified and remaining evidence

- Ran `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/model-observer.test.ts`: **361 passed, 0 failed**.
- Reviewed missing answers, invalid ranked candidate IDs, uncertain neighbors, stale material after rank, per-request abort checks, B operation/target separation, refusal pagination, and absolute-to-page candidate mapping. No additional demonstrated execution defect in this bounded review.
- Provider validation checks exact question/criterion keys and probability distribution before answers are consumed; batching retains frozen candidate context and checks freshness after each request. Existing page-reachability tests exercise later absolute IDs after multiple requests.
- Existing new tests cover stale material in rank but do not explicitly exercise observation replacement/cancellation between applicability batches or between B operation and target. Add focused cases if touching these boundaries; absence alone is not a proved defect.
- Ordinary Agent prompt is unchanged in this snapshot diff. PLAN edits are schema descriptions; this review cannot certify their model semantics or business success. Real model/browser matrix and final full rerun are owned by the parent task and remain independent evidence.
- Did not compare the full historical dirty diff against HEAD. `tests/model-observer.test.ts` has no before snapshot, so its historical diff was not used to grade this change.

## Reviewed production identities (SHA-256)

- `src/server/jev-fill-controller.ts`: `e103c611c9392c9013add69ed12bb2084bb2db6b716da444ff42a2b60308715f`
- `src/server/agent.ts`: `7437236b449784f59a93ddbd6d84cc1bdda87b77e1943d7593a1d5452a132d2d`
- `src/server/model-observer.ts`: `2dfe161a7981a8c53b88e107021bd55b446ecac9e74307a3092d2070c393a8a1`
- `src/server/task-material.ts`: `b0183d89edb0013b91251110f8d9f7d888f0cf55aa2df679fcdec1bec07b6cfa`
