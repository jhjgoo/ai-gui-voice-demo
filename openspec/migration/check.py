"""Run from any directory: python openspec/migration/check.py (no network/product calls)."""
from pathlib import Path
import hashlib
import json
import re
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / 'openspec/migration'
registry = json.loads((MIGRATION / 'registry.json').read_text())['documents']
background = json.loads((MIGRATION / 'background-review.json').read_text())
supporting = json.loads((MIGRATION / 'supporting-evidence.json').read_text())
expected = {str(p.relative_to(ROOT)) for part in ('plans', 'specs')
            for p in (ROOT / 'docs/superpowers' / part).glob('*.md')}
sources = [row['source'] for row in registry]
assert len(sources) == len(set(sources)), 'duplicate review source'
assert set(sources) == expected, 'missing or extra historical plan/spec'
for row in registry + background + supporting:
    source = ROOT / row['source']
    assert source.is_file(), f'missing preserved source: {source}'
    assert hashlib.sha256(source.read_bytes()).hexdigest() == row['sha256'], f'source changed: {source}'
    for destination in row.get('destinations', []):
        assert (ROOT / destination).is_file(), f'missing migration destination: {destination}'
for row in registry:
    for key in ('disposition', 'retained', 'superseded', 'open_items', 'evidence'):
        assert key in row, f'missing review field: {key}: {row["source"]}'
links = 0
for path in (ROOT / 'openspec').rglob('*.md'):
    for target in re.findall(r'\]\(([^)]+)\)', path.read_text()):
        target = unquote(target.strip('<>')).split('#', 1)[0]
        if not target or re.match(r'^[a-zA-Z]+:', target):
            continue
        assert (path.parent / target).exists(), f'broken link: {path}: {target}'
        links += 1
changes = list((ROOT / 'openspec/changes').glob('*/tasks.md'))
# The original migration had no executed tasks. Active changes can now progress;
# this checker verifies preservation, not whether implementation evidence is sufficient.
completed_tasks = sum(len(re.findall(r'^\s*- \[[xX]\]', tasks.read_text(), re.M)) for tasks in changes)
print(json.dumps({'reviewed_plans_specs': len(registry), 'reviewed_backgrounds': len(background),
                  'preserved_reference_only': len(supporting), 'valid_local_links': links,
                  'active_changes': len(changes), 'completed_tasks': completed_tasks,
                  'product_tests_run': False}, ensure_ascii=False))
