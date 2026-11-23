from pathlib import Path
import hashlib
import json
import os
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
REPORT = Path(__file__).resolve().parent
BASE = "247a6e50e529cc14a64db43ba8bf6a695a615e21"
SCRATCH = ROOT / ".git/layered-staging-2026-11-23"
SCRATCH.mkdir(exist_ok=True)


def git(*args, index=None, data=None, cwd=ROOT):
    environment = os.environ.copy()
    if index:
        environment["GIT_INDEX_FILE"] = str(index)
    return subprocess.run(
        ["git", *args], cwd=cwd, env=environment, input=data,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    ).stdout


def load(path):
    return json.loads((ROOT / path).read_text())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def put(index, name, data):
    original = git("ls-tree", BASE, "--", name).decode()
    mode = original.split()[0] if original else (
        "100755" if (ROOT / name).stat().st_mode & 0o111 else "100644"
    )
    blob = git("hash-object", "-w", "--stdin", data=data).decode().strip()
    git("update-index", "--add", "--cacheinfo", f"{mode},{blob},{name}", index=index)


def finish(label, index, previous):
    tree = git("write-tree", index=index).decode().strip()
    patch = git("diff", "--binary", "--full-index", "--no-renames", previous, tree)
    (REPORT / f"{label}.patch").write_bytes(patch)
    paths = git("diff", "--no-renames", "--name-only", previous, tree).decode().splitlines()
    return {"id": label, "tree": tree, "previous": previous, "paths": paths,
            "index": str(index), "patchSha256": digest(patch)}


def export_tree(tree):
    destination = Path(tempfile.mkdtemp(prefix="maycur-stage-verified-"))
    git("init", "-q", str(destination))
    (destination / ".git/objects/info/alternates").write_text(
        str(ROOT / ".git/objects") + "\n"
    )
    git("update-ref", "--no-deref", "HEAD", BASE, cwd=destination)
    git("read-tree", tree, cwd=destination)
    git("checkout-index", "-a", cwd=destination)
    (destination / "node_modules").symlink_to(ROOT / "node_modules", target_is_directory=True)
    assert git("write-tree", cwd=destination).decode().strip() == tree
    return destination


