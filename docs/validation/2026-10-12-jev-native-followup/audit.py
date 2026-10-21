"""Offline native-provider evidence audit. No network or production oracle calls."""
import json,hashlib,statistics,sys
from pathlib import Path
from collections import Counter
D=Path(__file__).parent
load=lambda p:json.loads(Path(p).read_text())
rows=lambda p:[json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]
for p,h in load(D/'candidate-freeze.json')['sources'].items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
old='docs/validation/2026-10-12-jev-generated-checks'
template=next(r['request'] for r in rows(Path(old)/'results.jsonl') if r['id']=='input-correct' and r['arm']=='generated' and r['model']=='jev-1.13.0')

def restore(state,arm):
    s=json.loads(json.dumps(state));before={};current={}
    for p in s.pop('observationsByInstance'):
        before[p['beforeIndex']]=p['before'];current[p['currentIndex']]=p['current']
    for p in s.pop('unpairedBefore'):before[p['index']]=p['node']
    for p in s.pop('unpairedCurrent'):current[p['index']]=p['node']
    assert sorted(before)==list(range(len(before))) and sorted(current)==list(range(len(current)))
    if arm=='flag':
        for n in current.values():assert n.pop('valueReadbackAvailable')==('value' in n)
    s['before']['nodes']=[before[i] for i in range(len(before))];s['page']['nodes']=[current[i] for i in range(len(current))]
    return s
summary={}
for suite in sys.argv[1:] or ['replay','holdout']:
    m=load(D/f'{suite}-manifest.json')
    for p,h in m['sources'].items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
    cases=load(Path(old)/'cases.json') if suite=='replay' else load(D/'holdout-cases.json')
    cases={c['id']:c for c in cases}
    rs=rows(D/f'{suite}.jsonl');assert len(rs)==m['maxCalls']
    assert len({(r['id'],r['arm'],r['repeat']) for r in rs})==len(rs)
    for r in rs:
        if r.get('skipped'):continue
        c=cases[r['id']];assert r['expected']==c['expected'] and r['expectedConditions']==c['expectedConditions']
        assert r['request']['questions']==template['questions']
        assert restore(r['request']['state'],r['arm'])==c['state']
        assert len(r['calls'])==1
        wire=r['calls'][0];assert wire['request']==dict(r['request'],model=r['model'])
        if wire['status']!=200:
            assert r.get('error') and not r.get('response');continue
        assert r['response']['answers']==wire['body']['answers'] and r['response']['model']=='jev-1.13.0'
        a=r['response']['answers'];assert set(a)==set(r['request']['questions'])
        cond={}
        for key,v in a.items():
            assert v['type']=='noul' and 0<=v['noul']<=1
            if key=='satisfied' or key.endswith('_satisfied'):
                prefix='' if key=='satisfied' else key.removesuffix('satisfied');pos=v['noul'];neg=a[prefix+'unsatisfied']['noul']
                cond[prefix.rstrip('_') or 'outcome']='satisfied' if pos>=.8 and neg<=.2 else 'unsatisfied' if neg>=.8 and pos<=.2 else 'unknown'
        result='satisfied' if all(x=='satisfied' for x in cond.values()) else 'unsatisfied' if 'unsatisfied' in cond.values() else 'unknown'
        assert cond=={x['id']:x['status'] for x in r['result']['conditions']}
        assert r['result']['status']==result
        assert r['exactMatch']==(result==r['expected'])
        assert r['falseComplete']==(result=='satisfied' and r['expected']!='satisfied')
    summary[suite]={'httpStatuses':dict(Counter(str(c['status']) for r in rs for c in r.get('calls',[]))),'arms':[]}
    for arm in ['paired','flag']:
        rr=[r for r in rs if r['arm']==arm]
        summary[suite]['arms'].append({'arm':arm,'attempts':len(rr),'valid':sum('result' in r for r in rr),'matches':sum(r.get('exactMatch',False) for r in rr),'falseComplete':[r['id']+'#'+str(r['repeat']) for r in rr if r.get('falseComplete')],'byCase':{ident:{'expected':cases[ident]['expected'],'statuses':dict(Counter(r.get('result',{}).get('status','error') for r in rr if r['id']==ident)),'conditions':{key:dict(Counter(next(c['status'] for c in r['result']['conditions'] if c['id']==key) for r in rr if r['id']==ident and 'result' in r)) for key in ['outcome','constraint_0']}} for ident in dict.fromkeys(r['id'] for r in rr)}})
(D/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))
