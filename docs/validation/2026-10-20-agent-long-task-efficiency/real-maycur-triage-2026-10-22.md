# 2026-10-22 Real Maycur Langfuse All-Trace Analysis

## Current conclusion

Today’s real Maycur runs show an operational regression in the long task: the resumed run ended failed after the user supplied the missing field, while the older frozen trace ended waiting for the user. The latest run also consumed 3,665,243 provider input tokens across 97 generations, versus 1,760,197 across 57 generations in the frozen trace.

This is strong evidence that today’s user-visible behavior was poor, but it is not a fixed-condition causal comparison of the projection change. All 127 Langfuse generations in today’s window used `projectionVariant=baseline`; candidate was not exercised. The old and new traces also differ in task state, page state, date, resume count, and terminal oracle.

The primary product defect to fix first is recovery after a user answer: the first resumed decision returned an empty action target, and the repair decision reused an element ID absent from the current page projection. Runtime correctly rejected the stale target, but recovery did not obtain fresh actionable evidence before retrying.

## Scope and evidence identity

- Window: `2026-10-21T16:00:00Z` to `2026-10-22T16:00:00Z` (2026-10-22 Beijing time).
- Langfuse project: UAT endpoint configured locally; credentials are not recorded here.
- Source commit at capture: `247a6e50e529cc14a64db43ba8bf6a695a615e21`.
- Local model log SHA-256: `d22f52cda46a1e40ddcdc11c1dad93489ac466ddd3da7a703c85518c6008b541`.
- Local server log SHA-256: `443f4a4413afd8cbd1ecdb90130651126931cb714f7b36b2dd5693b07efb7b40`.
- Langfuse v4 observations were queried through `GET /api/public/v2/observations`; the deprecated trace/observation endpoints are unavailable on this deployment.

The local logs are append-only runtime files. The hashes identify the evidence state used for this report; they are not a replacement for immutable raw fixtures.

## Remote totals and local reconciliation

| Evidence layer | Langfuse remote | Local log | Result |
|---|---:|---:|---|
| Trace roots (`SPAN`) | 6 | 6 `agent.run.finished` | 6/6 outcomes match |
| Model calls (`GENERATION`) | 127 | 127 model rows | 127/127 matched |
| Execution observations (`TOOL`) | 80 | 80 distinct decisions | 80/80 matched |
| Generation input usage | 3,949,718 | 3,949,718 | No mismatch |
| Generation output usage | 59,235 | 59,235 | No mismatch |
| Failure stage | 5 error generations | 5 local failure records | No mismatch |

For TOOL reconciliation, the comparison merged the local `execution.adopted`, `execution.result`, and `execution.readback` records for each decision before comparing stable status fields. This avoids treating the remote final `readback` observation and the local earlier `result` record as a semantic mismatch.

Remote execution observations contain:

- 77 `result` observations, 1 `adopted`-only observation, and 2 `readback` observations.
- 77 `succeeded`, 2 `rejected`, and 1 adopted-only status without a final status.
- 62 `businessReadback=satisfied`, 15 `pending`, and 2 `not_sent`.

`businessReadback=satisfied` is an action-level result, not proof that the complete user task was saved or submitted.

## All-trace inventory

| Session / trace group | Calls | Input tokens | Output tokens | Remote root outcome | Main evidence |
|---|---:|---:|---:|---|---|
| `94caa7a3-62ad-494c-80bf-81adcb819387` real long task, 3 roots | 97 | 3,665,243 | 46,795 | `waiting_user`, `waiting_user`, `failed` | 4 errors; final recovery failed |
| `ce670061-a2d3-4cbe-9967-c1b281316e77` short reimbursement | 21 | 235,529 | 8,404 | `ready_for_submit` | 1 invalid JSON; no submit/save oracle |
| `6c9def30-64f5-4e9e-8118-9ca0d9dea8a3` short reimbursement, 2 roots | 9 | 48,946 | 4,036 | `waiting_user`, `ready_for_submit` | User clarification resumed the flow |
| **Total** | **127** | **3,949,718** | **59,235** | **No complete business success proven** | **All baseline** |

The 97-call long task is one session-cumulative recovery sequence, not one isolated 97-call attempt. Its roots were 62, 33, and 2 generations. The final root failed after the user answered the required field question.

## Findings

### P0 - User-answer recovery can terminate on a stale target

The final long-task root has two generations and both are remote `ERROR`:

1. The first decision returned an `actions` click with an empty target and failed `domain_schema`.
2. The one repair call returned target `e161`, but Langfuse recorded `invalid_target` because that alias was not present in the current page projection.

The repair call reused roughly the same large input: 69,484 input tokens on the first call and 70,005 on repair. The current page had 125 shown actions, 54 history transactions, and about 224 KB estimated projection bytes. The safe target rejection is correct; the missing behavior is to obtain a fresh observation/action map before attempting repair.

This directly reproduces the hidden-target/recovery risk and should remain the first red test for the active change.

### P1 - Long-task input cost is still dominated by baseline history and repeated recovery

