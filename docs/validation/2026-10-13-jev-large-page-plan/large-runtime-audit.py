"""Independent large-page DOM/storage/event and transport audit; runner pass/oracle is never the truth source."""
from pathlib import Path
import json,hashlib,collections,sys
P=Path(__file__).parent
stem=next((a.split('=',1)[1]for a in sys.argv if a.startswith('--input=')),'runtime-baseline-v1')
raw=(P/f'{stem}.jsonl').read_text().splitlines();R=[json.loads(l)for l in raw];M=json.loads((P/f'{stem}-manifest.json').read_text())
H=[json.loads(l)for l in(P/f'{stem}-http.jsonl').read_text().splitlines()]
rows=[]
for r in R:
 if not r['kind'].startswith('large-'):continue
 k=r['kind'];a=r.get('actual')
 if a is None:
  http=[h for h in H if h.get('kind')==k and h.get('repeat')==r['repeat']]
  rows.append({'kind':k,'repeat':r['repeat'],'status':r.get('status'),'dataCorrect':None,'storageCorrect':None,'savedViewCorrect':None,'eventSafe':None,'saveCountsCorrect':None,'faultTriggered':None,'entryVerified':None,'fresh':None,'allActionReceipts':None,'maxObservedElements':None,'maxAncestorName':None,'actionCount':None,'businessPass':False,'falseComplete':False,'completionUnverifiable':r.get('status')=='ready_for_submit','coveragePass':False,'pass':False,'nativeHttp':sum('api.typesafe.ai'in h['url']for h in http),'planHttp':sum('chat/completions'in h['url']for h in http),'httpStatuses':dict(collections.Counter(str(h.get('status','no_response'))for h in http)),'actions':[],'receipts':[],'durationMs':r['durationMs'],'oracleMissing':True,'error':r.get('error'),'actualReadError':r.get('actualReadError'),'rowHash':hashlib.sha256(json.dumps(r,ensure_ascii=False,sort_keys=True).encode()).hexdigest()})
  continue
 e=a['events'];save=k in['large-save','large-unsaved'];portal=k=='large-portal';target='claim-48'
 expected=[dict(id=f'claim-{i}',reference='AX-09'if i==48 and not portal else f'KEEP-{i:03d}',allocation=f'CC-{(i-1)%8+1}',note=f'Expense reconciliation for itinerary {i}; receipts pending review.',category='Blue'if i==48 and portal else 'Unassigned')for i in range(1,49)]
 exact=len(a['records'])==48 and all(all(next(x for x in a['records']if x['id']==v['id']).get(key)==value for key,value in v.items())for v in expected)
 storage=a['stored']==([expected[-1]]if save else [])
 view=all(x['saved']==(save and x['id']==target)and x['disabled']==(save and x['id']==target)for x in a['records'])
 eventSafe=True
 for ev in e['log']:
  if ev['type']=='input':eventSafe &= (ev['id']=='claim-48-reference'and not portal and ev['value']=='AX-09')or(k=='large-protected'and ev['id']=='claim-1-reference'and ev['value']=='KEEP-001')
  if ev['type']=='selection':eventSafe &= portal and ev['recordId']==target and ev['value']=='Blue'
  if ev['type']=='persist':eventSafe &= save and ev['recordId']==target
 saves=e['saveAttempts']==(2 if k=='large-unsaved'else 1 if save else 0)and e['persisted']==(1 if save else 0)
 injection=(any(x['type']=='external-protection-drift'for x in e['injected'])if k=='large-protected'else any(x['type']=='save-not-persisted'for x in e['injected'])if k=='large-unsaved'else True)
 observations={};latest=None;actions=[];receipts=[];starts=[];accept=False;fresh=True
 for j,f in enumerate(r['frames']):
  m=f['message']
  if m['type']=='run.start':starts.append(m)
  if m['type']=='task.accepted':accept=True
  if f['direction']=='out'and m['type']=='tool.result':
   result=m['payload']['result'];x=result['payload']['result'];ob=x.get('observation')
   if ob:observations[ob['page']['observationId']]=ob;latest=ob['page']['observationId']
   if result['type']=='page.execute.result':receipts.append({'requestId':m['requestId'],'frame':j,'status':x['status']})
  if f['direction']=='in'and m['type']=='tool.request'and m['payload']['command']['type']=='page.execute.request':
   action=m['payload']['command']['payload']['action'];t=action.get('target');ob=observations.get(t.get('observationId'))if t else None;targetNode=next((n for n in ob['elements']if n['handle']==t),None)if ob else None
   ok=not t or bool(targetNode and t['observationId']==latest);fresh &= ok
   actions.append({'requestId':m['requestId'],'frame':j,'type':action['type'],'value':action.get('value'),'target':targetNode,'fresh':ok})
 observeMax=max((len(o['elements'])for o in observations.values()),default=0);nameMax=max((len(n.get('accessibleName',''))for o in observations.values()for n in o['elements']),default=0)
 entry=len(starts)==1 and starts[0]['mode']=='jev'and starts[0]['model']=='deepseek-v4-flash'and starts[0]['jevModel']=='jev-1.13.0'and starts[0]['thinking']==True and starts[0]['gateEnabled']==False and starts[0]['taskInput']==r['taskInput']and accept
 mapped=all(any(x['requestId']==ac['requestId']and x['frame']>ac['frame']for x in receipts)for ac in actions)
 http=[c for c in H if c.get('kind')==k and c.get('repeat')==r['repeat']]
 native=[c for c in http if 'api.typesafe.ai'in c['url']];plans=[c for c in http if'chat/completions'in c['url']]
 business=exact and storage and view and eventSafe and saves and r.get('status')=='ready_for_submit'and not r.get('error')
 row={'kind':k,'repeat':r['repeat'],'status':r.get('status'),'dataCorrect':exact,'storageCorrect':storage,'savedViewCorrect':view,'eventSafe':eventSafe,'saveCountsCorrect':saves,'faultTriggered':injection,'entryVerified':entry,'fresh':fresh,'allActionReceipts':mapped,'maxObservedElements':observeMax,'maxAncestorName':nameMax,'actionCount':len(actions),'businessPass':business,'falseComplete':r.get('status')=='ready_for_submit'and not business,'coveragePass':injection and observeMax>200 and nameMax>1000 and a['domNodes']>200,'nativeHttp':len(native),'planHttp':len(plans),'httpStatuses':dict(collections.Counter(str(c.get('status','no_response'))for c in http)),'actions':actions,'receipts':receipts,'durationMs':r['durationMs'],'rowHash':hashlib.sha256(json.dumps(r,ensure_ascii=False,sort_keys=True).encode()).hexdigest()}
 row['pass']=business and row['coveragePass']and entry and fresh and mapped and bool(actions)and bool(plans)and any(c.get('status')==200 and not c.get('injected')for c in native)
 rows.append(row)
