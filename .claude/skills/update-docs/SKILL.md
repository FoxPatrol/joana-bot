---
name: update-docs
description: Write or update the project docs in docs/ and INDEX.md. Use after changing code a doc covers, when the docs-freshness Stop hook reports a stale doc, when adding a new domain, or when the user asks to document something.
---

# Updating the docs

The docs are the project's shared memory, for both people and Claude. `INDEX.md` (repo root) maps every doc. Each doc in `docs/` explains one domain: what it does, how its pieces fit, and what the code alone doesn't tell you.

## Procedure

1. **Find the doc.** Look the domain up in `INDEX.md`. If a doc's `covers:` globs match the file you changed, that doc owns it.
2. **Read the doc, then the change.** Use `git diff` (through git-operator, or the hook's file list) for the covered files.
3. **Edit only what the change affects.** Rewrite or delete sentences that are now wrong. Never leave a contradiction for later, and never just append a "changes" note.
4. **Nothing wrong?** If the change doesn't make anything in the doc wrong or missing (a rename inside a function, a style fix), run `touch docs/<file>.md` so the freshness check passes.
5. **Keep INDEX.md in sync.** If the doc's `summary` changed, change its INDEX line to match. Add a line for every new doc and remove the line for a deleted one.
6. **Report.** End your final message with one line per doc touched, each summary at most 10 words:
   ```
   Docs updated: docs/player.md - removed stale queue limit note
   Docs checked: docs/voice.md - no change needed
   ```

## When to create a new doc

If `INDEX.md` or `docs/` doesn't exist yet, create it with the first doc. Create a doc when a domain doesn't fit an existing doc's `covers:`, or when a doc grows past about 200 lines. Split it by sub-domain and move the `covers:` globs with the content. Name it in kebab-case after the domain (`docs/music-sources.md`), not after a file.

## Doc template

Every doc has this frontmatter and these sections, in this order. If a section is empty, keep the heading and write "None yet." so every doc has the same shape.

```markdown
---
title: <Domain name>
summary: <one line saying what questions this doc answers; the same text as its INDEX.md line>
covers:
  - <glob, repo-relative; `*` also matches `/`>
  - "!<glob to exclude>"
---

# <Domain name>

> <summary again>

## Purpose
What this domain does and why it exists, in 2 to 4 sentences. Say where it sits in the system.

## How it works
The mechanism: the flow through the pieces, in order. Explain how files connect, not what each line does. Use a numbered flow, a table, or a small diagram.

## Key files
| Path / symbol | Role |
|---|---|
| `path/to/file.py::Symbol` | One line |

## Invariants and contracts
Rules that must stay true, and what breaks if they don't (data shared with another domain, ordering, privacy).

## Gotchas
Traps, known bugs, half-built features, and mismatches between domains. Mark each one as a bug, a limitation, or not built yet.

## Decisions
- YYYY-MM-DD: <what was chosen>, because <why>. Rejected: <alternative>.

## Related
- [Other doc](other.md): why to read it
```

## Writing rules

- **Explain, don't transcribe.** Write down what the code can't tell you: why, how the pieces connect, the contracts, the traps. Don't walk through code line by line, because that goes stale first.
- **Point to symbols, not line numbers**: write `commands.ts::handleCommand`, never `:42`.
- **Each fact lives in one place.** If another doc owns a fact, link to it instead of repeating it. CLAUDE.md holds rules and commands. Docs hold knowledge, and INDEX holds one line per doc.
- **Write for both readers.** Use plain sentences and spell out project terms the first time. Keep it scannable, with short paragraphs and tables for anything list-shaped.
- **Separate what is from what is planned.** Describe the code as it is now. Put planned work in `PLAN.md`, and flag a half-built feature under Gotchas.
- **Date your decisions.** Record a decision when one is made or uncovered. If the original reason is unknown, say so instead of guessing.
- **Keep `covers:` honest.** It drives the freshness check (`.claude/hooks/docs_freshness.py`). Too broad and every edit flags the doc. Too narrow and changes slip through.
