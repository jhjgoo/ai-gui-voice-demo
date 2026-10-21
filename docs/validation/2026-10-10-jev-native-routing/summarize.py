import json, hashlib, statistics
from pathlib import Path
p=Path(__file__).resolve().parent
native=[json.loads(l) for l in (p/'results.jsonl').read_text().splitlines()]
bocha=[json.loads(l) for l in Path('docs/validation/2026-10-10-jev-action-changes/development-results.jsonl').read_text().splitlines() if json.loads(l)['arm']=='baseline']
rows=[r for r in native if r.get('response')]
assert len(rows)==30 and all(r['response']['model']=='jev-1.13.0' for r in rows)
assert len(bocha)==30
summary=[]
for name in dict.fromkeys(r['id'] for r in bocha):
 ns=[r for r in rows if r['id']==name];bs=[r for r in bocha if r['id']==name]
 assert len(ns)==len(bs)==3
 for n in ns:
  request={k:v for k,v in n['request'].items() if k!='model'}
  assert request==bs[0]['request'],name
 def describe(rs,native=False):
  ans=[r['response']['answers']['tool'] for r in rs]
  return dict(selected=[a['choice'] for a in ans],probabilities=[a['probabilities'][a['choice']] for a in ans],confidence=[a['confidence'] for a in ans],adopted=[r.get('adopted' if native else 'choice') for r in rs],expectedRouteMatches=sum(r.get('expectedRouteMatch' if native else 'pass',False) for r in rs))
 summary.append(dict(id=name,expected=bs[0]['expected'],native=describe(ns,True),bochaHistorical=describe(bs)))
result=dict(calls=len(native),httpStatuses={str(s):sum(r['status']==s for r in native) for s in set(r['status'] for r in native)},nativeInputTokens=sum(r['response']['usage']['input_tokens'] for r in rows),nativeOutputTokens=sum(r['response']['usage']['output_tokens'] for r in rows),nativeLatencyMsMedian=statistics.median(r['durationMs'] for r in rows),nativeExpectedRouteMatches=sum(r['expectedRouteMatch'] for r in rows),bochaHistoricalExpectedRouteMatches=sum(r['pass'] for r in bocha),nativeAbstentions=sum(r['adopted'] is None for r in rows),comparison=summary)
(p/'summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
files=['src/server/jev-client.ts','src/server/jev-local-dispatch.ts']
(p/'source-hashes.json').write_text(json.dumps({f:hashlib.sha256(Path(f).read_bytes()).hexdigest() for f in files},indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='comparison'},indent=2))
