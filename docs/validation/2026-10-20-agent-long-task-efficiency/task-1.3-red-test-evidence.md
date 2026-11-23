# Task 1.3 Red-Test Evidence

## Baseline

- Source commit: `247a6e50e529cc14a64db43ba8bf6a695a615e21`
- Test inputs: the new `tests/workspace-journal.test.ts` and `tests/context-projector.test.ts` fixtures copied unchanged into a detached worktree at that commit.
- Command: `npx vitest run tests/workspace-journal.test.ts tests/context-projector.test.ts --reporter=verbose`
- Result: exit non-zero; 2 test files failed, with 4 failed and 12 passed tests.

## Failures Against The Old Implementation

1. `keeps a user modification attached to the transaction it modifies` received no `userModification` on the completed transaction.
2. `keeps an unknown dispatch with its action, result, and readback observation` received no `atomic-unknown-dispatch` integrity marker.
3. `does not split an action, result, and observation across projection history or digest boundaries` received no `historyDigest.omittedTransactionCount`.
4. `keeps user modification and unknown dispatch facts separate from completed digests` received no `activeUserModifications` projection.

These failures demonstrate that the fixtures distinguish the pre-change behavior from the candidate implementation. Passing the same fixtures on the candidate is required separately; this red run does not establish runtime or business acceptance.
