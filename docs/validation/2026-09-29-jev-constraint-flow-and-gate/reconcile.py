from pathlib import Path
import json, collections
p=Path(__file__).resolve().parent
summary={}
for stem in ['gate','gate-attempt-fixed','gate-observation-fixed','gate-final']:
 d=json.loads((p/f'langfuse-{stem}.json').read_text())
 gens=[o for o in d['body']['data'] if o['type']=='GENERATION']
 raw=next(p.glob(f'browser-{stem}.json.*.models.jsonl'))
 calls=[e for s in raw.read_text().splitlines() if 'callIndex' in (e:=json.loads(s))]
 names={'jev_plan':'jev.plan','jev_plan_patch':'plan.patch','jev_gate':'jev.gate','jev_dispatch_action':'jev.dispatch.action'}
 matches=[]
 for c in calls:
  match=[o for o in gens if o['name']==names.get(c['purpose']) and o['startTime']==c['startedAt']]
  matches.append({'purpose':c['purpose'],'callIndex':c['callIndex'],'matches':len(match),'ioMatches':len(match)==1 and json.loads(match[0]['input'])==c.get('input') and json.loads(match[0]['output'])==c.get('output'),'ended':len(match)==1 and bool(match[0]['endTime'])})
 r=json.loads((p/f'browser-{stem}.json').read_text())['runs'][0]
 summary[stem]={'status':d['status'],'generationCount':len(gens),'uniqueGenerationIds':len({(o['traceId'],o['id']) for o in gens}),'names':dict(collections.Counter(o['name'] for o in gens)),'localCount':len(calls),'matches':matches,'taskOutcome':r['outcome'],'taskCorrect':r['correct'],'generations':[{'id':o['id'],'traceId':o['traceId'],'name':o['name'],'startTime':o['startTime'],'endTime':o['endTime']} for o in gens]}
(p/'langfuse-reconciliation.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
for k,v in summary.items():
 print(k,{x:v[x] for x in ['status','generationCount','uniqueGenerationIds','names','localCount','taskOutcome','taskCorrect']},'IO matched',sum(m['ioMatches'] for m in v['matches']))
assert all(m['ioMatches'] and m['ended'] for m in summary['gate-final']['matches'])
assert summary['gate-final']['generationCount']==summary['gate-final']['uniqueGenerationIds']==summary['gate-final']['localCount']
