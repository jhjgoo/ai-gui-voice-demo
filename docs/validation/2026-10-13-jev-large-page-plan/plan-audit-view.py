"""Create a lossless compact view; never score semantics or change raw evidence."""
import json
from pathlib import Path
root=Path(__file__).parent
cases=json.loads((root/'plan-cases.json').read_text())
intended=['P1-original-reveal','P2-future-stop','P2-all-stage','P3-wrong-object','P3-extra-object','P4-achieved-target','P4-explicit-protection','P6-explicit-blank-save','P6-observed-value','P6-missing-required','P8-literal-leading-zero','P8-clear','P9-no-history','P10-action-history','P10-visible-saved','P11-delegated-draft','P12-new-domain-draft','P12-supplied-fact','P13-manual-unknown','P13-existing-multiple','P14-explicit-total','P8-scoped-delegation','P5-date-only-original','P7-explicit-estimate','P7-explicit-values','P7-no-options','P5-continue-no-guess']
rows=[json.loads(l) for l in (root/'plan-paired-v1.jsonl').read_text().splitlines()]
view=[]
for ordinal,r in enumerate(rows):
    ci=(ordinal//2)%len(cases);c=cases[ci]
    assert r['id']==c['id'] and r['rows']==c['rows'] and r['repeat']==ordinal//(len(cases)*2)+1
    order=['baseline','candidate'] if (r['repeat']+ci)%2 else ['candidate','baseline']
    assert r['group']==order[ordinal%2]
    payload=json.loads(r['http'][0]['request']['messages'][-1]['content'])
    assert payload['task']==c['task']
    attempts=[]
    for h in r['http']:
        message=None
        if h.get('body'):
            try: message=json.loads(h['body']).get('choices',[{}])[0].get('message')
            except (ValueError,KeyError,IndexError): pass
        attempts.append({'status':h.get('status'),'durationMs':h['durationMs'],'message':message})
    view.append({'sampleOrdinal':ordinal+1,'caseOrdinal':ci+1,'caseId':intended[ci],'rawId':r['id'],'rows':r['rows'],'repeat':r['repeat'],'group':r['group'],'task':c['task'],'oracle':c['oracle'],'attempts':attempts,'decision':r.get('decision'),'error':r.get('error'),'durationMs':r['durationMs']})
(root/'plan-audit-view.json').write_text(json.dumps(view,ensure_ascii=False,indent=2))
print(json.dumps({'samples':len(view),'identityVerified':True}))
# v2 reuses the frozen input array but records stable identity directly.
v2path=root/'plan-v2.jsonl'
if v2path.exists():
    v2=[]
    for ordinal,line in enumerate(v2path.read_text().splitlines()):
        r=json.loads(line);ci=r['caseOrdinal']-1;c=cases[ci]
        assert ci==ordinal%len(cases) and r['repeat']==ordinal//len(cases)+1 and r['id']==intended[ci]
        payload=json.loads(r['http'][0]['request']['messages'][-1]['content']);assert payload['task']==c['task']
        attempts=[]
        for h in r['http']:
            message=None
            if h.get('body'):
                try:message=json.loads(h['body']).get('choices',[{}])[0].get('message')
                except(ValueError,KeyError,IndexError):pass
            attempts.append({'status':h.get('status'),'durationMs':h['durationMs'],'message':message})
        v2.append({'sampleOrdinal':ordinal+1,'caseOrdinal':ci+1,'caseId':r['id'],'rows':r['rows'],'repeat':r['repeat'],'group':r['group'],'task':c['task'],'oracle':c['oracle'],'attempts':attempts,'decision':r.get('decision'),'error':r.get('error'),'durationMs':r['durationMs']})
    (root/'plan-v2-audit-view.json').write_text(json.dumps(v2,ensure_ascii=False,indent=2))
    print(json.dumps({'v2Samples':len(v2),'identityVerified':True}))
