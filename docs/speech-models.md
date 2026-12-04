---
title: Speech models
summary: How the bot picks its speech-to-text model, how to swap or add one, and the rules a new model must pass
covers:
  - src/models/*
  - src/transcribe.ts
  - src/sherpa-onnx-node.d.ts
  - bench/*.ts
  - Dockerfile
---

# Speech models

> How the bot picks its speech-to-text model, how to swap or add one, and the rules a new model must pass

## Purpose

One speech-to-text model on our own machine writes the log, and its text decides whether the bot heard its name and which command was said. This doc covers choosing that model. What was measured, and why Parakeet is in use, is in [PLAN.md](../PLAN.md#speech-to-text-options).

## How it works

`SPEECH_MODEL` in `.env` names the model. It works in two steps:

1. **Build.** Compose passes it to the `Dockerfile`, which takes the files from the stage `model-<name>` and puts them in `models/speech`. The image holds only that model, and keeps its name in `IMAGE_SPEECH_MODEL`, which is what the bot reads. Without the setting, the `Dockerfile` default is used.
2. **Start.** `loadTranscriber` imports the matching file from `src/models/` and loads the model once, before the bot logs in.

Everything after that sees one function, `Transcribe`: 16 kHz mono samples of one utterance in, text out. `LiveTranscript` calls it after each half second of speech and once more at the end.

### Swap to a model the bot already has

1. Set `SPEECH_MODEL` in `.env`.
2. Run `npm start` (or `npm run dev`). It downloads the model and rebuilds the image.

### Add a model

1. **Dockerfile:** add a stage named `model-<name>` that leaves the files in `/model`, with a checksum for each download.
2. **`src/models/<name>.ts`:** export `load()`, which returns a `Transcribe`. Put its constants in `src/models/consts.ts`, with the model's name as prefix.
3. **`src/transcribe.ts`:** add one line to `MODELS`.
4. **Measure it** with the rules below, write a short report next to the results, and add a row to `PLAN.md`.

### Rules for a swap

A new model becomes the default only when it passes all of these.

1. **It stays local and free to use.** Audio never leaves the machine, and the license allows our use.
2. **It knows English and Portuguese**, and finds out by itself which one is spoken.
3. **Measure both models the same way, on the same machine, on the same day.** Run `SPEECH_MODEL=<name> npm run bench -- <name>` for the model in use first, then for the new one. Nothing else heavy may run.
4. **Never change the clips to suit a model.** Adding clips is fine, but then measure every model again.
5. **Give the new model a fair try.** Test its thread count and options before the measured run, and write down the ones chosen. Look at how it spells "Joana": if it always uses another spelling, its own file may correct that, as long as false wakes still pass.
6. **It meets the pass marks:**

   | Measure | Pass mark | Why |
   |---|---|---|
   | Response, one speaker, median | 1 s or less | The goal is a song within about 3 s, and finding a saved song takes up to 2 s |
   | Response, two speakers, 95% under | 2 s or less | Friends talk at the same time |
   | Peak memory | 4 GB or less | The machine also runs other services |
   | False wakes, each language | No more than the model in use | A false wake interrupts people. Both trap clips woke Parakeet when they were chosen |
   | Name heard and right command, each language | No more than 1 clip below the model in use | There are only 2 or 3 commands for each language, so one clip may be chance |
   | Word errors and right song name | Better than the model in use in at least one, and not clearly worse in the other | Otherwise there is no reason to swap |

7. **Check the command patterns.** Read the wrong commands in `bench/results/<name>.json`. `PLAY_PATTERN` and `CONTROL_PATTERNS` in `src/consts.ts` were written from what Parakeet writes, so a new model may need new variants. Measure again after changing them.
8. **Try it with real voices in a call** before making it the default. The command clips are computer-generated.
9. **To make it the default**, change `ARG SPEECH_MODEL` at the top of the `Dockerfile`. Keep the old model's file and stage, so going back is one setting.

### What the benchmark measures

`npm run bench -- <name>` runs inside the bot's image, saves `bench/results/<name>.json`, and prints every saved result side by side.

| Clips | Number | Source |
|---|---|---|
| Commands that start with "Joana" | 3 English, 2 Portuguese | Computer-generated: a different voice for each clip. English covers play, pause and resume, Portuguese covers play and skip. No clip says stop |
| Traps that sound like "Joana" | 1 for each language | Two of the same voices |

- **Response** plays a command in real time through `LiveTranscript`, and counts from the last sound to the final text. It includes the 0.5 s of silence that ends an utterance.
- **Word errors** are the share of words added, dropped or changed. Case, accents and punctuation do not count.
- **Right song name** needs every word of the name to be exact. A near miss may still find the song on YouTube.

## Key files

| Path / symbol | Role |
|---|---|
| `src/transcribe.ts::loadTranscriber` | Loads the model named by `SPEECH_MODEL`, once |
| `src/transcribe.ts::MODELS` | The list of models |
| `src/transcribe.ts::LiveTranscript` | Decides when an utterance is transcribed |
| `src/models/<name>.ts::load` | One model: its library, options and wake word hint |
| `Dockerfile` | One `model-<name>` stage for each model, and the default |
| `bench/run.ts` | The benchmark |
| `bench/clips/clips.json` | What is said in each clip |

## Invariants and contracts

- A `Transcribe` must cope with calls that overlap, because each speaker has their own `LiveTranscript`. Parakeet runs them at the same time. Voxtral's library puts them in a queue.
- The wake word hint belongs to the model's own file. The rest of the bot only looks for "joana" in the text.
- `bench/clips` holds only computer-generated voices. Never add recordings of people from a call. See "Privacy" in `PLAN.md`.

## Gotchas

- **Limitation:** seven clips catch a model that is slow or clearly worse, but not small differences in accuracy. With so few commands, "95% under" is simply the slowest one, and the song name is checked on one clip for each language. Ordinary sentences and "stop" are not tested. Trying real voices in a call matters more.
- **Trap:** the results saved on 2026-12-04 used 260 clips. Do not compare them with a run on the seven clips, although the benchmark prints them side by side. Measure each model again first.
- **Limitation:** Voxtral is available but not usable as it is. It takes about 5 s for each command on our CPU, and never wakes the bot in English, because it writes "Joanna" or "Jonah". See the [report](../bench/results/2026-12-04-parakeet-voxtral.md).
- **Limitation:** Voxtral returns no text for very quiet audio. Making it louder first fixed this in three clips of three.
- **Limitation:** changing `SPEECH_MODEL` needs a rebuild, since the image holds one model. `docker compose restart` is not enough.
- **Limitation:** `Transcribe` takes a whole utterance, so a model that can write while someone speaks starts over on each call.
- **Trap:** the `npmmirror.com` registry lacks one optional package of `transcribe-cpp`, which leaves a broken `package-lock.json` and makes `npm ci` fail with "Invalid Version". Install with `--registry https://registry.npmjs.org`.

## Decisions

- 2026-12-04: Parakeet stays the default, because Voxtral is seven times slower to respond and recognizes fewer commands. Rejected: Voxtral Mini 4B Realtime on the CPU.
- 2026-12-04: one image holds one model, because Voxtral alone is 2.8 GB. Rejected: every model in one image, switched at start.
- 2026-12-04: the benchmark has seven clips, because 260 was too many, and some sounded wrong or could not be understood. Rejected: the full set, which measured accuracy better.
- 2026-12-04: the clips are stored in the repo, so later models are measured on exactly the same sound. Rejected: generating them again, which gives different audio each time.

## Related

- [PLAN.md](../PLAN.md): the models measured, the wake word and privacy
