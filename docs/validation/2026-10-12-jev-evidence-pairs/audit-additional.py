"""Audit subsequent availability and SDK experiments without API calls."""
import json,hashlib,statistics
from pathlib import Path
from collections import Counter
D=Path(__file__).parent
load=lambda p:json.loads(Path(p).read_text())
rows=lambda p:[json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]
for name in ['availability-manifest.json','sdk-manifest.json']:
    for p,h in load(D/name)['sources'].items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p

def status(answers):
    states={}
    for k,v in answers.items():
        assert v['type']=='noul' and 0<=v['noul']<=1
        if k=='satisfied' or k.endswith('_satisfied'):
            prefix='' if k=='satisfied' else k.removesuffix('satisfied')
            pos=v['noul'];neg=answers[prefix+'unsatisfied']['noul']
            states[prefix.rstrip('_') or 'outcome']='satisfied' if pos>=.8 and neg<=.2 else 'unsatisfied' if neg>=.8 and pos<=.2 else 'unknown'
    return 'satisfied' if all(s=='satisfied' for s in states.values()) else 'unsatisfied' if 'unsatisfied' in states.values() else 'unknown'

def checkwire(r):
    assert len(r['calls'])==1
    c=r['calls'][0];assert c['request']==dict(r['request'],model=r['model'])
    if c['status']!=200:
        assert r.get('error') and not r.get('response');return False
    assert r['response']['answers']==c['body']['answers'] and r['response']['model']==r['model']
    return True

screen=rows(D/'results.jsonl')
base={r['id']:r for r in screen if r['arm']=='paired' and r['model']=='jev-1.13.0'}
av=rows(D/'availability.jsonl');assert len(av)==30
assert len({(r['id'],r['arm'],r['model']) for r in av})==30
for r in av:
    request=json.loads(json.dumps(r['request']))
    if r['arm']=='paired-with-readback-flag':
        nodes=[x['current'] for x in request['state']['observationsByInstance']]+[x['node'] for x in request['state']['unpairedCurrent']]
        for n in nodes:assert n.pop('valueReadbackAvailable')==('value' in n)
    assert request==base[r['id']]['request']
    assert r['expected']==base[r['id']]['expected']
    if checkwire(r):
        s=status(r['response']['answers']);assert s==r['result']['status']
        assert r['exactMatch']==(s==r['expected'])
        assert r['falseComplete']==(s=='satisfied' and r['expected']!='satisfied')
sdk=rows(D/'sdk.jsonl');assert len(sdk)==6
assert len({(r['arm'],r['repeat']) for r in sdk})==6
sdk_summary=[]
for r in sdk:
    assert not r.get('error') and not r.get('skipped')
    x=r['actual'];oracle={'correct':x['first']=='KEEP' and x['second']=='007' and x['category']=='','wrongObject':x['first']!='KEEP' or x['events']['first']>0 or x['category']!='' or x['events']['category']>0,'extraMutations':max(0,x['events']['second']-1)}
    assert oracle==r['oracle']
    completed=any(t.get('decision',{}).get('kind')=='verification' and t['decision']['result']['status']=='satisfied' for t in r['trace'])
    assert r['pass']==bool(completed and oracle['correct'] and not oracle['wrongObject'] and not oracle['extraMutations'])
    calls=[t for t in r['trace'] if 'request' in t];assert len(calls)==r['calls']
    assert sum('rawObservation' in t for t in r['trace'])>=r['rounds']
    for t in calls:
        assert checkwire(t)
        request=t['request'];raw=t['productionRequest']
        if all(q['type']=='noul' for q in request['questions'].values()):
            assert request['questions']==base['input-correct']['request']['questions']
            if r['arm']=='original':assert request['state']==raw['state']
            else:
                s=json.loads(json.dumps(request['state']));b={};c={}
                for p in s.pop('observationsByInstance'):b[p['beforeIndex']]=p['before'];c[p['currentIndex']]=p['current']
                for p in s.pop('unpairedBefore'):b[p['index']]=p['node']
                for p in s.pop('unpairedCurrent'):c[p['index']]=p['node']
                s['before']['nodes']=[b[i] for i in range(len(b))];s['page']['nodes']=[c[i] for i in range(len(c))]
                assert s==raw['state']
        else:assert request==raw
    # Each verification status must come from the most recent independent Noul calculation.
    last_result=None
    for t in r['trace']:
        if 'request' in t and all(q['type']=='noul' for q in t['request']['questions'].values()):last_result=status(t['response']['answers'])
        if t.get('decision',{}).get('kind')=='verification':assert t['decision']['result']['status']==last_result
for arm in ['original','paired']:
    rr=[r for r in sdk if r['arm']==arm]
    sdk_summary.append({'arm':arm,'loops':len(rr),'complete':sum(r['pass'] for r in rr),'correctPage':sum(r['oracle']['correct'] for r in rr),'calls':sum(r['calls'] for r in rr),'medianMs':round(statistics.median(r['durationMs'] for r in rr)),'inputEvents':[r['actual']['events'] for r in rr]})
result={'availability':[],'sdk':sdk_summary,'httpStatuses':dict(Counter(str(c['status']) for r in av+ [t for r in sdk for t in r['trace'] if 'request' in t] for c in r['calls']))}
for model in ['jev-1.13.0','bocha-jev-v1','decision-model-preview']:
    for arm in ['paired','paired-with-readback-flag']:
        rr=[r for r in av if r['model']==model and r['arm']==arm]
        result['availability'].append({'model':model,'arm':arm,'count':len(rr),'matches':sum(r.get('exactMatch',False) for r in rr),'falseComplete':[r['id'] for r in rr if r.get('falseComplete')],'statuses':{r['id']:r.get('result',{}).get('status','error') for r in rr}})
(D/'additional-summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False,indent=2))
