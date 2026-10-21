"""Run only after source freeze. Copy, then overlay six frozen before files; never mutate project src."""
from pathlib import Path
import shutil, tempfile, json, hashlib, sys, os, shlex, datetime
root=Path(__file__).resolve().parents[3]
evidence=root/'docs/validation/2026-10-13-jev-large-page-plan'
name=next((a.split('=',1)[1]for a in sys.argv[1:]if a.startswith('--output=')),'baseline-snapshot-v1')
assert name and all(c.islower()or c.isdigit()or c=='-'for c in name)
manifest_path=evidence/f'{name}.json';assert not manifest_path.exists(),f'Preserve existing manifest: {manifest_path}'
files=['src/server/jev-local-dispatch.ts','src/server/jev-local-primitives.ts','src/server/jev-local-plan.ts','src/server/jev-client.ts','src/server/agent.ts','src/server/jev-plan-prompts.ts']
before_hashes=json.loads((evidence/'baseline-hashes.json').read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def source_hashes(base):return {str(p.relative_to(base)):sha(p)for p in sorted((base/'src').rglob('*'))if p.is_file()}
for path in files:assert sha(evidence/'before'/path)==before_hashes[path],f'Before snapshot changed: {path}'
frozen=source_hashes(root);bundle_hash=sha(root/'dist/ai-page-runtime.iife.js')
folder=Path(tempfile.mkdtemp(prefix='jev-large-before-'))
shutil.copytree(root/'src',folder/'src')
(folder/'dist').mkdir();shutil.copy2(root/'dist/ai-page-runtime.iife.js',folder/'dist/ai-page-runtime.iife.js')
for filename in ['package.json','package-lock.json','tsconfig.json']:
 if(root/filename).exists():shutil.copy2(root/filename,folder/filename)
os.symlink(root/'node_modules',folder/'node_modules',target_is_directory=True)
test_relative=Path('docs/validation/2026-10-13-jev-large-page-plan');(folder/test_relative).mkdir(parents=True)
runner_files=['runtime-live.ts','runtime-fixtures.ts','large-fixtures.ts','large-frame-audit.ts']
for filename in runner_files:shutil.copy2(evidence/filename,folder/test_relative/filename)
assert source_hashes(folder)==frozen,'Source changed while copying; snapshot cannot be used'
assert source_hashes(root)==frozen and sha(root/'dist/ai-page-runtime.iife.js')==bundle_hash,'Source/bundle changed while copying; wait for actual freeze'
for path in files:shutil.copy2(evidence/'before'/path,folder/path)
baseline=source_hashes(folder)
assert {path for path in baseline if baseline[path]!=frozen[path]}<=set(files)
assert all(baseline[path]==before_hashes[path]for path in files)
command=f'cd {shlex.quote(str(folder))}\nRUNTIME_EVIDENCE_DIR={shlex.quote(str(evidence))} NODE_USE_ENV_PROXY=1 HTTP_PROXY=http://127.0.0.1:10808 HTTPS_PROXY=http://127.0.0.1:10808 NO_PROXY=127.0.0.1,localhost,api.deepseek.com,langfuse-uat.maycur.com node --env-file-if-exists={shlex.quote(str(root/".env"))} --import tsx {test_relative}/runtime-live.ts --suite=large --output=runtime-baseline-v1'
manifest={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'snapshot':str(folder),'originalRoot':str(root),'overlayFiles':files,'actualChangedFiles':[p for p in files if baseline[p]!=frozen[p]],'beforeHashes':{p:before_hashes[p]for p in files},'candidateSourceHashes':frozen,'baselineSourceHashes':baseline,'sharedIifeHash':bundle_hash,'runnerHashes':{p:sha(evidence/p)for p in runner_files},'scope':'Isolated before-capacity/before-PLAN six-file overlay on frozen remaining source; actual baseline run must emit its own manifest. Same SDK bundle and fixture server required. No .env or key copied.','command':command}
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'snapshot':str(folder),'manifest':str(manifest_path),'command':command},ensure_ascii=False,indent=2))
