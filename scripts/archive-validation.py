#!/usr/bin/env python3
"""Safely compress cold, unreferenced validation JSONL while retaining hashes."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


REPO = Path(__file__).resolve().parents[1]
ROOT = REPO / "docs/validation"
MANIFEST = ROOT / "archive-manifest.json"
DATE_RE = re.compile(r"^(20\d{2}-\d{2}-\d{2})")
JSONL_RE = re.compile(r"([A-Za-z0-9_.-]+\.jsonl(?:\.gz)?)")
TEXT_ROOTS = (REPO / "docs", REPO / "openspec", REPO / "testing", REPO / "README.md")
JSON_ROOTS = (
    REPO / "docs/validation",
    REPO / "docs/migrations",
    REPO / "docs/research",
    REPO / "docs/superpowers",
    REPO / "openspec",
    REPO / "testing",
)
CODE_ROOTS = (REPO / "docs/validation", REPO / "scripts")
SKIP_PARTS = {".git", "node_modules", ".venv", "dist", "coverage"}


def rel(path: Path) -> str:
    return path.resolve().relative_to(REPO).as_posix()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def dated_before(path: Path, cutoff: str) -> bool:
    relative = path.relative_to(ROOT)
    match = DATE_RE.match(relative.parts[0]) or DATE_RE.match(path.name)
    return bool(match and match.group(1) < cutoff)


def jsonl_tokens(text: str) -> set[str]:
    return {match.group(1) for match in JSONL_RE.finditer(text)}


def iter_files(roots: tuple[Path, ...], suffixes: set[str]):
    seen: set[Path] = set()
    for root in roots:
        if not root.exists():
            continue
        candidates = [root] if root.is_file() else root.rglob("*")
        for path in candidates:
            if not path.is_file() or path.suffix.lower() not in suffixes:
                continue
            if any(part in SKIP_PARTS for part in path.parts):
                continue
            resolved = path.resolve()
            if resolved not in seen:
                seen.add(resolved)
                yield path


def read_json_value_strings(value: Any):
    if isinstance(value, dict):
        for child in value.values():
            yield from read_json_value_strings(child)
    elif isinstance(value, list):
        for child in value:
            yield from read_json_value_strings(child)
    elif isinstance(value, str):
        yield value


def reference_index(paths: list[Path]) -> dict[str, dict[str, set[str]]]:
    by_name: dict[str, dict[str, set[str]]] = {
        path.name: {"reports": set(), "jsonValues": set(), "code": set()}
        for path in paths
    }

    for source in iter_files(TEXT_ROOTS, {".md", ".txt"}):
        try:
            tokens = jsonl_tokens(source.read_text(errors="ignore"))
        except OSError:
            continue
        for token in tokens & by_name.keys():
            by_name[token]["reports"].add(rel(source))

    for source in iter_files(JSON_ROOTS, {".json"}):
        if source == MANIFEST:
            continue
        try:
            text = source.read_text(errors="ignore")
        except OSError:
            continue
        try:
            tokens: set[str] = set()
            for value in read_json_value_strings(json.loads(text)):
                tokens.update(jsonl_tokens(value))
        except (json.JSONDecodeError, RecursionError):
            # Malformed JSON is treated conservatively as a reference source.
            tokens = jsonl_tokens(text)
        for token in tokens & by_name.keys():
            by_name[token]["jsonValues"].add(rel(source))

    for source in iter_files(CODE_ROOTS, {".ts", ".mts", ".mjs", ".js", ".py", ".sh"}):
        try:
            tokens = jsonl_tokens(source.read_text(errors="ignore"))
        except OSError:
            continue
        for token in tokens & by_name.keys():
            by_name[token]["code"].add(rel(source))

    return by_name


def git_head() -> str | None:
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=REPO, text=True, stderr=subprocess.DEVNULL
        ).strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def existing_manifest() -> dict[str, Any]:
    if not MANIFEST.exists():
        return {"schemaVersion": 1, "files": []}
    data = json.loads(MANIFEST.read_text())
    if data.get("schemaVersion") != 1 or not isinstance(data.get("files"), list):
        raise ValueError(f"Unsupported archive manifest: {MANIFEST}")
    return data


def inventory(cutoff: str) -> tuple[list[dict[str, Any]], list[Path]]:
    raw = sorted(ROOT.rglob("*.jsonl"))
    refs = reference_index(raw)
    old_manifest = existing_manifest()
    archived_entries = {
        entry["originalPath"]: entry
        for entry in old_manifest["files"]
        if entry.get("disposition") == "compressed"
    }

    rows = []
    candidates = []
    for path in raw:
        logical = rel(path)
        evidence_refs = refs[path.name]
        previous = archived_entries.get(logical)
        date_cold = dated_before(path, cutoff)
        if previous and evidence_refs["reports"]:
            disposition = "kept_report_referenced"
            reason = "A Markdown/TXT report names this previously compressed artifact; keep the restored raw file available."
        elif previous and evidence_refs["jsonValues"]:
            disposition = "kept_structured_report_referenced"
            reason = "A JSON result references this previously compressed artifact; keep the restored raw file available."
        elif previous:
            disposition = "compressed_restored" if path.exists() else "already_compressed"
            reason = "Earlier archive entry; preserve its identity and original checksum."
            if path.exists():
                candidates.append(path)
        elif not date_cold:
            disposition = "kept_recent"
            reason = f"Experiment date is on/after cutoff {cutoff}."
        elif evidence_refs["reports"]:
            disposition = "kept_report_referenced"
            reason = "A Markdown/TXT report or project document names this artifact."
        elif evidence_refs["jsonValues"]:
            disposition = "kept_structured_report_referenced"
            reason = "A JSON result references this artifact in a value field."
        else:
            disposition = "compressed"
            reason = "Cold raw JSONL has no report or structured-result reference."
            candidates.append(path)

        rows.append(
            {
                "originalPath": logical,
                "experimentDate": DATE_RE.match(path.relative_to(ROOT).parts[0]).group(1)
                if DATE_RE.match(path.relative_to(ROOT).parts[0])
                else None,
                "originalBytes": path.stat().st_size,
                "originalSha256": sha256_file(path),
                "disposition": disposition,
                "reason": reason,
                "reportReferences": sorted(evidence_refs["reports"]),
                "structuredResultReferences": sorted(evidence_refs["jsonValues"]),
                "codeReferences": sorted(evidence_refs["code"]),
                "archivePath": previous.get("archivePath") if previous else None,
                "archiveBytes": previous.get("archiveBytes") if previous else None,
                "archiveSha256": previous.get("archiveSha256") if previous else None,
            }
        )
    return rows, candidates


def print_plan(rows: list[dict[str, Any]], candidates: list[Path], cutoff: str) -> None:
    totals: dict[str, list[int]] = {}
    for row in rows:
        stat = totals.setdefault(row["disposition"], [0, 0])
        stat[0] += 1
        stat[1] += row["originalBytes"]
    print(f"Cold date rule: experiment date before {cutoff}")
    print(f"JSONL inventory: {len(rows)} files, {sum(r['originalBytes'] for r in rows) / 1024**2:.1f} MiB")
    for disposition, (count, size) in sorted(totals.items()):
        print(f"  {disposition}: {count} files, {size / 1024**2:.1f} MiB")
    print(f"Archive candidates: {len(candidates)} files, {sum(p.stat().st_size for p in candidates) / 1024**2:.1f} MiB")
    if candidates:
        for path in sorted(candidates, key=lambda p: p.stat().st_size, reverse=True)[:12]:
            print(f"  {path.stat().st_size / 1024**2:6.1f} MiB  {rel(path)}")


def compress_verified(source: Path, destination: Path) -> tuple[int, str, str]:
    temporary = destination.with_name(destination.name + ".tmp")
    if destination.exists() or temporary.exists():
        raise FileExistsError(f"Refusing to overwrite existing archive: {destination}")
    original_hash = hashlib.sha256()
    try:
        with source.open("rb") as incoming, temporary.open("xb") as compressed:
            with gzip.GzipFile(filename="", fileobj=compressed, mode="wb", mtime=0) as output:
                for block in iter(lambda: incoming.read(1024 * 1024), b""):
                    original_hash.update(block)
                    output.write(block)

        expected = original_hash.hexdigest()
        restored_hash = hashlib.sha256()
        with gzip.open(temporary, "rb") as archived:
            for block in iter(lambda: archived.read(1024 * 1024), b""):
                restored_hash.update(block)
        if restored_hash.hexdigest() != expected:
            raise IOError(f"Decompressed checksum mismatch: {source}")
        archive_hash = sha256_file(temporary)
        archive_size = temporary.stat().st_size
        os.replace(temporary, destination)
        return archive_size, archive_hash, expected
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def write_manifest(data: dict[str, Any]) -> None:
    temporary = MANIFEST.with_name(MANIFEST.name + ".tmp")
    with temporary.open("w") as stream:
        json.dump(data, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    os.replace(temporary, MANIFEST)


def archive(cutoff: str, rows: list[dict[str, Any]], candidates: list[Path]) -> None:
    previous = existing_manifest()
    entries_by_path = {entry["originalPath"]: entry for entry in previous["files"]}
    pending_remove: list[tuple[Path, str]] = []
    newly_created: list[Path] = []

    try:
        for row in rows:
            logical = row["originalPath"]
            source = REPO / logical
            entry = entries_by_path.get(logical)
            if entry and entry.get("archivePath"):
                archived = REPO / entry["archivePath"]
                if not archived.exists() or sha256_file(archived) != entry["archiveSha256"]:
                    raise IOError(f"Existing archive is missing or changed: {entry['archivePath']}")
                if source.exists():
                    if sha256_file(source) != entry["originalSha256"]:
                        raise IOError(f"Restored source differs from archive: {logical}")
                    if source in candidates:
                        pending_remove.append((source, entry["originalSha256"]))
                    entries_by_path[logical] = row
                continue
            if source not in candidates:
                entries_by_path[logical] = row
                continue

            destination = source.with_name(source.name + ".gz")
            archive_size, archive_hash, original_hash = compress_verified(source, destination)
            newly_created.append(destination)
            if original_hash != row["originalSha256"]:
                raise IOError(f"Source changed during compression: {logical}")
            row.update(
                {
                    "archivePath": rel(destination),
                    "archiveBytes": archive_size,
                    "archiveSha256": archive_hash,
                }
            )
            entries_by_path[logical] = row
            pending_remove.append((source, original_hash))
    except Exception:
        # The source files remain untouched until a complete manifest is durable.
        for archived in newly_created:
            archived.unlink(missing_ok=True)
        raise

    data = {
        "schemaVersion": 1,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "gitHeadAtArchive": git_head(),
        "coldBeforeExclusive": cutoff,
        "scope": "docs/validation JSONL only; reports, scripts, fixtures, JSON summaries and logs are not deleted or compressed",
        "selectionRule": "Compress only dated cold JSONL with no Markdown/TXT report reference and no JSON value reference. Keep recent and directly cited artifacts unpacked.",
        "archiveOperatorFiles": {
            "policy": {"path": rel(ROOT / "README.md"), "sha256": sha256_file(ROOT / "README.md")},
            "tool": {"path": rel(REPO / "scripts/archive-validation.py"), "sha256": sha256_file(REPO / "scripts/archive-validation.py")},
        },
        "files": sorted(entries_by_path.values(), key=lambda item: item["originalPath"]),
    }
    write_manifest(data)

    removed = 0
    for source, expected_hash in pending_remove:
        if source.exists():
            if sha256_file(source) != expected_hash:
                raise IOError(f"Refusing to remove source that changed after archive: {rel(source)}")
            source.unlink()
            removed += 1

    print(f"Archived {removed} cold JSONL source files; verified compressed copies and wrote {rel(MANIFEST)}.")


def verify() -> None:
    data = existing_manifest()
    errors = []
    archived_count = 0
    archived_original = 0
    compressed_bytes = 0
    for entry in data["files"]:
        original = REPO / entry["originalPath"]
        if not entry.get("archivePath"):
            if not original.exists():
                errors.append(f"missing preserved artifact: {entry['originalPath']}")
            elif sha256_file(original) != entry["originalSha256"]:
                errors.append(f"preserved artifact hash mismatch: {entry['originalPath']}")
            continue

        archived = REPO / entry["archivePath"]
        archived_count += 1
        archived_original += entry["originalBytes"]
        compressed_bytes += entry["archiveBytes"]
        if not archived.exists():
            errors.append(f"missing compressed artifact: {entry['archivePath']}")
            continue
        if sha256_file(archived) != entry["archiveSha256"]:
            errors.append(f"compressed artifact hash mismatch: {entry['archivePath']}")
            continue
        digest = hashlib.sha256()
        try:
            with gzip.open(archived, "rb") as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(block)
        except (OSError, EOFError) as error:
            errors.append(f"cannot decompress {entry['archivePath']}: {error}")
            continue
        if digest.hexdigest() != entry["originalSha256"]:
            errors.append(f"restored content hash mismatch: {entry['originalPath']}")
        if original.exists() and sha256_file(original) != entry["originalSha256"]:
            errors.append(f"restored source hash mismatch: {entry['originalPath']}")
        if entry.get("disposition") != "compressed" and not original.exists():
            errors.append(f"report-referenced artifact is not restored: {entry['originalPath']}")

    print(
        f"Verified {archived_count} archives: {archived_original / 1024**2:.1f} MiB original, "
        f"{compressed_bytes / 1024**2:.1f} MiB compressed."
    )
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
    print("All preserved and archived artifact checksums match.")


def restore_path(logical_path: str) -> None:
    data = existing_manifest()
    normalized = Path(logical_path)
    if normalized.is_absolute():
        normalized = normalized.resolve().relative_to(REPO)
    logical = normalized.as_posix()
    entry = next((item for item in data["files"] if item["originalPath"] == logical), None)
    if not entry or not entry.get("archivePath"):
        raise ValueError(f"No compressed artifact entry for {logical}")

    destination = REPO / logical
    archived = REPO / entry["archivePath"]
    if destination.exists():
        if sha256_file(destination) == entry["originalSha256"]:
            print(f"Already restored and verified: {logical}")
            return
        raise FileExistsError(f"Refusing to overwrite existing file: {logical}")
    if sha256_file(archived) != entry["archiveSha256"]:
        raise IOError(f"Compressed archive hash mismatch: {entry['archivePath']}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    try:
        with gzip.open(archived, "rb") as source, destination.open("xb") as output:
            for block in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(block)
                output.write(block)
        if digest.hexdigest() != entry["originalSha256"]:
            destination.unlink(missing_ok=True)
            raise IOError(f"Restored checksum mismatch: {logical}")
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    print(f"Restored and verified: {logical}")


def restore_directory(directory: str) -> None:
    data = existing_manifest()
    prefix = Path(directory).as_posix().rstrip("/") + "/"
    entries = [
        entry for entry in data["files"]
        if entry.get("archivePath") and entry["originalPath"].startswith(prefix)
    ]
    if not entries:
        raise ValueError(f"No compressed artifacts under {directory}")
    for entry in entries:
        restore_path(entry["originalPath"])


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    for command in ("plan", "archive"):
        sub = subparsers.add_parser(command)
        sub.add_argument("--before", required=True, help="Archive experiments dated before YYYY-MM-DD")
    subparsers.add_parser("verify")
    restore = subparsers.add_parser("restore")
    restore.add_argument("path", help="Original docs/validation/*.jsonl path recorded in the manifest")
    restore_dir = subparsers.add_parser("restore-dir")
    restore_dir.add_argument("path", help="Original docs/validation experiment directory")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.command in {"plan", "archive"}:
        if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", args.before):
            raise ValueError("--before must use YYYY-MM-DD")
        rows, candidates = inventory(args.before)
        print_plan(rows, candidates, args.before)
        if args.command == "archive":
            archive(args.before, rows, candidates)
    elif args.command == "verify":
        verify()
    elif args.command == "restore":
        restore_path(args.path)
    elif args.command == "restore-dir":
        restore_directory(args.path)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(2)
