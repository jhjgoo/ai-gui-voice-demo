import json, hashlib
from pathlib import Path
from collections import Counter
root = Path(__file__).resolve().parent
sources = ['jev-local-primitives/dev-v4.jsonl', 'jev-local-primitives/heldout-v4.jsonl', 'jev-result-conditions/conditions.jsonl', 'jev-result-conditions/heldout-results.jsonl']
rows=[]
for source in sources:
 path=root.parent / ('2026-10-10-' + source)
 for i,line in enumerate(path.read_text().splitlines(),1):
  r=json.loads(line)
  a=r.get('response',{}).get('answers',{})
  if 'satisfied' not in a: continue
  ids=[k for k in a if k=='satisfied' or k.endswith('_satisfied')]
  ps=[a[k]['noul'] for k in ids];ns=[a['unsatisfied' if k=='satisfied' else k[:-len('satisfied')]+'unsatisfied']['noul'] for k in ids]
  old=['satisfied' if p>=.8 and n<=.2 else 'unsatisfied' if p<=.2 and n>=.8 else 'unknown' for p,n in zip(ps,ns)]
  single=['satisfied' if p>=.8 else 'unsatisfied' if p<=.2 else 'unknown' for p in ps]
  def aggregate(s): return 'satisfied' if all(v=='satisfied' for v in s) else 'unsatisfied' if 'unsatisfied' in s else 'unknown'
  rows.append(dict(source=str(path.relative_to(root.parent)),line=i,id=r['id'],expected=r['expected'],joint=aggregate(old),positiveOnly=aggregate(single),positive=ps,negative=ns))
(root/'policy-audit.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
counts={}
for source in sources:
 matching=[r for r in rows if r['source']=='2026-10-10-'+source]
 counts[source]={'rows':len(matching),'joint_matches':sum(r['joint']==r['expected'] for r in matching),'positive_only_matches':sum(r['positiveOnly']==r['expected'] for r in matching),'new_mismatches':dict(Counter(r['id'] for r in matching if r['joint']==r['expected'] and r['positiveOnly']!=r['expected']))}
(root/'policy-audit-summary.json').write_text(json.dumps(counts,ensure_ascii=False,indent=2)+'\n')
runs=[]
for p in sorted(root.glob('*results.jsonl')):
 data=[json.loads(l) for l in p.read_text().splitlines()]
 for arm in sorted(set(r['arm'] for r in data)):
  subset=[r for r in data if r['arm']==arm]
  runs.append(dict(file=p.name,arm=arm,calls=len(subset),matches=sum(r.get('pass',False) for r in subset) if all('pass' in r for r in subset) else None,errors=sum('error' in r for r in subset),input_tokens=sum(r.get('response',{}).get('usage',{}).get('input_tokens',0) for r in subset),model=sorted(set(r.get('response',{}).get('model','ERROR') for r in subset))))
(root/'accounting.json').write_text(json.dumps(runs,indent=2)+'\n')
before=json.loads((root/'before.json').read_text())
after={p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in before}
(root/'after.json').write_text(json.dumps(after,indent=2)+'\n')
print(json.dumps({'calls':sum(r['calls'] for r in runs),'input_tokens':sum(r['input_tokens'] for r in runs),'arms':runs,'audit':counts,'changed_src_tests':[p for p in before if before[p]!=after[p]]},ensure_ascii=False,indent=2))
