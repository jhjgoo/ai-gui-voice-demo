# Agent Long Task Efficiency: Baseline 1.2

Generated from unchanged local logs by `build-baseline.py`.

## Scope

- Target session: `b7fcee02-2c06-4e02-810f-c89a57ad0d7d`
- Long target episode: `3ac56100-8e4a-4f60-8844-464e1739b351`
- Normal neighbor episode: `f1fe2047-374d-4097-8f66-fec6edbaf70f`
- Source commit: `247a6e50e529cc14a64db43ba8bf6a695a615e21`
- Model: `deepseek-v4-flash`
- Provider adapter recorded by the model response: `openai`
- Provider endpoint identity: not persisted in the trace; do not infer it from the adapter name.

## Evidence Identity

- `.logs/model-calls.jsonl` SHA-256: `74aad8f02ae12ab6b525adce12e002c11aafdf8b3e90cabf00e4e042f6aaae45`
- `.logs/server.log` SHA-256: `5230380dcc96f480edfaadcbcadf9754d8080f30cf0bb0da172f07f7d9a93ec0`
- Sanitized summary SHA-256: `df930f7fafa956537459e207830c37c0c663ea4749aa83caa6dfe0961c466d1e`
- This report's companion manifest: `baseline-summary.sha256.json`
- The per-call input snapshot fingerprints and bounded trace sequence fingerprints are in `baseline-summary.json`.

## Bounded Results

| Episode | Calls | Provider input tokens | Model time | Execution results | Result status | Readback |
|---|---:|---:|---:|---:|---|---|
| Normal neighbor | 6 | 50939 | 12702 ms | 4 | `succeeded` 4 | `satisfied` 4 |
| Long target | 57 | 1760197 | 146071 ms | 36 | `succeeded` 34, `stale` 1, `rejected` 1 | `satisfied` 28, `pending` 6, `not_sent` 2 |

The long target has one failed decision parse and twelve anomalous execution-result records. All twelve are retained in `baseline-summary.json` as status/sent/confirmed/readback facts only; no raw action or page value is copied.

## Evidence Limits

The target session has two `run.started` events, 48 `tool.dispatched`, and 47 `tool.result`, but no `run.terminal`. Neither episode has an independent final page-state oracle or save/persistence oracle. Therefore this artifact establishes a reproducible sanitized baseline and an action-chain normal neighbor only; it does not establish complete business success, final form correctness, or persistence.

The existing `trace-analysis.md` contains different log hashes (`c09d…` and `e59a…`) from the current unchanged files. Those older hashes are not reused as current evidence; the discrepancy remains open and is recorded here by the current hashes.
