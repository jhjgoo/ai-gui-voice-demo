from pathlib import Path
from collections import Counter
import json,hashlib,statistics
p=Path(__file__).parent
read=lambda name:[json.loads(l)for l in(p/(name+'.jsonl')).read_text().splitlines()]
s={};http=[];usage=Counter();runs=[]
for name in ['results-screen','repeat','fresh','entry-results','routes','loop']:
 rows=read(name)
 rs=[x for r in rows for x in (r['runs'] if name=='results-screen' else [t for t in r['trace']if 'request'in t] if name=='loop' else [r])]
 for r in rs:
  http.extend(r.get('calls',[]));usage.update(r.get('response',{}).get('usage',{}))
 runs.extend(rs)
 s[name]={'rows':len(rows),'logicalJev':len(rs),'httpStatuses':dict(Counter(str(c.get('status')) for r in rs for c in r.get('calls',[])))}
 if name in ['results-screen','repeat','fresh']:
  s[name]['variants']={a:{'attempts':len(g),'overallCorrect':sum(bool(t.get('exactMatch'))for t in g),'allConditionsCorrect':sum(bool(t.get('allConditions'))for t in g),'falseComplete':sum(bool(t.get('falseComplete'))for t in g)} for a in dict.fromkeys(r['arm']for r in rows)for g in [[r for r in rows if r['arm']==a]]}
 if name=='entry-results':s[name]['cases']={a:dict(Counter(r.get('result',{}).get('status','error') for r in rows if r['id']==a))for a in dict.fromkeys(r['id']for r in rows)}
 if name=='loop':
  s[name]['scenarios']={k:{a:{'attempts':len(g),'pageCorrect':sum(bool(r.get('oracle',{}).get('correct'))for r in g),'localPass':sum(bool(r.get('pass'))for r in g),'combinedPass':sum(bool(r.get('combinedPass'))for r in g),'jevCalls':sum(r.get('calls',0)for r in g),'medianLoopMs':statistics.median(r['durationMs']for r in g)}for a in ['original','expanded']for g in [[r for r in rows if r['kind']==k and r['arm']==a]]}for k in ['select','entry','input','retry']}
planusage=Counter();plan={}
for name,field in [('loop-plans','outputs'),('loop','reviewOutputs'),('plan-review-negative','outputs'),('plan-review-neutral','outputs')]:
 rows=read(name);o=[x for r in rows for x in r.get(field,[])]
 plan[name]={'logicalCalls':sum(bool(r.get(field))for r in rows),'responseCallbacks':len(o)}
 for x in o:planusage.update(x.get('llmOutput',{}).get('tokenUsage',{}))
 if name.startswith('plan-review-'):plan[name]['falseCompletion']=sum(r.get('decision',{}).get('kind')=='complete'for r in rows)
s['totals']={'jevAttempts':len(runs),'jevHttp':len(http),'httpStatuses':dict(Counter(str(c.get('status'))for c in http)),'jevUsage':dict(usage),'planLogicalCalls':sum(x['logicalCalls']for x in plan.values()),'planResponseCallbacks':sum(x['responseCallbacks']for x in plan.values()),'planUsage':dict(planusage),'price':'not assessed; no currency cost claim'}
s['plan']=plan
(p/'summary.json').write_text(json.dumps(s,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(s['totals'],ensure_ascii=False))
# Mutable source logs used by PLAN diagnostic had an earlier complete-line prefix.
aliases=[]
for mf in p.glob('*manifest.json'):
 m=json.loads(mf.read_text())
 for f,h in m.get('sources',{}).items():
  b=Path(f).read_bytes()
  if hashlib.sha256(b).hexdigest()==h:continue
  if f.endswith('loop-plans.jsonl'):
   lines=b.splitlines(keepends=True)
   for i in range(1,len(lines)+1):
    prefix=b''.join(lines[:i])
    if hashlib.sha256(prefix).hexdigest()==h:
     dest=p/f'loop-plans-snapshot-{i}.jsonl';dest.write_bytes(prefix)
     aliases.append({'manifest':str(mf),'sourcePath':f,'sha256':h,'snapshot':str(dest),'reason':'Source log was appended as loop continued; captured complete-line prefix exactly matches recorded hash.'});break
   else:raise AssertionError((f,h))
  else:raise AssertionError((f,h))
(p/'source-snapshots.json').write_text(json.dumps(aliases,indent=2)+'\n')
print('All per-batch source hashes resolvable; historical log prefixes retained:',len(aliases))
