# Test quality remediation

Date: 2026-11-17.

This report records the test-owned fixes for Q04 and Q15 in the 2026-11-17 quality audit. It also records the inspection result for Q09. The active OpenSpec change is `openspec/changes/audit-quality-remediation/`. The main owner manages its proposal, contract checks, and shared test assets.

## Q04 completion oracle

`tests/e2e/real-llm-expense-flow.spec.ts` now requires all of the following for each real-model success:

- The Runtime reaches `ready_for_submit`.
- The independent expected DOM values match.
- The acceptance state has `submitted: false`.
- No `task.failed` message or failed terminal status appears.

The Qwen case no longer accepts `task.failed`. The adversarial and baseline cases no longer accept “协作未完成” or “等待你处理” from the compact UI as proof of completion.

`tests/real-llm-completion.test.ts` covers the deterministic counterexamples. It rejects a field-independent `waiting_user` status, a `task.failed` event followed by a ready status, a failed status followed by a ready status, and a ready event followed by failure. This unit test makes no model request.

The real-model Playwright registration check runs with a dummy key and an unreachable local base URL. `--list` registered all four tests without workers, a web server, or a provider request:

```sh
RUN_REAL_LLM=1 OPENAI_API_KEY=list-only OPENAI_BASE_URL=http://127.0.0.1:1 npx playwright test tests/e2e/real-llm-expense-flow.spec.ts --list --workers=1
```

The deterministic oracle unit test covers the changed terminal-state logic.

## Q15 retired legacy E2E

The four permanently skipped hand-written detail-modal tests were removed from `tests/e2e/runtime-demo.spec.ts`. They targeted the removed `[data-detail-overlay]` implementation. The Ant Design fixture has replacement behavior coverage.

| Retired test | Replacement coverage |
| --- | --- |
| Detail value normalization | `Runtime returns the settled Ant Design page after saving an expense detail` verifies the real save action, settled modal removal, Runtime readback, and acceptance-state detail result. |
| Detail re-render | `Runtime returns the settled Ant Design page after saving an expense detail` verifies the post-save page state. `demo adapter is loaded only for the trusted adversarial adapter route` keeps the adapter route coverage. |
| Pending-save cancellation | `Runtime returns the settled Ant Design page after saving an expense detail` covers the supported Ant Design save lifecycle. The retired cancellation flow belonged only to the deleted hand-written modal. |
| Modal generation | `Ant Design travel fixture exposes a real itinerary workflow` verifies the supported modal workflow. The retired generation behavior belonged only to the deleted hand-written modal. |

The two directed replacement tests passed:

```sh
npm run test:e2e -- tests/e2e/runtime-demo.spec.ts --grep 'Ant Design travel fixture exposes a real itinerary workflow|Runtime returns the settled Ant Design page after saving an expense detail' --workers=1
```

Playwright reported two passing tests. No real-model option was enabled.

## Script behavior

`tests/dev-launcher.test.ts` launches an isolated copy of `scripts/dev.mjs` from a temporary project root. It allocates two ephemeral ports. The web child rejects an old bundle and records the bundle that it observed. The test asserts that it observed the new bundle, sends `SIGTERM`, waits for each child stop marker, verifies that each child PID is gone, and verifies that the launcher removed its PID state file. The test clears polling timers and removes the temporary directory on success or failure.

`scripts/dev.mjs` accepts `MAYCUR_DEV_PORTS` for isolated launcher tests. The value must contain valid comma-separated TCP port numbers.

`tests/benchmark/runner.test.ts` now runs the P0 wrapper against a child command that exits zero without writing the report. `scripts/p0-dom-benchmark.mjs` now exits nonzero when that report is missing. The wrapper no longer converts a missing report into success by copying the child exit status.

The focused unit command passed:

```sh
npm test -- --run tests/dev-launcher.test.ts tests/real-llm-completion.test.ts tests/benchmark/runner.test.ts
```

Vitest reported three passing files and eight passing tests.

## Q09 inspection

No P0 denominator change was made. The current P0 contract intentionally separates the discovery benchmark from the runtime matrix:

- `discovery.counts` supplies discovery and mechanical metrics.
- The six matrix runs supply `taskAttempts` and `completedTasks` for `taskCompletion`.
- The report retains both source sections independently as `discovery` and `matrix`.

The audit’s “overwrite” claim does not demonstrate that a combined discovery-plus-matrix task denominator is the contract. Changing the denominator would redefine `taskCompletion` without evidence. This remains an inspection result, not a correctness claim for a metric that was not rerun in this remediation.

## Constraints and remaining work

MW-05 changes belong to the UI owner. This work did not edit `ExpenseForm.tsx`, the Playwright configuration, `package.json`, or product workflow code.

The full suite, a real-model execution, and `benchmark:p0` were not run. The P0 benchmark itself was intentionally not measured because this change does not alter its metric contract.
