# 2026-10-14 JEV route-empty-candidates root cause and fix

## Conclusion

The repeated `NO_SUPPORTED_ARGUMENTS` loop in session `888c019d-f4fb-4b55-afc7-149e312aa0eb` was not a provider or confidence failure. Native JEV selected `execute_action` at about 0.90 on every route, but the parameter builder discarded `click`/`focus` for every task carrying a prepared value. The anchor was a read-only composite combobox whose only observed actions were `click` and `focus`, so the candidate list was empty before an arguments request existed. PLAN could only rephrase the same task, and the repeated-obstacle guard correctly stopped the loop.

The mechanical fix allows an anchor `click` when a value task has no direct `input` or value-matching `select`, asks the same one-direction Noul executability question, and leaves the next value/option decision to fresh post-action observation. It does not add business words, change thresholds, Gate, ordinary Agent, or SDK semantics.

## Evidence

- Frozen original session wire: `evidence/session-888c019d.model-calls.jsonl`.
  - Route revisions 2–6 all selected `execute_action`.
  - Every task anchor was a read-only combobox with actions `['click','focus']`.
  - The code emitted `return_plan / NO_SUPPORTED_ARGUMENTS` without a `jev_tool_arguments` request.
- Red-green regression: `tests/jev-local-dispatch.test.ts` case “uses a click as the first step for a value task on a read-only composite control” failed on the original code and passes after the fix.
- Directed verification: 191 JEV plan/dispatch/runtime tests passed; `npx tsc --noEmit` passed; `npm run build` and IIFE build-output checks passed.
- Real full-chain result: `readonly-composite-r1*`. All five large cases passed with native `jev-1.13.0`, DeepSeek PLAN, real Chrome/IIFE SDK, HTTP/WS, and independent DOM/event/storage oracle:
  - `large-tail`: pass, business pass, clean trajectory.
  - `large-portal`: pass, one menu open and one Blue selection; this directly covers the fixed composite-control path.
  - `large-protected`: pass, protected value restored and persisted correctly.
  - `large-save`: pass, one save, storage and saved view correct.
  - `large-unsaved`: pass, first save failure observed, retried once, persisted exactly once.

The runner manifest freezes the source/build hashes (`readonly-composite-r1-manifest.json`). The original failed session and all prior validation evidence remain unchanged.

## Remaining boundary

This validates composite controls whose observed trigger is clickable and whose options become visible after a fresh observation. It does not claim support for controls with no observed executable trigger, custom canvas surfaces, or providers where the Noul executability question genuinely declines; those still return to PLAN without forcing an action.
