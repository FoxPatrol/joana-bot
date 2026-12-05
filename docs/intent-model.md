---
title: Intent model
summary: How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes
covers:
  - src/intent.ts
  - intent/*
---

# Intent model

> How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes

## Purpose

The command patterns only know fixed phrases. This part handles the rest, such as "Joana, this song is bad, put something else". A small model picks one label from a fixed list, and each label leads to a command or to nothing. It writes no text, so it is fast and cannot make up a command.

## How it works

1. `handleSpoken` tries the patterns first. A match never reaches the model.
2. The model is asked only while a song is playing or paused, and only if the phrase starts with "Joana", with at most one word such as "hey" before it. "I told Joana that..." talks about her, so it is ignored.
3. `readIntent` sends the text and the labels to the `intent` container. It leaves out "resume" while music plays, and "pause" while it is paused.
4. The container runs [GLiNER2.5-multi-Decide](https://huggingface.co/fastino/GLiNER2.5-multi-Decide) on the CPU and returns the best label with its confidence.
5. A label below `INTENT_MIN_CONFIDENCE`, or one without a command, does nothing. So does any failure: the bot stays silent, and patterns and typed commands keep working.

Disliking a song or asking for another one gives the command "other". It skips the song. If nothing was queued and the song came from YouTube, the bot then plays a random one of the next ten songs in YouTube's mix for it, unless someone picks a song first. The patterns also give "other" for phrases such as "put something else" and "mete outra".

### Change what it recognizes

Edit `INTENT_COMMANDS` in `src/consts.ts`. The container takes any labels, so it needs no rebuild. Then run `npm run compare`, which tries 189 phrases in both languages, and add new ones that nobody tuned for, because small changes in wording matter a lot: the first labels tried got 15 of 28 right, and the ones in use 25 of 28.

## Key files

| Path / symbol | Role |
|---|---|
| `src/intent.ts::readIntent` | Decides whether to ask, asks, and turns the label into a command |
| `src/consts.ts::INTENT_COMMANDS` | The labels and their commands |
| `src/consts.ts::ADDRESSED_PATTERN` | Whether a phrase is said to Joana |
| `src/commands.ts::handleSpoken` | Patterns first, then the model, then the command |
| `src/youtube.ts::related` | Picks a song from YouTube's mix |
| `intent/server.py` | The HTTP service around the model |
| `intent/Dockerfile` | Pins the model and its libraries |
| `intent/eval/compare.ts` | Compares the word list, the model and both, on `phrases.json` |

## Invariants and contracts

- What people say never leaves the machine. The container is only on an internal Docker network, which has no internet and which only the bot shares. `HF_HUB_OFFLINE` stops its libraries from trying to call Hugging Face.
- The container never logs the text. The bot logs only the label and its confidence, next to the transcript it already logs.
- The container must not get `.env`, which holds the Discord token.
- The bot must work without the container, so it has no `depends_on`.

## Gotchas

- **Limitation:** it is right about 4 times in 5. Measured on 2026-12-05 on the i5-12400F, with two threads, through the real code. The phrases were typed, not spoken, so transcription errors come on top.

  | Phrases | Right | Ordinary talk taken as a command |
  |---|---|---|
  | 64 phrases, 28 of them used to choose the labels | 52 | 0 of 30 |
  | 40 phrases written after the labels were chosen | 31 | 4 of 19 |

  The limit of 0.25 was chosen after seeing all of these, so expect slightly worse. `npm run compare` repeats the test with the current word list.
- **Limitation:** "Joana, this game is so bad" skips the song, because the model mostly hears "bad".
- **Limitation:** "Joana, stop the music for a second" stops instead of pausing, which also clears the queue. Five of the 104 phrases led to a wrong command.
- **Limitation:** it cannot find song names. It found none in five phrases such as "Joana, how about Bohemian Rhapsody?", so playing a named song needs a pattern.
- **Limitation:** a song from the `music/` folder has no YouTube link, so "other" only skips it.
- **Resources:** the image takes about 4 GB of disk. The container uses 1.6 GB of memory when idle and peaked at 2.8 GB while loading, so `mem_limit` is 3 GB. An answer takes about 0.2 s, at most 0.34 s in the test.

## Decisions

- 2026-12-05: a model that picks from a list, because it is fast and cannot invent commands. Rejected: a chat model such as Qwen3.5, which writes its answer word by word, and Jev, which runs in the cloud.
- 2026-12-05: one model decides both whether the bot is meant and what is wanted, because two in a row add up their errors. Labels for ordinary talk do the first part.
- 2026-12-05: the word list stays first, because the model alone got 30 of 65 direct commands right and cannot find song names. Rejected: using only the model.
- 2026-12-05: GLiNER2.5-multi-Decide stays, after trying two others on the same CPU. Rejected: Mica v0.5 4B, which got 4 of 5 phrases right against 3, but takes about 8 s per phrase when the bot waits 3 s, and GLiNER2.5-Decide-1B, which is 4 times slower and worse in Portuguese. Numbers and scripts are in [MODELS.md](../intent/eval/MODELS.md).
- 2026-12-05: its own container, because it needs Python and PyTorch, and a crash must not stop the music.

## Related

- [Speech models](speech-models.md): where the text comes from
- [PLAN.md](../PLAN.md): the command patterns and privacy
