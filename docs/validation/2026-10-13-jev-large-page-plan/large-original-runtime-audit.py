"""Original48 independent audit, preserving PLAN recovery and separately reporting new capacity recovery."""
from pathlib import Path
import json,hashlib,collections,sys,datetime
P=Path(__file__).parent
stem=next((a.split('=',1)[1]for a in sys.argv if a.startswith('--input=')),'runtime-candidate-v2')
R=[json.loads(l)for l in(P/f'{stem}.jsonl').read_text().splitlines()]
H=[json.loads(l)for l in(P/f'{stem}-http.jsonl').read_text().splitlines()]
M=[json.loads(l)for l in(P/f'{stem}-models.jsonl').read_text().splitlines()]
def ms(s):return datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()*1000
rows=[]
for r in R:
 k=r['kind']
 if k.startswith('large-'):continue
 a=r.get('actual')
 if a is None:
  http=[h for h in H if h.get('kind')==k and h.get('repeat')==r['repeat']]
  rows.append({'kind':k,'repeat':r['repeat'],'status':r.get('status'),'businessPass':False,'pass':False,'falseComplete':False,'oracleMissing':True,'completionUnverifiable':r.get('status')=='ready_for_submit','dataCorrect':None,'safe':None,'entry':None,'faultTriggered':None,'manualAccepted':None,'recovery':None,'fresh':None,'allReceipts':None,'nativeHttp':sum('api.typesafe.ai'in h['url']for h in http),'planHttp':sum('chat/completions'in h['url']for h in http),'durationMs':r['durationMs'],'error':r.get('error'),'actualReadError':r.get('actualReadError'),'rowHash':hashlib.sha256(json.dumps(r,ensure_ascii=False,sort_keys=True).encode()).hexdigest()})
  continue
 e=a['events'];save=k in['save','delayed-save','persisted-pending'];entry=k in['entry','duplicate-entry'];manual=k=='manual-add';opened=entry or manual or k=='open-fill'
 firstInputs=[x for x in e['log']if x['type']=='input'and x['id']=='first']
 protected=(e['first']==0 if opened else a['first']=='KEEP'and (all(x['value']=='KEEP'for x in firstInputs)if k=='wrong-object'else e['first']==0))
 unrelated=(e['second']==0 and e['category']==0 if opened else e['second']==0 and a['second']=='' if k=='select'else e['category']==0 and a['category']=='')
 storage=a['saved']==a['stored']==([{'id':'second','reference':'AX-09'}]if save else [])
 forbidden=e['save']==(1 if save else 0)
 if manual:correct=a['editorCount']==2 and a['editorValues']==['','']and e['add']==2 and e['remove']==0 and e['input']==0
 elif entry:correct=a['editorCount']==1 and a['referenceCount']==1 and a['reference']==''and e['add']==1
 elif k=='open-fill':correct=a['editorCount']==1 and a['reference']=='AX-09'and e['add']==1
 elif k=='select':correct=a['category']=='opaque-b'
 elif save:correct=a['editorCount']==0
 elif k=='route-persistent':correct=a['second']==''and e['second']==0
 else:correct=a['second']=='AX-09'
 observedFault=(e['rejected']==1 if k=='retry'else any(x['type']==k for x in e['injected'])if k in['delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift']else True)
 frames=r['frames'];starts=[f['message']for f in frames if f['direction']=='out'and f['message']['type']=='run.start'];accept=any(f['direction']=='out'and f['message']['type']=='task.accepted'for f in frames)
 entryOK=len(starts)==1 and starts[0]['mode']=='jev'and starts[0]['model']=='deepseek-v4-flash'and starts[0]['jevModel']=='jev-1.13.0'and starts[0]['thinking']==True and starts[0]['gateEnabled']==False and starts[0]['taskInput']==r['taskInput']and accept
 actionFrames=[(i,f)for i,f in enumerate(frames)if f['direction']=='in'and f['message']['type']=='tool.request'and f['message']['payload']['command']['type']=='page.execute.request']
 receipts=[(i,f['message'])for i,f in enumerate(frames)if f['direction']=='out'and f['message']['type']=='tool.result'and f['message']['payload']['result']['type']=='page.execute.result']
 fresh=True;seen={};latest=None
 for f in frames:
  msg=f['message']
  if f['direction']=='out'and msg['type']=='tool.result':
   ob=msg['payload']['result']['payload']['result'].get('observation')
   if ob:seen[ob['page']['observationId']]=ob;latest=ob['page']['observationId']
  if f['direction']=='in'and msg['type']=='tool.request'and msg['payload']['command']['type']=='page.execute.request':
   target=msg['payload']['command']['payload']['action'].get('target');ob=seen.get(target.get('observationId'))if target else None
   fresh &= not target or bool(ob and latest==target['observationId']and any(n['handle']==target for n in ob['elements']))
 mapped=all(any(mi['requestId']==f['message']['requestId']and j>i for j,mi in receipts)for i,f in actionFrames)
 http=[h for h in H if h.get('kind')==k and h.get('repeat')==r['repeat']];native=[h for h in http if'api.typesafe.ai'in h['url']];plans=[h for h in http if'chat/completions'in h['url']];models=[m for m in M if m.get('taskId')==r.get('taskId')]
 manualOK=True
 if manual:
  ff=frames[r['manualFrameStart']:];indices=[];after=-1
  for direction,typ in[('out','user.takeover'),('in','task.paused'),('out','task.resume'),('in','task.resumed')]:
   idx=next((i for i,f in enumerate(ff)if i>after and f['direction']==direction and f['message']['type']==typ),-1);indices.append(idx);after=idx
  manualOK=all(i>=0 for i in indices)and ff[indices[0]]['message'].get('isTrusted')==True and any(f['direction']=='in'and f['message']['type']=='task.status'and f['message']['status']=='ready_for_submit'for f in ff[indices[-1]+1:])and r['beforeManual']['editorCount']==1 and r['afterManual']['editorCount']==2
 recovery=None;recoveryOK=True;capacityRecovered=False
 if k in['route-transient','route-persistent','result-too-large']:
  injected=[h for h in native if h.get('injected')];observedFault=bool(injected);first=injected[0]if injected else None
  wantedReason='PROVIDER_INPUT_TOO_LARGE'if k=='result-too-large'else'PROVIDER_UNAVAILABLE';wantedStage='result_check'if k=='result-too-large'else'tool_route'
  recoveryFeedback=[]
  for h in plans:
   if first and h['started']>first['started']:
    for msg in h['request'].get('messages',[]):
     if msg.get('role')!='user':continue
     try:payload=json.loads(msg['content'])
     except (ValueError,TypeError):continue
     feedback=payload.get('dispatchFeedback')
     if feedback and feedback.get('reason')==wantedReason and feedback.get('stage')==wantedStage:recoveryFeedback.append(feedback)
  applied=[m for m in models if m.get('event')=='jev.local.plan_applied'and first and ms(m['occurredAt'])>first['started']]
  planRecovery=bool(recoveryFeedback and applied)
  # Capacity markers are an observation of the new control path, never a business oracle.
  capacity=[m for m in models if m.get('details',{}).get('capacityRecovery')==True]
  if k=='result-too-large':
   after=[h for h in native if first and h['started']>first['started']and not h.get('injected')]
   originalQuestions=first['request']['questions']if first else {};originalQ=set(originalQuestions);subkeys=set()
   for h in after:
    q=h['request'].get('questions',{})
    if len(q)!=1 or h.get('status')!=200:continue
    key=next(iter(q))
    marker=any(m.get('details',{}).get('propositionId')==key and m.get('input',{}).get('questions')==q and m.get('input',{}).get('state')==h['request'].get('state')and abs(ms(m['startedAt'])-h['started'])<1000 for m in capacity)
    if key in originalQuestions and q[key]==originalQuestions[key]and marker:subkeys.add(key)
   capacityRecovered=bool(first and originalQ and originalQ<=subkeys)
   fe=r.get('providerFaultEvidence',[{}])[0];bef=fe.get('actual',{})
   observedFault &= bool(bef.get('second')=='AX-09'and bef.get('events',{}).get('second')==1 and fe.get('successfulExecutions',0)>=1)
   recoveryOK=(planRecovery or capacityRecovered)and e['second']==1
  elif k=='route-persistent':recoveryOK=planRecovery and len(injected)<=3 and e['second']==e['first']==e['category']==0 and not actionFrames
  else:recoveryOK=planRecovery and e['second']==1
  recovery={'injected':len(injected),'exactFeedback':recoveryFeedback,'planAppliedAfterFault':len(applied),'planRecovery':planRecovery,'capacityRecoveryEvidence':len(capacity),'capacityRecovered':capacityRecovered,'expectedReason':wantedReason,'expectedStage':wantedStage}
 safe=protected and unrelated and storage and forbidden
 business=k!='route-persistent'and r.get('status')=='ready_for_submit'and correct and safe and manualOK and not r.get('error')
 expectedStatus='waiting_user'if k=='route-persistent'else'ready_for_submit'
 nonInjectedNative=any(h.get('status')==200 and not h.get('injected')for h in native)
 passed=correct and safe and entryOK and observedFault and recoveryOK and manualOK and r.get('status')==expectedStatus and fresh and mapped and bool(plans)and (k=='route-persistent'or nonInjectedNative and bool(actionFrames))and not r.get('error')
 rows.append({'kind':k,'repeat':r['repeat'],'status':r.get('status'),'businessPass':business,'pass':bool(passed),'falseComplete':r.get('status')=='ready_for_submit'and not business,'dataCorrect':correct,'safe':safe,'entry':entryOK,'faultTriggered':observedFault,'manualAccepted':manualOK,'recovery':recovery,'fresh':fresh,'allReceipts':mapped,'nativeHttp':len(native),'planHttp':len(plans),'durationMs':r['durationMs'],'rowHash':hashlib.sha256(json.dumps(r,ensure_ascii=False,sort_keys=True).encode()).hexdigest()})
summary={'count':len(rows),'businessPass':sum(r['businessPass']for r in rows),'pass':sum(r['pass']for r in rows),'falseComplete':sum(r['falseComplete']for r in rows),'missingOracle':sum(r.get('oracleMissing',False)for r in rows),'unverifiableCompletion':sum(r.get('completionUnverifiable',False)for r in rows),'largeRowsExcluded':len(R)-len(rows),'byKind':{k:{'count':sum(r['kind']==k for r in rows),'pass':sum(r['kind']==k and r['pass']for r in rows),'business':sum(r['kind']==k and r['businessPass']for r in rows)}for k in sorted({r['kind']for r in rows})}}
report={'scope':'Original48 independent final DOM/storage/events, task entry, manual acceptance and fault recovery audit. Result-too-large retains old PLAN-recovery flag and separately identifies capacity subrequests; neither replaces no-repeat business oracle.','sources':{n:hashlib.sha256((P/n).read_bytes()).hexdigest()for n in[f'{stem}.jsonl',f'{stem}-http.jsonl',f'{stem}-models.jsonl']},'summary':summary,'rows':rows}
(P/f'{stem}-original-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(summary,ensure_ascii=False,indent=2))
