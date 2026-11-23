# Tasks

## 1. Contract and configuration

- [x] 1.1 Add `mimo-v2.6-pro-ultraspeed` to the shared Agent whitelist and update HTTP/WebSocket protocol tests; verify valid selection parses and an unknown model is rejected.
- [x] 1.2 Add `MIMO_API_KEY` and `MIMO_BASE_URL` placeholders to `.env.example`, write the provided key only to local `.env`, and verify source, tests, reports and health responses contain no key.

## 2. Provider implementation

- [x] 2.1 Add a MiMo branch to `agentModelProvider` using `MIMO_API_KEY`, normalized `MIMO_BASE_URL`, model ID and `thinking.type`; verify enabled/disabled mappings and missing-key failure with provider unit tests.
- [x] 2.2 Verify Agent's next-turn input is rebuilt from structured observation/history rather than replaying an assistant tool message; assert the provider-neutral projection test remains green and no MiMo-only reasoning rewrite is added.
- [x] 2.3 Keep DeepSeek, GLM, JEV and Gate provider/mode behavior unchanged; run existing provider and mode-isolation tests and verify no fallback to another key.

## 3. User entry points

- [x] 3.1 Add MiMo to Runtime and M1 Harness model selectors and shared runtime transport; verify the exact model ID reaches `run.start` and the existing thinking control remains independent.

## 4. Verification and evidence

- [x] 4.1 Run typecheck and targeted Vitest suites for provider, protocol, runtime settings and message conversion; record command, version and result in the validation report.
- [x] 4.2 Run the real MiMo text/tool probe with enabled and disabled thinking, then a second-turn tool continuation; record HTTP status, finish reason, tool call, reasoning preservation, latency and failures without claiming business success.
- [ ] 4.3 Run one end-to-end Agent smoke through the runtime using MiMo, inspect the independent page result and Langfuse/local model trace, then write `docs/validation/2026-10-15-mimo-agent-model/REPORT.md`. The report records a failed business smoke (empty title/details after 180s) and missing MiMo Runtime trace; business adoption remains open.

## 5. Runtime failure repair and trace reconciliation

- [ ] 5.1 Freeze sanitized actual MiMo tool/text responses; update shared option recommended default at src/shared/agent-decision.ts. Depends on failure audit; invoker regression must fail before/pass after, retain true/false and reject null/string, malformed/plain text and missing business fields.
- [ ] 5.2 Add localTraceId/callIndex to ModelObserver generation metadata; preserve existing span identity, failed output, input and usage. Depends on remote audit; verify matching two distinct calls in unit tests and Langfuse v4 actual receipt, correct previous missing-trace claim.
- [ ] 5.3 Exercise real Runtime MiMo task start, user question/answer and page execution/readback using current artifacts; record all attempts and terminal result. Depends on 5.1/5.2; meaningful final field/detail/submission assertions, no implicit answers or polling-only success. Run affected tests/build, restart and check health/loaded runtime, retain remaining failures in report.
