import hashlib
import json
import re
from pathlib import Path


report = Path(__file__).resolve().parent
root = report.parents[2]
raw = root / ".tmp/date-picker-trace-e2de24b8"
summary = json.loads((report / "summary.json").read_text())
for filename, expected in summary["rawFiles"].items():
    assert hashlib.sha256((raw / filename).read_bytes()).hexdigest() == expected, filename

safe_enums = {
    "actions", "inspect_scope", "ready_for_submit", "completed", "ask_user", "wait_page",
    "click", "input", "select", "scroll", "pressKey", "focus", "native", "declared",
    "inferred", "legacy", "ready", "loading", "blocked", "scoped", "contains",
    "owns", "controls", "labelled-by", "frame", "success", "failure", "unknown",
    "agent_decision", "tool_call", "system", "human", "ai", "baseline", "candidate",
    "button", "gridcell", "row", "grid", "dialog", "option", "textbox", "listbox",
    "combobox", "link", "checkbox", "radio", "group", "form", "fieldset", "table",
    "div", "tr", "td", "th", "span", "text", "date", "number", "up", "down",
    "left", "right", "Enter", "Space", "Escape", "Tab",
}
identifiers = {"id", "parent", "target", "scopeIds", "selectedScopeIds", "optionFor"}
labels = {}


def scrub(value, key=""):
    if isinstance(value, list):
        return [scrub(item, key) for item in value]
    if isinstance(value, dict):
        return {field: scrub(item, field) for field, item in value.items()}
    if not isinstance(value, str) or not value:
        return value
    if value in safe_enums or re.fullmatch(r"\d{4}(?:-\d{2}-\d{2}|年\d{1,2}月\d{1,2}日)", value):
        return value
    if key in identifiers and re.fullmatch(r"(?:e|s|r)\d+|control-\d+|group-[\w.-]+", value):
        return value
    if key == "name" and re.fullmatch(r"\d{1,4}|[一二三四五六日]", value):
        return value
    if key in {"actions", "role", "tagName", "inputType", "source"}:
        return "[unlisted-enum]"
    if value not in labels:
        labels[value] = f"[neutral-{len(labels) + 1}]"
    return labels[value]


generations = sorted(
    (row for row in json.loads((raw / "observations.json").read_text()) if row["type"] == "GENERATION"),
    key=lambda row: row["startTime"],
)
calls = []
for call_index in [14, 19, 28, 33]:
    row = generations[call_index - 1]
    messages = json.loads(row["input"])
    payload = json.loads(messages[-1]["content"])
    output = json.loads(row["output"])
    decisions = []
    for tool in output["tool_calls"]:
        args = tool["args"]
        decisions.append(scrub(json.loads(args) if isinstance(args, str) else args))
    calls.append({
        "callIndex": call_index,
        "remoteObservationId": row["id"],
        "originalInputSha256": hashlib.sha256(row["input"].encode()).hexdigest(),
        "originalOutputSha256": hashlib.sha256(row["output"].encode()).hexdigest(),
        "originalSystemPromptSha256": hashlib.sha256(messages[0]["content"].encode()).hexdigest(),
        "input": scrub(payload),
        "decisions": decisions,
        "readback": next(item.get("fieldReadback") for item in json.loads((report / "sanitized-replay.json").read_text())["calls"] if item["callIndex"] == call_index),
    })
artifact = report / "sanitized-model-inputs.json"
artifact.write_text(json.dumps({
    "source": "Remote GENERATION input JSON; this is model projection, not reconstructed DOM.",
    "transform": "Recursively preserve JSON keys, array order, scalars, action aliases, selected enums and whole date strings. Replace other string values with consistent neutral labels. System prompt is hash-only. Readback copied from reconciled summary.",
    "calls": calls,
}, ensure_ascii=False, indent=2) + "\n")
manifest = {
    "rawFiles": summary["rawFiles"],
    "artifacts": {
        path.name: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in [artifact, report / "sanitized-replay.json", Path(__file__)]
    },
    "calls": [row["callIndex"] for row in calls],
    "review": "Strings are allowlisted enums, current action aliases, whole dates or neutral labels. Original DOM is unavailable. No real-model comparison has been run.",
}
(report / "replay-identity.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(json.dumps({"calls": len(calls), "artifactBytes": artifact.stat().st_size, "sha256": manifest["artifacts"][artifact.name]}))
