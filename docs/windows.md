---
title: Windows without Docker
summary: How Joana.cmd fetches the bot, sets up Node and tools, and runs it on Windows
covers:
  - Joana.cmd
  - windows/*
  - .gitattributes
  - .github/workflows/windows-release.yml
---

# Windows without Docker

> How Joana.cmd fetches the bot, sets up Node and tools, and runs it on Windows

## Purpose
A Windows user downloads only `Joana.cmd` from the `windows` GitHub release into an empty folder, double-clicks it, pastes the token into `.env`, and the bot runs. Nothing to install first: no Docker, WSL, Node or Git. It exists because under WSL the clock drifts and the music stutters (see Phase 6 in `PLAN.md`). It runs the same `src/` code as Docker.

## How it works
`Joana.cmd` has two modes. Inside a repo checkout it runs that checkout's `windows/setup.ps1`. Alone, it downloads the repo ZIP from GitHub into `joana.stage`, renames it to `joana\` last (so an interrupted download is redone), and runs `joana\windows\setup.ps1 -EnvFile <its own folder>\.env`. The code is downloaded once and never updated. It runs PowerShell with `-ExecutionPolicy Bypass` (Windows blocks `.ps1` files by default), then `pause`s so an error stays on screen. `setup.ps1` does on the user's machine what the `Dockerfile` does in an image, skipping each step whose result is already there:

1. **`.env`.** Copied from `.env.example` and opened in Notepad; the script waits for Enter, since Windows 11 Notepad returns at once.
2. **Node.** The pinned Node 22 zip from nodejs.org, checked against a SHA-256 pinned in the script, unpacked by `tar.exe` into `node.stage`, then renamed to `node\`.
3. **Packages.** `node\` and `bin\` go first on `PATH`. `npm ci --omit=dev` runs when `node_modules\.package-lock.json` is missing or older than `package-lock.json`. It installs the Windows builds of the native packages.
4. **Visual C++ Redistributable.** Read from the registry; under 14.40 or missing, `vc_redist.x64.exe` is downloaded, its Microsoft signature checked, and run as admin (one UAC prompt).
5. **`windows/setup.ts`.** `download.ts::downloadMissing` goes through `consts.ts::DOWNLOADS`: the Parakeet speech model (SHA-256 checked, as in the `Dockerfile`), `ffmpeg.exe` and `yt-dlp.exe`. It skips an item whose marker `file` exists. Each file downloads to `<name>.part` and is renamed only when complete. Archives unpack into a `.stage` folder, then move into place with the marker file last. Then `yt-dlp -U`; a failed update is printed, not fatal.
6. **Bot.** `node --env-file-if-exists=<path to .env> --import tsx src\index.ts`, in the same console.

## Key files
| Path / symbol | Role |
|---|---|
| `Joana.cmd` | Entry point the user double-clicks |
| `windows/setup.ps1` | Steps 1 to 6; Node version and hash pinned at the top |
| `windows/setup.ts` | Downloads with progress, then `yt-dlp -U` |
| `windows/download.ts::downloadMissing` | Fetches what is missing into the repo folder |
| `windows/consts.ts::DOWNLOADS` | URLs, checksum and unpack rules |
| `.gitattributes` | Keeps `*.cmd` and `*.ps1` CRLF |
| `.github/workflows/windows-release.yml` | Uploads `Joana.cmd` to the `windows` release on each change |

## Invariants and contracts
- **`.env` sits next to `Joana.cmd`**, outside `joana\`, so deleting `joana\` to update keeps the token. Everything else lives in the repo folder: `node\`, `node_modules\`, `bin\`, `models\speech`, `cache\`, `music\`, `downloads\`. The bot's relative paths work because the script runs from the repo root.
- **The marker file proves a download is complete.** It must be the last file to land in its folder. Same for `node\`: the stage folder is renamed last.
- **The speech model is Parakeet.** Without `IMAGE_SPEECH_MODEL`, `src/settings.ts` picks `parakeet`, the only model downloaded here.
- **Privacy.** The log shows only in the console and is never written to disk. Same rule as "Privacy" in `PLAN.md`.
- **`.cmd` and `.ps1` must stay CRLF.** `Joana.cmd` is stored as is (`-text`), because the release workflow uploads it from a Linux checkout, which keeps the stored bytes. It uses no labels, since `cmd.exe` mis-finds labels in LF files.
- **The ZIP URL names `FoxPatrol/joana-bot` and `main`.** Renaming the repo or branch breaks first runs.

## Gotchas
- **Limitation:** two console windows run two bots on one token, and they fight over the voice connection. Nothing stops it.
- **Limitation:** `ffmpeg` and `yt-dlp` come from "latest" URLs, so there is no checksum to pin.
- **Limitation:** downloads have no timeout. A stalled connection waits forever.
- **Limitation:** the intent model is off, as with `INTENT=false`.
- **Not checked on Windows yet:** the whole script, the `tar.exe` patterns and strip counts, whether `npm ci` installs `transcribe-cpp` on Windows, and whether Parakeet needs the VC++ step at all.

## Decisions
- 2026-12-05: Electron app built, then dropped, because it added about 100 MB and a build pipeline for a token field and two buttons. The console and `.env` do the same job. Rejected: asking users to install Docker or WSL.
- 2026-12-05: ship `Joana.cmd` alone, which fetches the repo ZIP, not an installer, so users get one file and Windows runs the same code path as Docker with no build step.
- 2026-12-05: download the code on the first run only, so a broken push reaches only new users. Rejected: fresh code on every start.
- 2026-12-05: token in plain `.env`, same as Docker. Encrypting it would need DPAPI, which Node cannot reach on its own.

## Related
- [Speech models](speech-models.md): the model downloaded and how the bot picks it
