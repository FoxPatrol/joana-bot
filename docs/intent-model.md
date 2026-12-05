---
title: Intent model
summary: How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes
covers:
  - src/intent.ts
  - src/intentModel/*
  - src/settings.ts
  - compose.yaml
  - intent/*
---

# Intent model

> How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes

## Purpose

The command patterns only know fixed phrases. This part handles the rest, such as "Joana, this song is bad, put something else". A small model picks one label from a fixed list, and each label leads to a command or to nothing. It writes no text, so it is fast and cannot make up a command.

## How it works

0. All of this is on unless `.env` has `INTENT=false` (`USE_INTENT` in `src/settings.ts`). With it off, `readIntent` returns nothing and the model never loads. The same flag decides whether the model's files are fetched: the `Dockerfile` copies `models/intent/` from the stage `intent-${INTENT}`, where `intent-true` downloads the four files from the `models-v1` GitHub release with pinned checksums and `intent-false` is empty, and the Windows setup skips the items marked `intent` (see [Windows](windows.md)).
1. `handleSpoken` tries the patterns first. A match never reaches the model.
2. The model is asked only if the phrase starts with "Joana", with at most one word such as "hey" before it. "I told Joana that..." talks about her, so it is ignored.
3. `readIntent` passes the text and the labels to `intentModel.classify` (`src/intentModel/client.ts`). It leaves out "resume" while music plays, and "pause" while it is paused. An answer later than `INTENT_TIMEOUT_MS` counts as a failure.
4. The model is a copy of [GLiNER2.5-multi-Decide](https://huggingface.co/fastino/GLiNER2.5-multi-Decide) trained on our own phrases, exported to ONNX (below) and run with `onnxruntime-node` in a worker thread, on 2 CPU threads. `index.ts` starts the worker at boot, which loads `models/intent/` in about 5 to 12 s. For each phrase the worker builds the inputs exactly as `gliner2` does (`inputs.ts::buildInputs`: a full stop added when the text has no end punctuation, `gliner2`'s word regex, lowercased words, each prompt piece tokenized alone), runs the graph, and decodes the best label with its softmax confidence. In the same pass it picks out the words that name a song or artist, if any (`inputs.ts::decodeAnswer`). An answer takes about 0.1 s.
5. A label below `INTENT_MIN_CONFIDENCE`, or one without a command, does nothing. So does any failure: the bot stays silent, and patterns and typed commands keep working.
6. The label "play a specific song or artist" searches the song the model picked out, so "Joana, podes adicionar a música young blood?" searches "young blood". The model only picks words that were said; it cannot invent a title. It drops spans under GLiNER2's default threshold of 0.5. When it finds none, `INTENT_QUERY_PATTERN` is the fallback: after "Joana" and openers such as "could you", the first word counts as the verb and the rest as the song. With nothing found either way, it does nothing. This label needs `INTENT_PLAY_MIN_CONFIDENCE` (0.7), not the usual floor, because a wrong play posts and searches what someone said. On `phrases.json`, talk labelled play scored at most 0.63, and most real requests 0.7 or more.

Disliking a song or asking for another one gives the command "other". It skips the song. If nothing was queued and the song came from YouTube, the bot then plays a random one of the next ten songs in YouTube's mix for it, unless someone picks a song first. The patterns also give "other" for phrases such as "put something else" and "mete outra".

### Change what it recognizes

The labels in `INTENT_COMMANDS` in `src/consts.ts` are the exact ones the model was trained on. Changing which command a label gives is safe. Renaming or adding a label needs a new training, because the model learned these strings.

### Export to ONNX

`npm run intent:export` builds the intent image and runs `intent/export.py` offline. It exports the trained model in `intent/model/` to one ONNX graph (encoder, classification head and song-span head) in `models/intent/`, with the tokenizer files and the model's temperatures in `settings.json`. It then runs both the original and the ONNX graph on `phrases.json`, and fails if any label or song differs, or a confidence differs by more than 0.001. On a failure it prints the eval phrases that differ, and keeps the last good graph: the new one is written as `intent.onnx.tmp` and renamed only when it passes. The span head's sort operations do not convert to ONNX, so `intent/onnx_patches.py` swaps them for `topk` versions first. Checked the same way on the Node side: on all 383 phrases, `buildInputs` gave the same inputs as `gliner2`, and the worker the same labels and songs.

`npm run compare` scores the word list, the model and both on 383 phrases in `phrases.json`. The sets `unseen` (written after the labels were chosen, never trained on) and `spoken` (real speech-to-text output from the bench clips) are the fair ones. The others were looked at while tuning.

## Key files

| Path / symbol | Role |
|---|---|
| `src/intent.ts::readIntent` | Decides whether to ask, asks, and turns the label into a command |
| `src/consts.ts::INTENT_COMMANDS` | The labels and their commands |
| `src/consts.ts::INTENT_QUERY_PATTERN` | Takes the song name for the play label |
| `src/consts.ts::ADDRESSED_PATTERN` | Whether a phrase is said to Joana |
| `src/commands.ts::handleSpoken` | Patterns first, then the model, then the command |
| `src/youtube.ts::related` | Picks a song from YouTube's mix |
| `src/intentModel/client.ts::intentModel` | Starts the worker, sends phrases, matches answers, rejects calls when the worker dies. A failed load stays failed until restart, so a missing model is not loaded again for every phrase; a crash after loading starts a new worker on the next call |
| `src/intentModel/intentWorker.ts` | Loads the model and tokenizer, answers one phrase at a time |
| `src/intentModel/inputs.ts` | Builds `gliner2`'s inputs and decodes the graph's outputs |
| `intent/Dockerfile` | Pins the Python libraries for `export.py`; only `npm run intent:export` builds it |
| `intent/model/` | The trained model, local only, read by `npm run intent:export` |
| `intent/export.py` | Exports the trained model to ONNX and checks it against the original |
| `intent/onnx_patches.py` | ONNX-safe replacements for the span head's sorts, from the Pastel GLiNER2.5 export (Apache-2.0) |
| `intent/eval/compare.ts` | Compares the word list, the model and both, on `phrases.json` |

## Invariants and contracts

- What people say never leaves the machine. The model runs in the bot's own process. `onnxruntime-node` sends telemetry to Microsoft unless `ORT_DISABLE_TELEMETRY=1` is set before it loads (2 connections in 15 s without, none with, tested 2026-12-05), so `client.ts` sets it before it starts the worker. The worker gets only that variable as its env, so its code never sees the Discord token. Unlike the old container, the worker shares the bot's network, so nothing but the code stops text from leaving: `src/intentModel/` must make no network calls.
- The model must run in the worker. `onnxruntime-node`'s `run` blocks the thread it runs on (a 20 ms timer fired up to 212 ms late on the main thread, at most 4 ms with the worker), and the music's frames need the main thread.
- The worker runs through Node's own type stripping, because tsx does not reach worker threads. So `src/intentModel/` uses only erasable TypeScript (no enums, `import type` for types) and imports no other `src` file, and Node must be 22.18 or newer.
- The Windows bundle keeps the worker as its own file, `intentWorker.mjs`, next to `bot.mjs`: `client.ts` picks `.ts` or `.mjs` from its own file name.
- The model never logs live text. Only `export.py` prints phrases, and only eval phrases from `phrases.json`. The bot logs only the label and its confidence, next to the transcript it already logs.
- The bot must work without the model: a failed load is logged once, and the word list keeps working.
- The export runs with no network, the trained model mounted read-only, and as the calling user, so `models/intent/` is not owned by root.
- `intent/model/` is never committed or uploaded. Only its ONNX export is public, on the `models-v1` release. A new export needs new release files and new checksums in the `Dockerfile` and `windows/consts.ts::DOWNLOADS`.

## Gotchas

- **Limitation:** word list plus model is right about 4 times in 5. Measured on 2026-12-05 with `npm run compare`, through the ONNX worker in the bot's image:

  | Phrases | Right | Ordinary talk taken as a command |
  |---|---|---|
  | `unseen`, 112 | 78 | 8 of 36 |
  | `spoken`, 82 | 74 | none in the set |
  | All 383 | 306 | 9 of 85 |

  The untrained model with the old labels scored 75, 73 and 307, with 15 and 19 false hits. Training mostly cut false hits. Both the training phrases and `unseen` were written by the same person, so real calls may score lower.
- **Limitation:** the trained model is shy: alone it stays silent on short commands such as "Joana, para a música" and "cala-te", because exact test phrases were kept out of its training. The word list catches those.
- **Limitation:** "Joana, stop the music for a second, my mom is calling" still stops instead of pausing, which also clears the queue.
- **Limitation:** the model's span edges can be off: it gave "Vila Morena" for "Grândola Vila Morena" and kept "some" in "some Daft Punk". It gives the same span for song and artist, so one entity type covers both. Speech-to-text typos stay in the search.
- **Limitation:** the fallback rule guesses from word order, so a verb of several words, as in "add to the queue young blood", stays in its search. A phrase wrongly labelled as play searches its own words.
- **By design:** a play request works with nothing loaded (it starts the song) and during one (it queues). Other commands need the song that was loaded when the phrase was heard, so with nothing playing, or after the song changed during the model's answer, they do nothing. With nothing playing, more talk now reaches the model, so a wrong play at 0.7 or more is a bit more likely.
- **Not built yet:** the training scripts and phrases are not in the repo; they stay on the owner's machine. Without them the model cannot be trained again. The exported model is on the `models-v1` release.
- **Resources:** the bot uses about 2 GB more memory with the model loaded.
- **Limitation:** a song from the `music/` folder has no YouTube link, so "other" only skips it.

## Decisions

- 2026-12-05: on by default, now that it runs in the bot and its files come from a release; `INTENT=false` turns it off and leaves its files out. Replaces: off by default, when it needed its own 4 GB container and a model only on the owner's machine.

- 2026-12-05: a model that picks from a list, because it is fast and cannot invent commands. Rejected: a chat model such as Qwen3.5, which writes its answer word by word, and Jev, which runs in the cloud.
- 2026-12-05: one model decides both whether the bot is meant and what is wanted, because two in a row add up their errors. Labels for ordinary talk do the first part.
- 2026-12-05: the word list stays first, because the model alone got 30 of 65 direct commands right and is less sure on short commands. Rejected: using only the model.
- 2026-12-05: GLiNER2.5-multi-Decide stays, after trying two others on the same CPU. Rejected: Mica v0.5 4B, which got 4 of 5 phrases right against 3, but takes about 8 s per phrase when the bot waits 3 s, and GLiNER2.5-Decide-1B, which is 4 times slower and worse in Portuguese. Numbers and scripts are in [MODELS.md](../intent/eval/MODELS.md).
- 2026-12-05: train the model on about 2,800 hand-written phrases (the upper 6 of 12 layers, 3 passes, 30 minutes on the CPU), and keep the word list first. With the list, it gets 302 of 383 right against 307, and takes 8 ordinary phrases as commands against 19. Rejected: the model alone (271 of 383), and plain-English labels without training, which gained 9 right but did 7 more wrong commands. Text cleanup, label descriptions and worked examples in the prompt all scored worse.
- 2026-12-05: the ONNX export goes on the project's public `models-v1` GitHub release, beside a copy of the Parakeet archive, so both stay downloadable if their source moves. The trained PyTorch model stays on the owner's machine. Rejected: Hugging Face, another account to depend on.
- 2026-12-05: the play label searches a song span the same model picks out in the same call, with the words-after-the-verb rule as fallback, because "Joana, add young blood" was understood and then dropped. The trained model still found songs on 10 test phrases (only labels were trained), and the call stays about 0.2 s. Rejected: the rule alone, which kept "a música" and "to the queue" in searches.
- 2026-12-05: run the ONNX export in a worker thread of the bot, on Docker and Windows alike. Replaces: its own Python container, which Windows could not run and which took 4 GB of disk. Python stays only for the export.
- 2026-12-05: export to ONNX in fp32, which matched the original on all 383 phrases. Rejected: int8, which changed 70 labels.

## Related

- [Speech models](speech-models.md): where the text comes from
- [PLAN.md](../PLAN.md): the command patterns and privacy
