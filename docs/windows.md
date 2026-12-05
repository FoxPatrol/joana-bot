---
title: Windows without Docker
summary: How the Windows zip is built, and how Joana.cmd sets it up and runs it
covers:
  - Joana.cmd
  - windows/*
  - .gitattributes
  - .github/workflows/windows-release.yml
---

# Windows without Docker

> How the Windows zip is built, and how Joana.cmd sets it up and runs it

## Purpose
A Windows user downloads only `Joana.cmd` from the `windows` GitHub release into an empty folder, double-clicks it, pastes the token into `.env`, and the bot runs. Nothing to install first: no Docker, WSL, Node or Git, and no npm runs on their PC. It exists because under WSL the clock drifts and the music stutters (see Phase 6 in `PLAN.md`). It runs the same `src/` code as Docker, bundled.

## How it works
**Build (GitHub Actions, Windows runner).** `.github/workflows/windows-release.yml` runs on pushes to `main` that change the bot, the Windows files or the packages, and by hand. With the same pinned Node as `setup.ps1`:
1. `npm run build:windows` runs `windows/build.ts`: esbuild bundles `src/index.ts` into `bot.mjs`, `windows/setup.ts` into `setup.mjs`, and the intent model's worker into `intentWorker.mjs` in `dist/windows`, and copies in `setup.ps1`, `.env.example` and the package files. Packages stay external, since native add-ons cannot be bundled. Code splitting keeps each speech model's `import()` lazy, so Voxtral's `transcribe-cpp` is not loaded at start.
2. `npm ci --omit=dev` in `dist/windows` installs the Windows builds of the native packages. `onnxruntime-node` ships binaries for every platform (about 300 MB), so all but `win32/x64` are deleted. Its `onnxruntime.dll` (1.31) is then copied over the one in `sherpa-onnx-win-x64` (1.28): Windows loads one DLL of a name per process, and the bot loads sherpa first, so onnxruntime-node would get the old one and fail with "The operating system cannot run %1".
3. Checks that `bot.mjs` and `setup.mjs` exist, and a smoke test imports `sherpa-onnx-node`, `@discordjs/opus` and `onnxruntime-node`.
4. `dist/windows` is zipped flat into `joana-windows.zip`, and both it and `Joana.cmd` are uploaded to the `windows` release, which is kept marked Latest.

**First run (user's PC).** `Joana.cmd` downloads `releases/latest/download/joana-windows.zip`, unpacks it into `joana.stage` and renames that to `joana\` last, so an interrupted download is redone. The code is downloaded once and never updated. It runs `joana\setup.ps1 -EnvFile <its own folder>\.env` with `-ExecutionPolicy Bypass` (Windows blocks `.ps1` files by default), then `pause`s so an error stays on screen. `setup.ps1` skips each step whose result is already there:

1. **`.env`.** Copied from `.env.example` and opened in Notepad; the script waits for Enter, since Windows 11 Notepad returns at once.
2. **Node.** The pinned Node 22 zip from nodejs.org, checked against a SHA-256 pinned in the script, unpacked by `tar.exe` into `node.stage`, then renamed to `node\`.
3. **Visual C++ Redistributable.** Read from the registry; under 14.40 or missing, `vc_redist.x64.exe` is downloaded, its Microsoft signature checked, and run as admin (one UAC prompt).
4. **`setup.mjs`**, run with the same `--env-file-if-exists` as the bot, so it sees `INTENT`. `node\` and `bin\` go first on `PATH`, so the bot finds `ffmpeg` and `yt-dlp`. `download.ts::downloadMissing` goes through `consts.ts::DOWNLOADS`: the Parakeet speech model and the four intent model files, both from the project's `models-v1` release and SHA-256 checked as in the `Dockerfile`, then `ffmpeg.exe` and `yt-dlp.exe`. With `INTENT=false`, `setup.ts` passes `useIntent` false and the items marked `intent` are skipped. It skips an item whose marker `file` exists. Each file downloads to `<name>.part` and is renamed only when complete. Archives unpack into a `.stage` folder, then move into place with the marker file last. Then `yt-dlp -U`; a failed update is printed, not fatal.
5. **Bot.** `node --env-file-if-exists=<path to .env> bot.mjs`, in the same console.

## Key files
| Path / symbol | Role |
|---|---|
| `Joana.cmd` | Entry point the user double-clicks; downloads the zip once |
| `windows/setup.ps1` | The first-run steps; Node version and hash pinned at the top |
| `windows/setup.ts` | Downloads with progress, then `yt-dlp -U` |
| `windows/build.ts` | esbuild bundles and the files copied into the zip |
| `windows/download.ts::downloadMissing` | Fetches what is missing into `joana\` |
| `windows/consts.ts::DOWNLOADS` | URLs, checksum and unpack rules |
| `.github/workflows/windows-release.yml` | Builds, tests and uploads the zip and `Joana.cmd` |
| `.gitattributes` | Keeps `*.cmd` and `*.ps1` CRLF |

## Invariants and contracts
- **`.env` sits next to `Joana.cmd`**, outside `joana\`, so deleting `joana\` to update keeps the token. `setup.ps1` requires `-EnvFile`, so it never falls back to a `.env` inside `joana\`. Everything else lives in `joana\`: `node\`, `node_modules\`, `bin\`, `models\speech`, `models\intent`, `cache\`, `music\`, `downloads\`. The bot's relative paths work because the script runs from `joana\`.
- **One `onnxruntime.dll`.** sherpa runs on onnxruntime-node's newer DLL, which works only while ONNX Runtime keeps the older C API. After upgrading either package, the smoke test catches a load failure, but not wrong transcripts: check one clip.
- **One Node version.** `node-version` in the workflow and `$NodeVersion` in `setup.ps1` must match, so the native packages CI installs fit the Node the user gets.
- **The marker file proves a download is complete.** It must be the last file to land in its folder. Same for `node\` and `joana\`: the stage folder is renamed last.
- **The speech model is Parakeet.** Without `IMAGE_SPEECH_MODEL`, `src/settings.ts` picks `parakeet`, the only model downloaded here.
- **Privacy.** The log shows only in the console and is never written to disk. Same rule as "Privacy" in `PLAN.md`.
- **`.cmd` and `.ps1` must stay CRLF.** `Joana.cmd` is stored as is (`-text`), so the release gets the stored bytes. It uses no labels, since `cmd.exe` mis-finds labels in LF files.
- **The release URL names `FoxPatrol/joana-bot`.** Renaming the repo breaks first runs of `Joana.cmd` files already handed out.

## Gotchas
- **Limitation:** two console windows run two bots on one token, and they fight over the voice connection. Nothing stops it.
- **Limitation:** `ffmpeg` and `yt-dlp` come from "latest" URLs, so there is no checksum to pin.
- **Limitation:** downloads have no timeout. A stalled connection waits forever.
- **Limitation:** another release marked Latest would break the download link until the workflow runs again.
- **Not checked on Windows yet:** the whole first run, the `tar.exe` patterns and strip counts, whether `npm ci` installs `transcribe-cpp` on Windows, and whether Parakeet needs the VC++ step at all.

## Decisions
- 2026-12-05: Electron app built, then dropped, because it added about 100 MB and a build pipeline for a token field and two buttons. The console and `.env` do the same job. Rejected: asking users to install Docker or WSL.
- 2026-12-05: download the code on the first run only, so a broken push reaches only new users. Rejected: fresh code on every start.
- 2026-12-05: token in plain `.env`, same as Docker. Encrypting it would need DPAPI, which Node cannot reach on its own.
- 2026-12-05: a prebuilt zip from a Windows CI runner instead of the repo ZIP plus `npm ci` on the user's PC, so native packages install and are tested in CI. Node is still downloaded on the first run, not shipped in the zip. Rejected: Node single-executable `joana.exe`, which hides `node.exe` but changes nothing else.

## Related
- [Speech models](speech-models.md): the model downloaded and how the bot picks it
