---
title: Windows desktop app
summary: How the Electron app downloads its tools, runs the bot without Docker, and is built into a Windows installer
covers:
  - desktop/*
  - electron-builder.yml
  - .github/workflows/desktop.yml
---

# Windows desktop app

> How the Electron app downloads its tools, runs the bot without Docker, and is built into a Windows installer

## Purpose
A Windows user installs one app, pastes the bot token, presses **Download models**, then **Start**. They need no Docker, WSL or Node. The app is a shell around the same bot code that Docker runs (`src/`). It exists because under WSL the clock drifts and the music stutters (see Phase 6 in `PLAN.md`).

## How it works
1. **Data folder.** `main.ts` sets the user data folder to `%APPDATA%\Joana`. It holds `token.bin`, `models/speech`, `bin` (`ffmpeg.exe`, `yt-dlp.exe`), `cache` (saved songs) and `music`.
2. **Token.** The page sends the token over IPC. `main.ts` encrypts it with Electron's `safeStorage` (Windows DPAPI, tied to the Windows user) and writes `token.bin`. A token that cannot be decrypted, for example one copied from another PC, counts as missing.
3. **Download models.** `download.ts::downloadMissing` goes through `consts.ts::DOWNLOADS`. It skips an item whose marker `file` exists. Each file downloads to `<name>.part` and is renamed only when complete. The speech model is checked against its SHA-256 first. Archives are unpacked with Windows' own `tar.exe` into a `.stage` folder, then moved into place with the marker file last.
4. **Start.** `main.ts::start` runs `yt-dlp -U` (a failure is logged, not fatal), then forks `dist/bot.js` in an Electron `utilityProcess`. The working folder is the data folder, so the bot's relative paths work unchanged. `env.ts::botEnv` puts `bin` first on the path and sets `DISCORD_TOKEN`.
5. **Log.** The bot's stdout and stderr go over IPC to the page, which keeps the last 1000 lines.
6. **Stop / close.** Stop kills the bot. On Windows it uses `taskkill /t`, so the bot's `ffmpeg` and `yt-dlp` die with it. Closing the window stops the bot and quits.

Build: `desktop/build.ts` bundles four files with esbuild into `dist/`: `main.cjs` and `preload.cjs` (CJS, since Electron loads them as single files), `renderer.js` (a plain script), and `bot.js` (ESM, because `src/index.ts` uses top-level await; packages stay in `node_modules`). `npm run desktop` runs the app from source, and `npm run desktop:build` makes the installer with `electron-builder`. The GitHub Actions workflow runs that on a Windows runner and uploads `joana-windows`. It runs on each push to `main` that changes `src/`, `desktop/`, the package files or the build settings, on `v*` tags, and by hand.

## Key files
| Path / symbol | Role |
|---|---|
| `desktop/main.ts` | Electron main: window, IPC handlers, token, Start/Stop |
| `desktop/preload.ts` | Exposes `window.joana` to the page; `Api` type |
| `desktop/renderer.ts`, `desktop/index.html` | The page: token, download, Start/Stop, log |
| `desktop/download.ts::downloadMissing` | Fetches what is missing into the data folder |
| `desktop/env.ts::botEnv` | The bot's environment |
| `desktop/build.ts` | esbuild bundles, plus the opus binary copy |
| `desktop/consts.ts::DOWNLOADS` | URLs, checksum and unpack rules |
| `electron-builder.yml` | Installer settings |

## Invariants and contracts
- **One bot per token.** A second copy of the app exits at once (`requestSingleInstanceLock`), and `start` ignores a second Start while one is running or starting.
- **Privacy.** The log goes only to the window, never to disk. Same rule as "Privacy" in `PLAN.md`.
- **Bot paths are relative to the working folder.** The bot must keep reading `models/speech`, `cache` and `music` relative to its working folder, since the app sets that to the data folder.
- **The speech model is Parakeet.** Without `IMAGE_SPEECH_MODEL`, `src/settings.ts` picks `parakeet`, the only model the app downloads.
- **The marker file proves a download is complete.** It must be the last file to land in its folder.

## Gotchas
- **Limitation:** `@discordjs/opus` looks up its binary in a folder named after the runtime ABI. It is N-API, so the Node binary works in Electron, and `build.ts` copies it to the Electron-named folder. `electron-builder`'s rebuild left no usable binary, so it is off (`npmRebuild: false`).
- **Limitation:** `asar` is off (marked `shortcut:`), so native add-ons and the ESM bot load from plain files.
- **Limitation:** `ffmpeg` and `yt-dlp` come from "latest" URLs, so there is no checksum to pin.
- **Limitation:** downloads have no timeout. A stalled connection waits forever.
- **Not checked on Windows yet:** `tar.exe` patterns and strip counts, the installer, `taskkill` on Stop, and whether the bot outlives an Electron crash.
- **Not built yet:** intent model, auto-update, code signing (SmartScreen warns), macOS and Linux builds.
- Linux testing needs `--password-store=basic`, since WSL has no keyring for `safeStorage`.

## Decisions
- 2026-12-05: Electron with the bot in a `utilityProcess`, because it is the same language and bundles Node, and a bot crash does not close the window. Rejected: asking users to install Docker or WSL.
- 2026-12-05: build on a GitHub Actions Windows runner, because building from Linux needs Wine and the Windows builds of the native add-ons.
- 2026-12-05: copy the N-API opus binary rather than rebuild it, because the rebuild produced nothing at the path the loader reads. Rejected: switching to `opusscript`, because `src/listen.ts` imports `@discordjs/opus` directly.

## Related
- [Speech models](speech-models.md): the model the app downloads and how the bot picks it
