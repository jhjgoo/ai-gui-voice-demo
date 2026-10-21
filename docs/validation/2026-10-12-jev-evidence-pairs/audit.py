"""Offline evidence audit: requests, condition answers, parity, independent aggregation."""
import json, hashlib, statistics
from pathlib import Path
from collections import Counter
D=Path(__file__).parent
load=lambda p:json.loads(Path(p).read_text())
rows=lambda p:[json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]
m=load(D/'manifest.json')
for p,h in m['sources'].items(): assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
source=rows('docs/validation/2026-10-12-jev-generated-checks/results.jsonl')
original={r['id']:r for r in source if r['family']=='input' and r['arm']=='generated' and r['model']==m['models'][0]}
screen=rows(D/'results.jsonl');assert len(screen)==m['maxCalls']
confirm=rows(D/'confirm.jsonl'); cm=load(D/'confirm-manifest.json'); assert len(confirm)==cm['maxCalls']
for p,h in cm['sources'].items(): assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
rs=screen+confirm
assert len({(r['id'],r['arm'],r['model'],r.get('repeat',0)) for r in rs})==len(rs)

def unpair(s):
    s=json.loads(json.dumps(s));before={};current={}
    for p in s.pop('observationsByInstance'):
        before[p['beforeIndex']]=p['before'];current[p['currentIndex']]=p['current']
    for x in s.pop('unpairedBefore'):before[x['index']]=x['node']
    for x in s.pop('unpairedCurrent'):current[x['index']]=x['node']
    assert sorted(before)==list(range(len(before)))
    assert sorted(current)==list(range(len(current)))
    s['before']['nodes']=[before[i] for i in range(len(before))]
    s['page']['nodes']=[current[i] for i in range(len(current))]
    return s

for r in rs:
    old=original[r['id']]
    assert r['expected']==old['expected'] and r['expectedConditions']==old['expectedConditions']
    assert r['request']['questions']==old['request']['questions']
    state=r['request']['state']
    if r['arm'].startswith('paired'):state=unpair(state)
    ref=json.loads(json.dumps(old['request']['state']))
    if 'without-receipt' in r['arm']:del ref['recentResult']
    assert state==ref,(r['id'],r['arm'])
    assert not r.get('skipped') and len(r['calls'])==1
    c=r['calls'][0];assert c['request']==dict(r['request'],model=r['model'])
    if c['status']!=200:
        assert r.get('error') and not r.get('result');continue
    assert r['response']['model']==r['model']
    a=r['response']['answers'];assert a==c['body']['answers'] and set(a)==set(r['request']['questions'])
    conditions={}
    for k,v in a.items():
        assert v['type']=='noul' and 0<=v['noul']<=1
        if k=='satisfied' or k.endswith('_satisfied'):
            prefix='' if k=='satisfied' else k.removesuffix('satisfied')
            p=v['noul'];n=a[prefix+'unsatisfied']['noul']
            conditions[prefix.rstrip('_') or 'outcome']='satisfied' if p>=.8 and n<=.2 else 'unsatisfied' if n>=.8 and p<=.2 else 'unknown'
    assert conditions=={c['id']:c['status'] for c in r['result']['conditions']}
    result='satisfied' if all(x=='satisfied' for x in conditions.values()) else 'unsatisfied' if 'unsatisfied' in conditions.values() else 'unknown'
    assert result==r['result']['status']
    assert r['exactMatch']==(result==r['expected'])
    assert r['falseComplete']==(result=='satisfied' and r['expected']!='satisfied')
summary=[]
for batch,data in [('screen',screen),('confirm',confirm)]:
 for model in m['models']:
    for arm in (m['arms'] if batch=='screen' else ['original','paired']):
        rr=[r for r in data if r['model']==model and r['arm']==arm]
        summary.append(dict(batch=batch,model=model,arm=arm,calls=len(rr),valid=sum('result' in r for r in rr),fixtureMatches=sum(r.get('exactMatch',False) for r in rr),falseComplete=[r['id'] for r in rr if r.get('falseComplete')],statuses={r['id']+'#'+str(r.get('repeat',0)):r.get('result',{}).get('status','error') for r in rr},conditionMatches={key:sum(next(c['status'] for c in r['result']['conditions'] if c['id']==key)==r['expectedConditions'][key] for r in rr if 'result' in r) for key in ['outcome','constraint_0']},medianMs=round(statistics.median(r['durationMs'] for r in rr)),meanRequestBytes=round(statistics.mean(len(json.dumps(r['request'],ensure_ascii=False,separators=(',',':')).encode()) for r in rr))))
report={'httpStatuses':dict(Counter(str(c['status']) for r in rs for c in r['calls'])),'rows':summary,'limits':'Current-state and before/current consistency diagnostic only. Preserving an endpoint value does not prove it was never touched. Single development trial, not online acceptance.'}
(D/'summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2))
