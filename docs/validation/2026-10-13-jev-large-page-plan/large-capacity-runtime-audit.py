"""Correlate original HTTP400 results with unchanged questions and real recovery subrequests."""
import json,pathlib,datetime,sys,hashlib
P=pathlib.Path(__file__).parent
stem=next((x.split('=',1)[1]for x in sys.argv if x.startswith('--input=')),'runtime-candidate-v3')
H=[json.loads(l)for l in(P/f'{stem}-http.jsonl').read_text().splitlines()]
M=[json.loads(l)for l in(P/f'{stem}-models.jsonl').read_text().splitlines()]
ms=lambda x:datetime.datetime.fromisoformat(x.replace('Z','+00:00')).timestamp()*1000
rows=[]
for h in H:
 if h.get('status')!=400:continue
 q=h['request'].get('questions',{});hh=[x for x in H if x['kind']==h['kind']and x['repeat']==h['repeat']and x['sequence']>h['sequence']];subs=[]
 for key,v in q.items():
  x=next((x for x in hh if x['request'].get('questions')=={key:v}),None)
  m=next((m for m in M if m.get('taskId')==h.get('taskId')and m.get('details',{}).get('capacityRecovery')and m['details'].get('propositionId')==key and x and m.get('input',{}).get('state')==x['request'].get('state')and abs(ms(m['startedAt'])-x['started'])<1000),None)
  subs.append({'key':key,'sequence':x.get('sequence')if x else None,'status':x.get('status')if x else None,'sameQuestion':bool(x),'modelCallIndex':m.get('callIndex')if m else None,'markerMatches':bool(m)})
 rows.append({'kind':h['kind'],'repeat':h['repeat'],'faultSequence':h['sequence'],'injected':bool(h.get('injected')),'subrequests':subs,'all200SameQuestionAndTelemetry':bool(subs)and all(x['status']==200 and x['sameQuestion']and x['markerMatches']for x in subs)})
report={'scope':'Transport/identity recovery only. Each original HTTP400 checked against unchanged single-question text, actual HTTP200, exact state and timestamp-bound capacity telemetry. Does not assert business completion.','count':len(rows),'subrequests':sum(len(x['subrequests'])for x in rows),'allMatched':all(x['all200SameQuestionAndTelemetry']for x in rows),'rows':rows,'sources':{f'{stem}{suffix}':hashlib.sha256((P/f'{stem}{suffix}').read_bytes()).hexdigest()for suffix in['-http.jsonl','-models.jsonl']}}
(P/f'{stem}-capacity-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items()if k not in['rows','sources']},ensure_ascii=False,indent=2))
