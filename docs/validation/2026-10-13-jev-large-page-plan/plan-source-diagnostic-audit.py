"""Verify the one-factor wire comparison and prepare raw arguments for human audit."""
import json
from pathlib import Path
root=Path(__file__).parent
cases=json.loads((root/'plan-source-diagnostic-cases.json').read_text())
rows=[json.loads(l) for l in (root/'plan-source-diagnostic.jsonl').read_text().splitlines()]
view=[]
pairs={}
for ordinal,r in enumerate(rows):
    ci=r['caseOrdinal']-1;c=cases[ci]
    assert ci==(ordinal//2)%len(cases) and r['repeat']==ordinal//(len(cases)*2)+1 and r['id']==c['id']
    order=['v2','omit-prior-constraints'] if (r['repeat']+ci)%2 else ['omit-prior-constraints','v2']
    assert r['group']==order[ordinal%2]
    wire=r['http'][0]['request'];payload=json.loads(wire['messages'][-1]['content']);assert payload['task']==c['task']
    pairs.setdefault((r['repeat'],ci),{})[r['group']]=wire
    attempts=[]
    for h in r['http']:
        msg=None
        if h.get('body'):
            try:msg=json.loads(h['body']).get('choices',[{}])[0].get('message')
            except(ValueError,IndexError):pass
        attempts.append({'status':h.get('status'),'durationMs':h['durationMs'],'tool_calls':(msg or {}).get('tool_calls'),'content':(msg or {}).get('content')})
    view.append({'sampleOrdinal':ordinal+1,'caseOrdinal':ci+1,'id':r['id'],'repeat':r['repeat'],'group':r['group'],'task':c['task'],'oracle':c['oracle'],'origin':c['origin'],'attempts':attempts,'decision':r.get('decision'),'error':r.get('error'),'durationMs':r['durationMs']})
checked=0
for pair in pairs.values():
    if len(pair)<2:continue
    base=json.loads(json.dumps(pair['v2']));changed=pair['omit-prior-constraints']
    user=json.loads(base['messages'][-1]['content'])
    for task in user.get('previousBatch',{}).get('tasks',[]):task.pop('constraints',None)
    # Compare parsed user data separately, leaving every other wire property exact.
    assert user==json.loads(changed['messages'][-1]['content'])
    base['messages'][-1]['content']=changed['messages'][-1]['content']
    assert base==changed,'Any system, schema or provider setting change invalidates the single-factor diagnosis'
    checked+=1
(root/'plan-source-diagnostic-audit-view.json').write_text(json.dumps(view,ensure_ascii=False,indent=2))
(root/'plan-source-diagnostic-wire-check.json').write_text(json.dumps({'samples':len(rows),'completePairsChecked':checked,'onlyPriorConstraintOmission':True},indent=2))
print(json.dumps({'samples':len(rows),'completePairsChecked':checked,'onlyPriorConstraintOmission':True}))
