import json,collections,pathlib
p=pathlib.Path(__file__).parent

def rows(name):
 f=p/(name+'.jsonl')
 return [json.loads(s) for s in f.read_text().splitlines() if s.strip()] if f.exists() else []
def stats(rs,key='pass'):
 return {'total':len(rs),'passed':sum(bool(x.get(key)) for x in rs),'errors':sum(bool(x.get('error')) for x in rs),'falseComplete':sum(bool(x.get('falseComplete')) for x in rs)}
s={}
s['resultComparison']={arm:{**stats([r for r in rows('result-compare') if r['arm']==arm]),'allConditions':sum(bool(r.get('allConditions')) for r in rows('result-compare') if r['arm']==arm)} for arm in ['raw','paired']}
s['planCandidates']={arm:stats([r for r in rows('plan-compare') if r['arm']==arm]) for arm in ['baseline','gap-intent','request-last']}
for f in ['plan-compact','plan-compact-tools','plan-thinking','plan-grounded','plan-grounded-full','plan-review-draft']:s['planCandidates'][f]=stats(rows(f))
for f in ['value-compare','value-symmetric','fresh-result','fresh2-result','fresh2-sdk-fixed']:s[f]=stats(rows(f))
for f in ['loop','loop-stable','loop-disabled']:
 rs=rows(f);s[f]={'overall':stats(rs,'combinedPass'),'byScenario':{kind:stats([r for r in rs if r['kind']==kind],'combinedPass') for kind in ['select','entry','input','retry','open-fill','save']},'stops':dict(collections.Counter(r.get('stop') for r in rs))}
s['loopContractAudit']={k:json.loads((p/(k+'-summary.json')).read_text()) for k in ['loop-stable','loop-disabled'] if (p/(k+'-summary.json')).exists()}
s['planReview']=stats(rows('plan-review'),'kindPass');s['planNegative']=stats(rows('plan-negative'),'replans')
s['freshPlan']=stats(rows('fresh-plan'),'kindPass')
# Does not rewrite any source/manifest/raw evidence; semantic audit is a separate artifact.
(p/'summary.json').write_text(json.dumps(s,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(s,ensure_ascii=False,indent=2))