- Today’s average generation input was 31,100 tokens.
- The long session used 3,665,243 input tokens over 97 calls; its largest call used 72,902 tokens.
- The long roots grew from history transaction counts 0 to 35 to 54; estimated projection bytes grew from about 10,948 to 144,203 to 233,985.
- Four format-repair calls consumed 149,899 input tokens. Three repairs led to a subsequent usable call; one ended in the stale-target failure above.
- Today had 35 `inspect_scope`, 83 `actions`, 3 `wait_page`, 2 `ask_user`, and 2 `ready_for_submit` decisions. The long date flow repeatedly revisited the same interaction regions and target aliases after unchanged or insufficient progress.

This explains why input cost did not fall in the real run. It does not show that the candidate projection is ineffective, because the candidate was never selected.

### P1 - The real long task did not complete the business goal

The remote root outcome was `failed`. Earlier roots ended `waiting_user`, and the two short flows ended `ready_for_submit`; none of these is an independent proof of final form persistence or submission. No root in today’s evidence contains a verified save/submit oracle.

The older frozen trace `c521663b402512d32b0b5ce7a8181a01886877467cc71fbfe833a9a38f579c95` also ended `waiting_user` and had no final save oracle. It is therefore a valid input-cost reference, not a proven successful control.

### P1 - Generated values need a separate authorization and persistence check

In the short reimbursement resume, the user allowed unspecified amounts to be filled generically. The model then generated numeric values and a current-date value. The trace shows the generation decision and the execution/readback chain, but does not independently prove that the values were authorized under the product contract or persisted to the intended rows.

This is not enough evidence to label it a confirmed authorization violation. It is enough to require a value-source/oracle red test alongside the recovery test: generated values must carry their source and authorization basis, and the independent page oracle must verify the correct object and saved result.

### P2 - Structural repair is mostly effective but not sufficient

There were 4 repair calls: 3 were followed by usable execution and 1 remained failed. The repair mechanism therefore recovers some malformed output, but it does not safely recover a target whose page identity has changed. Increasing repair attempts or feeding the same large projection again would increase cost without addressing the common cause.

## Change effects observed

The audit confirms that the baseline projection layer ran and was observable, while the candidate variant did not run. Therefore today’s traces can validate activation and diagnostic value, not candidate token savings or candidate decision quality.

| Capability | Remote/local evidence | Result |
|---|---|---|
| Projection observability | 127/127 Langfuse generations carry projection/action-space metadata; the same 127 identities and usage values reconcile locally | Active; failure and cost drivers are independently auditable |
| Bounded page action space | 65/127 calls used `scoped`; they exposed 3,705 of 8,970 available actions and omitted 5,265 (59%) | Active exposure reduction; not provider-token proof |
| On-demand scope expansion | 35 `inspect_scope` calls; all 35 selected a non-empty scope, and 27 were followed by an action decision | Active; 25 of those 27 followed actions succeeded and 18 were independently read back as satisfied |
| Recovery/structural full projection | Final recovery and large structural transitions used complete projections; runtime rejected the stale `e161` target | Active safety guard; recovery still failed because no fresh supported target was obtained |
| Candidate history digest | 127/127 calls had `historyDigestCount=0` | Not exercised |
| Candidate projection variant | 127/127 calls had `projectionVariant=baseline` | Not exercised |

The scoped calls also had larger original action spaces and longer cumulative histories than complete calls, so their higher raw average input cannot be attributed to scoping. The accepted direct effect is bounded action exposure plus better independent diagnosis. Controlled baseline/candidate comparison remains required before any efficiency claim.

## Frozen comparison and confidence

| Comparison | Frozen trace | Today’s real long task |
|---|---:|---:|
| Generations | 57 | 97 |
| Provider input tokens | 1,760,197 | 3,665,243 |
| Root end | `waiting_user` | `failed` |
| Candidate exercised | No evidence | No; 127/127 baseline |
| Final save oracle | Missing | Missing |

The observation supports the statement “today’s real run was worse in cost and terminal behavior than the frozen trace.” It does not support the stronger statement “the candidate projection caused the regression,” nor does it support rejecting the candidate. A controlled comparison still requires the same task, starting page, model/provider, runtime configuration, and independent completion oracle.

## Test confidence

- **High confidence:** Langfuse remote generations, execution observations, usage, failure stages, and root outcomes agree with the local logs for this window.
- **High confidence:** The final user-answer recovery failed on an empty target followed by a stale target.
- **Medium confidence:** Repeated page/date handling and accumulated history are the main cost drivers; this is supported by the input/history/projection curves but not isolated by an ablation.
- **Low confidence / open:** Complete task success, field correctness, persistence, candidate efficiency, and causal regression attribution.

## Required next evidence

1. Add or complete a red/green test for user-answer resume where the old dropdown alias is absent from the fresh observation; require fresh observation or a supported current target before retry.
2. Add a value-source test covering generated amount/date values, explicit authorization basis, object binding, and persistence readback.
3. Run one controlled real Maycur baseline replay from the same starting state, preserving all failures and the final page/save oracle.
4. Run the preregistered baseline/candidate interleaved matrix only after the recovery red test is green. Candidate adoption remains gated by provider tokens, correct-task median time, complete-task success, side effects, and save results.

No additional user trace runs are needed to support the diagnosis above. Real-page reruns are needed for acceptance after the red-test fix; the user should run the fixed long task and the short reimbursement clarification case, not repeat arbitrary exploratory runs.
