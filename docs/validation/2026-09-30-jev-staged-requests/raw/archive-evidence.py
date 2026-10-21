from pathlib import Path
import json,hashlib,shutil,difflib,subprocess
root=Path('.'); logs=Path('.logs/jev-staged-20260929'); out=Path('docs/validation/2026-09-30-jev-staged-requests');out.mkdir(parents=True,exist_ok=True)
shutil.copytree(logs,out/'raw',dirs_exist_ok=True)
base=json.loads(Path('docs/validation/2026-09-29-jev-directional-requests/source-manifest.json').read_text());files=set(base)
files.update(str(p.relative_to(logs/'before')) for p in (logs/'before').rglob('*') if p.is_file())
files.update(['src/server/task-material.ts','tests/model-observer.test.ts','openspec/changes/jev-recovery-acceptance/design.md','openspec/changes/jev-decision-input-experiments/design.md','openspec/changes/jev-decision-input-experiments/tasks.md'])
manifest={f:hashlib.sha256(Path(f).read_bytes()).hexdigest() for f in sorted(files) if Path(f).is_file()}
(out/'source-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n');(out/'source-changes.json').write_text(json.dumps({f:{'previous':base.get(f),'current':h} for f,h in manifest.items() if base.get(f)!=h},indent=2)+'\n')
diff=[]
for f in sorted(files):
 p=Path(f)
 if not p.is_file():continue
 if f.startswith(('src/','tests/','openspec/changes/')):
  t=out/'after'/f;t.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,t)
 before=logs/'before'/f
 if before.is_file():diff.extend(difflib.unified_diff(before.read_text().splitlines(keepends=True),p.read_text().splitlines(keepends=True),fromfile='before/'+f,tofile='after/'+f))
(out/'turn.diff').write_text(''.join(diff))
summary=json.loads((logs/'summary.json').read_text());(out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(out)
