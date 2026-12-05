# Joana: voice-controlled Discord music bot

Someone in a voice channel says "Joana, play Clair de Lune", and the bot finds the track and plays it there.

Prices and policies were checked on 2026-12-04.

## Decisions

| Decision                | Choice                                                                                                               | Status                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Where music comes from  | The `music/` folder, then YouTube through `yt-dlp`, saving each song so it is fetched once                           | Decided. Private bot for friends only                      |
| Spoken language         | English and Portuguese. The model works out which one by itself                                                      | Decided                                                    |
| How speech becomes text | On our machine. One model, Parakeet TDT 0.6B v3, writes the log, and its text decides whether the wake word was said | Decided and in place. Commands are read from the same text |
| How the bot runs        | Docker Compose, in development and when deployed                                                                     | Decided                                                    |

**Using `yt-dlp` breaks YouTube's policies.** Jamendo was tried first and lacks popular songs, so the risk was accepted for a private bot. Do not offer this bot publicly. See [Music options](#music-options).

## How it works

```mermaid
flowchart LR
  U[Speaker who has<br/>not opted out] -->|encrypted Opus| R[Voice receiver]
  R -->|16 kHz mono PCM| S[Speech-to-text<br/>runs locally]
  S -->|text| L[Container log]
  S -->|final text| W{Has Joana?}
  W -->|yes| P[Command parser]
  C[Typed commands] --> Q[Player and queue]
  P --> Q
  P -->|no pattern matches| I[Intent model<br/>runs locally]
  I --> Q
  Q -->|search| M[Music folder<br/>and saved songs]
  M -->|not found| Y[YouTube<br/>through yt-dlp]
  Y -->|save| M
  M -->|file| F[ffmpeg]
  F -->|Opus| V[Voice channel]
```

1. **Receive.** Discord sends each speaker's audio separately, so the bot knows who spoke. An utterance ends after about 0.7 seconds of silence and is capped at 10 seconds.
2. **Transcribe.** A local speech-to-text model writes everything said to the log. Audio never leaves the machine.
3. **Wake word.** The bot heard its name when the final text of an utterance contains "Joana", so the log always shows why it reacted. "Joana, play X" works in one breath.
4. **Parse.** Simple patterns match six commands right after the name, in English and Portuguese. Words such as "can you", "podes" and "please" may come between. When no pattern matches, a small local model works out what is wanted, see [docs/intent-model.md](docs/intent-model.md).

   | Command | English                                | Portuguese                                               |
   | ------- | -------------------------------------- | -------------------------------------------------------- |
   | Play    | play, put on, start, I want to hear    | toca, põe, mete, começa, bota, coloca, quero ouvir       |
   | Pause   | pause, put on pause                    | pausa, faz pausa, mete em pausa                          |
   | Resume  | resume, continue, play the music       | continua, retoma, volta a tocar, toca a música           |
   | Skip    | skip, next, change the song            | salta, próxima, muda de música, passa à frente |
   | Other   | something else, another song           | mete outra, algo diferente                     |
   | Stop    | stop, turn off the music               | para, cala-te, desliga a música                          |

   After a control verb only filler words may follow, such as "this song" or "esta merda". Anything else is ordinary talk.

   English verbs also work with Portuguese endings, such as "playa", "stopa", "resuma" and "skipa".

   English past tense counts too, because the model often writes "Joana paused the music".

5. **Play.** Each server has one in-memory queue. ffmpeg converts the track to the format Discord expects.

Typed commands, such as `!play`, call the same player functions, so the bot still works when speech recognition fails. They are ordinary messages that start with `!`, so the bot needs Discord's privileged Message Content intent. It ignores every other message, and never logs or saves them.

### Stack

| Part           | Choice                                               | Why                                                                                                    |
| -------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Runtime        | Node 22, TypeScript run with `tsx`                   | No build step                                                                                          |
| Discord        | `discord.js`, `@discordjs/voice`                     | The voice library includes DAVE, the end-to-end encryption Discord now requires for calls              |
| Audio          | `ffmpeg`, `@discordjs/opus`                          | Added in phase 1. `ffmpeg` comes from the Docker image                                                 |
| Running it     | Docker Compose                                       | One command brings the bot up or down, in development and when deployed                                |
| Speech-to-text | `sherpa-onnx-node`                                   | Added in phase 2. Free, offline, and can be told to expect a word such as "Joana"                      |
| Music          | `yt-dlp`                                             | Searches YouTube and downloads the audio. Each image build fetches the latest version                  |
| Storage        | A Docker volume with saved songs and an `index.json` | Queues and opt-outs stay in memory. Queues last as long as the voice session, opt-outs until a restart |

