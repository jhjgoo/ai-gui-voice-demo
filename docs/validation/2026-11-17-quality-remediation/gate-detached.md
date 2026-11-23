# Detached cancellation cleanup correction

## Incident

During fullgate03 P0 cancellation, rootrunner PID `33471` received `SIGTERM` at the main request. The quality child's process group ended, but a Playwright `webServer` npm process had started its own detached process group: npm PID `35974`/PGID `35974` and Vite PID `36016` survived with PPID `1`, keeping port `57343`. Main manually cleaned that exact owned tree. The existing inherited and stdio-ignore tests did not cover a descendant that changes its process group.

## RED

The new focused regression creates a real detached Node grandchild in a separate process group, waits for both the child and detached grandchild to launch, then sends one `SIGTERM` to the quality runner. Against the previous runner, the wrapper exited `1`, preserved `cancelledSignal: "SIGTERM"`, did not run the later step, but the detached grandchild remained alive for the 1.5-second observation window.

Command and raw evidence:

```bash
env -i PATH="$PATH" HOME="$HOME" CI=1 OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 node node_modules/vitest/vitest.mjs run tests/quality-contract.test.ts -t 'terminates a detached grandchild'
```

- [RED output](gate-detached-red.log): 1 failed, 9 excluded.

## Correction

On Linux/macOS cancellation, the runner snapshots the actual process ancestry with `ps pid=,ppid=` before signaling. The child's original process group is still signaled first. Every separately-parented descendant is then signaled by exact PID, both initially and after the existing bounded one-second escalation. It does not match names, commands, or ports, and does not signal a detached descendant's whole process group.

Windows remains the unchanged direct-child path. No Windows process-tree guarantee is claimed.

## Validation

| Check | Result | Evidence |
| --- | --- | --- |
| Detached grandchild focused GREEN | 1 passed, 9 excluded | [Targeted GREEN](gate-detached-green-targeted.log) |
| Full focused contract file | 10 passed, 0 failed, 0 skipped | [GREEN](gate-detached-green.log) |
| Scoped TypeScript check for `tests/quality-contract.test.ts` | Exit 0, no diagnostics | [TypeScript](gate-detached-typecheck.log) |

No full gate, build, E2E, P0, paid/model API, telemetry, or Windows run was performed. No claim is made about Windows process trees.

## Source identities

HEAD remains `247a6e50e529cc14a64db43ba8bf6a695a615e21`; the shared checkout was dirty.

| File | SHA-256 |
| --- | --- |
| `scripts/verify-contract.mjs` | `41c946daa9f37ff1405f3cbd1a6d2a459b795bffae02c6536d3e4496a6b82771` |
| `scripts/verify-contract.d.mts` | `9cf25f6cc15c415cfc432c1b0a84d5abbdc5a86658f3f513e7940457063d1bda` |
| `tests/quality-contract.test.ts` | `98be0174ba7eaf529a86c78e69932f99d7f2e947804e741eba6c959f901d0573` |
