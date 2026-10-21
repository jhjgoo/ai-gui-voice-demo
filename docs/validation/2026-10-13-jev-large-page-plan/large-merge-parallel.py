"""Merge complete first-attempt journals only; retain every child artifact and hash."""
from pathlib import Path
import json,sys,re,hashlib
P=Path(__file__).resolve().parent
stem=next((x.split('=',1)[1]for x in sys.argv if x.startswith('--output=')),None)
assert stem and re.fullmatch(r'[a-z0-9-]+',stem),'Explicit --output required'
hashfile=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
parts=[];keys=set();sources=None;kinds=None;configuration=None
for repeat in[1,2,3]:
 child=f'{stem}-r{repeat}';completion=json.loads((P/f'{child}-completion.json').read_text());assert completion['exitCode']==0 and completion['sourceFrozen']
 assert all(hashfile(P/f)==h for f,h in completion['journalHashes'].items()),'Child evidence changed after process completion'
 manifest=json.loads((P/f'{child}-manifest.json').read_text());assert manifest['suite']=='all'and manifest['repeats']==1 and manifest['repeatIds']==[repeat]
 currentConfiguration={k:manifest.get(k)for k in['provider','planner','transport','cwd']}
 if configuration is None:configuration=currentConfiguration
 assert currentConfiguration==configuration,'Provider/planner/transport/cwd differ between repeat processes'
 if sources is None:sources=manifest['sources'];kinds=manifest['kinds']
 assert manifest['sources']==sources and manifest['kinds']==kinds and manifest['total']==len(kinds)==21
 rows=[json.loads(l)for l in(P/f'{child}.jsonl').read_text().splitlines()];actual=[(r['kind'],r['repeat'])for r in rows];expected={(k,repeat)for k in kinds};assert len(actual)==21 and set(actual)==expected and not keys.intersection(actual);keys.update(actual)
 parts.append({'stem':child,'repeat':repeat,'manifest':manifest,'completion':completion})
assert len(keys)==63
for suffix in['.jsonl','-http.jsonl','-models.jsonl','-server.jsonl']:
 out=P/f'{stem}{suffix}';assert not out.exists();data=b''
 for part in parts:
  content=(P/f"{part['stem']}{suffix}").read_bytes();assert not content or content.endswith(b'\n');data+=content
 out.write_bytes(data)
manifest={**parts[0]['manifest'],'repeats':3,'repeatIds':[1,2,3],'total':63,'started':min(p['manifest']['started']for p in parts),'scope':'Merged63 first attempts from three independent concurrent full21 processes; same natural entry and business oracles. Original child evidence preserved; no failures replaced. No timing speedup inference against sequential versions.','mergedFrom':[{'stem':p['stem'],'repeat':p['repeat'],'manifestHash':hashfile(P/f"{p['stem']}-manifest.json"),'completionHash':hashfile(P/f"{p['stem']}-completion.json")}for p in parts]}
out=P/f'{stem}-manifest.json';assert not out.exists();out.write_text(json.dumps(manifest,indent=2)+'\n')
report={'count':63,'uniqueKeys':len(keys),'sameSources':True,'allFirstAttempts':True,'childJournals':{p['stem']:p['completion']['journalHashes']for p in parts},'mergedHashes':{f'{stem}{suffix}':hashfile(P/f'{stem}{suffix}')for suffix in['.jsonl','-http.jsonl','-models.jsonl','-server.jsonl','-manifest.json']}}
(P/f'{stem}-merge-audit.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items()if k not in['childJournals','mergedHashes']},indent=2))