### Finding and saving songs

A request is checked in this order, and stops at the first match:

1. **`music/` folder:** a filename that has every word of the request, in any order.
2. **Known request:** the index remembers which video each earlier YouTube search led to. Case, accents, punctuation and spaces are ignored, so "Poker Face" and "pokerface" are the same request.
3. **Similar saved song:** the only saved video whose title and channel have every word, in any order, so "poker lady gaga" works. It needs at least two words. If several songs match, the bot does not guess.
4. **YouTube search:** returns a video ID without downloading. If that video is already saved, the bot plays the saved file. Either way it remembers the request, so a misspelling costs one search, once.

In steps 1 and 3, a name that says "live", "remix" or similar matches only if the request says so too.

A YouTube link goes straight to its video. Live videos and videos over an hour are refused.

Songs are stored as `cache/<video ID>.<extension>`, so one video is never saved twice. The volume survives rebuilds and `npm stop`. Nothing is deleted automatically: at about 4 MB a song, 1,000 songs take about 4 GB.

### Privacy

The bot hears people talking, so these rules are part of the design:

- Listening is **on by default** for everyone in the bot's voice channel. This was chosen for a private bot among friends. `!listen off` opts out immediately, and `!listen on` opts back in.
- The bot never subscribes to the audio of people who opted out, or of other bots.
- When a command brings the bot into a channel, it posts a notice that it listens and how to opt out. People who join later, or whose channel an admin drags the bot into, do not get one.
- An opt-out applies in every server and lasts until the bot restarts.
- Audio stays in memory and is dropped after processing. It is never saved or logged.
- The container's log shows what each person says, with their name. It is checked every half second of speech, and printed again when the words change. The owner asked for this. Docker keeps the last 1 MB, until the container is removed. Phrases said to Joana that match no pattern also go to the intent container on the same machine, which does not log them. Apart from commands, transcripts go nowhere else.
- The result of a recognized command, such as "play Africa", is posted in the text channel without naming the speaker, and the song name is sent to YouTube as a search. If no song is found, the message repeats the requested name. When the bot hears its name but no command, it posts nothing.
- `!listen off` also keeps a person out of the log.
- The song index saves the text of typed `!play` requests, without who asked. The words of spoken requests are not added to it, so one that matches no saved song is searched again each time. The song itself is saved, as with `!play`, without who asked.
- The notice is short on purpose: it says the bot listens to everyone, audio is never saved, and `!listen off` opts out. The owner chose to leave out the log and YouTube details, to keep the chat quiet.

Read the [Discord Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) before inviting the bot to a server you don't run. The page blocked automated access, so its rules on voice data are not confirmed here. Local recording and privacy laws may also apply.

## Speech-to-text options

Speech is turned into text on our machine. Measured on 2026-12-04 on the development machine, an i5-12400F with 15 GB of memory, on the CPU only, using `sherpa-onnx-node`. The test was 60 short commands in computer-generated voices, so real voices will score differently. "Exact" means the whole command was spelled right. Near misses such as "Lady Goga" count as wrong, though a YouTube search may still find the song. Time is the median for one command, with two threads unless noted.

