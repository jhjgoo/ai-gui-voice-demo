import json, hashlib, collections
from pathlib import Path
p=Path('.logs/jev-staged-20260929');summary={}
for n in ['entity-role','field-contract','completion-scope','completion-prompt','gap-grounding','plan-model']:
 rs=[json.loads(x) for x in (p/(n+'-results.jsonl')).read_text().splitlines()]
 summary[n]={a:{'total':len(q:=[r for r in rs if r['arm']==a]),'structural':sum(bool(r.get('structuralValid')) for r in q),'noCheckerFailure':sum(bool(r.get('structuralValid')) and not r.get('semanticFailures') for r in q),'failures':[{'caseId':r['caseId'],'repeat':r['repeat'],'failures':r.get('semanticFailures'),'error':r.get('error')} for r in q if not r.get('structuralValid') or r.get('semanticFailures')]} for a in ['baseline','candidate']}
for n in ['search','menu','objects','search-contract','matrix-contract','matrix-agent']:
 d=json.loads((p/(n+'.json')).read_text());groups=collections.defaultdict(list)
 for r in d['runs']:groups[r['caseId']].append(r)
 summary[n]={'total':len(d['runs']),'correct':sum(r['correct'] for r in d['runs']),'cases':{k:{'total':len(rs),'correct':sum(r['correct'] for r in rs),'pageOracleMatches':sum(all(c['matched'] for c in r['oracle']['checks']) for r in rs)} for k,rs in groups.items()}}
 rows=[json.loads(x) for x in Path(d['modelLog']).read_text().splitlines()];phases=collections.Counter();mixed=[]
 for r in rows:
  req=r.get('input'); qs=req.get('questions') if isinstance(req,dict) else None
  if not r.get('purpose') or not qs:continue
  groups=set('applicability' if q.startswith('feasible_') else 'rank' if q=='next_action' else 'completion' if q in ['readback_matches_goal','goal_state'] else q for q in qs)
  phases.update(groups)
  if len(groups)>1:mixed.append({'sessionId':r['sessionId'],'callIndex':r['callIndex'],'questions':list(qs)})
 summary[n]['phases']=dict(phases);summary[n]['mixed']=mixed
# Exact generation identity and I/O comparison for the fetched synthetic traces.
d=json.loads((p/'matrix-contract.json').read_text());rows=[json.loads(x) for x in Path(d['modelLog']).read_text().splitlines()];checks=[]
for f in p.glob('langfuse-v2-*-A.json'):
 data=json.loads(f.read_text());suffix=f.name.removeprefix('langfuse-v2-').removesuffix('.json');remote=data.get('data',[])
 for r in rows:
  if not r.get('purpose') or not r['sessionId'].endswith(suffix):continue
  id=hashlib.sha256(f"{r['traceId']}:{r['callIndex']}".encode()).hexdigest()[:16];found=[x for x in remote if x['id']==id]
  parse=lambda x:json.loads(x) if isinstance(x,str) else x
  checks.append({'session':suffix,'id':id,'purpose':r['purpose'],'remoteCount':len(found),'type':found[0]['type'] if found else None,'inputMatches':len(found)==1 and parse(found[0]['input'])==r['input'],'outputMatches':len(found)==1 and parse(found[0]['output'])==r['output'],'hasBothTimes':len(found)==1 and bool(found[0].get('startTime') and found[0].get('endTime'))})
summary['remoteChecks']=checks
(p/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print('matrix',summary['matrix-contract']['correct'],summary['matrix-contract']['total'],'remote',len(checks),sum(x['inputMatches'] and x['outputMatches'] and x['hasBothTimes'] and x['type']=='GENERATION' for x in checks))
print('phases',summary['matrix-contract']['phases'],'mixed',len(summary['matrix-contract']['mixed']))
