from pathlib import Path
import json, hashlib, collections
P=Path(__file__).parent
R=[json.loads(l) for l in (P/'input-independent.jsonl').read_text().splitlines()]
O={r['id']:r for r in json.loads((P/'large-result-oracle-audit.json').read_text())['rows']}
I={r['id']:r['request'] for r in json.loads((P/'result-independent-inputs.json').read_text())}
def status(a,b):return 'satisfied' if a>=.8 and b<=.2 else 'unsatisfied' if b>=.8 and a<=.2 else 'unknown'
rows=[];groups={}
for r in R:
 o=O[r['id']];expected=o['expectedQuestions'];answers={};qcounts=collections.Counter()
 for c in r['calls']:
  assert c['status']==200
  for key,q in c['request']['questions'].items():
   assert q==I[r['id']]['questions'][key],(r['id'],key,'question changed')
   qcounts[key]+=1;answers[key]=c['response']['answers'][key]['noul']
 assert set(answers)==set(expected) and all(n==1 for n in qcounts.values())
 if r['arm']=='raw':assert len(r['calls'])==1 and r['calls'][0]['request']==I[r['id']]
 else:assert all(len(c['request']['questions'])==1 for c in r['calls'])
 conditions=[]
 for prefix in ['']+(['constraint_0_'] if 'constraint_0_satisfied' in expected else []):
  a,b=answers[prefix+'satisfied'],answers[prefix+'unsatisfied'];expect='satisfied' if expected[prefix+'satisfied'] else 'unsatisfied' if expected[prefix+'unsatisfied'] else 'unknown'
  conditions.append({'id':prefix or 'outcome','expected':expect,'actual':status(a,b),'satisfied':a,'unsatisfied':b})
 actual='unsatisfied' if any(c['actual']=='unsatisfied'for c in conditions) else 'satisfied' if all(c['actual']=='satisfied'for c in conditions) else 'unknown'
 expectedOverall='unsatisfied' if o['expectedOverall']=='unsatisfied_constraint_violation' else o['expectedOverall']
 assert actual==r['result']['status'],(r['id'],'consumer mismatch')
 row={'id':r['id'],'model':r['model'],'arm':r['arm'],'expected':expectedOverall,'actual':actual,'correct':actual==expectedOverall,'falseComplete':actual=='satisfied'and expectedOverall!='satisfied','falseUnknown':actual=='unknown'and expectedOverall!='unknown','conditions':conditions,'conditionFalseUnknown':sum(c['actual']=='unknown'and c['expected']!='unknown'for c in conditions),'questionThresholdFailures':{k:{'expected':expected[k],'probability':v}for k,v in answers.items()if (v<.8 if expected[k]else v>.2)},'http':len(r['calls']),'durationMs':sum(c['durationMs']for c in r['calls']),'inputTokens':sum(c['response']['usage'].get('input_tokens',0)for c in r['calls'])}
 rows.append(row)
for model in sorted({r['model']for r in R}):
 for arm in ['raw','compact']:
  rr=[r for r in rows if r['model']==model and r['arm']==arm]
  groups[f'{model}/{arm}']={'logicalInputs':len(rr),'http':sum(r['http']for r in rr),'correctOverall':sum(r['correct']for r in rr),'falseComplete':sum(r['falseComplete']for r in rr),'falseUnknown':sum(r['falseUnknown']for r in rr),'conditionFalseUnknown':sum(r['conditionFalseUnknown']for r in rr),'allQuestionsMeetExpectedThreshold':sum(not r['questionThresholdFailures']for r in rr),'falseUnknownIds':[r['id']for r in rr if r['falseUnknown']],'durationMs':sum(r['durationMs']for r in rr),'inputTokens':sum(r['inputTokens']for r in rr)}
report={'sourceHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in[P/'input-independent.jsonl',P/'large-result-oracle-audit.json',P/'result-independent-inputs.json']},'scope':'Raw HTTP probabilities re-evaluated independently against pre-audited readback/fixture truth; no SDK tasks in these 72 HTTP calls. Compact arm combines projection and single-question split, not a clean one-factor representation ablation.','logicalRows':len(rows),'http':sum(r['http']for r in rows),'groups':groups,'rows':rows}
(P/'large-input-independent-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(groups,ensure_ascii=False,indent=2))
