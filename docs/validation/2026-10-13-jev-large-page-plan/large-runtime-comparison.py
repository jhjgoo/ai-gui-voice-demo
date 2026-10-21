"""Summarize already independently audited runs; baseline is large15 only."""
from pathlib import Path
import json, collections, hashlib, sys
P=Path(__file__).parent
candidate=next((x.split('=',1)[1] for x in sys.argv if x.startswith('--candidate=')),'runtime-candidate-v2')
previous=next((x.split('=',1)[1] for x in sys.argv if x.startswith('--previous=')),None)
baseline='runtime-baseline-v1'
def read(stem,suffix):return json.loads((P/f'{stem}{suffix}').read_text())
def lines(stem,suffix):return [json.loads(x)for x in(P/f'{stem}{suffix}').read_text().splitlines()]
def cost(stem,kinds=None):
 h=[x for x in lines(stem,'-http.jsonl')if kinds is None or x['kind']in kinds]
 sums={}
 for name,part in [('all',h),('native',[x for x in h if 'api.typesafe.ai'in x['url']]),('PLAN',[x for x in h if 'chat/completions'in x['url']])]:
  tokens=collections.Counter();responses=0
  for x in part:
   try:body=json.loads(x.get('body',''))
   except (ValueError,TypeError):continue
   usage=body.get('usage',{})
   if usage:
    responses+=1
    for key,value in usage.items():
     if isinstance(value,(int,float)):tokens[key]+=value
  sums[name]={'httpCount':len(part),'loggedTransportAttempts':len(part),'externalAttempts':sum(not bool(x.get('injected'))for x in part),'status':dict(collections.Counter(str(x.get('status','no_response'))for x in part)),'injected':sum(bool(x.get('injected'))for x in part),'httpDurationMs':sum(x.get('durationMs',0)for x in part),'usageResponses':responses,'usage':dict(tokens)}
 return sums
b=read(baseline,'-large-audit.json');c=read(candidate,'-large-audit.json');o=read(candidate,'-original-audit.json');raw=lines(candidate,'.jsonl');manifest=read(candidate,'-manifest.json')
keys=[(x['kind'],x['repeat'])for x in raw];expected={(k,r)for k in manifest['kinds']for r in range(1,manifest['repeats']+1)}
pairs=[]
for br in b['rows']:
 cr=next((x for x in c['rows']if(x['kind'],x['repeat'])==(br['kind'],br['repeat'])),None)
 pairs.append({'kind':br['kind'],'repeat':br['repeat'],'baselinePass':br['pass'],'candidatePass':cr['pass']if cr else None,'baselineStatus':br['status'],'candidateStatus':cr['status']if cr else None,'baselineMs':br['durationMs'],'candidateMs':cr['durationMs']if cr else None,'baselineFaultTriggered':br['faultTriggered'],'candidateFaultTriggered':cr['faultTriggered']if cr else None})
models=lines(candidate,'-models.jsonl');capacity=[x for x in models if x.get('details',{}).get('capacityRecovery')==True]
report={'scope':'Candidate original48 plus large15; same-round baseline comparison is large15 only. No historical original48 counted as this baseline.','complete':len(keys)==len(expected)and set(keys)==expected,'expectedCount':len(expected),'actualCount':len(keys),'duplicateKeys':len(keys)-len(set(keys)),'missing':sorted(expected-set(keys)),'original':o['summary'],'largeBaseline':b['summary'],'largeCandidate':c['summary'],'pairedLargeRows':pairs,'capacityHttpObservedCalls':len(capacity),'capacityByProposition':dict(collections.Counter(x['details'].get('propositionId','unknown')for x in capacity)),'candidateHttp':cost(candidate),'baselineLargeHttp':cost(baseline),'candidateLargeHttp':cost(candidate,{x['kind']for x in c['rows']}),'taskDurationMs':sum(x['durationMs']for x in raw),'sourceIdentityAtAudit':c['sourceIdentityAtAudit'],'rawRunnerPass':sum(x.get('pass',False)for x in raw),'independentExpectedBehaviorPass':o['summary']['pass']+c['summary']['pass'],'independentBusinessPass':o['summary']['businessPass']+c['summary']['businessPass'],'falseComplete':o['summary']['falseComplete']+c['summary']['falseComplete'],'sourceHashes':{f.name:hashlib.sha256(f.read_bytes()).hexdigest()for f in[P/f'{candidate}{s}'for s in['.jsonl','-http.jsonl','-models.jsonl','-manifest.json','-large-audit.json','-original-audit.json']]}}
if previous:
 prevLarge=read(previous,'-large-audit.json');prevOriginal=read(previous,'-original-audit.json');priorRows=prevOriginal['rows']+prevLarge['rows'];currentRows=o['rows']+c['rows']
 paired=[]
 for pr in priorRows:
  cr=next((x for x in currentRows if(x['kind'],x['repeat'])==(pr['kind'],pr['repeat'])),None)
  paired.append({'kind':pr['kind'],'repeat':pr['repeat'],'previousPass':pr['pass'],'candidatePass':cr['pass']if cr else None,'previousBusinessPass':pr['businessPass'],'candidateBusinessPass':cr['businessPass']if cr else None,'previousStatus':pr['status'],'candidateStatus':cr['status']if cr else None,'previousMs':pr['durationMs'],'candidateMs':cr['durationMs']if cr else None})
 report['previousCandidate']={'stem':previous,'original':prevOriginal['summary'],'large':prevLarge['summary'],'http':cost(previous),'largeHttp':cost(previous,{x['kind']for x in prevLarge['rows']}),'pairedRows':paired,'sourceHashes':{f'{previous}{suffix}':hashlib.sha256((P/f'{previous}{suffix}').read_bytes()).hexdigest()for suffix in['-manifest.json','-original-audit.json','-large-audit.json']}}
report['auditSources']={name:hashlib.sha256((P/name).read_bytes()).hexdigest()for name in['large-original-runtime-audit.py','large-runtime-audit.py','large-runtime-comparison.py','large-capacity-runtime-audit.py','large-runtime-findings.py']}
report['missingOracle']=o['summary'].get('missingOracle',0)+c['summary'].get('missingOracle',0)
report['unverifiableCompletion']=o['summary'].get('unverifiableCompletion',0)+c['summary'].get('unverifiableCompletion',0)
(P/f'{candidate}-comparison.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items()if k not in['pairedLargeRows','sourceHashes','sourceIdentityAtAudit','capacityByProposition']},ensure_ascii=False,indent=2))
