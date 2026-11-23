# Quality Gate Review and Fix Evidence

## Scope and identity

This review covers only the deterministic gate runner, its declarations, and focused tests. Work started from dirty shared checkout HEAD `247a6e50e529cc14a64db43ba8bf6a695a615e21`; unrelated product and governance edits were not reviewed here.

Initial lifecycle-fix source SHA-256 (superseded by the follow-up identities below):

| File | SHA-256 |
| --- | --- |
| `scripts/verify-contract.mjs` | `48043e2a431373860c5efa6846f330a403980e764684ce7473aba45765f93268` |
| `scripts/verify-contract.d.mts` | `2a86a6913619f5ae1e1ac183573dfc8297439fde41559eee613c76824e960d7b` |
| `tests/quality-contract.test.ts` | `62dd98626e8bf79302ea4014e4ad363f435177a20f3c9fde3a387a4d67707085` |

## RED evidence

Command: `env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts`

Before the runner change, 4 existing tests passed and the 2 new lifecycle tests failed:

1. A child that handled `SIGTERM` and exited `0` caused `LATER_EXECUTED`; the wrapper returned status `0`. This proves cancellation was misclassified as success and later steps ran.
2. A grandchild inheriting the child's stdout stayed alive after cancellation and prevented the wrapper from closing within 5 seconds. This proves only the immediate child PID was signaled.

A separate local probe found a sequencing defect in the first candidate fix: escalation was placed after the `close` await, so a child ignoring `SIGTERM` still hung the runner. The final fix starts the bounded escalation timer when cancellation is received, before waiting for close. The later probe printed `STATUS 1` after about 1.1 seconds, but its harness sent another SIGTERM on subsequent output and observed a null wrapper exit code. That probe failed and does not prove a clean wrapper exit.

## Fix

- Linux/macOS children now run in detached process groups. Cancellation sends the initial signal to the whole group, then after 1 second sends `SIGKILL` to the group. Windows remains on direct child termination and does not claim group semantics.
- Cancellation records `cancelledSignal`, forces `exitCode: 1`, stops later steps, and returns nonzero regardless of the child cleanup exit code.
- `sourceHashes()` includes source, tests, scripts, fixtures, public files, CI/config/docs/OpenSpec inputs, and all root `*.html` entries, then `changedSources()` re-enumerates to detect added, changed, and removed files.
- Deterministic environment now forces `JEV_LOCAL_LIVE=0`, `OPENSPEC_TELEMETRY=0`, and `DO_NOT_TRACK=1` in addition to the existing live-model credential clearing.

## GREEN evidence

| Check | Result | Scope |
| --- | --- | --- |
| `env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts` | Passed: 1 file, 6 tests | Docs contract, process failure/output, environment isolation, manifest additions/deletions/changes, cancellation exit-zero, inherited grandchild cleanup |
| Local source probe | Passed: `agent.html`, `harness.html`, `index.html`, `runtime.html` all present in `sourceHashes()` | Manifest entry-file coverage |
| Local isolation probe | Passed: `JEV_LOCAL_LIVE=0`, `OPENSPEC_TELEMETRY=0`, `DO_NOT_TRACK=1` | Environment override behavior |
| SIGTERM-ignoring child probe | Printed `STATUS 1` in approximately 1.1 seconds; probe exited 1 with null wrapper exit code | Partial observation only; repeated harness signals prevent a clean-exit claim |

`npx tsc --noEmit --pretty false` was also attempted after the focused tests. It still fails in unrelated existing files (`scripts/benchmark-jev-browser.ts` and `tests/dev-launcher.test.ts`); no new error is reported for `tests/quality-contract.test.ts`. This is not evidence that the repository typecheck passes.

No full gate, paid model call, telemetry transmission, or remote CI run was performed. Windows process-group behavior remains unverified.

## Environment follow-up — 2026-11-17

The main coordinator identified additional inherited settings through literal search during the existing audit; this was not a new user requirement. That follow-up changed only the runner, declarations, focused tests, and evidence files; the cancellation implementation was unchanged in that slice.

