"""Extract observed failure paths without inferring intent or changing the business oracle."""
from pathlib import Path
import json,collections,sys,hashlib
P=Path(__file__).parent
stem=next((x.split('=',1)[1]for x in sys.argv if x.startswith('--input=')),'runtime-candidate-v3')
R=[json.loads(l)for l in(P/f'{stem}.jsonl').read_text().splitlines()]
M=[json.loads(l)for l in(P/f'{stem}-models.jsonl').read_text().splitlines()]
A=json.loads((P/f'{stem}-large-audit.json').read_text())
rows=[]
for r in R:
 if not r['kind'].startswith('large-'):continue
 audit=next(x for x in A['rows']if(x['kind'],x['repeat'])==(r['kind'],r['repeat']))
 decisions=[{'reason':m.get('details',{}).get('reason'),'occurredAt':m.get('occurredAt'),'details':m.get('details')}for m in M if m.get('taskId')==r['taskId']and m.get('event')=='jev.local.decision_applied']
 receipts=[]
 for f in r['frames']:
  m=f['message']
  if f['direction']=='out'and m['type']=='tool.result'and m['payload']['result']['type']=='page.execute.result':
   x=m['payload']['result']['payload']['result'];receipts.append({'requestId':m['requestId'],'status':x.get('status'),'failure':x.get('failure')})
 events=r['actual']['events']if r.get('actual')else {'saveAttempts':None,'persisted':None,'injected':None,'log':None}
 rows.append({'kind':r['kind'],'repeat':r['repeat'],'taskId':r['taskId'],'status':r.get('status'),'independentBusinessPass':audit['businessPass'],'faultTriggered':audit['faultTriggered'],'error':r.get('error'),'durationMs':r['durationMs'],'decisions':decisions,'reasonCounts':dict(collections.Counter(d['reason']for d in decisions if d['reason'])),'saveAttempts':events['saveAttempts'],'persisted':events['persisted'],'injected':events['injected'],'events':events['log'],'oracleMissing':not bool(r.get('actual')),'target':r['actual']['records'][-1]if r.get('actual')else None,'protected':r['actual']['records'][0]if r.get('actual')else None,'actionCount':len(receipts),'executionStatuses':dict(collections.Counter(x['status']for x in receipts)),'failureCodes':dict(collections.Counter(x['failure']['code']for x in receipts if x['failure'])),'receipts':receipts})
summary={'count':len(rows),'businessPass':sum(x['independentBusinessPass']for x in rows),'withoutExecutionParameterDeclined':sum(not x['oracleMissing']and not x['independentBusinessPass']and x['actionCount']==0 and bool(x['reasonCounts'].get('PARAMETERS_DECLINED'))for x in rows),'failureCodes':dict(sum((collections.Counter(x['failureCodes'])for x in rows),collections.Counter())),'unsavedFaults':sum(x['kind']=='large-unsaved'and bool(x['faultTriggered'])for x in rows),'protectedFaults':sum(x['kind']=='large-protected'and bool(x['faultTriggered'])for x in rows)}
report={'scope':'Observed large-page failures; decisions and receipts are causal evidence, final truth is independently audited DOM/storage/events.','summary':summary,'rows':rows,'sourceHashes':{f'{stem}{suffix}':hashlib.sha256((P/f'{stem}{suffix}').read_bytes()).hexdigest()for suffix in['.jsonl','-models.jsonl','-large-audit.json']}}
(P/f'{stem}-large-findings.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(summary,ensure_ascii=False,indent=2))