| Model                                   | Parameters | On disk | Process memory | Time                    | Exact        | Notes                                                                         |
| --------------------------------------- | ---------- | ------- | -------------- | ----------------------- | ------------ | ----------------------------------------------------------------------------- |
| **Parakeet TDT 0.6B v3, int8** (in use) | 600M       | 670 MB  | about 0.9 GB   | 0.3 s for 2 s of speech | Not measured | 25 European languages, including Portuguese                                   |
| Voxtral Mini 4B Realtime, 4-bit         | 4B         | 2.83 GB | 3.6 GB         | 4.0 s, eight threads    | Not measured | 13 languages, including Portuguese. Measured on other clips, see below        |
| Parakeet TDT 0.6B v2, int8              | 600M       | 632 MB  | 0.9 GB         | 0.22 s                  | 34 of 60     | English only                                                                  |
| Whisper large-v3 turbo, int8            | 809M       | 989 MB  | 1.7 GB         | 2.4 s                   | 36 of 60     | Too slow for the 3-second goal                                                |
| Whisper small.en, int8                  | 244M       | 359 MB  | 0.9 GB         | 1.2 s                   | 32 of 60     |                                                                               |
| Nemotron streaming 0.6B, int8           | 600M       | 632 MB  | 1.5 GB         | 0.9 s                   | 30 of 60     | Gives text while the person talks, but costs about 1.7 cores for each speaker |
| Moonshine base, quantized               | 61M        | 135 MB  | 0.3 GB         | 0.10 s, one thread      | 27 of 60     |                                                                               |
| Parakeet 110M, int8                     | 110M       | 131 MB  | 0.3 GB         | 0.08 s, one thread      | 24 of 60     | Used first. English only                                                      |
| Qwen3-ASR 0.6B, int8                    | 600M       | 939 MB  | 1.6 GB         | 0.95 s                  | 22 of 60     | Sometimes answers in Chinese                                                  |

The log transcribes a person's utterance again after each half second. With v3 and two threads, that takes 0.16 s for one second of speech, 0.6 s for five and 1.1 s for ten. On long speech the log therefore updates less often than every half second. Since 2026-12-05 Parakeet runs on one thread, because a second one spun and used 440% CPU for one speaker instead of 94%, and all speakers share one queue that runs one transcription at a time, final texts first. See [docs/speech-models.md](docs/speech-models.md).

`SPEECH_MODEL` in `.env` picks the model. [docs/speech-models.md](docs/speech-models.md) has the steps and the rules for a swap. Voxtral was measured against v3 with them and failed: about 5 s to respond instead of 0.7 s, and fewer commands recognized. The [report](bench/results/2026-12-04-parakeet-voxtral.md) has all numbers.

Hosted services such as Deepgram were considered first and ruled out, because the audio would leave our machine.

### Wake word

The speech-to-text model is told to expect "Joana", which it would otherwise write as "Jonah" or "Donna" in English. `PARAKEET_HINT_SCORE` in `src/models/consts.ts` sets how strongly. It is also told to expect "toca", see `docs/speech-models.md`. Only the final text of an utterance counts, because the half-second guesses are often wrong.

Measured on 2026-12-04 with v3 and computer-generated voices: in each language, 60 phrases that contain the name and 60 with similar sounds such as "Giovana", "João", "Johanna" and "show Anna". Portuguese used two Brazilian voices and one European, English used six voices that say "Jo-anna". Real voices in a call will score differently, and ordinary conversation was not tested. The model was told to expect only the name then, not "toca".

| Score          | Found, Portuguese | Found, English | False, Portuguese | False, English |
| -------------- | ----------------- | -------------- | ----------------- | -------------- |
| 2              | 54 of 60          | 6 of 60        | 0 of 60           | 2 of 60        |
| 3              | 55 of 60          | 33 of 60       | 0 of 60           | 5 of 60        |
| **4** (in use) | 57 of 60          | 46 of 60       | 1 of 60           | 8 of 60        |
| 5              | 59 of 60          | 56 of 60       | 6 of 60           | 15 of 60       |

On the same phrases, the 110M model used before found 56 in Portuguese and 57 in English, with 16 and 18 false. Very short commands such as "Joana, pausa" are sometimes taken for another language.

Alternatives considered:

- **A separate [keyword spotter](https://k2-fsa.github.io/sherpa/onnx/kws/index.html):** used first. It found the name in only 79 of 120 English phrases, where the 110M model found 106, and it often disagreed with the log.
- **Picovoice Porcupine:** a [community report](https://community.home-assistant.io/t/fyi-picovoice-confirmed-free-tier-accesskeys-will-stop-working-after-june-30-2026/1012744) says free keys stopped working after June 30, 2026.
- **No wake word:** simpler, but ordinary conversation would trigger commands. Not recommended.

## Music options

| Option                                                                    | Catalog                                  | Allowed?                                                                                                      | Effort                       | Verdict                                                        |
| ------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------- |
| **Local folder**                                                          | Files you own                            | No platform terms, but you need the rights to play the music to others                                        | Low                          | **In use**, checked first                                      |
| **[Jamendo API](https://developer.jamendo.com/v3.0/tracks)**              | Independent artists, few mainstream hits | Free for non-commercial use, with credit and a link for each track. Up to 35,000 requests a month             | Low                          | Tried and removed: it plays unknown covers when asked for hits |
| Internet radio                                                            | Whatever the station plays               | Depends on the station                                                                                        | Low                          | Good extra, but no song requests                               |
| [SoundCloud API](https://developers.soundcloud.com/docs/api/terms-of-use) | Large, mixed                             | Unclear. Public streaming is allowed, but "webcasting radio" apps and multi-artist on-demand services are not | Medium                       | Ask SoundCloud first                                           |
| YouTube player in a Discord Activity                                      | YouTube                                  | Possibly, because it keeps YouTube's visible player                                                           | High                         | The route to explore if the bot ever goes public               |
| **YouTube audio through `yt-dlp`**                                        | YouTube                                  | No                                                                                                            | Medium, plus constant upkeep | **In use**, main source, risk accepted for private use         |
| Spotify                                                                   | Spotify                                  | No. Its [policy](https://developer.spotify.com/policy) rules out playing one source to several listeners      | n/a                          | Ruled out                                                      |

### Risks of YouTube audio

[YouTube's developer policies](https://developers.google.com/youtube/terms/developer-policies) prohibit downloading or caching its content, separating audio from video, and playing from a hidden background player. An audio-only bot needs at least one of these.

Tools such as `yt-dlp` fetch the audio without the official API. Besides breaking the rules, they are fragile:

- YouTube can require [proof-of-origin tokens](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide), and requests without them may fail or get the IP address blocked.
- `yt-dlp` needs a [JavaScript runtime](https://github.com/yt-dlp/yt-dlp/wiki/EJS) and frequent updates.
- Signing in [risks a ban](https://github.com/yt-dlp/yt-dlp/wiki/Extractors) of the Google account.

### If the bot goes public

A Discord Activity is a web app that opens inside the voice channel. Joana could handle the voice commands and queue, while the Activity shows YouTube's own player to each person. The trade-off is that **everyone must open the Activity to hear music**.

Before choosing this, build a small test to confirm that the YouTube player loads inside Discord's frame and that YouTube's embedding rules allow it. It would replace the ffmpeg playback path.

## Build plan

### Phase 0: foundation (code in place)

- [x] Project setup, `!join` and `!leave`
- [ ] Create the Discord application and confirm `!join` works in a real server
- [x] Add a Dockerfile with `ffmpeg`, and a Compose setup with a development mode that restarts on edits and a deployed mode that restarts after a crash

### Phase 1: playback

- [x] Install `@discordjs/opus`
- [x] Search the `music/` folder by filename first, then YouTube
- [x] Save each YouTube song, and find it again from loosely worded requests
- [x] Show the channel and video link in each "now playing" message
- [x] Add a queue for each server, with `!play`, `!pause`, `!resume`, `!skip`, `!stop` and `!queue`
- [x] Skip tracks that fail, and clean up when the bot is disconnected or left alone

**Done when** a YouTube song and a local file play back to back and the bot recovers from a broken file.

### Phase 2: listening

- [x] Join undeafened (`selfDeaf: false`) and add `!listen on` and `!listen off`
- [x] Convert each speaker's audio to 16 kHz mono and detect the wake word
- [x] Post a message each time the bot hears its name, so tests can be counted
- [x] Confirm in a real call that the bot receives and decrypts voice
- [x] Log what each person says, checked every half second of speech
- [ ] Test the wake word with real voices: 20 commands per person, plus 30 minutes of normal conversation

**Done when** at least 18 of 20 commands trigger it, with no more than one false trigger in 30 minutes.

### Phase 3: voice commands

- [x] Use a model good enough for commands, in English and Portuguese
- [x] Parse commands in both languages, with tests based on what the model wrote for computer-generated voices
- [x] Keep spoken requests out of the song index
- [x] Post what the bot did, without repeating what it heard or tagging anyone
- [x] Try the commands with real voices in a call
- [x] Start songs that are not saved yet faster

Pausing the music during a command was planned and dropped. It was meant for a second, slower transcription, and the single model needs none.

Measured on 2026-12-04 in the Docker image with v3 and computer-generated voices, on the same clips the patterns were written from. Real voices will score differently.

| Language                                          | Commands | Woke the bot | Right command |
| ------------------------------------------------- | -------- | ------------ | ------------- |
| English                                           | 70       | 60           | 59            |
| Portuguese, two European and two Brazilian voices | 80       | 75           | 64            |

- "Right command" does not check the song name. English titles in a Portuguese sentence usually come out wrong: "toca Africa dos Toto" became "toca a fica dos Toto". In English sentences most were right.
- "Joana, para" worked for one voice of four, and "Joana, para a música" for all four, so the notice suggests the longer one.
- Transcribing a finished command took 0.3 s (median), after the 0.5 s of silence that ends it. Finding a saved song then took 0 to 2 s. A song not saved yet took about 11 s to search and download.
- That is now about 3 s (1.1 s search, 1.8 s download, three songs). `yt-dlp` was waiting 4 to 6 s for an ad that YouTube attaches to its default client, `tv_samsung`. The bot now asks for the `visionos` client, which has no ad, and falls back to the defaults if that fails. The image also unpacks `yt-dlp`, which saves about 0.35 s each time it starts.
- Playing a song while it downloads was considered and dropped. Transferring a normal song takes about 0.3 s, so it would save almost nothing. Only very long videos would gain: one of an hour took about 7 s.

**Done when** "Joana, play X" starts the right song within about 3 seconds.

### Phase 3b: understanding free phrases

- [x] Ask a local model when no pattern matches, such as "Joana, I hate this song"
- [x] Play something related when a song is rejected and nothing is queued
- [ ] Try it in a real call, and note the wrong answers from the log

**Done when** it helps more often than it annoys in a real call. Numbers are in [docs/intent-model.md](docs/intent-model.md).

### Phase 4: hosting

- [ ] Run the deployed Compose setup on an always-on machine

### Phase 5: run on WSL and on Windows with the GPU (proposed)

**Goal:** the same command starts the bot on both platforms, and picks the right setup by itself.

| Started from | Bot | Speech model |
|---|---|---|
| WSL or Linux | Docker | In the container, on the CPU, as now |
| Windows | Docker | A small Node server on Windows, on the GPU through Vulkan. If the GPU cannot be used, in the container on the CPU |

| Command | WSL or Linux | Windows |
|---|---|---|
| `npm run dev` | Same as now | Also starts the speech server, and Ctrl+C stops both |
| `npm start` | Same as now | Also starts the speech server in the background |
| `npm stop` | Same as now | Also stops the speech server |

**Why the model runs outside Docker on Windows:** a container cannot use this PC's AMD RX 6750 XT. Mesa's Vulkan-on-Direct3D driver loads there, then fails with `CreateDevice failed`, and AMD's ROCm does not list the card for WSL or Windows.

```mermaid
flowchart LR
  N[npm run dev] --> Q{Windows?}
  Q -->|no| C[Bot in Docker<br/>model on the CPU]
  Q -->|yes| S[Speech server on Windows<br/>model on the GPU]
  S -->|ready| W[Bot in Docker<br/>SPEECH_URL set]
  S -->|no usable GPU| C
  W <-->|samples and text,<br/>this PC only| S
```

**Builds on the swappable speech models**, described in [docs/speech-models.md](docs/speech-models.md): `SPEECH_MODEL`, one file for each model in `src/models/`, Voxtral through the `transcribe-cpp` package, and a benchmark.

Checked on this PC on 2026-12-04:

- `transcribe-cpp` 0.5.2 installs on Windows with npm, without compiling, and lists the Radeon card as a Vulkan device. It takes samples from memory, so no audio is written to disk. CrispASR was considered and dropped, because its server writes each utterance to a temporary file.
- A container reaches a server that listens only on Windows' `127.0.0.1`, through `host.docker.internal`. Other devices cannot connect, and no firewall rule is needed.
- Compose passes `SPEECH_URL` from the shell to the container, and leaves it empty when it is not set.
- WSL and Windows use the same Docker engine. With the same folder name, `joana-bot`, both are the same Compose project: they share the saved songs, and starting one replaces the other's bot, so two bots never share the token.

#### Step 1: measure Voxtral on the GPU
- [ ] Run the benchmark clips on Windows with Voxtral on Vulkan, and compare with Parakeet on the CPU using the rules in `docs/speech-models.md`
- [ ] If Voxtral fails the pass marks, try Parakeet v3 on the GPU through the same package before going on

#### Step 2: the speech server and its client
- [ ] `src/speech-server.ts`: loads the model with the existing `loadTranscriber()` and listens on `127.0.0.1`. `POST /` takes raw 16 kHz samples and returns the text. `GET /` answers once the model is loaded. It refuses bodies over 10 seconds of audio, and logs neither audio nor text
- [ ] `src/models/voxtral.ts`: take the backend from a setting, `cpu` by default. The speech server uses `vulkan`, which fails if there is no such device instead of quietly using the CPU
- [ ] `src/transcribe.ts`: when `SPEECH_URL` is set, send the samples there instead of loading a model. Give each request a timeout, because `LiveTranscript` waits for one answer before asking again
- [ ] `compose.yaml`: pass `SPEECH_URL: ${SPEECH_URL:-}` to the bot
- [ ] Tests with a fake model: samples arrive unchanged and the text comes back, a body that is too long is refused, and an error or timeout rejects

The bot cannot tell the platforms apart itself, because it sees Linux in both. `SPEECH_URL` is how the launcher tells it.

#### Step 3: one command on both
- [ ] `run.js`, called by `npm run dev`, `npm start` and `npm stop`. Plain JavaScript without packages, so it works before `npm ci`
- [ ] Not on Windows (`process.platform`): run the same `docker compose` command as now
- [ ] On Windows, `dev` and `start`:
  1. run `npm ci --omit=dev` if packages are missing or older than `package-lock.json`
  2. download the model (2.8 GB, once) to `%LOCALAPPDATA%\joana-bot` and check its SHA-256. Download to a temporary name, so an interrupted download is never used
  3. start the speech server, or use the one already running
  4. wait until it answers, then run `docker compose` with `SPEECH_URL=http://host.docker.internal:<port>`
  5. if it exits or takes over a minute, say why and run `docker compose` without `SPEECH_URL`
- [ ] On Windows, `stop`: run `docker compose down`, then stop the speech server if this checkout started it. Check that the saved process ID still belongs to it, because Windows reuses them
- [ ] Print one line saying which setup is in use, such as `Speech: GPU (AMD Radeon RX 6750 XT)` or `Speech: CPU, in the container`
- [ ] Test the choice of setup: Linux, Windows with a working server, and Windows with a failing one

#### Step 4: check both for real

| Check | WSL | Windows |
|---|---|---|
| A fresh clone with `.env` starts with `npm run dev` | [ ] | [ ] |
| The printed line names the right setup | [ ] | [ ] |
| "Joana, play X" works in a call | [ ] | [ ] |
| An edit in `src/` restarts the bot | [ ] | [ ] |
| Ctrl+C and `npm stop` leave nothing running | [ ] | [ ] |
| With the speech server made to fail at start, the bot runs on the CPU | n/a | [ ] |
| With the speech server killed during a call, music and typed commands keep working | n/a | [ ] |
| Two people talking at once, while a game uses the GPU | n/a | [ ] |

- [ ] Update `README.md`, `CLAUDE.md`, `docs/speech-models.md` and the decisions at the top of this file

**Windows setup:** install Docker Desktop, Git, Node 22.12 or newer and the Visual C++ 2015-2022 Redistributable (14.40 or newer). Clone to a Windows folder named `joana-bot`, fill in `.env`, copy `music/` over, and run `npm run dev`. Opening the WSL folder from Windows is not supported, because `node_modules` holds packages for one platform.

**Done when** every box in the table is checked.

**Left out:**
- Restarting the speech server after a crash or a reboot. Until `npm start` runs again, voice commands fail with an error in the log, and the rest works. For reboots, Task Scheduler can run `npm start` at sign-in.
- Switching to the CPU in the middle of a call, which would keep a second model loaded.
- Using the GPU when started from WSL.

### Phase 6: Windows desktop app (proposed)

**Goal:** a Windows user installs one app, pastes the bot token, presses **Download models**, then **Start**. No Docker, WSL or Node to install.

**Why:** on 2026-12-05 the music lagged and sped up about every 28 s. The WSL clock ran about 4% fast and was pulled back by 0.8 to 1.9 s each time, and `@discordjs/voice` times its 20 ms frames with `Date.now()`, so each pull-back gave a gap and each jump forward a burst. The bot's main thread was never late by more than 22 ms, and the speech model stayed on one core. A Windows process uses the Windows clock.

**Decisions:**

| Question | Choice | Why |
|---|---|---|
| App shell | Electron | Same language as the bot. It holds its own Node, so the user installs nothing else. About 100 MB |
| Where the bot runs | Electron's `utilityProcess`, from a bundle of `src/index.ts` | Stop kills it cleanly, and a crash does not close the window |
| Where data lives | The app's user data folder, `%APPDATA%\Joana` | The bot runs with that as its working folder, so its relative paths (`music`, `cache`, `models/speech`) work unchanged |
| Settings | Fields for what `.env` holds now, saved in the user data folder. The token is encrypted with Electron's `safeStorage` | No `.env` to edit by hand |
| Downloads | **Download models** fetches what is missing: the Parakeet model (checked against its SHA-256, as in the `Dockerfile`), `ffmpeg.exe` and `yt-dlp.exe`. Each goes to a temporary name first, so an interrupted download is never used. Windows' own `tar.exe` unpacks the `.tar.bz2` and `.zip` | Keeps the installer small, and matches what the `Dockerfile` downloads |
| `yt-dlp` updates | `yt-dlp -U` at each Start | YouTube changes break old versions. Docker gets the latest on each build |
| Speech model | Parakeet only | Voxtral's package is for Phase 5 |
| Intent model | Left out, as with `INTENT=false` | It is a Python service in its own container |
| Build | `electron-builder` on a GitHub Actions Windows runner, which installs the Windows builds of `sherpa-onnx-node` and `@discordjs/opus` | Building for Windows from Linux needs Wine and the other platform's add-ons |

**Privacy:** the window shows the bot's log, as the container log does now, and never writes it to disk. Audio is never saved.

#### Slices
- [x] Bot: `SPEECH_MODEL` falls back to `parakeet` when no image sets it
- [x] `desktop/download.ts`: download to a temporary file, check the SHA-256 when one is pinned, rename, unpack with `tar`. Tests with a local server: a good file, a wrong checksum, an interrupted download
- [x] `desktop/main.ts`, preload and page: settings form, **Download models** with progress, **Start** and **Stop**, and the live log
- [x] Bundle the bot with esbuild, `electron-builder` settings, and a GitHub Actions workflow that builds the installer
- [ ] Try it on Windows: install, download, Start, "Joana, play X" in a call, Stop, and no lag over 5 minutes of music while people talk
- [x] README section for Windows users

**Left out:** auto-update of the app, a code-signing certificate (Windows SmartScreen warns on first run), macOS and Linux builds, and the GPU.

## Main risks

| Risk                                                         | Response                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| YouTube changes break `yt-dlp`                               | Rebuild with `npm start`, which fetches the latest version. Saved songs keep playing              |
| YouTube blocks the IP address, most likely on a cloud server | Host at home. Saved songs need no requests. Never sign in with a Google account                   |
| The host's clock jumps, as WSL's did on 2026-12-05           | Music gaps and bursts, because `@discordjs/voice` times frames with `Date.now()`. Restart WSL with `wsl --shutdown`, or run on Windows (Phase 6) |
| The model mishears "Joana"                                   | Adjust `PARAKEET_HINT_SCORE`, or try another name                                                 |
| Song titles are transcribed wrongly                          | Match filenames loosely, and show the song that was found. Say English titles with "play", or type `!play` |
| Music from someone's speakers triggers the bot               | Recommend headphones, and require the wake word for every command                                 |

## Left out for now

Database, web dashboard, LLM parsing, playlists, spoken replies, volume control and multi-process scaling. None is needed for the core experience.