| Override | Value | Purpose |
| --- | --- | --- |
| `ROUTING_REAL_MODEL` | `0` | Prevent routing tests from selecting real ChatOpenAI |
| `AGENT_CONTEXT_PROJECTION_VARIANT` | `baseline` | Keep default P0 input projection independent of the caller's candidate setting |
| `JEV_LOCAL_MODEL` | `bocha-jev-v1` | Keep unconditional model parsing valid even with live JEV disabled |
| `MODEL_LOG_FILE` | empty | Disable the inherited/default model log file |
| `SERVER_LOG_FILE` | empty | Disable the inherited/default server log file |

The existing logger implementations prefer explicit `options.filePath` over environment values and only create/write a file for a truthy resolved path. Explicit test paths therefore remain available; no logger implementation changed.

The manifest now records `environmentOverrides` from the same frozen, fixed-value object applied to child environments. This object includes the safe settings above plus existing live-mode and telemetry switches. It contains no credentials, inherited paths, API-key fields, or full `process.env`. Credential clearing remains separate. Manifest wiring was inspected; the full gate was not invoked to generate a new manifest.

### Attempts and evidence

1. RED: the new shell-environment and synthetic `.env` subprocess cases both failed against the previous runner, with all five unwanted values surviving. Six existing cases were excluded by the test-name filter, not counted as passed. Raw output: [gate-env-red.log](gate-env-red.log).
2. GREEN: after applying the fixed overrides, all eight tests in `tests/quality-contract.test.ts` passed, including the six existing tests. Raw output: [gate-env-green.log](gate-env-green.log).
3. Scoped TypeScript check passed with exit 0; no diagnostics: [gate-env-typecheck.log](gate-env-typecheck.log). This does not supersede the earlier full-project typecheck failure.

Exact commands, run from the repository root:

```bash
env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts -t 'pins routing'
env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts
node node_modules/typescript/bin/tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --noUncheckedIndexedAccess --skipLibCheck --types node,vitest/globals tests/quality-contract.test.ts
```

Verified on macOS with Node 26.10.0 and Vitest 3.2.7. HEAD remains `247a6e50e529cc14a64db43ba8bf6a695a615e21`; the working tree is dirty.

| File | Environment follow-up SHA-256 |
| --- | --- |
| `scripts/verify-contract.mjs` | `9a3b565ab943d423f81d78fb70b3fbf952652fd5c66e52c5382711aeebfdfdaa` |
| `scripts/verify-contract.d.mts` | `9cf25f6cc15c415cfc432c1b0a84d5abbdc5a86658f3f513e7940457063d1bda` |
| `tests/quality-contract.test.ts` | `18869d4f2799be46205e71845a6a42581627d8dc64844ee33be42bcee8be7acf` |

No full gate, E2E/P0 run, external provider or telemetry request was performed. Temporary `.env` fixtures contained only synthetic values. The new tests verify child environment precedence; log-write behavior is supported by the unchanged logger source, not a new logger integration run.

## Early parent-close cancellation follow-up — 2026-11-17

The main coordinator flagged that cancelling the escalation timer on direct-child `close` can leave a SIGTERM-ignoring descendant running when its stdio is ignored. This was confirmed with a new local subprocess regression, without running a gate or external service.

### Reproduction and correction

The test starts a child that exits zero on SIGTERM. That child starts a grandchild with `stdio: 'ignore'`; the grandchild installs a SIGTERM handler that does nothing, then writes a temporary readiness marker. Only after observing the marker does the harness send one SIGTERM to the quality runner. Thus the signal cannot arrive before the grandchild installs its handler, and the test does not depend on output chunks arriving together.

Against runner SHA-256 `9a3b565ab943d423f81d78fb70b3fbf952652fd5c66e52c5382711aeebfdfdaa`, the runner exited 1 and recorded cancellation, but `process.kill(grandchildPid, 0)` still succeeded throughout the subsequent one-second observation window. The new test failed on descendant liveness; its `finally` cleanup killed the test-owned grandchild. Raw RED output: [gate-cancel-early-close-red.log](gate-cancel-early-close-red.log). The eight other tests were excluded by the name filter, not counted as passed.

