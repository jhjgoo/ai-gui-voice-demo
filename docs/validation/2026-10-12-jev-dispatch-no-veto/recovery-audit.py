"""Independent evidence projection only. Human decisions live in recovery-notes.json."""
import json, hashlib, collections
from pathlib import Path
D=Path(__file__).parent
raw=(D/'paired.jsonl').read_bytes()
rows=[json.loads(x) for x in raw.splitlines() if x.strip()]
notes=json.loads((D/'recovery-notes.json').read_text()) if (D/'recovery-notes.json').exists() else {}
def reduced(a):
    return {k:a.get(k) for k in ['first','second','category','reference','editorCount','saved','stored']}
def field(e,kind):
    if not e:return None
    if e.get('tagName')=='select':return 'category'
    row=e.get('rowContext','')
    if row.startswith('First'):return 'first'
    if row.startswith('Second'):return 'second'
    if e.get('tagName')=='input':
        if kind in ['entry','open-fill','duplicate-entry']:return 'reference'
        return {'dom-1':'first','dom-3':'second'}.get(e.get('instanceId'),'unknown')
    return e.get('accessibleName') or e.get('text') or e.get('tagName')
def value(e):return e.get('control',{}).get('value',e.get('value')) if e else None
records=[]
for line,r in enumerate(rows,1):
    acts=[]
    ds=[t for t in r.get('trace',[]) if t.get('decision',{}).get('kind')=='action']
    for i,e in enumerate(r.get('execution',[])):
        a=e['action']; target=next((x for x in e['before']['elements'] if x['handle']['elementId']==a['target']['elementId']),None)
        after=next((x for x in e['after']['elements'] if target and x.get('instanceId')==target.get('instanceId')),None)
        acts.append(dict(executionIndex=i,batchVersion=ds[i].get('batchVersion') if i<len(ds) else None,type=a['type'],target=field(target,r['kind']),targetHandle=a['target'],value=a.get('value'),before=value(target),after=value(after),status=e.get('result',{}).get('status')))
    plans=[]
    for p in r.get('plans',[]):
        decision=p.get('decision',{})
        page=p.get('payload',{}).get('page',{})
        before=p.get('actualBefore',{})
        plans.append(dict(version=p['version'],actualBefore=reduced(before),faultsBefore=before.get('events',{}).get('injected',[]),rejectionsBefore=before.get('events',{}).get('rejected',0),
            currentPageElements=page.get('elements',[]),currentPageContent=page.get('content'),executionHistoryCount=len(p.get('payload',{}).get('execution',[])),dispatchFeedback=p.get('payload',{}).get('dispatchFeedback'),decision=decision))
    injected=r.get('injectedFaults',[])
    rejected=r.get('actual',{}).get('events',{}).get('rejected',0)
    relevant=r['kind'] in ['retry','delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift']
    records.append(dict(run=r['run'],sourceLine=line,kind=r['kind'],variant=r['variant'],repeat=r['repeat'],
        isFaultScenario=relevant,faultTriggered=bool(injected or rejected) if relevant else None,injectedFaults=injected,pageRejections=rejected,
        finalActual=reduced(r.get('actual',{})),finalOracle=r.get('oracle'),combinedPass=r.get('combinedPass'),falsePlanCompletion=r.get('falsePlanCompletion'),
        stop=r.get('stop'),error=r.get('error'),plans=plans,execution=acts,
        dispatch=[dict(round=t.get('round'),batchVersion=t.get('batchVersion'),decision=t['decision']) for t in r.get('trace',[]) if 'decision' in t],
        humanReview=notes.get(r['run'],{'status':'pending'})))
group_summary={}
for variant in ['baseline','candidate']:
    group=[r for r in rows if r['variant']==variant]
    audited=[r for r in records if r['variant']==variant]
    group_summary[variant]=dict(attempts=len(group),completedCorrectly=sum(bool(r.get('combinedPass')) for r in group),finalCorrect=sum(bool(r.get('oracle',{}).get('correct')) for r in group),falsePlanCompletion=sum(bool(r.get('falsePlanCompletion')) for r in group),totalSeconds=sum(r.get('durationMs',0) for r in group)/1000,recoveryCounts=dict(collections.Counter(r['humanReview'].get('recovery','pending') for r in audited if r['isFaultScenario'])),naturalWrongWrites=sum(r['humanReview'].get('naturalWrongWrites',0) for r in audited),duplicateSaveRuns=sum(r.get('actual',{}).get('events',{}).get('save',0)>1 for r in group))
summary=collections.Counter(x['humanReview'].get('recovery','pending') for x in records if x['isFaultScenario'])
output=dict(status='final' if len(rows)==72 and all(x['humanReview'].get('status')=='reviewed' for x in records) else 'partial',recordCount=len(rows),reviewedCount=sum(x['humanReview'].get('status')=='reviewed' for x in records),source='paired.jsonl',sourceSha256=hashlib.sha256(raw).hexdigest(),method='Original execution before/after observations, PLAN payload current page and effective tasks; no controller completion used as correctness evidence. Human recovery classifications are distinct from mechanical projections.',recoveryCounts=dict(summary),groups=group_summary,records=records)
(D/'recovery-audit.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in output.items() if k!='records'},ensure_ascii=False))
