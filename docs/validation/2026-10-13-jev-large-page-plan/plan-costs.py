"""Summarize mechanical counters only; output acceptance requires semantic audit."""
import json
from collections import defaultdict
from pathlib import Path
root=Path(__file__).parent
summaries={}
for name in ['plan-paired-v1','plan-v2','plan-source-diagnostic']:
    path=root/(name+'.jsonl')
    if not path.exists(): continue
    groups=defaultdict(lambda:{'samples':0,'decisions':0,'errors':[],'http':0,'wallMs':0,'httpMs':0,'reportedInputTokens':0,'reportedOutputTokens':0,'reportedTotalTokens':0,'httpWithoutUsage':0})
    for line in path.read_text().splitlines():
        r=json.loads(line);g=groups[r['group']];g['samples']+=1;g['decisions']+=bool(r.get('decision'));g['wallMs']+=r['durationMs'];g['http']+=len(r['http'])
        if r.get('error'):g['errors'].append({'id':r['id'],'caseOrdinal':r.get('caseOrdinal'),'repeat':r['repeat'],'error':r['error']})
        for h in r['http']:
            g['httpMs']+=h['durationMs']
            try:u=json.loads(h.get('body','')).get('usage')
            except ValueError:u=None
            if u:
                g['reportedInputTokens']+=u.get('prompt_tokens',0);g['reportedOutputTokens']+=u.get('completion_tokens',0);g['reportedTotalTokens']+=u.get('total_tokens',0)
            else:g['httpWithoutUsage']+=1
    summaries[name]=dict(groups)
(root/'plan-mechanical-summary.json').write_text(json.dumps(summaries,ensure_ascii=False,indent=2))
print(json.dumps(summaries,ensure_ascii=False))
