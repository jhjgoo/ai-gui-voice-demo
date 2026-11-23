import hashlib
import json
from pathlib import Path
import re
import subprocess
from collections import Counter
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[3]


def git(*arguments):
    return subprocess.check_output(["git", "-C", str(ROOT), *arguments])


paths = sorted(set(
    git("ls-files", "-z").decode().split("\0")
    + git("ls-files", "--others", "--exclude-standard", "-z").decode().split("\0")
))
paths = [
    name for name in paths
    if name and (ROOT / name).is_file()
    and not name.startswith("docs/validation/2026-11-17-project-quality-audit/")
]
source_files = [
    name for name in paths
    if name.startswith(("src/", "tests/", "scripts/"))
    and Path(name).suffix in {".ts", ".tsx", ".js", ".mjs", ".py"}
]
identities = [
    {
        "path": name,
        "sha256": hashlib.sha256((ROOT / name).read_bytes()).hexdigest(),
        "lines": len((ROOT / name).read_text().splitlines()),
    }
    for name in source_files
]
missing_links = []
markdown_count = 0
for name in paths:
    if not name.endswith(".md"):
        continue
    markdown_count += 1
    for line_number, line in enumerate((ROOT / name).read_text().splitlines(), 1):
        for target in re.findall(r"\]\(([^)]+)\)", line):
            destination = unquote(target.strip("<>")).split("#", 1)[0]
            if not destination or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", destination):
                continue
            if any(marker in destination for marker in ("*", "<", ">", "{", "}")):
                continue
            resolved = (ROOT / name).parent / destination
            if not resolved.exists():
                missing_links.append({
                    "file": name,
                    "line": line_number,
                    "target": target,
                    "gzip_exists": Path(str(resolved) + ".gz").is_file(),
                })
status_lines = git("status", "--porcelain=v1", "--untracked-files=all").decode().splitlines()
print(json.dumps({
    "head": git("rev-parse", "HEAD").decode().strip(),
    "scope": "Existing tracked and nonignored untracked files; audit outputs excluded.",
    "method": "Static inventory and Markdown relative-file link candidates; no anchors or semantic checks.",
    "files": len(paths),
    "files_by_root": dict(Counter(name.split("/")[0] for name in paths)),
    "status_counts": dict(Counter(line[:2] for line in status_lines)),
    "source_files": identities,
    "markdown_files": markdown_count,
    "missing_link_candidates": missing_links,
}, ensure_ascii=False, indent=2))
