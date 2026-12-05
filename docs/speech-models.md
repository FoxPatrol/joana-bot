---
title: Speech models
summary: How the bot picks its speech-to-text model, how to swap or add one, and the rules a new model must pass
covers:
  - src/models/*
  - src/transcribe.ts
  - src/sherpa-onnx-node.d.ts
  - bench/*.ts
  - bench/voice/record.sh
  - Dockerfile
---

# Speech models

> How the bot picks its speech-to-text model, how to swap or add one, and the rules a new model must pass

## Purpose

One speech-to-text model on our own machine writes the log, and its text decides whether the bot heard its name and which command was said. This doc covers choosing that model. What was measured, and why Parakeet is in use, is in [PLAN.md](../PLAN.md#speech-to-text-options).

## How it works

`SPEECH_MODEL` in `.env` names the model. It works in two steps:

1. **Build.** Compose passes it to the `Dockerfile`, which takes the files from the stage `model-<name>` and puts them in `models/speech`. Parakeet's archive comes from a copy on the project's `models-v1` GitHub release, checksum pinned, so the build does not depend on the sherpa-onnx release staying up. The image holds only that model, and keeps its name in `IMAGE_SPEECH_MODEL`, which is what the bot reads. Without the setting, the `Dockerfile` default is used. Outside Docker (the Windows app), `IMAGE_SPEECH_MODEL` is unset and `src/settings.ts` falls back to `parakeet`.
2. **Start.** `loadTranscriber` imports the matching file from `src/models/` and loads the model once, before the bot logs in.

Everything after that sees one function, `Transcribe`: 16 kHz mono samples of one utterance in, text out. `LiveTranscript` asks for it after each half second of speech and once more at the end. All speakers share one queue, which runs one transcription at a time: final texts (the end of an utterance) go first, oldest first. When a transcription's turn comes and its audio was heard more than `MAX_TRANSCRIPT_DELAY_MS` (5 s) ago, it is dropped unread, and the log counts it without its text. A half-second update, which only feeds the log, runs when no final text waits, and only the newest one for each utterance is kept. `LiveTranscript` then fixes words any model mishears the same way, such as "Chmov" for the Portuguese "remove" (`MISHEARD_REMOVE_PATTERN`), so the log and the parser both see the right word. Each text also carries the time its last audio arrived, so the log can show how long after the speech it was written, and when a spoken command was done.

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
| Real voice | 20 commands, English, Portuguese and mixed | One person, in `bench/voice`. Counted only in "Right command, real voice" and in the totals for speed and CPU |

- **Response** plays a command in real time through `LiveTranscript`, and counts from the last sound to the final text. It includes the silence that ends an utterance (`UTTERANCE_END_MS`, 0.7 s; results before 2026-12-05 used 0.5 s).
- **Word errors** are the share of words added, dropped or changed. Case, accents and punctuation do not count.
- **Right song name** needs every word of the name to be exact. A near miss may still find the song on YouTube.

### Record your own voice

`bench/voice/record.sh` records you saying each line of `bench/voice/lines.txt`, from the default microphone through PulseAudio (WSL provides it). It saves `01.wav`, `02.wav` and so on beside the script, numbered by line, so add new lines at the end. The recordings are committed as test files. The benchmark reads every line, so record a new line before running it.

## Key files

| Path / symbol | Role |
|---|---|
| `src/transcribe.ts::loadTranscriber` | Loads the model named by `SPEECH_MODEL`, once |
| `src/transcribe.ts::MODELS` | The list of models |
| `src/transcribe.ts::LiveTranscript` | Decides when an utterance is transcribed |
| `src/models/<name>.ts::load` | One model: its library, options and the words it is told to expect |
| `Dockerfile` | One `model-<name>` stage for each model, and the default |
| `bench/run.ts` | The benchmark |
| `bench/clips/clips.json` | What is said in each clip |
| `bench/voice/record.sh` | Records your own voice for tests |

## Invariants and contracts

- `LiveTranscript` never calls `Transcribe` twice at once, for any number of speakers. A model's own threads are the only parallel work, which keeps the CPU it uses bounded.
- Commands and the wake word come only from final texts. A final text waits at most `MAX_TRANSCRIPT_DELAY_MS` after its audio. Past that it is dropped, so a command said while the queue is that far behind is lost on purpose.
- The hints, which are the words a model is told to expect, belong to the model's own file. The rest of the bot only looks for "joana" in the text.
- `bench/clips` holds only computer-generated voices. Never add recordings of people from a call. See "Privacy" in `PLAN.md`.
- `bench/voice` holds only recordings that the person speaking made on purpose and agreed to have in the repo.

## Gotchas

- **Limitation:** the seven computer-generated clips catch a model that is slow or clearly worse, but not small differences in accuracy. With so few commands, "95% under" is simply the slowest one, and the song name is checked on one clip for each language. The real voice is one person, and the silence setting and command patterns were chosen on those same clips, so 20 of 20 does not promise the same for others. Ordinary sentences are not tested. Trying real voices in a call matters more.
- **Trap:** the results saved on 2026-12-04 used 260 clips. Do not compare them with a run on the seven clips, although the benchmark prints them side by side. Measure each model again first.
- **Limitation:** Parakeet often writes only "Joana.", or nothing, when a Portuguese command has an English title. It depends on the silence around the speech, so `src/models/parakeet.ts` adds 0.3 s before and after. Noise can still bring it back.
- **Limitation:** Parakeet writes "põe" and "mete" before an English title as "point" and "met". `PLAY_PATTERN` accepts both, so "Joana met a friend" searches for a song called "a friend".
- **Limitation:** Parakeet writes "cala-te" as "cala de" or "call it". The stop pattern accepts both, so telling a person "Joana, call it" stops the music and clears the queue.
- **Limitation:** Voxtral is available but not usable as it is. It takes about 5 s for each command on our CPU, and never wakes the bot in English, because it writes "Joanna" or "Jonah". See the [report](../bench/results/2026-12-04-parakeet-voxtral.md).
- **Limitation:** Voxtral returns no text for very quiet audio. Making it louder first fixed this in three clips of three.
- **Limitation:** changing `SPEECH_MODEL` needs a rebuild, since the image holds one model. `docker compose restart` is not enough.
- **Limitation:** with several people talking, a command waits behind the final texts queued before it, about 0.2 to 0.3 s each, and the log updates less often.
- **Trap:** ONNX threads beyond the first spin while they wait. Raising `PARAKEET_THREADS` multiplies CPU far more than speed, so measure CPU, not only time.
- **Limitation:** `Transcribe` takes a whole utterance, so a model that can write while someone speaks starts over on each call.
- **Trap:** the `npmmirror.com` registry lacks one optional package of `transcribe-cpp`, which leaves a broken `package-lock.json` and makes `npm ci` fail with "Invalid Version". Install with `--registry https://registry.npmjs.org`.

## Decisions

- 2026-12-04: Parakeet stays the default, because Voxtral is seven times slower to respond and recognizes fewer commands. Rejected: Voxtral Mini 4B Realtime on the CPU.
- 2026-12-04: one image holds one model, because Voxtral alone is 2.8 GB. Rejected: every model in one image, switched at start.
- 2026-12-04: the benchmark has seven clips, because 260 was too many, and some sounded wrong or could not be understood. Rejected: the full set, which measured accuracy better.
- 2026-12-04: the clips are stored in the repo, so later models are measured on exactly the same sound. Rejected: generating them again, which gives different audio each time.
- 2026-12-04: Parakeet gets 0.3 s of silence before and after each utterance. With the hint below and the new spellings in `PLAY_PATTERN`, right commands on the 20 clips in `bench/voice` went from 14 to 20, and the response got 0.08 s slower. Between 0.2 and 0.5 s made little difference on changed copies of the clips (cut shorter, louder, quieter, noisy). On the originals, 0.3 s got all 20 right, and 0.25 s and 0.4 s did not. Rejected: fine-tuning, because 20 clips of one voice are too few and training needs an NVIDIA card.
- 2026-12-04: Parakeet is told to expect "toca" as well as "Joana". Before the silence was added, this took right commands in `bench/voice` from 14 to 16. This was measured with a one-time script that is not in the repo. Rejected: also hinting "põe" and "mete", making the sound louder, and a penalty for writing nothing (`blankPenalty`), because none was clearly better.
- 2026-12-05: Parakeet runs on one thread. Two threads used 440% CPU for one speaker against 94%, for about a third more speed, and the load made the music stutter. Rejected: two threads, as measured on 2026-12-04 for speed alone.
- 2026-12-05: one transcription at a time for all speakers, with final texts first. This caps speech at about one core. Rejected: each speaker transcribing in parallel, which used one model run per speaker.
- 2026-12-05: audio heard more than 5 s ago is dropped unread, oldest first. With many speakers the delay from speech to command reached 5 s and more, and a command that late is no longer useful. Rejected: keeping every final text, which let the backlog grow without end.

## Related

- [PLAN.md](../PLAN.md): the models measured, the wake word and privacy