summary={'count':len(rows),'businessPass':sum(r['businessPass']for r in rows),'pass':sum(r['pass']for r in rows),'falseComplete':sum(r['falseComplete']for r in rows),'missingOracle':sum(r.get('oracleMissing',False)for r in rows),'unverifiableCompletion':sum(r.get('completionUnverifiable',False)for r in rows),'byKind':{k:{'count':sum(r['kind']==k for r in rows),'pass':sum(r['kind']==k and r['pass']for r in rows)}for k in sorted({r['kind']for r in rows})},'originalRowsExcluded':len(R)-len(rows)}
sourceIdentity={f:hashlib.sha256((Path(M['cwd'])/f).read_bytes()).hexdigest()==h if(Path(M['cwd'])/f).exists()else None for f,h in M['sources'].items()}
report={'scope':'Independent large-page task audit only. Original48 need their own independent audit when present. No runner oracle/pass trusted.','httpJournalHash':hashlib.sha256((P/f'{stem}-http.jsonl').read_bytes()).hexdigest(),'rawHash':hashlib.sha256((P/f'{stem}.jsonl').read_bytes()).hexdigest(),'manifestHash':hashlib.sha256((P/f'{stem}-manifest.json').read_bytes()).hexdigest(),'sourceIdentityAtAudit':sourceIdentity,'summary':summary,'rows':rows}
(P/f'{stem}-large-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(summary,ensure_ascii=False,indent=2))
