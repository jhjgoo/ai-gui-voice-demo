"""Run after explicit source freeze: three independent processes, one full21 repeat each."""
from pathlib import Path
import sys,re,json,hashlib,tarfile,os,subprocess,datetime,concurrent.futures
ROOT=Path.cwd();P=Path(__file__).resolve().parent
stem=next((x.split('=',1)[1]for x in sys.argv if x.startswith('--output=')),None)
assert stem and re.fullmatch(r'[a-z0-9-]+',stem),'Explicit fresh --output required'
assert not list(P.glob(f'{stem}*')),f'Existing evidence with prefix {stem}'
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
hashfile=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
runner='docs/validation/2026-10-13-jev-semantic-recovery/full-runtime-live.ts'
runtimeFiles=sorted({str(f.relative_to(ROOT))for d in['src/server','src/shared','src/web/sdk-runtime']for f in(ROOT/d).rglob('*.ts')}|{'dist/ai-page-runtime.iife.js'}|{f'docs/validation/2026-10-13-jev-large-page-plan/{n}'for n in['runtime-live.ts','runtime-fixtures.ts','large-fixtures.ts','large-frame-audit.ts','large-repeat-runtime-live.ts']})
runtimeFiles=sorted(set(runtimeFiles)|{runner})
frozen={f:hashfile(ROOT/f)for f in runtimeFiles}
fullFiles=sorted(set(runtimeFiles)|{str(f.relative_to(ROOT))for f in(ROOT/'src').rglob('*')if f.is_file()})
full={f:hashfile(ROOT/f)for f in fullFiles}
archive=P/f'{stem}-full-source.tar.gz'
with tarfile.open(archive,'w:gz')as tar:
 for f in full:tar.add(ROOT/f,arcname=f)
assert all(hashfile(ROOT/f)==h for f,h in full.items())
(P/f'{stem}-full-source.json').write_text(json.dumps({'archive':str(archive),'sha256':hashfile(archive),'sourceFiles':len(full),'sources':full,'runtimeSources':frozen,'at':now()},indent=2)+'\n')
env=os.environ.copy();env['RUNTIME_EVIDENCE_DIR']=str(P.relative_to(ROOT));env.update({'NODE_USE_ENV_PROXY':'1','HTTP_PROXY':'http://127.0.0.1:10808','HTTPS_PROXY':'http://127.0.0.1:10808','NO_PROXY':'127.0.0.1,localhost,api.deepseek.com,langfuse-uat.maycur.com'})
launch={'scope':'Three concurrent independent full21 repeat processes, same frozen product/runner/fixtures/oracles. No selection or rerun of failed cases. Combined63 remains the full denominator. Scheduling differs from previous sequential versions, so no speedup comparison is valid.','sourceArchiveHash':hashfile(archive),'started':now(),'NO_PROXY':env['NO_PROXY'],'children':[]}
jobs=[]
for repeat in[1,2,3]:
 assert all(hashfile(ROOT/f)==h for f,h in frozen.items())
 child=f'{stem}-r{repeat}';cmd=['node','--env-file-if-exists=.env','--import','tsx',runner,'--suite=all',f'--repeat={repeat}',f'--output={child}']
 log=(P/f'{child}.log').open('w');process=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT)
 jobs.append((child,process,log));launch['children'].append({'stem':child,'repeat':repeat,'pid':process.pid,'command':cmd,'started':now()})
 print(f'Started {child}: pid={process.pid}',flush=True)
(P/f'{stem}-launch.json').write_text(json.dumps(launch,indent=2)+'\n')
def finish(job):
 child,process,log=job;code=process.wait();log.close();stable=all(hashfile(ROOT/f)==h for f,h in frozen.items());files={f.name:hashfile(f)for suffix in['.jsonl','-http.jsonl','-models.jsonl','-server.jsonl','-manifest.json','-health.json']if(f:=P/f'{child}{suffix}').exists()}
 result={'stem':child,'exitCode':code,'sourceFrozen':stable,'ended':now(),'journalHashes':files};(P/f'{child}-completion.json').write_text(json.dumps(result,indent=2)+'\n');print(f'Completed {child}: exit={code}, sourceFrozen={stable}',flush=True);return result
with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:results=list(pool.map(finish,jobs))
(P/f'{stem}-processes.json').write_text(json.dumps({'scope':launch['scope'],'started':launch['started'],'ended':now(),'children':results,'fullSourcesStillFrozen':all(hashfile(ROOT/f)==h for f,h in full.items())},indent=2)+'\n')
if any(r['exitCode']or not r['sourceFrozen']for r in results):raise SystemExit(1)
