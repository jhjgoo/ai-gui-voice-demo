# JEV select candidate and no-op loop repair

## Scope

This repairs the real loop in session `cf086733-4e02-4a08-972a-5d4885254036` / task `d1da915c-a5a9-4bba-9b93-b823ebb20ac9`, and the adjacent `RESULT_UNKNOWN` retry defect from session `122cbe8d-9b54-4e5c-97c8-dc6fedf1e575`.

Gate, ordinary Agent ReAct, result thresholds, SDK semantics, and business-word rules are unchanged.

## Root cause

1. The value-task argument builder listed every enabled option, then selected the first candidate when it failed to recognize the exact target as the anchor action. On a native select whose current value was the first enabled option, the prepared value `餐饮费` became `select(交通费)`.
2. The value-task Noul wire said “the listed action” but did not list the action. Native JEV could approve an abstract select without seeing that the proposed value was the current value.
3. `NO_PROGRESS_REPEAT` covered only `uncertain`. A `succeeded + dispatch:not-sent + zero page change` result was therefore repeatedly retried even though the result check proved the target unchanged.

## Fix

- A value-bearing select candidate must represent the requested option: exact `choice.value === task.value` first, otherwise exact `choice.text === task.value` and dispatch that option's `choice.value`. Current and unrelated options are not candidates. If no direct option exists, the existing anchor click-first rule remains available only for composite/read-only controls.
- The Noul argument question now includes `criteria.action` with the concrete action and projected target node, alongside `true`/`false`.
- `NO_PROGRESS_REPEAT` now also covers structured `dispatch:not-sent` attempts whose before/after page fact fingerprints are unchanged. Dispatched/unknown effects retain the existing unknown-result recovery contract.

## Validation

- Directed regression: 200 tests passed across `tests/jev-local-dispatch.test.ts`, `tests/jev-local-runtime.test.ts`, and `tests/jev-local-plan.test.ts`.
- Test-double alignment: parameter Noul test helpers now answer by question type, recognize `criteria.action`, and carry the actual first-action mutation when its receipt is unknown. The capacity fixture now enters post-action result checking through `dispatched + recentResult`, and the Choice helper returns valid one-hot probabilities. Directed JEV checks then passed 609/609.
- `npx tsc --noEmit --pretty false` passed.
- `npm test` passed: 64 test files passed, 1 skipped; 1,428 tests passed, 5 skipped. First failures and their test-double causes were retained in the local run log rather than hidden.
- `npm run build` passed, including web, IIFE, and build-output checks.
- `openspec validate --all --strict --no-interactive` passed 16/16. One historical INFO message about a delta archive requirement remains non-failing.
- Real full-chain evidence: `../2026-10-13-jev-large-page-plan/native-select-noop-fix-r2.jsonl`, using native `jev-1.13.0`, DeepSeek PLAN, real Chrome/IIFE SDK, HTTP/WS, and Gate off.
  - The repaired select case passed in 12.7s with 3 native JEV calls and 2 PLAN calls. The native argument wire contained `{"type":"select","target":"n3","value":"opaque-b"}`, and the SDK executed exactly one selection to `opaque-b`.
  - All 16 original-suite cases relevant to this slice completed; 15 passed and the pre-existing `result-too-large` recovery-feedback acceptance check remained false. Business result and trajectory for `result-too-large` were otherwise correct, so that item remains open under the existing recovery task rather than being hidden here.

An earlier full run (`native-select-noop-fix-r1`) exposed that PLAN naturally supplies the visible option text while SDK uses the opaque value. That run was removed before final evidence freeze because its source contract was corrected mid-run; the retained `r2` manifest binds the final sources and build.

## Daily runtime handoff

After the checks above, the old 5173/8000 development processes were stopped and `npm run dev` was restarted. `/health` returned `agentAvailable:true,jevAvailable:true`, and `GET /runtime` returned HTTP 200. The independent 5183 validation fixture process was intentionally left untouched.
