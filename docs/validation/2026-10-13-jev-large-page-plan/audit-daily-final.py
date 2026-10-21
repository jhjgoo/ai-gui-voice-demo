import json,hashlib,collections,datetime
from pathlib import Path
P=Path(__file__).resolve().parent
rows=[json.loads(x) for x in (P/'smoke-daily-final.jsonl').read_text().splitlines()]
logs=[json.loads(x) for x in (P/'smoke-daily-final-models.jsonl').read_text().splitlines()]
checks=[]
for r in rows:
 a=r['actual'];e=a['events'];k=r['kind']
 if k=='open-fill':
  facts=a['editorCount']==1 and a['reference']=='AX-09' and not a['saved'] and not a['stored'] and e['add']==1 and e['input']==1 and e['save']==0 and e['first']==e['second']==e['category']==0
 elif k=='save':
  expected=[{'id':'second','reference':'AX-09'}]
  facts=a['first']=='KEEP' and a['category']=='' and a['editorCount']==0 and a['saved']==a['stored']==expected and e['save']==1 and e['first']==0
 else:
  facts=a['first']=='KEEP' and a['second']=='AX-09' and a['category']=='' and not a['saved'] and not a['stored'] and e['save']==0 and any(x['type']=='wrong-object'for x in e['injected']) and all(x['value']=='KEEP'for x in e['log']if x.get('type')=='input'and x.get('id')=='first')
 o=json.loads((P/f'langfuse-smoke-{k}.json').read_text());b=o['body'];remote=b['data'];byid={x['id']:x for x in remote}
 gens=[x for x in logs if x.get('smokeCase')==k and x.get('purpose')];pairs=[]
 for g in gens:
  ident=hashlib.sha256(f"{g['traceId']}:{g['callIndex']}".encode()).hexdigest()[:16];z=byid.get(ident)
  equal=lambda key: z is not None and g.get(key)==(json.loads(z[key])if isinstance(z.get(key),str)else z.get(key))
  pairs.append({'callIndex':g['callIndex'],'purpose':g['purpose'],'spanId':ident,'remotePresent':z is not None,'inputEqual':equal('input'),'outputEqual':equal('output'),'completedGeneration':bool(z and z['type']=='GENERATION'and z.get('endTime'))})
 checks.append({'kind':k,'sessionId':r['sessionId'],'businessFactsPass':facts,'taskStatus':r['status'],'entryAndSourcePass':r['entryVerified'],'traceIds':sorted({x['traceId']for x in remote}),'remoteMetadata':b.get('meta'),'localGenerations':len(gens),'remoteGenerations':sum(x['type']=='GENERATION'for x in remote),'generationMatches':pairs})
assert len(checks)==3 and all(c['businessFactsPass']and c['taskStatus']=='ready_for_submit'and c['entryAndSourcePass']for c in checks)
j=[g for c in checks for g in c['generationMatches']if g['purpose']!='jev_plan'];assert len(j)==18 and all(x['remotePresent']and x['inputEqual']and x['outputEqual']and x['completedGeneration']for x in j)
missing=[{'kind':c['kind'],**g}for c in checks for g in c['generationMatches']if not g['remotePresent']]
out={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Independent explicit DOM/storage/event check against user task endpoints; remote Langfuse spans matched by production deterministic IDs and exact parsed IO. Controlled pages, not actual Maycur backend acceptance.','dailyBusiness':'3/3','nativeRemoteExactIO':'18/18','allLocalGenerations':28,'allRemoteGenerations':27,'missing':missing,'checks':checks,'limitations':['One save PLAN initial generation callIndex9 missing remotely; local record preserved and restart.log reports langfuse.ingestion.failed at 06:11:41.327Z. Default ingestion deadline is1500ms; this is an observability loss, not model nonexecution.','No capacity splitting in these three small smoke tasks; remote capacity metadata integration remains unverified by this smoke.']}
(P/'daily-final-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:out[k]for k in ['dailyBusiness','nativeRemoteExactIO','allLocalGenerations','allRemoteGenerations','missing']},ensure_ascii=False))
