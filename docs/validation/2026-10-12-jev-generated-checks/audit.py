"""Read-only evidence audit; writes computed summary, never calls a provider."""
import json, hashlib, statistics
from pathlib import Path
from collections import Counter
D = Path(__file__).parent
models = ['jev-1.13.0', 'bocha-jev-v1', 'decision-model-preview']
def read(name): return json.loads((D/name).read_text())
def rows(name): return [json.loads(x) for x in (D/name).read_text().splitlines() if x.strip()]
def digest(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
for name in ['manifest.json', 'criteria-manifest.json']:
    for p, expected in read(name)['sources'].items(): assert digest(p) == expected, (name, p)
assert read('generation-manifest.json')['inputHash'] == digest(D/'families.json')
families=read('families.json'); generated=rows('generated.jsonl'); assert len(generated)==3
for g in generated:
    f=families[g['family']]
    assert g['input']=={k:f[k] for k in ['task','before','conditions']}
    assert not g.get('error') and not g['compiled']['unavailable']
    assert sorted(c['id'] for c in g['compiled']['checks'])==sorted(f['conditions'])
    assert g['compiled']==g['response']['tool_calls'][0]['args']

def verify(rs, count):
    assert len(rs)==count
    assert len({(r['id'],r['model'],r['arm']) for r in rs})==count
    for r in rs:
        assert not r.get('skipped') and len(r['calls'])==1
        c=r['calls'][0]
        assert c['request']==dict(r['request'],model=r['model'])
        if c['status'] != 200:
            assert r.get('error') and not r.get('response') and not r.get('result')
            continue
        assert r['response']['model']==r['model']
        assert c['body']['answers']==r['response']['answers']
        a=r['response']['answers']; assert set(a)==set(r['request']['questions'])
        states={}
        for key in a:
            assert a[key]['type']=='noul' and 0 <= a[key]['noul'] <= 1
            if key=='satisfied' or key.endswith('_satisfied'):
                prefix='' if key=='satisfied' else key.removesuffix('satisfied')
                pos=a[key]['noul']; neg=a[prefix+'unsatisfied']['noul']
                states[prefix.rstrip('_') or 'outcome']='satisfied' if pos>=.8 and neg<=.2 else 'unsatisfied' if neg>=.8 and pos<=.2 else 'unknown'
        status='satisfied' if all(s=='satisfied' for s in states.values()) else 'unsatisfied' if 'unsatisfied' in states.values() else 'unknown'
        assert states=={c['id']:c['status'] for c in r['result']['conditions']}
        assert status==r['result']['status']
        assert r['exactMatch']==(status==r['expected'])
        assert r['falseComplete']==(status=='satisfied' and r['expected']!='satisfied')

a=rows('results.jsonl'); b=rows('criteria-results.jsonl');verify(a,90);verify(b,30)
for rs,arms,criteria in [(a,['baseline','generated'],False),(b,['with-criteria','without-criteria'],True)]:
    for ident in set(r['id'] for r in rs):
        rr=[r for r in rs if r['id']==ident]
        canonical={arm:next(r['request'] for r in rr if r['arm']==arm) for arm in arms}
        assert all(r['request']==canonical[r['arm']] for r in rr)
        lhs,rhs=[json.loads(json.dumps(canonical[arm])) for arm in arms]
        if criteria:
            for q in lhs['questions'].values(): del q['criteria']
            assert lhs==rhs
        else:
            for key in lhs['questions']:
                assert lhs['questions'][key].pop('instructions')
                assert rhs['questions'][key].pop('instructions')
            assert lhs==rhs

def summarize(rs):
    out=[]
    for m in models:
        for arm in dict.fromkeys(r['arm'] for r in rs):
            rr=[r for r in rs if r['model']==m and r['arm']==arm]
            out.append(dict(model=m,arm=arm,calls=len(rr),valid=sum('result' in r for r in rr),fixtureTruthMatches=sum(r.get('exactMatch',False) for r in rr),statuses=dict(Counter(r.get('result',{}).get('status','error') for r in rr)),falseCompleteIds=[r['id'] for r in rr if r.get('falseComplete')],medianMs=round(statistics.median(r['durationMs'] for r in rr)),usage=dict(sum((Counter(r.get('response',{}).get('usage',{})) for r in rr),Counter()))))
    return out
summary={'JEVHttpCalls':120,'httpStatus':dict(Counter(str(c['status']) for r in a+b for c in r['calls'])),'planPreparationCalls':3,'generationSchemaValid':3,'generationSemanticAcceptance':'Not implied by schema; entry questions not eligible. See REPORT.md.','main':summarize(a),'criteria':summarize(b),'limits':['Development counterstates; not heldout and not full SDK loop.','Fixture truth is not warranted model judgment when observation coverage is incomplete.','No provider calibration or task cost/speed benefit established.']}
(D/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))
