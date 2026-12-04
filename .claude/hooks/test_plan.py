#!/usr/bin/env python3
"""Run the type check and tests when this session edited code.

Runs as a Stop hook. It reads the session's edits (session_edits.py). A failure
blocks the stop with the failing output, so Claude fixes it. On a follow-up stop
after a block it only warns, so it can never loop.

By hand: `python3 .claude/hooks/test_plan.py --plan <file>...` prints the
commands for those files and runs nothing.
"""
import json
import subprocess
import sys

import session_edits

ROOT = session_edits.ROOT
CONFIG_FILES = ("package.json", "tsconfig.json")
TIMEOUT_SECONDS = 120
OUTPUT_TAIL_LINES = 40


def plan(files):
    """(label, argv) commands for the repo-relative `files`, run from the root."""
    # shortcut: any code change runs the whole suite, pick tests per file once it gets slow.
    if not any(f in CONFIG_FILES or (f.startswith("src/") and f.endswith(".ts")) for f in files):
        return []
    return [("types", ["npm", "run", "check"]), ("tests", ["npm", "test"])]


def run(argv, root):
    """(passed, output tail) for one command."""
    try:
        proc = subprocess.run(argv, cwd=root, capture_output=True, text=True,
                              timeout=TIMEOUT_SECONDS)
    except (subprocess.TimeoutExpired, OSError) as err:
        return False, str(err)
    lines = (proc.stdout + proc.stderr).splitlines()
    return proc.returncode == 0, "\n".join(lines[-OUTPUT_TAIL_LINES:])


def main():
    if "--plan" in sys.argv:
        for label, argv in plan(sys.argv[sys.argv.index("--plan") + 1:]):
            print(f"{label}: {' '.join(argv)}")
        return

    try:
        hook_input = json.load(sys.stdin)
    except ValueError:
        hook_input = {}
    files = session_edits.load(hook_input.get("session_id"))
    failures = []
    for label, argv in plan(files):
        passed, output = run(argv, ROOT)
        if not passed:
            failures.append(f"{label}: {' '.join(argv)}\n{output}")
    if not failures:
        return

    listed = "\n\n".join(failures)
    if hook_input.get("stop_hook_active"):
        print(json.dumps({"systemMessage": f"Tests still failing:\n{listed}"}))
        return
    reason = ("Tests for the files changed in this session fail. Fix them, "
              "then stop again.\n\n" + listed)
    print(json.dumps({"decision": "block", "reason": reason}))


if __name__ == "__main__":
    main()