def assemble():
    assert git("rev-parse", "HEAD").decode().strip() == BASE
    boundary = load("docs/validation/2026-11-17-split-snapshot-validation/g2-doc-boundary.json")
    source = load("docs/validation/2026-11-17-quality-closeout/commit-scope.json")
    review = load("docs/validation/2026-11-17-review-scope/scope.json")
    docs_index = SCRATCH / "historical-documents.index"
    git("read-tree", BASE, index=docs_index)
    git("apply", "--cached", str(ROOT / "docs/validation/2026-11-17-split-snapshot-validation/g2-documents.patch"), index=docs_index)
    historical = {}
    for entry in boundary["documents"]:
        data = git("show", ":" + entry["path"], index=docs_index)
        assert digest(data) == entry["g2Sha256"], entry["path"]
        historical[entry["path"]] = data

    layers = []
    previous = BASE
    for label, old_name in [("01-P", "p"), ("02-G1", "g1")]:
        old = load(f"docs/validation/2026-11-17-layered-staging/{old_name}-index.json")
        index = SCRATCH / f"{label}.index"
        git("read-tree", old["tree"], index=index)
        name = "openspec/changes/agent-long-task-efficiency/tasks.md"
        put(index, name, historical[name])
        layer = finish(label, index, previous)
        layer["productEvidence"] = f"../2026-11-17-layered-staging/{old_name}-validation.json"
        layers.append(layer)
        previous = layer["tree"]

    index = SCRATCH / "03-G2.index"
    git("read-tree", BASE, index=index)
    for entry in boundary["snapshotChanges"]:
        name = entry["path"]
        if entry["source"] == "delete":
            git("update-index", "--force-remove", "--", name, index=index)
        else:
            data = historical[name] if name in historical else (ROOT / name).read_bytes()
            assert digest(data) == entry["sha256"], name
            put(index, name, data)
    extras = []
    for entry in source["files"]:
        if entry["category"] == "prior_audit_evidence":
            name = entry["path"]
            put(index, name, (ROOT / name).read_bytes())
            if not any(row["path"] == name for row in boundary["snapshotChanges"]):
                extras.append(name)
    layer = finish("03-G2", index, previous)
    layer["additionalAuditEvidence"] = extras
    layers.append(layer)
    previous = layer["tree"]

    reconstruction = Path(tempfile.mkdtemp(prefix="maycur-g3-documents-"))
    names = {entry["path"] for entry in review["mixedDocumentHunks"]}
    for name in names:
        target = reconstruction / name
        target.parent.mkdir(parents=True, exist_ok=True)
        data = (ROOT / name).read_text()
        if name == "LESSONS.md":
            lines = data.splitlines(keepends=True)
            additions = [line for line in lines if line.startswith("分层提交的验证快照必须")]
            assert len(additions) == 1
            data = data.replace(additions[0] + "\n", "")
            expected = next(entry["afterSha256"] for entry in review["mixedDocumentHunks"]
                            if entry["path"] == name and entry["group"] == "B-followup")
            assert digest(data.encode()) == expected
        target.write_text(data)
    for filename in ["02-followup-docs.patch", "01-slimming-docs.patch"]:
        git("apply", "--reverse", str(ROOT / "docs/validation/2026-11-17-review-scope" / filename), cwd=reconstruction)
    for entry in review["mixedDocumentHunks"]:
        if entry["group"] == "A-slimming":
            assert digest((reconstruction / entry["path"]).read_bytes()) == entry["beforeSha256"]

    index = SCRATCH / "04-G3.index"
    git("read-tree", previous, index=index)
    closeout = ROOT / "docs/validation/2026-11-17-quality-closeout"
    for path in sorted(closeout.rglob("*")):
        if path.is_file():
            put(index, str(path.relative_to(ROOT)), path.read_bytes())
    for name in [
        "openspec/specs/acceptance-evidence/spec.md",
        "openspec/specs/page-observation-execution/spec.md",
        "openspec/specs/sdk-bootstrap/spec.md",
        "openspec/changes/audit-quality-remediation/design.md",
        "openspec/changes/audit-quality-remediation/tasks.md",
    ]:
        put(index, name, (ROOT / name).read_bytes())
    for name in ["LESSONS.md", "openspec/README.md"]:
        put(index, name, (reconstruction / name).read_bytes())
    layer = finish("04-G3", index, previous)
    layers.append(layer)
    previous = layer["tree"]

    for label, group, patch in [
        ("05-A", "A-slimming", "01-slimming-docs.patch"),
        ("06-B", "B-followup", "02-followup-docs.patch"),
    ]:
        index = SCRATCH / f"{label}.index"
        git("read-tree", previous, index=index)
        git("apply", "--cached", str(ROOT / "docs/validation/2026-11-17-review-scope" / patch), index=index)
        for entry in review["newFiles"]:
            if entry["group"] == group:
                data = (ROOT / entry["path"]).read_bytes()
                assert digest(data) == entry["sha256"], entry["path"]
                put(index, entry["path"], data)
        if label == "06-B":
            put(index, "LESSONS.md", (ROOT / "LESSONS.md").read_bytes())
            for directory in ["2026-11-17-review-scope", "2026-11-17-mixed-source-split",
                              "2026-11-17-split-snapshot-validation"]:
                for path in sorted((ROOT / "docs/validation" / directory).rglob("*")):
                    if path.is_file():
                        put(index, str(path.relative_to(ROOT)), path.read_bytes())
        layer = finish(label, index, previous)
        layers.append(layer)
        previous = layer["tree"]
    (REPORT / "layers.json").write_text(json.dumps({"head": BASE, "layers": layers}, ensure_ascii=False, indent=2) + "\n")
    for layer in layers:
        print(layer["id"], layer["tree"], len(layer["paths"]), flush=True)


if __name__ == "__main__":
    assemble()
