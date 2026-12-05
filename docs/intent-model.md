---
title: Intent model
summary: How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes
covers:
  - src/intent.ts
  - src/settings.ts
  - compose.yaml
  - intent/*
---

# Intent model

> How the bot understands phrases that match no command pattern, how well it does, and how to change what it recognizes

## Purpose

The command patterns only know fixed phrases. This part handles the rest, such as "Joana, this song is bad, put something else". A small model picks one label from a fixed list, and each label leads to a command or to nothing. It writes no text, so it is fast and cannot make up a command.

## How it works

0. All of this runs only with `INTENT=true` in `.env` (`USE_INTENT` in `src/settings.ts`). Otherwise `readIntent` returns nothing, and Compose neither builds nor starts the container: its profile is `intent-${INTENT}`, and the npm scripts turn on only `intent-true`.
1. `handleSpoken` tries the patterns first. A match never reaches the model.
2. The model is asked only if the phrase starts with "Joana", with at most one word such as "hey" before it. "I told Joana that..." talks about her, so it is ignored.
3. `readIntent` sends the text and the labels to the `intent` container. It leaves out "resume" while music plays, and "pause" while it is paused.
4. The container runs a copy of [GLiNER2.5-multi-Decide](https://huggingface.co/fastino/GLiNER2.5-multi-Decide) trained on our own phrases, on the CPU, and returns the best label with its confidence. In the same call it also picks out the words that name a song or artist, if any. The trained model sits in `intent/model/` on this machine only: git and the build ignore it, and Compose mounts it read-only over the model in the image.
5. A label below `INTENT_MIN_CONFIDENCE`, or one without a command, does nothing. So does any failure: the bot stays silent, and patterns and typed commands keep working.
6. The label "play a specific song or artist" searches the song the model picked out, so "Joana, podes adicionar a música young blood?" searches "young blood". The model only picks words that were said; it cannot invent a title. It drops spans under GLiNER2's default threshold of 0.5. When it finds none, `INTENT_QUERY_PATTERN` is the fallback: after "Joana" and openers such as "could you", the first word counts as the verb and the rest as the song. With nothing found either way, it does nothing. This label needs `INTENT_PLAY_MIN_CONFIDENCE` (0.7), not the usual floor, because a wrong play posts and searches what someone said. On `phrases.json`, talk labelled play scored at most 0.63, and most real requests 0.7 or more.

Disliking a song or asking for another one gives the command "other". It skips the song. If nothing was queued and the song came from YouTube, the bot then plays a random one of the next ten songs in YouTube's mix for it, unless someone picks a song first. The patterns also give "other" for phrases such as "put something else" and "mete outra".

### Change what it recognizes

The labels in `INTENT_COMMANDS` in `src/consts.ts` are the exact ones the model was trained on. Changing which command a label gives is safe. Renaming or adding a label needs a new training, because the model learned these strings.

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
| `intent/server.py` | The HTTP service around the model |
| `intent/Dockerfile` | Pins the libraries and the base model, which the trained one replaces |
| `intent/model/` | The trained model, local only, mounted in `compose.yaml` |
| `intent/eval/compare.ts` | Compares the word list, the model and both, on `phrases.json` |

## Invariants and contracts

- What people say never leaves the machine. The container is only on an internal Docker network, which has no internet and which only the bot shares. `HF_HUB_OFFLINE` stops its libraries from trying to call Hugging Face.
- The container never logs the text. The bot logs only the label and its confidence, next to the transcript it already logs.
- The container must not get `.env`, which holds the Discord token.
- The bot must work without the container, so it has no `depends_on`.
- `intent/model/` is never committed or uploaded. The container runs as `nobody`, so its files must be readable by all (`chmod -R a+rX intent/model`).

## Gotchas

- **Limitation:** word list plus model is right about 4 times in 5. Measured on 2026-12-05 with `npm run compare`, through the real code:

  | Phrases | Right | Ordinary talk taken as a command |
  |---|---|---|
  | `unseen`, 112 | 75 | 7 of 36 |
  | `spoken`, 82 | 74 | none in the set |
  | All 383 | 302 | 8 of 85 |

  The untrained model with the old labels scored 75, 73 and 307, with 15 and 19 false hits. Training mostly cut false hits. Both the training phrases and `unseen` were written by the same person, so real calls may score lower.
- **Limitation:** the trained model is shy: alone it stays silent on short commands such as "Joana, para a música" and "cala-te", because exact test phrases were kept out of its training. The word list catches those.
- **Limitation:** "Joana, stop the music for a second, my mom is calling" still stops instead of pausing, which also clears the queue.
- **Limitation:** the model's span edges can be off: it gave "Vila Morena" for "Grândola Vila Morena" and kept "some" in "some Daft Punk". It gives the same span for song and artist, so one entity type covers both. Speech-to-text typos stay in the search.
- **Limitation:** the fallback rule guesses from word order, so a verb of several words, as in "add to the queue young blood", stays in its search. A phrase wrongly labelled as play searches its own words.
- **By design:** a play request works with nothing loaded (it starts the song) and during one (it queues). Other commands need the song that was loaded when the phrase was heard, so with nothing playing, or after the song changed during the model's answer, they do nothing. With nothing playing, more talk now reaches the model, so a wrong play at 0.7 or more is a bit more likely.
- **Not built yet:** the training scripts and phrases are not in the repo; they stay on the owner's machine. Without them the model cannot be made again, and a fresh clone has no `intent/model/`, so the container crashes on start and the bot runs on the word list alone.
- **Limitation:** a song from the `music/` folder has no YouTube link, so "other" only skips it.
- **Resources:** the image takes about 4 GB of disk. The container uses 1.6 GB of memory when idle and peaked at 2.8 GB while loading, so `mem_limit` is 3 GB. An answer takes about 0.2 s, at most 0.34 s in the test.

## Decisions

- 2026-12-05: off by default behind `INTENT`, because it costs about 4 GB and needs a model not in the repo. One flag drives both the bot and Compose through the profile name `intent-${INTENT}`.

- 2026-12-05: a model that picks from a list, because it is fast and cannot invent commands. Rejected: a chat model such as Qwen3.5, which writes its answer word by word, and Jev, which runs in the cloud.
- 2026-12-05: one model decides both whether the bot is meant and what is wanted, because two in a row add up their errors. Labels for ordinary talk do the first part.
- 2026-12-05: the word list stays first, because the model alone got 30 of 65 direct commands right and is less sure on short commands. Rejected: using only the model.
- 2026-12-05: GLiNER2.5-multi-Decide stays, after trying two others on the same CPU. Rejected: Mica v0.5 4B, which got 4 of 5 phrases right against 3, but takes about 8 s per phrase when the bot waits 3 s, and GLiNER2.5-Decide-1B, which is 4 times slower and worse in Portuguese. Numbers and scripts are in [MODELS.md](../intent/eval/MODELS.md).
- 2026-12-05: train the model on about 2,800 hand-written phrases (the upper 6 of 12 layers, 3 passes, 30 minutes on the CPU), and keep the word list first. With the list, it gets 302 of 383 right against 307, and takes 8 ordinary phrases as commands against 19. Rejected: the model alone (271 of 383), and plain-English labels without training, which gained 9 right but did 7 more wrong commands. Text cleanup, label descriptions and worked examples in the prompt all scored worse.
- 2026-12-05: keep the trained model on this machine only, mounted into the container. Rejected for now: uploading it to Hugging Face or a GitHub release.
- 2026-12-05: the play label searches a song span the same model picks out in the same call, with the words-after-the-verb rule as fallback, because "Joana, add young blood" was understood and then dropped. The trained model still found songs on 10 test phrases (only labels were trained), and the call stays about 0.2 s. Rejected: the rule alone, which kept "a música" and "to the queue" in searches.
- 2026-12-05: its own container, because it needs Python and PyTorch, and a crash must not stop the music.

## Related

- [Speech models](speech-models.md): where the text comes from
- [PLAN.md](../PLAN.md): the command patterns and privacy
