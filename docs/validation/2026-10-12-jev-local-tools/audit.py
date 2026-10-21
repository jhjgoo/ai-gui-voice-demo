"""Offline accounting/parity checks; never calls a provider."""
import json
from pathlib import Path
from collections import Counter

root = Path(__file__).resolve().parent
def rows(name):
    return [json.loads(line) for line in (root / name).read_text().splitlines()]

base, plans, facts, loops = [rows(n) for n in ('baseline.jsonl', 'plan-results.jsonl', 'fact-results.jsonl', 'loop.jsonl')]
assert [len(base), len(plans), len(facts), len(loops)] == [144, 108, 54, 18]
all_calls = base + plans + facts
for run in loops:
    actual = [t for t in run['trace'] if 'request' in t and 'model' in t]
    assert run['calls'] == len(actual)
    assert not run.get('skipped')
    all_calls.extend(actual)

# Every paired input differs only by the adapter's model field; secret headers are absent.
for suite in (base, plans, facts):
    paired = {}
    for row in suite:
        key = (row.get('stage'), row.get('arm'), row['id'], row['repeat'])
        request = json.dumps(row['request'], sort_keys=True, ensure_ascii=False)
        if key in paired:
            assert paired[key] == request
        paired[key] = request
for row in all_calls:
    assert row.get('response') and not row.get('error')
    for call in row['calls']:
        assert call['status'] == 200
        wire = dict(call['request'])
        assert wire.pop('model') == row['model']
        assert wire == row['request']

accounting = {}
for model in sorted({r['model'] for r in all_calls}):
    group = [r for r in all_calls if r['model'] == model]
    accounting[model] = {
        'logicalCalls': len(group), 'httpAttempts': sum(len(r['calls']) for r in group),
        'httpStatuses': dict(Counter(c['status'] for r in group for c in r['calls'])),
        'validResponses': len(group),
        'inputTokens': sum(r['response']['usage']['input_tokens'] for r in group),
        'outputTokens': sum(r['response']['usage']['output_tokens'] for r in group),
        'cost': 'unknown; provider-specific prices not verified',
    }
plan_rows = rows('plans.jsonl')
loop_plan_rows = rows('loop-plans.jsonl')
plan_usage = [r['response']['usage'] for r in plan_rows]
for row in loop_plan_rows:
    for output in row['outputs']:
        usage = output['llmOutput']['tokenUsage']
        plan_usage.append({'input_tokens': usage['promptTokens'], 'output_tokens': usage['completionTokens']})
result = {
    'jev': accounting, 'jevCalls': len(all_calls),
    'planCalls': len(plan_usage),
    'planInputTokens': sum(x['input_tokens'] for x in plan_usage),
    'planOutputTokens': sum(x['output_tokens'] for x in plan_usage),
    'pairedRequestEquality': True,
    'note': 'Loop uses shared real PLAN per fixture/repetition; measured loop duration excludes PLAN, not end-to-end latency.',
}
(root / 'accounting.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(result, ensure_ascii=False, indent=2))
