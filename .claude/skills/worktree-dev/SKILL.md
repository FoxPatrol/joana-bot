---
name: worktree-dev
description: Set up, start, restart, or remove a git worktree that runs its own copy of the bot beside main. Use when working in a worktree, creating one, or when a worktree's bot needs restarting.
---

# Worktree development

The safety rules live in `CLAUDE.md` ("Worktree development"). This holds the how-to.

Not shared with main: `node_modules`, `.env`, the songs in `music/` and the bot's container. Shared only if both `.env` files hold the same `DISCORD_TOKEN`: the Discord bot itself, so both bots would receive every command.

Setup before the first edit, from the main checkout (the repo needs at least one commit):

1. `git worktree add ../joana-bot-<name> -b <name>`
2. `cd ../joana-bot-<name> && npm ci`
3. Ask the user to create the worktree's `.env` with the token of a second Discord application. Without one, main's bot must be stopped while the worktree's bot runs.

Start: run `npm run dev` from the worktree, in the background. It restarts itself on source edits. After a change to `.env`, stop it and start it again. Read its log with `docker compose logs --tail 50` from the worktree.

Teardown, once the work is on `main`: run `npm stop` from the worktree, then from the main checkout run `git worktree remove ../joana-bot-<name>` and `git branch -d <name>`. Git refuses if there are uncommitted or unmerged changes. Force it only after checking those changes are in the pushed commit.
