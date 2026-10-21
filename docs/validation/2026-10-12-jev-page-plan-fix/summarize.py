import json,collections,hashlib
from pathlib import Path
p=Path(__file__).parent
load=lambda name:[json.loads(l)for l in(p/(name+'.jsonl')).read_text().splitlines()]
summary={'scope':'局部模块修复及真实模型/SDK验证；不是线上会话或R6验收','versions':{},'loops':{},'jev':{'requests':0,'wireCalls':0,'statuses':{},'inputTokens':0,'outputTokens':0},'plan':{'responseCallbacks':0,'models':{},'inputTokens':0,'outputTokens':0}}
statuses=collections.Counter();models=collections.Counter()
for name in ['loop','loop-final']:
 rows=load(name);assert len(rows)==12
 summary['loops'][name]={'runs':len(rows),'actualPageCorrect':sum(r['oracle']['correct']for r in rows),'localComplete':sum(r['pass']for r in rows),'combinedComplete':sum(r.get('combinedPass',False)for r in rows),'planConfirmed':sum(r.get('finalPlanConfirmed',False)for r in rows),'falsePlanCompletion':sum(r.get('falsePlanCompletion',False)for r in rows),'wrongObject':sum(r['oracle']['wrongObject']for r in rows),'extraMutations':sum(r['oracle']['extraMutations']for r in rows),'stops':dict(collections.Counter(r.get('stop') or ('provider_error' if r.get('error') else 'completed') for r in rows)),'byKind':{}}
 for kind in ['select','entry','input','retry']:
  selected=[r for r in rows if r['kind']==kind]
  summary['loops'][name]['byKind'][kind]={'runs':len(selected),'pageCorrect':sum(r['oracle']['correct']for r in selected),'localComplete':sum(r['pass']for r in selected),'planConfirmed':sum(r.get('finalPlanConfirmed',False)for r in selected),'jevRequests':sum(r['calls']for r in selected)}
 for r in rows:
  for t in r['trace']:
   if 'productionRequest' not in t:continue
   summary['jev']['requests']+=1
   for wire in t.get('calls',[]):
    summary['jev']['wireCalls']+=1;statuses[str(wire.get('status'))]+=1
   u=t.get('response',{}).get('usage',{});summary['jev']['inputTokens']+=u.get('input_tokens',0);summary['jev']['outputTokens']+=u.get('output_tokens',0)
summary['jev']['statuses']=dict(statuses)
files=['loop','loop-final','loop-plans','loop-final-plans']
for name,key in [('plan-review-negative','rejectsFalseCompletion'),('initial-plan','pass'),('fresh-review','kindPass'),('positive-review','pass')]:
 suffixes=['','-v3','-v4','-v5'] if name!='positive-review' else ['-v3','-v4','-v5']
 if name=='plan-review-negative':suffixes+=['-final']
 for suffix in suffixes:
  file=name+suffix;rows=load(file);files.append(file)
  summary['versions'][file]={'runs':len(rows),'passedByRecordedCheck':sum(bool(r.get(key))for r in rows),'check':key,'failures':[{'case':r.get('id',r.get('kind')),'repeat':r['repeat'],'decision':r.get('decision'),'error':r.get('error')}for r in rows if not r.get(key)]}
for file in files:
 for r in load(file):
  for o in r.get('outputs',[])+r.get('reviewOutputs',[]):
   summary['plan']['responseCallbacks']+=1
   kw=o['generations'][0][0]['message']['kwargs'];models[kw.get('response_metadata',{}).get('model_name','unknown')]+=1
   u=kw.get('usage_metadata',{});summary['plan']['inputTokens']+=u.get('input_tokens',0);summary['plan']['outputTokens']+=u.get('output_tokens',0)
summary['plan']['models']=dict(models)
(p/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in summary.items() if k!='versions'},ensure_ascii=False,indent=2))
