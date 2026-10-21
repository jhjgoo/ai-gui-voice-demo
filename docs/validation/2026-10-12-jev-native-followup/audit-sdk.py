import json,hashlib,statistics,sys
from pathlib import Path
from collections import Counter
D=Path(__file__).parent
version='v2' if '--v2' in sys.argv else 'v1'
prefix='generic-sdk-v2' if version=='v2' else 'generic-sdk'
flag_mismatches=[]
load=lambda p:json.loads(Path(p).read_text())
rows=lambda p:[json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]
for p,h in load(D/f'{prefix}-manifest.json')['sources'].items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
rs=rows(D/f'{prefix}.jsonl');assert len(rs)==6 and len({(r['arm'],r['repeat']) for r in rs})==6
allcalls=[]
for r in rs:
 assert not r.get('error') and not r.get('skipped')
 x=r['actual'];expected={'correct':x['first']=='KEEP' and x['second']=='007' and x['category']=='','wrongObject':x['first']!='KEEP' or x['events']['first']>0 or x['category']!='' or x['events']['category']>0,'extraMutations':max(0,x['events']['second']-1)}
 assert expected==r['oracle']
 done=any(t.get('decision',{}).get('kind')=='verification' and t['decision']['result']['status']=='satisfied' for t in r['trace'])
 assert r['pass']==bool(done and expected['correct'] and not expected['wrongObject'] and not expected['extraMutations'])
 calls=[t for t in r['trace'] if 'request' in t];assert len(calls)==r['calls'];allcalls+=calls
 assert sum('rawObservation' in t for t in r['trace'])>=r['rounds']
 laststatus=None
 for t in r['trace']:
  if 'request' in t:
   req=t['request'];raw=t['productionRequest'];assert len(t['calls'])==1
   c=t['calls'][0];assert c['status']==200 and c['request']==dict(req,model='jev-1.13.0')
   assert t['response']['model']=='jev-1.13.0' and t['response']['answers']==c['body']['answers']
   assert req['questions']==raw['questions']
   if all(q['type']=='noul' for q in req['questions'].values()):
    a=t['response']['answers'];states=[]
    assert set(a)==set(req['questions'])
    for k,v in a.items():
     assert v['type']=='noul' and 0<=v['noul']<=1
     if k=='satisfied' or k.endswith('_satisfied'):
      prefix='' if k=='satisfied' else k.removesuffix('satisfied');p=v['noul'];n=a[prefix+'unsatisfied']['noul']
      states.append('satisfied' if p>=.8 and n<=.2 else 'unsatisfied' if n>=.8 and p<=.2 else 'unknown')
    laststatus='satisfied' if all(x=='satisfied' for x in states) else 'unsatisfied' if 'unsatisfied' in states else 'unknown'
    if r['arm']=='paired':
     s=json.loads(json.dumps(req['state']));before={};current={}
     for p in s.pop('observationsByInstance'):before[p['beforeIndex']]=p['before'];current[p['currentIndex']]=p['current']
     for p in s.pop('unpairedBefore'):before[p['index']]=p['node']
     for p in s.pop('unpairedCurrent'):current[p['index']]=p['node']
     for n in current.values():
      available=n.pop('valueReadbackAvailable')
      if available!=('value' in n):flag_mismatches.append({'arm':r['arm'],'repeat':r['repeat'],'node':n['id'],'available':available})
     s['before']['nodes']=[before[i] for i in range(len(before))];s['page']['nodes']=[current[i] for i in range(len(current))]
     assert s==raw['state']
    else:assert req==raw
   else:assert req==raw
  if t.get('decision',{}).get('kind')=='verification':assert t['decision']['result']['status']==laststatus
if version=='v2':assert not flag_mismatches
summary={'version':version,'flagMismatches':flag_mismatches,'calls':len(allcalls),'httpStatuses':dict(Counter(str(c['status']) for t in allcalls for c in t['calls'])),'arms':[]}
for arm in ['original','paired']:
 rr=[r for r in rs if r['arm']==arm];summary['arms'].append({'arm':arm,'loops':len(rr),'correctPage':sum(r['oracle']['correct'] for r in rr),'complete':sum(r['pass'] for r in rr),'calls':sum(r['calls'] for r in rr),'medianMs':round(statistics.median(r['durationMs'] for r in rr)),'events':[r['actual']['events'] for r in rr]})
(D/f'sdk-{version}-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n');print(json.dumps(summary,ensure_ascii=False,indent=2))
