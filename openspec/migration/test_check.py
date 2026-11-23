import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class MigrationCheckTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.migration = self.root / 'openspec/migration'
        self.migration.mkdir(parents=True)
        shutil.copyfile(Path(__file__).with_name('check.py'), self.migration / 'check.py')
        (self.migration / 'registry.json').write_text('{"documents":[]}')
        (self.migration / 'supporting-evidence.json').write_text('[]')
        (self.root / 'testing').mkdir()
        (self.root / 'testing/TCO.md').write_text('maintained current coverage\n')
        (self.migration / 'TCO-frozen.txt').write_text('recorded historical coverage\n')
        self.row = {
            'source': 'testing/TCO.md',
            'source_kind': 'maintained',
            'preserved_source': 'openspec/migration/TCO-frozen.txt',
            'sha256': hashlib.sha256((self.migration / 'TCO-frozen.txt').read_bytes()).hexdigest(),
            'provenance': {'original_migration_identity': 'unverified'},
        }

    def run_check(self):
        (self.migration / 'background-review.json').write_text(json.dumps([self.row]))
        return subprocess.run(
            [sys.executable, str(self.migration / 'check.py')],
            cwd=self.root, text=True, capture_output=True,
        )

    def test_maintained_source_can_change_without_rewriting_provenance(self):
        first = self.run_check()
        self.assertEqual(first.returncode, 0, first.stderr)
        (self.root / 'testing/TCO.md').write_text('new legitimate coverage and risks\n')
        changed = self.run_check()
        self.assertEqual(changed.returncode, 0, changed.stderr)
        self.assertEqual(json.loads(changed.stdout)['original_migration_identity_unverified'],
                         ['testing/TCO.md'])

    def test_frozen_content_mismatch_fails(self):
        (self.migration / 'TCO-frozen.txt').write_text('rewritten history\n')
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('source changed:', result.stderr)

    def test_maintained_source_cannot_disappear(self):
        (self.root / 'testing/TCO.md').unlink()
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('missing preserved source:', result.stderr)

    def test_maintained_source_requires_separate_frozen_provenance(self):
        for preserved in (None, 'testing/TCO.md'):
            with self.subTest(preserved=preserved):
                self.row['preserved_source'] = preserved
                result = self.run_check()
                self.assertNotEqual(result.returncode, 0)

    def test_previous_version_mismatch_is_not_blessed(self):
        self.row['previous_versions'] = [{
            'preserved_source': 'openspec/migration/TCO-frozen.txt',
            'sha256': '0' * 64,
        }]
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('source changed:', result.stderr)

    def test_frozen_sources_remain_strict(self):
        self.row = {'source': 'testing/TCO.md', 'sha256': self.row['sha256']}
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('source changed:', result.stderr)

    def test_missing_destination_and_broken_link_fail(self):
        self.row['destinations'] = ['openspec/specs/missing/spec.md']
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('missing migration destination:', result.stderr)
        del self.row['destinations']
        (self.root / 'openspec/README.md').write_text('[missing](missing.md)')
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('broken link:', result.stderr)


if __name__ == '__main__':
    unittest.main()
