#!/usr/bin/env python3
"""Record the files this session edits, so Stop hooks only check those.

Runs as a PostToolUse hook on Edit|Write|NotebookEdit (subagent edits share the
parent's session_id, so they are recorded too). It prints nothing, so it never
adds to Claude's context. Edits made through Bash (sed, heredocs) are not seen.

Other hooks import `load(session_id)` to get the repo-relative paths.
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(os.environ.get("CLAUDE_PROJECT_DIR")
            or Path(__file__).resolve().parents[2])
STORE = ROOT / ".claude" / ".session-edits"


def _store_path(session_id):
    safe = "".join(c for c in session_id if c.isalnum() or c in "-_")
    return STORE / f"{safe}.txt"


def load(session_id):
    """Repo-relative paths edited in this session, in first-edit order."""
    if not session_id:
        return []
    try:
        lines = _store_path(session_id).read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    return list(dict.fromkeys(line for line in lines if line))


def main():
    try:
        hook_input = json.load(sys.stdin)
    except ValueError:
        return
    session_id = hook_input.get("session_id")
    tool_input = hook_input.get("tool_input") or {}
    file_path = tool_input.get("file_path") or tool_input.get("notebook_path")
    if not session_id or not file_path:
        return
    try:
        rel = Path(file_path).resolve().relative_to(ROOT.resolve()).as_posix()
    except ValueError:
        return  # outside the repo
    STORE.mkdir(parents=True, exist_ok=True)
    with open(_store_path(session_id), "a", encoding="utf-8") as f:
        f.write(rel + "\n")


if __name__ == "__main__":
    main()
