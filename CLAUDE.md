# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

A Discord music bot controlled by voice, in TypeScript on Node 22. `src/index.ts` connects to Discord, `src/commands.ts` handles the typed commands, such as `!play`, `src/voice.ts` joins and leaves channels, `src/player.ts` holds each server's queue, and `src/music.ts` finds tracks: in `music/`, then through `src/library.ts`, which saves YouTube songs that `src/youtube.ts` fetches. `src/listen.ts` receives the voices of everyone who has not used `!listen off`, and `src/transcribe.ts` turns them into text for the log and the wake word. The text of an utterance with the wake word goes to `handleSpoken` in `src/commands.ts`, which reads the command with `src/parse.ts`. If no pattern matches, `src/intent.ts` asks the model in the `intent` container (`intent/server.py`). The bot runs in Docker, which supplies `ffmpeg`, `yt-dlp` and the speech model. `PLAN.md` holds the design decisions, the build phases and their progress. Read it before building a new part.

## Docs (the project's knowledge base)

- There are no docs in `docs/` yet. Once there are, **read `INDEX.md` first** when you need to know how something works, then open the one doc in `docs/` that owns it, before searching the code. Give scout the relevant doc path too, so it can start from there.
- Each doc's `covers:` frontmatter lists the code it describes. **When you change covered code, update that doc in the same task, before committing**, using the `update-docs` skill. It holds the template and the writing rules.
- A Stop hook (`.claude/hooks/docs_freshness.py`) blocks stopping if a doc is older than uncommitted changes to the code it covers, or if `INDEX.md` is out of sync. It sees only uncommitted files this session touched with Edit/Write (recorded by `session_edits.py`), so edit code with those tools, not Bash. `python3 .claude/hooks/docs_freshness.py --check` checks every uncommitted change.
- Other hooks: `protect_files.py` denies edits to pinned and secret files (`package-lock.json`, `.env`). At Stop, `test_plan.py` runs the type check and tests if the session edited code, and blocks the stop if they fail, and `session_cost.py` shows the user the session's cost.
- Whenever you change a doc, end your final message with one line per doc, each summary at most 10 words:
  `Docs updated: docs/<file>.md - <summary>` (or `Docs checked: docs/<file>.md - no change needed`).

## Agent workflow

The main session is the orchestrator: it plans, makes design decisions, and reviews results. Deterministic work goes to the subagents in `.claude/agents/`. Do small work inline (a few lines in one known file; git status, add, commit, push), because delegating it costs more than it saves.

- **scout**: find files, functions, and call sites before planning. Use it instead of reading many files directly.
- **implementer**: carry out a concrete plan. Give it the target files, the exact change, and the check to run.
- **test-writer**: implement test cases you have already planned. You apply the "What to test" rules below: decide which files need tests, then list the happy path, important failures and branch values for each one. Give test-writer the source files and that case list. Use it whenever new code needs tests.
- **test-runner**: run the tests or the type check. It returns only `passed/total` and minimal details for each failure. Never run test suites directly.
- **git-operator**: complex git and `gh` work only: long chains of commands, reading many commits, logs or big diffs, history digging, PRs.
- **ponytail-reviewer**: review one finished slice with the `/ponytail:ponytail-review` skill. Give it the slice's files and what it was meant to do.

**Never run a subagent on Opus.** Use the specific agent above whenever one fits: implementation always goes to **implementer**, cut into smaller tasks if it runs out of turns. Only when none fits, spawn a general-purpose agent with `model: "sonnet"` and `effort: "high"`.

Work in reviewable slices. Build a small feature in one go. Build a bigger one in parts that can each be reviewed on their own, for example music source, then player, then commands, then tests. After each slice, and after every code change, even one built in one pass, have **ponytail-reviewer** run `/ponytail:ponytail-review` on it, and fix what it finds before starting the next slice or reporting done.

Skip the ponytail review when the request is only a git action ("commit and push", "ship it"), a summary, or a change that touches no code (docs, CLAUDE.md, agent rules, memory). Do not ask first, just skip it.

If a subagent returns a report that starts with `PARTIAL`, start a **fresh** agent for the remaining work and pass along only what it needs (files, line numbers, what's left), instead of resuming the old agent with SendMessage, which would carry its full context forward. Keep each delegated task narrow so it fits in one run.

At the start of every session, before your first reply, invoke the `caveman:caveman` skill once with the Skill tool, and talk and think in that style. Code, paths, commands and error names stay exact. The subagents carry the same rule in their own files.

## Commands

```bash
npm ci           # install exactly what package-lock.json pins; `npm i` only to add or upgrade
npm run dev      # run the bot in Docker, restarting on edits (needs DISCORD_TOKEN in .env)
npm start        # run the bot in Docker in the background, as deployed
npm stop         # stop and remove the bot's container
npm run check    # type check; there is no build step
npm run compare  # word list against intent model on saved phrases; needs the intent container running
npm test         # src/*.test.ts with node:test, no Discord connection or .env needed
```

## Testing

The `test_plan.py` Stop hook runs the type check and the tests after a code edit. Tests sit next to the source as `src/<name>.test.ts`.

### What to test

The orchestrator applies these rules to pick files and cases. `test-writer` only implements the list.

1. **Not every file needs a test.** Test files that make decisions: branches, calculations, validation, state. If you can't name the bug a test would catch, skip it.
2. **Happy path and the failures a user can hit.** Stop there.
3. **One table of cases per branching value**, a row per branch, including the default.
4. **Skip** trivial code, inputs no caller produces (unless they caused a bug; name it), anything another test already proves, and implementation details (private helpers, mock call counts, snapshots).
5. **One behaviour per test**, named after it, asserted exactly.
6. **Deterministic and offline**: no sleeps, no external services.

## Worktree development

Work in a `git worktree` to keep a change apart from the main checkout. The worktree agent does not commit; the main session commits to `main` after review. Setup, start and teardown steps are in the `worktree-dev` skill.

Rules while a worktree runs:

- Never run two bots on the same `DISCORD_TOKEN`. Both receive every command and fight over the voice connection.
- Stop a bot only with `npm stop` from its own checkout. Each checkout folder is its own Compose project, so this leaves the others running.
- Run the start command again after any change to `.env`. `docker compose restart` does not reload it.

When the work is done, leave the worktree's bot running and say so.

When user says to commit and push / to ship it, create summary of changes and commit and push to main. Then tear down the worktree, if there is one.

## Code rules

- Check presence with `!x` / `!!x`, not `x === undefined` or `x !== null`. Use the explicit check only when a falsy value (`0`, `""`, `false`) is valid and must count as present.
- No user-facing text inline: bot replies and command descriptions come from a const object in the folder's `consts.ts` (templates as functions). Tests keep literal expected text.
- Constants, environment values and shared types go in `consts.ts`, `settings.ts` and `types.ts`. The implementer agent's file has the details.
- Portuguese the bot says or that docs show (replies, examples, README) is European Portuguese (Portugal), never Brazilian. Spoken-command patterns may still accept Brazilian forms, since users say them.
- Relative imports end in `.ts`, because `tsx` runs the source directly.
- Never save or log audio from a call. The clips in `bench/voice` are allowed, because the speaker recorded them on purpose and agreed to have them in the repo. Transcripts go only to the container's log. The one exception for transcripts is a recognized command, which is posted in the text channel and searched on YouTube. Never listen to people who opted out. See "Privacy" in `PLAN.md`.
