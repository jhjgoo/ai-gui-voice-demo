import json, statistics
from pathlib import Path
root = Path(__file__).parent
out = []
for stem in ['loop-disabled', 'loop-v2', 'loop-v2-thinking', 'loop-v3-thinking', 'loop-delayed-thinking', 'loop-delayed-v3', 'loop-save-supplement']:
    rows = [json.loads(line) for line in (root / (stem + '.jsonl')).read_text().splitlines()]
    plans = [http for row in rows for plan in row['plans'] for http in plan['http']]
    jev = [http for row in rows for trace in row['trace'] for http in trace.get('calls', [])]
    out.append({'group': stem, 'runs': len(rows), 'closed': sum(bool(row.get('combinedPass')) for row in rows),
      'planHttp': len(plans), 'jevHttp': len(jev),
      'planStatuses': {str(v): sum(p.get('status') == v for p in plans) for v in set(p.get('status') for p in plans)},
      'jevStatuses': {str(v): sum(p.get('status') == v for p in jev) for v in set(p.get('status') for p in jev)},
      'durationSeconds': round(sum(row.get('durationMs', 0) for row in rows) / 1000, 2),
      'medianSeconds': round(statistics.median(row.get('durationMs', 0) for row in rows) / 1000, 2),
      'cases': [{'run': r['run'], 'closed': r.get('combinedPass'), 'stop': r.get('stop'), 'error': r.get('error')} for r in rows]})
(root / 'counts.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
print(json.dumps([{k:v for k,v in row.items() if k != 'cases'} for row in out], ensure_ascii=False))
