# JEV PLAN value and RESULT_UNKNOWN recovery report

## Scope

This slice closes the two failures captured in `value-result-large-r1.jsonl`:

1. PLAN could propose a value-bearing goal without its exact `value`, leaving Dispatch to guess.
2. `RESULT_UNKNOWN` recovery confused “some action returned unknown” with “this task was dispatched”. It also blocked an evidenced retry when the prior action changed page facts.

Gate, ordinary Agent ReAct, scripted mode, result thresholds, and SDK business rules are unchanged.

## Root cause and fix

- `src/server/jev-plan-prompts.ts` now states the value contract explicitly: a field/selection/storage result keeps its exact final `value` even when the first interaction only opens a composite control; only a purely structural opening/entering/revealing action omits `value`.
- `LocalPlanExecution` now records `taskId`. Dispatch considers an action previously dispatched for the current facts only when that task has an execution record.
- `decideLocalTool` only skips tool routing after `execute_action` when `dispatched` proves the current task was dispatched. A different task inherited from another task's unknown result now routes through action arguments first.
- `NO_PROGRESS_REPEAT` now compares the current logical action (document + stable element ID + action type/value) against uncertain executions whose before and after page-fact fingerprints both equal the current fingerprint. This blocks zero-change repeats across PLAN task-ID changes, while allowing retry when the action produced a real page change.
- PLAN input exposes execution ownership and the `NO_PROGRESS_REPEAT` meaning so replanning can change target/strategy, wait, or report a blocker instead of resending the same action.

## Evidence

- Frozen session inputs and three-run PLAN comparison:
  - `plan-value-original-candidate-r1-r3.jsonl`
  - `plan-value-candidate-r1-r3.jsonl`
  - Result: composite value tasks 3/3 with exact values; action-only opening tasks 3/3 without invented values. One earlier adjacent multi-value concatenation failure is retained as a counterexample and motivated “one value per task”.
- First full runtime attempt (retained failure): `value-result-large-r1.jsonl`
  - `large-save`: waiting user; save never executed after another task returned `RESULT_UNKNOWN`.
  - `large-unsaved`: waiting user; an evidenced retry was misclassified as no progress.
  - `large-tail`, `large-portal`, and `large-protected` passed.
- Fixed full runtime: `../2026-10-13-jev-large-page-plan/value-result-large-fix-r2.jsonl`
  - Command: `RUNTIME_EVIDENCE_DIR` omitted, so the runner's source-adjacent evidence directory was used:
    `node --env-file-if-exists=.env --import tsx docs/validation/2026-10-13-jev-large-page-plan/large-repeat-runtime-live.ts --suite=large --repeat=1 --output=value-result-large-fix-r2`
  - Provider/model: native `jev-1.13.0`; planner `deepseek-v4-flash`; real Chrome/IIFE SDK; stock HTTP/WS runtime entry; Gate off.
  - All five cases passed with independent DOM/storage/event oracles and clean trajectories:
    - `large-tail`: 15.6s, 7 native JEV calls, 2 PLAN calls.
    - `large-portal`: 28.2s, 18 native calls, 3 PLAN calls.
    - `large-protected`: 37.8s, 14 native calls, 3 PLAN calls.
    - `large-save`: 50.5s, 14 native calls, 2 PLAN calls.
    - `large-unsaved`: 65.7s, 21 native calls, 4 PLAN calls.
  - The new PLAN wires show value-bearing Reference/Category tasks with exact `value`, and save/open tasks as action-only without `value`.

## Engineering validation

- `npx vitest run tests/jev-local-plan.test.ts tests/jev-local-dispatch.test.ts tests/jev-local-runtime.test.ts`
  - 196 passed.
- `npx tsc --noEmit --pretty false`
  - Passed.
- `npm run build`
  - TypeScript, web build, IIFE build, and build-output tests passed.

Delivery hashes at validation:

- `src/server/agent.ts`: `d9d1f8b8ac8d1fbc989ad3ab8006af7c70d25f65e7486a4115d3ff1f9bc53e83`
- `src/server/jev-local-dispatch.ts`: `23eaa05bb7271720af3086a933390ecf07d60c66beb48b590013604cd6676eef`
- `src/server/jev-local-plan.ts`: `52f1d98a93d19cbb8aaf6be207505052a38ad4c2a931a98e02eeb970bd7e6b4d`
- `src/server/jev-plan-prompts.ts`: `5245e6001a428a3869f6ed9d4655391749193527f2c263b2b66c59e3f692f0e0`
- `dist/ai-page-runtime.iife.js`: `059730018061299e0fe147b65a08e19c8cd704f7ee663edc3ed964bc6bb50569`

## Runtime rollout

After the checks above, the daily dev stack was restarted through `npm run dev`. Verification:

- `http://127.0.0.1:8000/health` → `{"agentAvailable":true,"jevAvailable":true}`.
- `http://127.0.0.1:5173/runtime` returned 200 and loaded the runtime page.
- Browser smoke confirmed the embedded runtime initialized, JEV mode could be selected, and native `jev-1.13.0` could be selected in the UI.
