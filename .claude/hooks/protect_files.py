#!/usr/bin/env python3
"""Deny Edit/Write on pinned and secret files.

Runs as a PreToolUse hook on Edit|Write|NotebookEdit. A denied call costs one
short tool result, cheaper than undoing a wrong edit. Each reason says how the
file should be changed instead. Bash commands are not checked, so `npm i`
still works.
"""
import fnmatch
import json
import os
import sys
from pathlib import Path

ROOT = Path(os.environ.get("CLAUDE_PROJECT_DIR")
            or Path(__file__).resolve().parents[2])

# (glob on the repo-relative path, reason). `*` also matches `/`.
PROTECTED = [
    ("*package-lock.json", "it is pinned by npm. Use `npm i <pkg>` to add or upgrade."),
]
ENV_REASON = "it holds local secrets. Ask the user to change it, or edit .env.example."


def reason_for(rel):
    name = rel.rsplit("/", 1)[-1]
    if (name == ".env" or name.startswith(".env.")) and name != ".env.example":
        return ENV_REASON
    for pattern, reason in PROTECTED:
        if fnmatch.fnmatchcase(rel, pattern):
            return reason
    return None


def main():
    try:
        hook_input = json.load(sys.stdin)
    except ValueError:
        return
    tool_input = hook_input.get("tool_input") or {}
    file_path = tool_input.get("file_path") or tool_input.get("notebook_path")
    if not file_path:
        return
    try:
        rel = Path(file_path).resolve().relative_to(ROOT.resolve()).as_posix()
    except ValueError:
        return
    reason = reason_for(rel)
    if reason:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": f"{rel} is protected: {reason}",
        }}))


if __name__ == "__main__":
    main()