The correction replaces the cancellable timer handle with a promise for the one-second escalation. The runner awaits it even if its direct child already closed, and records the result only afterward. The original signal is retained, repeated cancellation signals do not reset the deadline, and signal listeners remain installed during cleanup. Linux/macOS still signal the isolated process group; Windows retains its direct-child branch and has no new process-tree guarantee.

The existing cancellation probes also now remove their readiness listeners after sending the first signal. The exit-zero probe requires a normal wrapper exit with code 1 and no terminating signal; its watchdog is a failure, not an acceptable cancellation result.

### Validation and identities

| Check | Result | Evidence |
| --- | --- | --- |
| New early-parent-close test before correction | 1 failed, 8 excluded | [RED log](gate-cancel-early-close-red.log) |
| Entire focused contract test file after correction | 9 passed, 0 failed, 0 skipped | [GREEN log](gate-cancel-early-close-green.log) |
| Scoped TypeScript check | Exit 0, no diagnostics | [TypeScript output](gate-cancel-early-close-typecheck.log) |
| Post-run process inspection | No matching Node subprocess probes remained | `ps -eo pid,ppid,command` filtered for the probe launch forms |

Commands:

```bash
env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts -t 'awaits escalation'
env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts
node node_modules/typescript/bin/tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --noUncheckedIndexedAccess --skipLibCheck --types node,vitest/globals tests/quality-contract.test.ts
```

The successful run was on macOS, Node 26.10.0, Vitest 3.2.7. The new regression is enabled only on Linux/macOS. Linux was not executed in this session, and no Windows validation or broader cleanup claim is made. No full gate, paid/model/telemetry calls, or remote CI run took place.

HEAD remains `247a6e50e529cc14a64db43ba8bf6a695a615e21`. Final source identities:

| File | SHA-256 |
| --- | --- |
| `scripts/verify-contract.mjs` | `0ad0feb3e20ec00446fa6ba8ebb0e18d656010f458d1eb6356c9bfea5add96e7` |
| `scripts/verify-contract.d.mts` | `9cf25f6cc15c415cfc432c1b0a84d5abbdc5a86658f3f513e7940457063d1bda` |
| `tests/quality-contract.test.ts` | `5f08812be479d1b50b2ee1e89c1e53435b5e4200a6e6679a5afe9003f067aedf` |

The environment-settings provenance above has been corrected to the main coordinator's audit finding, rather than a new user requirement.

## Config determinism final edit — 2026-11-17

The main coordinator requested two final fixed values without expanding scope:

- `PLAYWRIGHT_CHANNEL=chrome`, matching the project config and CI-installed browser rather than an inherited channel.
- `VERIFY_BUILD_OUTPUT=0` for non-build stages. The existing build script still sets its own explicit `VERIFY_BUILD_OUTPUT=1`, preventing unit tests from validating stale `dist/` output before the build stage.

Only the existing override test was expanded. Before the implementation change, that test failed because both inherited values survived (`PLAYWRIGHT_CHANNEL=inherited-channel`, `VERIFY_BUILD_OUTPUT=1`); the other eight tests were excluded by the test-name filter. Raw RED output: [gate-config-red.log](gate-config-red.log). After adding both fixed values, all nine focused tests passed and the scoped TypeScript check exited 0 with no diagnostics. Raw outputs: [gate-config-green.log](gate-config-green.log), [gate-config-typecheck.log](gate-config-typecheck.log).

Final source identities:

| File | SHA-256 |
| --- | --- |
| `scripts/verify-contract.mjs` | `3c3d21a5a7fd800b7015ce1d6734852734b9a523f55cf01e74ac7cc5bb122155` |
| `scripts/verify-contract.d.mts` | `9cf25f6cc15c415cfc432c1b0a84d5abbdc5a86658f3f513e7940457063d1bda` |
| `tests/quality-contract.test.ts` | `1da476833f50ad683ab55fbbbf2ac79bf1a00bee906bead8a17e5e9100fe8f6c` |

`git diff --check` passed. No full gate, E2E/P0 run, external provider or telemetry request was performed.
