"""Read-only accounting. Model completion is never the independent outcome oracle."""
import json, statistics, collections
from pathlib import Path
D=Path(__file__).parent
rows=[json.loads(x) for x in (D/'paired-v2.jsonl').read_text().splitlines() if x.strip()]
def med(xs): return round(statistics.median(xs),2) if xs else None
def analyze(r):
    plans=r.get('plans',[]); traces=r.get('trace',[])
    plan_calls=[c for p in plans for c in p.get('http',[])]
    jev=[t for t in traces if 'productionRequest' in t]
    usage=collections.Counter(); unknown_usage=0
    for c in plan_calls:
        try: u=json.loads(c.get('body','')).get('usage',{})
        except (ValueError,TypeError): u={}
        if not u: unknown_usage+=1
        for k,v in u.items():
            if isinstance(v,(int,float)): usage['plan_'+k]+=v
    for t in jev:
        for k,v in t.get('response',{}).get('usage',{}).items():
            if isinstance(v,(int,float)): usage['jev_'+k]+=v
    low=[]
    for t in jev:
        stage=t.get('metadata',{}).get('decisionStage')
        if stage not in ('tool_route','tool_arguments'):continue
        for a in t.get('response',{}).get('answers',{}).values():
            if a.get('type')!='choice':continue
            choice=a.get('choice'); ps=a.get('probabilities',{}); p=ps.get(choice,0)
            margin=p-max([v for k,v in ps.items() if k!=choice] or [0])
            if p < (.7 if stage=='tool_route' else .8) or margin < .2:
                low.append(dict(stage=stage,choice=choice,p=p,margin=margin))
    plan_after_fault=[]
    for p in plans:
        before=p.get('actualBefore',{}); faults=before.get('events',{}).get('injected',[])
        if faults:
            plan_after_fault.append(dict(version=p['version'],before={k:before.get(k) for k in ['first','second','reference','category','editorCount','saved','stored']},
                decision=p.get('decision'), page=p.get('payload',{}).get('page')))
    fault=bool(r.get('injectedFaults')); passed=r.get('combinedPass',False)
    return dict(run=r['run'],kind=r['kind'],repeat=r['repeat'],variant=r['variant'],
        finalCorrect=bool(r.get('oracle',{}).get('correct')),completedCorrectly=passed,
        cleanTrajectory=r.get('oracle',{}).get('cleanTrajectory',False),falseCompletion=r.get('falsePlanCompletion',False),
        faultTriggered=fault,stop=r.get('stop'),error=r.get('error'),durationMs=r.get('durationMs'),
        planHttp=len(plan_calls),jevHttp=sum(len(t.get('calls',[])) for t in jev),
        planMs=sum(c.get('durationMs',0) for c in plan_calls),jevMs=sum(t.get('durationMs',0) for t in jev),usage=dict(usage),unknownPlanUsage=unknown_usage,
        historicalThresholdRejections=low,returnsToPlan=[t.get('reason','MODEL_RETURN_PLAN') for t in traces if t.get('returnPlan')],
        transportFailures=[c for t in jev for c in t.get('calls',[]) if c.get('status')!=200],
        planAfterFault=plan_after_fault,actions=[dict(type=e['action']['type'],value=e['action'].get('value'),target=e['action'].get('target'),status=e.get('result',{}).get('status')) for e in r.get('execution',[])],
        oracle=r.get('oracle'),actual=r.get('actual'))
records=[analyze(r) for r in rows]
summary={}
for variant in ['baseline','candidate']:
    xs=[r for r in records if r['variant']==variant]
    completed=sum(r['completedCorrectly'] for r in xs)
    times=[r['durationMs'] for r in xs if r['durationMs'] is not None]
    summary[variant]=dict(attempts=len(xs),completedCorrectly=completed,finalCorrect=sum(r['finalCorrect'] for r in xs),
        cleanCompleted=sum(r['completedCorrectly'] and r['cleanTrajectory'] for r in xs),falseCompletion=sum(r['falseCompletion'] for r in xs),
        wallMs=round(sum(times),2),medianAllMs=med(times),secondsPerCorrect=round(sum(times)/1000/completed,2) if completed else None,
        planHttp=sum(r['planHttp'] for r in xs),jevHttp=sum(r['jevHttp'] for r in xs),
        historicalLowVotes=sum(len(r['historicalThresholdRejections']) for r in xs),
        returnsToPlan=dict(collections.Counter(x for r in xs for x in r['returnsToPlan'])),
        duplicateSaves=sum((r.get('actual') or {}).get('events',{}).get('save',0)>1 for r in xs),
        usage=dict(sum((collections.Counter(r['usage']) for r in xs),collections.Counter())),
        transportFailures=sum(len(r['transportFailures']) for r in xs))
by_case=[]
for kind in dict.fromkeys(r['kind'] for r in rows):
    v={}
    for variant in ['baseline','candidate']:
        xs=[r for r in records if r['kind']==kind and r['variant']==variant]
        v[variant]=dict(n=len(xs),passCount=sum(r['completedCorrectly'] for r in xs),medianMs=med([r['durationMs'] for r in xs if r['durationMs'] is not None]))
    by_case.append(dict(kind=kind,**v))
pairs=[]
for b in records:
    if b['variant']!='baseline':continue
    c=next((x for x in records if x['variant']=='candidate' and x['kind']==b['kind'] and x['repeat']==b['repeat']),None)
    if c and b['completedCorrectly'] and c['completedCorrectly']:
        pairs.append(dict(kind=b['kind'],repeat=b['repeat'],baselineMs=b['durationMs'],candidateMs=c['durationMs'],deltaMs=c['durationMs']-b['durationMs']))
result=dict(recordCount=len(rows),groups=summary,byCase=by_case,pairedSuccessful=dict(n=len(pairs),baselineMs=sum(p['baselineMs'] for p in pairs),candidateMs=sum(p['candidateMs'] for p in pairs),medianDeltaMs=med([p['deltaMs'] for p in pairs])),pairs=pairs)
(D/'counts-v2.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
(D/'audit-input-v2.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False,indent=2))
