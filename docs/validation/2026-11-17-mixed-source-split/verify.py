from pathlib import Path
import hashlib
import json
import subprocess
import tempfile


folder = Path(__file__).resolve().parent
root = folder.parents[2]
manifest = json.loads((folder / "manifest.json").read_text())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(*args, cwd=root):
    return subprocess.check_output(["git", *args], cwd=cwd)


def check_versions(directory, key):
    for entry in manifest["files"]:
        path = directory / entry["path"]
        expected = entry[key]
        if expected is None:
            assert not path.exists(), entry["path"]
        else:
            assert sha(path.read_bytes()) == expected, (key, entry["path"])


def apply(directory, patch, *options):
    command = ["git", "apply", *options, str(folder / patch)]
    result = subprocess.run(command, cwd=directory, capture_output=True, text=True)
    assert result.returncode == 0, (command, result.stdout, result.stderr)


assert git("rev-parse", "HEAD").decode().strip() == manifest["head"]
index = Path(git("rev-parse", "--git-path", "index").decode().strip())
if not index.is_absolute():
    index = root / index
assert sha(index.read_bytes()) == manifest["indexSha256"]
assert not git("diff", "--cached", "--name-only")
tracked_diff_before = sha(git("diff", "--binary", "HEAD"))
for path_key, hash_key in [
    ("sourceScope", "sourceScopeSha256"),
    ("auditInventory", "auditInventorySha256"),
]:
    assert sha((root / manifest[path_key]).read_bytes()) == manifest[hash_key]
audit = json.loads((root / manifest["auditInventory"]).read_text())
audit_hashes = {entry["path"]: entry["sha256"] for entry in audit["source_files"]}
for entry in manifest["files"]:
    assert entry["auditBeforeSha256"] == audit_hashes[entry["path"]]
check_versions(root, "currentSha256")
assert sha((folder / "reconstruction.json").read_bytes()) == manifest["reconstructionSha256"]
all_paths = {entry["path"] for entry in manifest["files"]}
mixed_paths = {entry["path"] for entry in manifest["files"] if entry["role"] == "mixed"}
for index_number, patch in enumerate(manifest["patches"]):
    path = folder / patch["path"]
    assert len(path.read_bytes()) == patch["bytes"]
    assert sha(path.read_bytes()) == patch["sha256"]
    paths = {
        line.split("\t")[2]
        for line in git("apply", "--numstat", str(path)).decode().splitlines()
    }
    assert paths == (all_paths if index_number == 0 else mixed_paths)
print("PASS: source evidence, 16 current identities, and exact 16/7 patch path sets")

with tempfile.TemporaryDirectory(prefix="maycur-mixed-replay-") as temporary:
    replay = Path(temporary)
    for entry in manifest["files"]:
        if entry["headSha256"] is None:
            continue
        data = git("show", f'{manifest["head"]}:{entry["path"]}')
        assert sha(data) == entry["headSha256"]
        destination = replay / entry["path"]
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    check_versions(replay, "headSha256")
    negative = subprocess.run(
        ["git", "apply", "--check", str(folder / "02-quality-remediation-mixed.patch")],
        cwd=replay, capture_output=True, text=True,
    )
    assert negative.returncode != 0
    check_versions(replay, "headSha256")
    print(f"PASS: patch 02 alone on HEAD rejected as expected, exit={negative.returncode}")
    print(negative.stderr.rstrip())
    apply(replay, "01-prior-projection.patch", "--check")
    apply(replay, "01-prior-projection.patch")
    check_versions(replay, "auditBeforeSha256")
    print("PASS: HEAD + patch 01 reproduces all 16 audit-before hashes")
    apply(replay, "02-quality-remediation-mixed.patch", "--check")
    apply(replay, "02-quality-remediation-mixed.patch")
    check_versions(replay, "currentSha256")
    print("PASS: patch 02 reproduces all 16 current hashes; seven mixed files resolved")
    apply(replay, "02-quality-remediation-mixed.patch", "--reverse", "--check")
    apply(replay, "02-quality-remediation-mixed.patch", "--reverse")
    check_versions(replay, "auditBeforeSha256")
    apply(replay, "01-prior-projection.patch", "--reverse", "--check")
    apply(replay, "01-prior-projection.patch", "--reverse")
    check_versions(replay, "headSha256")
    print("PASS: reverse replay restores HEAD and removes the originally absent files")

assert sha(git("diff", "--binary", "HEAD")) == tracked_diff_before
check_versions(root, "currentSha256")
assert sha(index.read_bytes()) == manifest["indexSha256"]
assert not git("diff", "--cached", "--name-only")
print("PASS: working source, tracked diff, and empty index unchanged")
print("NOT RUN: independent build, unit/E2E regression, live services, or model acceptance")
