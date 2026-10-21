# Result capacity recovery implementation

2026-10-13. The initial probe-only non-adoption conclusions remain in input-probe-summary.md. After those failures, the main change design/spec/tasks explicitly approved a narrower capacity-recovery route: full evidence is retained, unknown returns through existing PLAN recovery, and final adoption depends on independent false-completion checks plus full runtime progress. This document does not certify the pending runtime/business exit.

## Change

Only `src/server/jev-local-primitives.ts`, `src/server/jev-local-dispatch.ts`, and new `tests/jev-local-capacity.test.ts` changed in this subtask.

A successful original result request remains one HTTP call. Only an actual `JevProviderError` with `reasonCode=PROVIDER_INPUT_TOO_LARGE` triggers fallback. All original result propositions, with unchanged instructions/criteria, are sent separately with the frozen lossless grouped-column/text-reference state. The first failed call and every actual child remain observable; each child keeps `decisionStage=result_check` and adds optional `propositionId`. Question keys stay `satisfied`, `unsatisfied`, `constraint_<i>_satisfied`, `constraint_<i>_unsatisfied`.

Responses are validated individually and merged only after every original question has answered under the same current snapshot, facts version and batch version. Each model must match the result policy. Missing/invalid/model-mismatched responses, another capacity failure, cancellation or stale state cannot produce a partial completion. Freshness is checked before every HTTP call, after each returned call and before merge. Non-capacity failures are not retried with altered input.

Original `consumeLocalResult` and .8/.2 policy remain. Constraint violation returns `CONSTRAINT_VIOLATED`; any unknown returns `RESULT_UNKNOWN` to the existing PLAN route. No host-generated outcome, node filtering, business rule, permission, or probability veto was added.

Tables group nodes only by actual field keys and share only byte-identical JSON property values; row position restores array order, originalIndex preserves original observation index. Exact repeated strings use references with explicit semantics. Literal singleton objects shaped like `$text` or `$literalObject` are escaped, so they cannot be confused with encoder references. Empty strings, absent values, explicit null, paired/unpaired history, portal owners, external constraints and unique long strings survive reconstruction.

## Evidence

- Red: `input-red.log`: 10 expected failures and 4 existing protected behaviors passed before product edits.
- Green: `input-green.log`: 84 tests across capacity, existing dispatch and primitives suites passed.
- Type check: `input-typecheck.log`: `npx tsc --noEmit` exited 0.
- `input-product-equivalence.json`: product output is byte-for-byte identical to the frozen experimentally evaluated transformation on the original large request and all 8 independent inputs. Literal reference-shaped values have their separate reconstruction unit test.
- `input-independent.jsonl`: 72 real HTTP calls, 8 independently supplied states × original/compact arms × native/Bocha, no HTTP errors. Independent oracle audit is owned by the main/validation agents. Native compact preserves negative, violated-constraint and missing-readback outcomes, but two positive cases become unknown. Bocha also has extra unknowns. No new overall satisfied result was observed on the independent negative/missing set. Local true plus violated restriction remains a failure/recovery condition, not completion.
- `input-action-groups.jsonl`: 4 additional mechanical two-group calls retained all 26 arguments. Native and Bocha both eventually decline. This parameter candidate is not implemented.

## Version

SHA-256 (frozen after green):

- primitives: `50be3377375333e20db95d65aba105835d6bf4bdf45de89b00a629e5a44c4442`
- dispatch: `171824a72d1e2b24ea347cd64b9fd2a68e2e8746404d97a7d14361cb999e0412`
- capacity test: `163176cfc09754a54ec2da91848483b51b5902a72f7f5e21f2b7b5e36ec09a13`

## Limits and pending validation

Full runtime and SDK tasks are owned by the main validation pass, not certified here. Capacity recovery can increase both HTTP calls and PLAN round trips. The original large result state fits the native provider only after this lossless transform and is still close to its capacity; an even larger unique state still fails explicitly. There is no universal page-size guarantee. Parameter/tool-route capacity remains unchanged because those tested candidates lacked semantic evidence. All no-progress loops, unsafe effects, unknowns and spent calls must count in the final runtime comparison.

This subtask did not change PLAN, AgentCore orchestration, provider client, ordinary Agent, Gate, SDK, credentials, running services or environment files. No commit or restart occurred. Full-repository tests/build are left to the coordinated main pass.
