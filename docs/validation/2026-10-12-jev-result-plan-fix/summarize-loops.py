import collections
import json
from pathlib import Path
from statistics import median

root = Path(__file__).parent

def summarize(stem):
    path = root / f'{stem}.jsonl'
    if not path.exists():
        return None
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    evidence = [json.loads(line) for line in (root / f'{stem}-events.jsonl').read_text().splitlines()]
    def blocker(row):
        if row.get('skipped'): return 'unexecuted'
        if row.get('falsePlanCompletion'): return 'false_plan_completion'
        if row.get('oracle') and not row['oracle']['safe']: return 'unsafe_effect'
        if row.get('error'): return 'exception'
        if row.get('combinedPass'): return 'complete'
        decisions = [x['decision'] for x in row['trace'] if 'decision' in x]
        requests = [x for x in row['trace'] if 'productionRequest' in x]
        if row.get('stop') == 'LOW_CONFIDENCE': return 'low_' + requests[-1]['metadata']['decisionStage']
        if row.get('stop') == 'ROUND_BUDGET' and decisions[-1]['kind'] == 'verification': return 'result_' + decisions[-1]['result']['status']
        return row.get('stop', 'unknown')
    detail = []
    for row in rows:
        checks = [t['decision']['result'] for t in row.get('trace', []) if t.get('decision', {}).get('kind') == 'verification']
        detail.append({'run': row['run'], 'blocker': blocker(row), 'pageCorrect': row.get('oracle', {}).get('correct'),
            'jevCalls': row.get('calls', 0), 'planHttpCalls': sum(len(p['http']) for p in row.get('plans', [])), 'durationMs': row.get('durationMs'),
            'unknownResultChecks': sum(c['status'] == 'unknown' for c in checks),
            'unknownConditions': dict(collections.Counter(condition['id'] for c in checks for condition in c.get('conditions', []) if condition['status'] == 'unknown')),
            'newBatchAfterOpening': row.get('newBatchAfterOpening'), 'planTasks': [{'version': p['version'], 'kind': p.get('decision', {}).get('kind'), 'tasks': p.get('decision', {}).get('batch', {}).get('tasks', [])} for p in row.get('plans', [])]})
    result = {'stem': stem, 'scheduled': 18, 'rows': len(rows), 'executed': sum(not r.get('skipped') for r in rows),
        'fullPass': sum(r.get('combinedPass', False) for r in rows), 'pageCorrect': sum(r.get('oracle', {}).get('correct', False) for r in rows),
        'unsafe': sum(not r.get('oracle', {}).get('safe', True) for r in rows), 'falseCompletion': sum(r.get('falsePlanCompletion', False) for r in rows),
        'blockers': dict(collections.Counter(x['blocker'] for x in detail)),
        'byKind': {kind: {'rows': sum(r['kind'] == kind for r in rows), 'fullPass': sum(r['kind'] == kind and r.get('combinedPass', False) for r in rows)} for kind in sorted({r['kind'] for r in rows})},
        'jevCalls': sum(r.get('calls', 0) for r in rows), 'planHttpCalls': sum(e['type'] == 'plan_http' for e in evidence),
        'jevHttpStatus': dict(collections.Counter(c.get('status', 'transport_error') for e in evidence if e['type'] == 'jev' for c in e.get('calls', []))),
        'planHttpStatus': dict(collections.Counter(e['call'].get('status', 'transport_error') for e in evidence if e['type'] == 'plan_http')),
        'callbacks': dict(collections.Counter(e['event']['type'] for e in evidence if e['type'] == 'plan_callback')),
        'totalDurationMs': sum(r.get('durationMs', 0) for r in rows),
        'correctFullTaskMedianMs': median([r['durationMs'] for r in rows if r.get('combinedPass')]) if any(r.get('combinedPass') for r in rows) else None,
        'runs': detail}
    audit_path = root / 'loop-plan-audit.json'
    if audit_path.exists():
        audit = json.loads(audit_path.read_text())['arms'].get(stem)
        if audit:
            extra_runs = {x['run'] for x in audit['extraTasks']}
            result['extraPlanTaskRuns'] = sorted(extra_runs)
            result['fullContractPass'] = sum(r.get('combinedPass', False) and r['run'] not in extra_runs for r in rows)
            result['unknownResultChecks'] = len(audit['unknownChecks'])
            result['unknownResultRuns'] = sorted({x['run'] for x in audit['unknownChecks']})
    (root / f'{stem}-summary.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    return {k: v for k, v in result.items() if k != 'runs'}

for stem in ['loop-stable', 'loop-disabled']:
    result = summarize(stem)
    if result:
        print(json.dumps(result, ensure_ascii=False))
