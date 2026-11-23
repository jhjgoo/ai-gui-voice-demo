#!/usr/bin/env python3
"""Build a value-free baseline artifact from the existing local trace logs."""

from __future__ import annotations

import hashlib
import json
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
MODEL_LOG = ROOT / ".logs" / "model-calls.jsonl"
SERVER_LOG = ROOT / ".logs" / "server.log"
SESSION = "b7fcee02-2c06-4e02-810f-c89a57ad0d7d"
TARGET_EPISODE = "3ac56100-8e4a-4f60-8844-464e1739b351"
NEIGHBOR_EPISODE = "f1fe2047-374d-4097-8f66-fec6edbaf70f"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def sha256_json(value: Any) -> str:
    data = json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(data).hexdigest()


def key_fingerprint(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def shape(value: Any) -> Any:
    """Keep structure and lengths, never string/number/bool values."""
    if isinstance(value, dict):
        return {
            "type": "object",
            "keys": [key_fingerprint(str(key)) for key in sorted(value)],
            "children": {
                key_fingerprint(str(key)): shape(value[key])
                for key in sorted(value)
            },
        }
    if isinstance(value, list):
        child_shapes = [shape(item) for item in value]
        counts = Counter(sha256_json(item) for item in child_shapes)
        return {
            "type": "array",
            "length": len(value),
            "itemShapeCounts": dict(sorted(counts.items())),
        }
    if isinstance(value, str):
        return {"type": "string", "lengthBucket": len(value) // 128}
    if isinstance(value, bool):
        return {"type": "boolean"}
    if value is None:
        return {"type": "null"}
    if isinstance(value, (int, float)):
        return {"type": "number"}
    return {"type": type(value).__name__}


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open(errors="replace") as handle:
        for line_number, line in enumerate(handle, 1):
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            row["_line"] = line_number
            rows.append(row)
    return rows


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def safe_call(row: dict[str, Any], input_fingerprint: str) -> dict[str, Any]:
    fields = (
        "callIndex",
        "stepIndex",
        "startedAt",
        "endedAt",
        "durationMs",
        "inputBytes",
        "outputBytes",
        "inputTokens",
        "outputTokens",
        "totalTokens",
        "model",
        "purpose",
        "decisionParseStatus",
        "formatRepairAttempt",
        "staleRecovery",
        "pageRevision",
        "proposedActionCount",
        "executedActionCount",
        "attemptedActionCount",
        "deferredActionCount",
        "batchBoundary",
    )
    result = {field: row.get(field) for field in fields}
    result["inputSnapshotFingerprint"] = input_fingerprint
    metadata = (row.get("output") or {}).get("response_metadata") or {}
    usage = metadata.get("usage") or {}
    result["providerAdapter"] = metadata.get("model_provider")
    result["providerModel"] = metadata.get("model_name")
    result["providerUsage"] = {
        key: usage.get(key)
        for key in (
            "prompt_tokens",
            "completion_tokens",
            "total_tokens",
            "cached_tokens",
            "prompt_cache_hit_tokens",
            "prompt_cache_miss_tokens",
        )
        if key in usage
    }
    return result


def summarize_episode(rows: list[dict[str, Any]], episode: str) -> dict[str, Any]:
    calls = [
        row
        for row in rows
        if row.get("purpose") == "agent" and row.get("episodeId") == episode
    ]
    results = [
        row
        for row in rows
        if row.get("event") in ("execution.adopted", "execution.result")
        and row.get("episodeId") == episode
    ]
    fingerprints = [
        sha256_json(shape(row.get("input")))
        for row in calls
    ]
    safe_calls = [
        safe_call(row, fingerprint)
        for row, fingerprint in zip(calls, fingerprints)
    ]
    statuses = Counter()
    sent = Counter()
    confirmed = Counter()
    readback = Counter()
    anomalies = []
    for ordinal, row in enumerate(
        [row for row in results if row.get("event") == "execution.result"], 1
    ):
        details = row.get("details") or {}
        status = details.get("status")
        sent_value = details.get("sent")
        confirmed_value = details.get("confirmed")
        readback_value = details.get("businessReadback")
        statuses[str(status)] += 1
        sent[str(sent_value)] += 1
        confirmed[str(confirmed_value)] += 1
        readback[str(readback_value)] += 1
        if (
            status != "succeeded"
            or sent_value != 1
            or confirmed_value != 1
            or readback_value != "satisfied"
        ):
            anomalies.append(
                {
                    "resultOrdinal": ordinal,
                    "status": status,
                    "sent": sent_value,
                    "confirmed": confirmed_value,
                    "businessReadback": readback_value,
                }
            )
    provider_adapters = Counter(
        call["providerAdapter"] for call in safe_calls if call["providerAdapter"]
    )
    provider_models = Counter(
        call["providerModel"] for call in safe_calls if call["providerModel"]
    )
    return {
        "episodeId": episode,
        "sourceLineRange": {
            "modelCalls": {
                "min": min((row["_line"] for row in calls), default=None),
                "max": max((row["_line"] for row in calls), default=None),
            },
            "modelEvents": {
                "min": min((row["_line"] for row in results), default=None),
                "max": max((row["_line"] for row in results), default=None),
            },
        },
        "calls": len(calls),
        "inputTokens": sum(row.get("inputTokens") or 0 for row in calls),
        "outputTokens": sum(row.get("outputTokens") or 0 for row in calls),
        "inputBytes": sum(row.get("inputBytes") or 0 for row in calls),
        "outputBytes": sum(row.get("outputBytes") or 0 for row in calls),
        "modelCallDurationMs": sum(row.get("durationMs") or 0 for row in calls),
        "timeRange": {
            "start": min((row.get("startedAt") for row in calls), default=None),
            "end": max((row.get("endedAt") for row in calls), default=None),
        },
        "models": sorted({row.get("model") for row in calls}),
        "providerAdapters": dict(provider_adapters),
        "providerModels": dict(provider_models),
        "parseStatus": dict(
            Counter(row.get("decisionParseStatus") for row in calls)
        ),
        "pageRevisionRange": {
            "min": min(
                (row.get("pageRevision") for row in calls if row.get("pageRevision") is not None),
                default=None,
            ),
            "max": max(
                (row.get("pageRevision") for row in calls if row.get("pageRevision") is not None),
                default=None,
            ),
        },
        "executionResultCount": len(
            [row for row in results if row.get("event") == "execution.result"]
        ),
        "executionStatus": dict(statuses),
        "sent": dict(sent),
        "confirmed": dict(confirmed),
        "businessReadback": dict(readback),
        "anomalies": anomalies,
        "inputSnapshotFingerprints": [
            {
                "callIndex": call["callIndex"],
                "stepIndex": call["stepIndex"],
                "inputBytes": call["inputBytes"],
                "inputTokens": call["inputTokens"],
                "fingerprint": call["inputSnapshotFingerprint"],
            }
            for call in safe_calls
        ],
        "traceSequenceFingerprint": sha256_json(
            [
                {
                    "event": row.get("event") or row.get("purpose"),
                    "callIndex": row.get("callIndex"),
                    "stepIndex": row.get("stepIndex"),
                    "pageRevision": row.get("pageRevision"),
                    "status": (row.get("details") or {}).get("status"),
                    "sent": (row.get("details") or {}).get("sent"),
                    "confirmed": (row.get("details") or {}).get("confirmed"),
                    "businessReadback": (row.get("details") or {}).get(
                        "businessReadback"
                    ),
                }
                for row in rows
                if row.get("episodeId") == episode
                and (
                    row.get("purpose") == "agent"
                    or row.get("event") in ("execution.adopted", "execution.result")
                )
            ]
        ),
    }


def main() -> None:
    model_rows = read_jsonl(MODEL_LOG)
    server_rows = read_jsonl(SERVER_LOG)
    session_rows = [row for row in model_rows if row.get("sessionId") == SESSION]
    session_server_rows = [
        row for row in server_rows if row.get("sessionId") == SESSION
    ]
    assert any(row.get("episodeId") == TARGET_EPISODE for row in session_rows)
    assert any(row.get("episodeId") == NEIGHBOR_EPISODE for row in session_rows)

    episodes = {
        "normalNeighbor": summarize_episode(session_rows, NEIGHBOR_EPISODE),
        "longTarget": summarize_episode(session_rows, TARGET_EPISODE),
    }
    neighbor = episodes["normalNeighbor"]
    assert neighbor["executionStatus"] == {"succeeded": 4}
    assert neighbor["confirmed"] == {"1": 4}
    assert neighbor["businessReadback"] == {"satisfied": 4}

    source_files = [
        "src/server/agent.ts",
        "src/server/model-observer.ts",
        "src/server/context-projector.ts",
        "src/server/workspace-journal.ts",
        "src/server/model-projection.ts",
        "package-lock.json",
        ".env",
    ]
    source_identity = {
        path: sha256_file(ROOT / path) for path in source_files if (ROOT / path).exists()
    }
    server_events = Counter(row.get("event") for row in session_server_rows)
    summary = {
        "schema": "agent-long-task-efficiency/1.2-baseline",
        "sourceIdentity": {
            "gitCommit": git("rev-parse", "HEAD"),
            "gitBranch": git("branch", "--show-current"),
            "trackedInputFilesSha256": source_identity,
        },
        "configurationIdentity": {
            "envFileSha256": sha256_file(ROOT / ".env"),
            "runtimeConfigValues": "not copied; .env values are not included",
            "capturePrompts": "not inferred as a new fact; raw prompts are excluded",
        },
        "logIdentity": {
            "modelCallsPath": ".logs/model-calls.jsonl",
            "modelCallsSha256": sha256_file(MODEL_LOG),
            "serverLogPath": ".logs/server.log",
            "serverLogSha256": sha256_file(SERVER_LOG),
            "rawLogsModifiedByThisRun": False,
        },
        "session": {
            "sessionId": SESSION,
            "sourceLineRange": {
                "modelCalls": {
                    "min": min((row["_line"] for row in session_rows), default=None),
                    "max": max((row["_line"] for row in session_rows), default=None),
                },
                "server": {
                    "min": min((row["_line"] for row in session_server_rows), default=None),
                    "max": max((row["_line"] for row in session_server_rows), default=None),
                },
            },
            "modelCallRecords": len(
                [row for row in session_rows if row.get("purpose") == "agent"]
            ),
            "models": sorted(
                {
                    row.get("model")
                    for row in session_rows
                    if row.get("purpose") == "agent"
                }
            ),
            "providerAdapters": sorted(
                {
                    (row.get("output") or {}).get("response_metadata", {}).get(
                        "model_provider"
                    )
                    for row in session_rows
                    if row.get("purpose") == "agent"
                    and (row.get("output") or {}).get("response_metadata", {}).get(
                        "model_provider"
                    )
                }
            ),
            "providerIdentityLimit": (
                "Trace records expose adapter metadata only; the provider endpoint "
                "was not persisted in the trace."
            ),
            "serverEvents": dict(server_events),
            "episodes": episodes,
        },
        "oracleLimits": [
            "No run.terminal event is present for this session in server.log.",
            "No independent final page-state oracle is present.",
            "No independent save/persistence oracle is present.",
            "Action readback is an execution record, not proof of final business save.",
            "This artifact contains no raw user request, page text, field value, model content, tool arguments, or identifiers from those values.",
        ],
        "interpretation": {
            "longTarget": (
                "Long target has 57 model calls, one parse failure, 36 execution "
                "results, 34 succeeded, one stale, one rejected; its 12 anomalous "
                "result records are retained in the bounded summary."
            ),
            "normalNeighbor": (
                "Normal neighbor means the immediately preceding episode in the "
                "same session with all four execution results succeeded, sent, "
                "confirmed, and businessReadback=satisfied. This is not a claim "
                "of complete task or save success because no terminal/save oracle exists."
            ),
        },
    }
    summary_path = OUT / "baseline-summary.json"
    summary_path.write_text(
        json.dumps(summary, ensure_ascii=True, indent=2) + "\n",
        encoding="utf-8",
    )
    manifest = {
        "baseline-summary.json": sha256_file(summary_path),
        ".logs/model-calls.jsonl": summary["logIdentity"]["modelCallsSha256"],
        ".logs/server.log": summary["logIdentity"]["serverLogSha256"],
    }
    (OUT / "baseline-summary.sha256.json").write_text(
        json.dumps(manifest, ensure_ascii=True, indent=2) + "\n",
    )
    report = f"""# Agent Long Task Efficiency: Baseline 1.2

Generated from unchanged local logs by `build-baseline.py`.

## Scope

- Target session: `{SESSION}`
- Long target episode: `{TARGET_EPISODE}`
- Normal neighbor episode: `{NEIGHBOR_EPISODE}`
- Source commit: `{summary["sourceIdentity"]["gitCommit"]}`
- Model: `deepseek-v4-flash`
- Provider adapter recorded by the model response: `openai`
- Provider endpoint identity: not persisted in the trace; do not infer it from the adapter name.

## Immutable Evidence

- `.logs/model-calls.jsonl` SHA-256: `{summary["logIdentity"]["modelCallsSha256"]}`
- `.logs/server.log` SHA-256: `{summary["logIdentity"]["serverLogSha256"]}`
- Sanitized summary SHA-256: `{manifest["baseline-summary.json"]}`
- This report's companion manifest: `baseline-summary.sha256.json`
- The per-call input snapshot fingerprints and bounded trace sequence fingerprints are in `baseline-summary.json`.

## Bounded Results

| Episode | Calls | Provider input tokens | Model time | Execution results | Result status | Readback |
|---|---:|---:|---:|---:|---|---|
| Normal neighbor | {neighbor["calls"]} | {neighbor["inputTokens"]} | {neighbor["modelCallDurationMs"]} ms | {neighbor["executionResultCount"]} | `succeeded` {neighbor["executionStatus"].get("succeeded", 0)} | `satisfied` {neighbor["businessReadback"].get("satisfied", 0)} |
| Long target | {episodes["longTarget"]["calls"]} | {episodes["longTarget"]["inputTokens"]} | {episodes["longTarget"]["modelCallDurationMs"]} ms | {episodes["longTarget"]["executionResultCount"]} | `succeeded` {episodes["longTarget"]["executionStatus"].get("succeeded", 0)}, `stale` {episodes["longTarget"]["executionStatus"].get("stale", 0)}, `rejected` {episodes["longTarget"]["executionStatus"].get("rejected", 0)} | `satisfied` {episodes["longTarget"]["businessReadback"].get("satisfied", 0)}, `pending` {episodes["longTarget"]["businessReadback"].get("pending", 0)}, `not_sent` {episodes["longTarget"]["businessReadback"].get("not_sent", 0)} |

The long target has one failed decision parse and twelve anomalous execution-result records. All twelve are retained in `baseline-summary.json` as status/sent/confirmed/readback facts only; no raw action or page value is copied.

## Evidence Limits

The target session has two `run.started` events, 48 `tool.dispatched`, and 47 `tool.result`, but no `run.terminal`. Neither episode has an independent final page-state oracle or save/persistence oracle. Therefore this artifact establishes a reproducible sanitized baseline and an action-chain normal neighbor only; it does not establish complete business success, final form correctness, or persistence.

The existing `trace-analysis.md` contains different log hashes (`c09d…` and `e59a…`) from the current unchanged files. Those older hashes are not reused as current evidence; the discrepancy remains open and is recorded here by the current hashes.
"""
    (OUT / "REPORT.md").write_text(report, encoding="utf-8")


if __name__ == "__main__":
    main()
