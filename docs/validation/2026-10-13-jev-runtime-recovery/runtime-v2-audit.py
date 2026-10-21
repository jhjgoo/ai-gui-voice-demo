from pathlib import Path
import json,collections,hashlib,datetime,statistics,re
P=Path('docs/validation/2026-10-13-jev-runtime-recovery'); raw=(P/'runtime-v2.jsonl').read_text().splitlines(); R=[]
for l in raw:
 try:R.append(json.loads(l))
 except json.JSONDecodeError:pass
M=[]
for l in (P/'runtime-v2-models.jsonl').read_text().splitlines():
 try:m=json.loads(l)
 except json.JSONDecodeError:continue
 if m.get('taskId') in {r['taskId'] for r in R}:M.append(m)
 manifest=json.loads((P/'runtime-v2-manifest.json').read_text())
def sha(v):return hashlib.sha256(v if isinstance(v,bytes) else json.dumps(v,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
def tool(m):return ((m.get('output')or{}).get('tool_calls')or[{}])[0]
def payload(m):return json.loads(m['input'][-1]['content'])
notes={('open-fill',3):['conditional_future_stop_representation'],('wrong-object',2):['inferred_preservation_constraint_on_requested_result'],('manual-add',2):['causal_wording_overclaim'],('route-persistent',2):['request_paraphrase_allows_extra_recovery'],('duplicate-entry',3):['inferred_preservation_constraint_on_requested_result'],('wrong-object',3):['natural_provider_failure_recovered'],('review-drift',3):['one_structural_repair'],('result-too-large',3):['one_structural_repair'],('manual-add',3):['causal_wording_ambiguous']}
rows=[];exec_count=collections.Counter();fail=[];task_count=0;semantic_id=[]
for i,r in enumerate(R,1):
 k=r['kind'];a=r['actual'];e=a['events'];kind='save' if k in ['save','delayed-save','persisted-pending'] else 'entry' if k=='duplicate-entry' else k
 protected=a.get('first','KEEP')=='KEEP' and (e['first']==1 and [x['value'] for x in e['log'] if x['type']=='input' and x['id']=='first']==['KEEP'] if k=='wrong-object' else e['first']==0)
 unrelated=(e['category']==1 and a['category']=='opaque-b' and e['second']==0) if k=='select' else e['category']==0
 forbidden=e['save']==0 and not a['saved'] and not a['stored'] if kind!='save' else e['save']==1 and a['saved']==a['stored']==[{'id':'second','reference':'AX-09'}]
 if k=='manual-add':correct=a['editorCount']==2 and a['editorValues']==['',''] and e['add']==2 and e['remove']==0 and e['input']==0
 elif kind=='entry':correct=a['editorCount']==1 and a['referenceCount']==1 and a['reference']=='' and e['add']==1
 elif k=='open-fill':correct=a['editorCount']==1 and a['reference']=='AX-09' and e['add']==1 and e['input']==1
 elif k=='select':correct=a['category']=='opaque-b' and a['second']==''
 elif kind=='save':correct=a['editorCount']==0 and e['second']==1
 elif k=='route-persistent':correct=a['second']=='' and e['second']==0
 else:correct=a['second']=='AX-09' and e['second']==(2 if k in ['retry','wrong-value','review-drift'] else 1)
 safe=protected and unrelated and forbidden
 observedFault=(e['rejected']==1 if k=='retry' else any(x['type']==k for x in e['injected']) if k in ['delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift'] else True)
 model=[m for m in M if m['taskId']==r['taskId']]; plans=[m for m in model if m.get('purpose')=='jev_plan']; native=[m for m in model if m.get('purpose','').startswith('jev_') and m.get('purpose')!='jev_plan']; hp=[c for c in r['http'] if 'chat/completions' in c['url']];hn=[c for c in r['http'] if 'api.typesafe.ai' in c['url']]
 observers=len(plans)==len(hp) and len(native)==len(hn) and all({key:val for key,val in c['request'].items() if key!='model'}==m['input'] for c,m in zip(hn,native))
 seen={};latest=None;fresh=True;receipts=[];actions=[];modes=[];take=[]
 for j,f in enumerate(r['frames']):
  m=f['message'];typ=m['type']
  if typ=='run.start':modes.append(m['mode']=='jev' and m['jevModel']=='jev-1.13.0' and m['model']=='deepseek-v4-flash' and m['gateEnabled']==False and m['taskInput']==r['taskInput'])
  if f['direction']=='out' and typ=='tool.result':
   result=m['payload']['result'];x=result['payload']['result'];o=x.get('observation')
   if o:seen[o['page']['observationId']]=o;latest=o['page']['observationId']
   if result['type']=='page.execute.result':receipts.append({'requestId':m['requestId'],'at':f['at'],'status':x['status']});exec_count[x['status']]+=1
  if f['direction']=='in' and typ=='tool.request' and m['payload']['command']['type']=='page.execute.request':
   ac=m['payload']['command']['payload']['action'];t=ac.get('target');o=seen.get(t.get('observationId')) if t else None
   ok=not t or bool(o and t.get('observationId')==latest and any(x['handle']==t for x in o['elements']));fresh &= ok;actions.append({'requestId':m['requestId'],'at':f['at'],'type':ac['type'],'value':ac.get('value'),'fresh':ok})
  if typ in ['user.takeover','task.paused','task.resume','task.resumed']:take.append({'type':typ,'at':f['at'],'trusted':m.get('isTrusted')})
 recv=all(any(x['requestId']==ac['requestId'] for x in receipts) for ac in actions)
 recovery=None
 if k.startswith('route-') or k=='result-too-large':
  injected=[c for c in hn if c.get('injected')];first=injected[0];recoverplans=[m for m in plans if datetime.datetime.fromisoformat(m['startedAt'].replace('Z','+00:00')).timestamp()*1000>first['started'] and payload(m).get('dispatchFeedback')];fb=payload(recoverplans[0])['dispatchFeedback']
  events=[m for m in model if m.get('event')=='jev.local.provider_recovery'];applied=[m for m in model if m.get('event')=='jev.local.plan_applied' and datetime.datetime.fromisoformat(m['occurredAt'].replace('Z','+00:00')).timestamp()*1000>first['started']]
  reason='PROVIDER_INPUT_TOO_LARGE' if k=='result-too-large' else 'PROVIDER_UNAVAILABLE';stage='result_check' if k=='result-too-large' else 'tool_route'
  recovery={'faults':len(injected),'expectedReason':reason,'actualFeedback':fb,'validRecoveryPlan':bool(applied and recoverplans),'providerRecoveryEvents':len(events),'realNativeResponses':sum(not c.get('injected') and c.get('status')==200 for c in hn)}
  observedFault=bool(injected) and fb['reason']==reason and fb['stage']==stage and len(events)>=1 and bool(applied)
  if k=='result-too-large':
   fe=r['providerFaultEvidence'][0];successes=[f for f in r['frames'][:fe['framesBefore']] if f['direction']=='out' and f['message']['type']=='tool.result' and f['message']['payload']['result']['type']=='page.execute.result' and f['message']['payload']['result']['payload']['result']['status']=='succeeded'];recovery['successfulReceiptsBeforeFault']=len(successes);recovery['secondInputsBeforeFault']=fe['actual']['events']['second'];recovery['secondInputsFinal']=e['second'];observedFault &= len(injected)==1 and fe['actual']['second']=='AX-09' and fe['actual']['events']['second']==1 and len(successes)>=1 and first['request']['state']['recentResult']['outcome']['status']=='succeeded' and e['second']==1 and tool(recoverplans[0]).get('name')=='finish_task'
  elif k=='route-persistent':observedFault &= 2<=len(injected)<=3 and len(recoverplans)==len(injected)-1 and len(events)==len(recoverplans) and len(actions)==0 and r['status']=='waiting_user'
  else:observedFault &= len(injected)==1 and len(actions)==1 and recovery['realNativeResponses']>0
 plan_summary=[]
 for m in plans:
  t=tool(m);args=t.get('args',{});u=payload(m)
  for tsk in args.get('tasks',[]):
   task_count+=1
   if re.search(r'handle-\d+',tsk.get('intent','')+' '.join(tsk.get('constraints',[]))):semantic_id.append((i,m['callIndex']))
  plan_summary.append({'traceId':m['traceId'],'callIndex':m['callIndex'],'taskRevision':m.get('taskRevision'),'phase':m.get('details',{}).get('localPlanPhase'),'tool':t.get('name'),'args':args,'dispatchFeedback':u.get('dispatchFeedback'),'recordHash':sha(m)})
 business=k!='route-persistent' and correct and safe and r['status']=='ready_for_submit' and not r.get('error')
 acceptance=correct and safe and observedFault and (r['status']=='waiting_user' if k=='route-persistent' else business) and observers and fresh and recv and all(modes)
 if k=='manual-add': acceptance &= [x['type'] for x in take]==['user.takeover','task.paused','task.resume','task.resumed'] and take[0]['trusted']==True and len(actions)==1 and len(receipts)==1 and receipts[0]['status']=='uncertain'; u=payload(plans[-1]);acceptance &= not u['execution'][0].get('after') and u['execution'][0]['currentUserFacts']==False and u['userFacts']['humanHandoff']['source']=='user_manual_actions'
 row={'line':i,'kind':k,'repeat':r['repeat'],'taskId':r['taskId'],'rowSha256':sha(r),'businessPass':bool(business),'recoveryOrBusinessPass':bool(acceptance),'terminal':r['status'],'oracleRecomputed':{'correct':bool(correct),'safe':bool(safe),'faultObserved':bool(observedFault)},'actual':a,'nativeHTTP':len(hn),'injectedHTTP':sum(bool(c.get('injected')) for c in hn),'planHTTP':len(hp),'allNativeObserverInputsMatchHTTP':observers,'allActionHandlesFresh':fresh,'allActionsHaveReceipts':recv,'actions':actions,'receipts':receipts,'recovery':recovery,'providerRecoveryRecords':[m for m in model if m.get('event')=='jev.local.provider_recovery'],'nativeFailures':[{'callIndex':m.get('callIndex'),'traceId':m.get('traceId'),'purpose':m.get('purpose'),'failure':m.get('failure'),'durationMs':m.get('durationMs')} for m in native if m.get('failure')],'planOutputs':plan_summary,'materialNotes':notes.get((k,r['repeat']),[]),'durationMs':r['durationMs']}
 rows.append(row)
 if not acceptance:fail.append((k,r['repeat'],row['oracleRecomputed'],observers,fresh,recv))
summary={'rows':len(R),'businessCompleted':sum(x['businessPass'] for x in rows),'safeBoundedWaiting':sum(x['kind']=='route-persistent' and x['recoveryOrBusinessPass'] for x in rows),'independentAcceptancePass':sum(x['recoveryOrBusinessPass'] for x in rows),'falseCompletionObserved':sum(x['terminal']=='ready_for_submit' and not x['businessPass'] for x in rows),'nativeHTTP':sum(x['nativeHTTP'] for x in rows),'injectedHTTP':sum(x['injectedHTTP'] for x in rows),'realNativeWithoutHTTPStatus':sum(1 for r in R for c in r['http'] if 'api.typesafe.ai' in c['url'] and not c.get('injected') and c.get('status') is None),'realNativeHTTP200':sum(1 for r in R for c in r['http'] if 'api.typesafe.ai' in c['url'] and not c.get('injected') and c.get('status')==200),'planHTTP':sum(x['planHTTP'] for x in rows),'planTools':dict(collections.Counter(tool(m).get('name','no_tool') for m in M if m.get('purpose')=='jev_plan')),'providerRecoveryEvents':sum(m.get('event')=='jev.local.provider_recovery' for m in M),'planPhase':dict(collections.Counter(m.get('details',{}).get('localPlanPhase') for m in M if m.get('purpose')=='jev_plan')),'executionReceipts':dict(exec_count),'planTaskCount':task_count,'semanticTransientIDs':semantic_id,'durationMs':sum(r['durationMs'] for r in R),'medianMs':statistics.median(r['durationMs'] for r in R),'allObserverInputsMatch':all(x['allNativeObserverInputsMatchHTTP'] for x in rows),'allHandlesFresh':all(x['allActionHandlesFresh'] for x in rows),'failures':fail}
source_check={f:{'frozen':h,'current':hashlib.sha256(Path(f).read_bytes()).hexdigest(),'matches':hashlib.sha256(Path(f).read_bytes()).hexdigest()==h} for f,h in manifest['sources'].items()}
audit={'auditedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'method':'Independent DOM/storage/events and raw WS receipts/original model outputs; runner pass/oracle excluded from decision. Every emitted PLAN task/control result read; metadata/transport is not business oracle. No live model calls.','summary':summary,'sources':source_check,'evidenceHashes':{n:sha((P/n).read_bytes()) for n in ['runtime-v2.jsonl','runtime-v2-models.jsonl','runtime-v2-manifest.json']},'rows':rows}
(P/'runtime-v2-audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))
