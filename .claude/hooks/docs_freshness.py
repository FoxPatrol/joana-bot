#!/usr/bin/env python3
"""Flag docs in docs/ that are older than the code they cover.

Each doc lists the paths it covers in its frontmatter (`covers:`, fnmatch
globs where `*` also matches `/`, and `!glob` to exclude). A doc is stale when
an uncommitted file it covers was modified after the doc was. INDEX.md must
link every doc, and every doc it links must exist.

Runs as a Stop hook (reads the hook JSON on stdin). It only checks files this
session edited (recorded by session_edits.py), so the user's own changes and
other sessions' changes never block it, and a turn with no edits costs nothing.
On the first stop it blocks with instructions, so Claude updates the docs and
reports what changed. If the docs are still stale on the follow-up stop, it
only warns the user through a `systemMessage`, so it can never loop.

By hand: `python3 .claude/hooks/docs_freshness.py --check` prints the issues
for every uncommitted change, whoever made it.
"""
import fnmatch
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import session_edits

ROOT = Path(os.environ.get("CLAUDE_PROJECT_DIR")
            or Path(__file__).resolve().parents[2])
DOCS = ROOT / "docs"
INDEX = ROOT / "INDEX.md"
MAX_FILES_LISTED = 10


def changed_files():
    """Uncommitted paths (modified, staged, untracked, deleted), repo-relative."""
    out = subprocess.run(
        ["git", "status", "--porcelain=v1", "-z", "--untracked-files=all"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout
    entries = out.split("\0")
    files = []
    i = 0
    while i < len(entries):
        entry = entries[i]
        i += 1
        if not entry:
            continue
        status, path = entry[:2], entry[3:]
        files.append(path)
        if "R" in status or "C" in status:
            i += 1  # with -z, the original path of a rename follows as its own entry
    return files


def read_covers(doc):
    """The `covers:` list from a doc's frontmatter, or None if it has none."""
    lines = doc.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0].strip() != "---":
        return None
    covers, in_covers = [], False
    for line in lines[1:]:
        if line.strip() == "---":
            break
        if line.startswith("covers:"):
            in_covers = True
            continue
        if in_covers:
            item = line.strip()
            if item.startswith("- "):
                covers.append(item[2:].strip().strip("\"'"))
            elif item and not line.startswith(" "):
                in_covers = False
    return covers or None


def is_covered(path, patterns):
    includes = [p for p in patterns if not p.startswith("!")]
    excludes = [p[1:] for p in patterns if p.startswith("!")]
    return (any(fnmatch.fnmatchcase(path, p) for p in includes)
            and not any(fnmatch.fnmatchcase(path, p) for p in excludes))


def find_issues(edited=None):
    """Issues for every uncommitted change, or only those in `edited` if given."""
    changed = changed_files()
    changed_set = set(changed)
    if edited is not None:
        changed = [f for f in changed if f in edited]
    code_changes = [f for f in changed
                    if not f.startswith("docs/") and f != "INDEX.md"]
    # Structural checks (INDEX links, covers lists) only apply to docs this
    # session touched, so another session's half-written doc never blocks.
    docs_touched = edited is None or any(
        f.startswith("docs/") or f == "INDEX.md" for f in changed)
    index_text = INDEX.read_text(encoding="utf-8") if INDEX.exists() else ""
    issues = []

    for doc in sorted(DOCS.glob("*.md")):
        rel = doc.relative_to(ROOT).as_posix()
        if docs_touched and rel not in index_text:
            issues.append(f"{rel} is not linked from INDEX.md")
        covers = read_covers(doc)
        if covers is None:
            if docs_touched:
                issues.append(f"{rel} has no `covers:` list in its frontmatter")
            continue
        doc_mtime = doc.stat().st_mtime
        newer = []
        for path in code_changes:
            if not is_covered(path, covers):
                continue
            full = ROOT / path
            if full.exists():
                if full.stat().st_mtime > doc_mtime:
                    newer.append(path)
            elif rel not in changed_set:
                newer.append(f"{path} (deleted)")
        if newer:
            shown = ", ".join(newer[:MAX_FILES_LISTED])
            more = len(newer) - MAX_FILES_LISTED
            if more > 0:
                shown += f" and {more} more"
            issues.append(f"{rel} is older than changes to: {shown}")

    if docs_touched:
        for linked in sorted(set(re.findall(r"(?<![\w/.-])docs/[\w.-]+\.md", index_text))):
            if not (ROOT / linked).exists():
                issues.append(f"INDEX.md links {linked}, which does not exist")
    return issues


def main():
    if "--check" in sys.argv:
        try:
            issues = find_issues()
        except (subprocess.CalledProcessError, OSError):
            return  # not a git checkout, or git is missing: nothing to check
        print("\n".join(issues) if issues else "Docs are up to date.")
        return

    try:
        hook_input = json.load(sys.stdin)
    except ValueError:
        hook_input = {}
    edited = set(session_edits.load(hook_input.get("session_id")))
    if not edited:
        return
    try:
        issues = find_issues(edited)
    except (subprocess.CalledProcessError, OSError):
        return

    if not issues:
        return
    listed = "\n".join(f"- {issue}" for issue in issues)

    if hook_input.get("stop_hook_active"):
        print(json.dumps({"systemMessage": f"Docs may still be stale:\n{listed}"}))
        return

    reason = (
        "The docs are out of date with the code changed in this session:\n"
        f"{listed}\n\n"
        "Before stopping, follow the update-docs skill "
        "(.claude/skills/update-docs/SKILL.md) for each doc listed: fix the "
        "sections the change affects and delete anything now wrong. If nothing "
        "in a doc is wrong, `touch` it instead. Keep INDEX.md in sync.\n"
        "Then end your final message with one line per doc, each summary at "
        "most 10 words:\n"
        "Docs updated: docs/<file>.md - <summary>\n"
        "Docs checked: docs/<file>.md - no change needed"
    )
    print(json.dumps({"decision": "block", "reason": reason}))


if __name__ == "__main__":
    main()
