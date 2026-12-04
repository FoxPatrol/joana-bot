# Joana: voice-controlled Discord music bot

Someone in a voice channel says "Joana, play Clair de Lune", and the bot finds the track and plays it there.

Prices and policies were checked on 2026-12-04.

## Decisions

| Decision | Choice | Status |
|---|---|---|
| Where music comes from | The `music/` folder, then YouTube through `yt-dlp`, saving each song so it is fetched once | Decided. Private bot for friends only |
| Spoken language | English to start | Decided |
| How speech becomes text | On our machine. One model writes the log, and its text decides whether the wake word was said | Decided and in place. Commands will use Parakeet TDT 0.6B v2 in phase 3 |
| How the bot runs | Docker Compose, in development and when deployed | Decided |

**Using `yt-dlp` breaks YouTube's policies.** Jamendo was tried first and lacks popular songs, so the risk was accepted for a private bot. Do not offer this bot publicly. See [Music options](#music-options).

## How it works

```mermaid
flowchart LR
  U[Speaker who has<br/>not opted out] -->|encrypted Opus| R[Voice receiver]
  R -->|16 kHz mono PCM| S[Speech-to-text<br/>runs locally]
  S -->|text| L[Container log]
  S -->|final text| W{Has Joana?}
  W -->|yes| P[Command parser]
  C[Slash commands] --> Q[Player and queue]
  P --> Q
  Q -->|search| M[Music folder<br/>and saved songs]
  M -->|not found| Y[YouTube<br/>through yt-dlp]
  Y -->|save| M
  M -->|file| F[ffmpeg]
  F -->|Opus| V[Voice channel]
```

1. **Receive.** Discord sends each speaker's audio separately, so the bot knows who spoke. An utterance ends after about 0.8 seconds of silence and is capped at 10 seconds.
2. **Transcribe.** A local speech-to-text model writes everything said to the log. Audio never leaves the machine.
3. **Wake word.** The bot heard its name when the final text of an utterance contains "Joana", so the log always shows why it reacted. "Joana, play X" works in one breath.
4. **Parse.** Simple patterns match `play <query>`, `pause`, `resume`, `skip` and `stop`. No LLM is needed for five commands.
5. **Play.** Each server has one in-memory queue. ffmpeg converts the track to the format Discord expects.

Slash commands call the same player functions, so the bot still works when speech recognition fails.

### Stack

| Part | Choice | Why |
|---|---|---|
| Runtime | Node 22, TypeScript run with `tsx` | No build step |
| Discord | `discord.js`, `@discordjs/voice` | The voice library includes DAVE, the end-to-end encryption Discord now requires for calls |
| Audio | `ffmpeg`, `@discordjs/opus` | Added in phase 1. `ffmpeg` comes from the Docker image |
| Running it | Docker Compose | One command brings the bot up or down, in development and when deployed |
| Speech-to-text | `sherpa-onnx-node` | Added in phase 2. Free, offline, and can be told to expect a word such as "Joana" |
| Music | `yt-dlp` | Searches YouTube and downloads the audio. Each image build fetches the latest version |
| Storage | A Docker volume with saved songs and an `index.json` | Queues and opt-outs stay in memory. Queues last as long as the voice session, opt-outs until a restart |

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

- Listening is **on by default** for everyone in the bot's voice channel. This was chosen for a private bot among friends. `/listen off` opts out immediately, and `/listen on` opts back in.
- The bot never subscribes to the audio of people who opted out, or of other bots.
- When a command brings the bot into a channel, it posts a notice that it listens and how to opt out. People who join later, or whose channel an admin drags the bot into, do not get one.
- An opt-out applies in every server and lasts until the bot restarts.
- Audio stays in memory and is dropped after processing. It is never saved or logged.
- The container's log shows what each person says, with their name. It is checked every half second of speech, and printed again when the words change. The owner asked for this. Docker keeps the last 1 MB, until the container is removed. Transcripts go nowhere else.
- `/listen off` also keeps a person out of the log.
- The song index saves the text of typed `/play` requests, without who asked. Spoken requests must not be added to it.
- The notice says that speech is turned into text on our machine and shown in the log.

Read the [Discord Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) before inviting the bot to a server you don't run. The page blocked automated access, so its rules on voice data are not confirmed here. Local recording and privacy laws may also apply.

## Speech-to-text options

Speech is turned into text on our machine. Measured on 2026-12-04 on the development machine, an i5-12400F with 15 GB of memory, on the CPU only, using `sherpa-onnx-node`. The test was 60 short commands in computer-generated voices, so real voices will score differently. "Exact" means the whole command was spelled right. Near misses such as "Lady Goga" count as wrong, though a YouTube search may still find the song. Time is the median for one command, with two threads unless noted.

| Model | Parameters | On disk | Process memory | Time | Exact | Notes |
|---|---|---|---|---|---|---|
| **Parakeet TDT 0.6B v2, int8** (chosen for commands) | 600M | 632 MB | 0.9 GB | 0.22 s | 34 of 60 | English only |
| Whisper large-v3 turbo, int8 | 809M | 989 MB | 1.7 GB | 2.4 s | 36 of 60 | Too slow for the 3-second goal |
| Whisper small.en, int8 | 244M | 359 MB | 0.9 GB | 1.2 s | 32 of 60 | |
| Nemotron streaming 0.6B, int8 | 600M | 632 MB | 1.5 GB | 0.9 s | 30 of 60 | Gives text while the person talks, but costs about 1.7 cores for each speaker |
| Moonshine base, quantized | 61M | 135 MB | 0.3 GB | 0.10 s, one thread | 27 of 60 | |
| **Parakeet 110M, int8** (in use for the log and wake word) | 110M | 131 MB | 0.3 GB | 0.08 s, one thread | 24 of 60 | |
| Qwen3-ASR 0.6B, int8 | 600M | 939 MB | 1.6 GB | 0.95 s | 22 of 60 | Sometimes answers in Chinese |

More threads made the models slower on this machine. The log transcribes a person's utterance again after each half second, which takes 0.03 to 0.11 s for a short command and 0.4 s for ten seconds of speech.

Hosted services such as Deepgram were considered first and ruled out, because the audio would leave our machine.

### Wake word

The speech-to-text model is told to expect "Joana", which it would otherwise write as "Johnny" or "Joe Anna". `WAKE_WORD_SCORE` in `src/consts.ts` sets how strongly. Only the final text of an utterance counts, because the half-second guesses are often wrong.

Measured on 2026-12-04 with the 110M model and computer-generated voices: 120 phrases that contain the name in three pronunciations, 160 phrases with similar sounds such as "do you wanna" and "Johnny", and 19 minutes of people reading books aloud. Real voices in a call will score differently.

| Score | Name found | False, similar sounds | False, 19 minutes of reading |
|---|---|---|---|
| 1.5 | 74 of 120 | 0 of 160 | 0 |
| 2 | 85 of 120 | 0 of 160 | 0 |
| **3** (in use) | 106 of 120 | 2 of 160 | 0 |
| 4 | 115 of 120 | 20 of 160 | 2 |

Alternatives considered:

- **A separate [keyword spotter](https://k2-fsa.github.io/sherpa/onnx/kws/index.html):** used first. It found the name in only 79 of the same 120 phrases, and it often disagreed with the log.
- **Picovoice Porcupine:** a [community report](https://community.home-assistant.io/t/fyi-picovoice-confirmed-free-tier-accesskeys-will-stop-working-after-june-30-2026/1012744) says free keys stopped working after June 30, 2026.
- **No wake word:** simpler, but ordinary conversation would trigger commands. Not recommended.

## Music options

| Option | Catalog | Allowed? | Effort | Verdict |
|---|---|---|---|---|
| **Local folder** | Files you own | No platform terms, but you need the rights to play the music to others | Low | **In use**, checked first |
| **[Jamendo API](https://developer.jamendo.com/v3.0/tracks)** | Independent artists, few mainstream hits | Free for non-commercial use, with credit and a link for each track. Up to 35,000 requests a month | Low | Tried and removed: it plays unknown covers when asked for hits |
| Internet radio | Whatever the station plays | Depends on the station | Low | Good extra, but no song requests |
| [SoundCloud API](https://developers.soundcloud.com/docs/api/terms-of-use) | Large, mixed | Unclear. Public streaming is allowed, but "webcasting radio" apps and multi-artist on-demand services are not | Medium | Ask SoundCloud first |
| YouTube player in a Discord Activity | YouTube | Possibly, because it keeps YouTube's visible player | High | The route to explore if the bot ever goes public |
| **YouTube audio through `yt-dlp`** | YouTube | No | Medium, plus constant upkeep | **In use**, main source, risk accepted for private use |
| Spotify | Spotify | No. Its [policy](https://developer.spotify.com/policy) rules out playing one source to several listeners | n/a | Ruled out |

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
- [x] Project setup, `/join` and `/leave`
- [ ] Create the Discord application and confirm `/join` works in a real server
- [x] Add a Dockerfile with `ffmpeg`, and a Compose setup with a development mode that restarts on edits and a deployed mode that restarts after a crash

### Phase 1: playback
- [x] Install `@discordjs/opus`
- [x] Search the `music/` folder by filename first, then YouTube
- [x] Save each YouTube song, and find it again from loosely worded requests
- [x] Show the channel and video link in each "now playing" message
- [x] Add a queue for each server, with `/play`, `/pause`, `/resume`, `/skip`, `/stop` and `/queue`
- [x] Skip tracks that fail, and clean up when the bot is disconnected or left alone

**Done when** a YouTube song and a local file play back to back and the bot recovers from a broken file.

### Phase 2: listening
- [x] Join undeafened (`selfDeaf: false`) and add `/listen on` and `/listen off`
- [x] Convert each speaker's audio to 16 kHz mono and detect the wake word
- [x] Post a message each time the bot hears its name, so tests can be counted
- [x] Confirm in a real call that the bot receives and decrypts voice
- [x] Log what each person says, checked every half second of speech
- [ ] Test the wake word with real voices: 20 commands per person, plus 30 minutes of normal conversation

**Done when** at least 18 of 20 commands trigger it, with no more than one false trigger in 30 minutes.

### Phase 3: voice commands
- [ ] Add Parakeet TDT 0.6B v2 to the image, and transcribe triggered utterances with it, with a timeout
- [ ] Parse commands, with tests based on real transcripts
- [ ] Keep spoken requests out of the song index
- [ ] Pause music while a command is processed, then resume
- [ ] Post what the bot heard and did, so mistakes are visible

**Done when** "Joana, play X" starts the right song within about 3 seconds.

### Phase 4: hosting
- [ ] Run the deployed Compose setup on an always-on machine

## Main risks

| Risk | Response |
|---|---|
| YouTube changes break `yt-dlp` | Rebuild with `npm start`, which fetches the latest version. Saved songs keep playing |
| YouTube blocks the IP address, most likely on a cloud server | Host at home. Saved songs need no requests. Never sign in with a Google account |
| The model mishears "Joana" | Adjust `WAKE_WORD_SCORE`, or try another name |
| Song titles are transcribed wrongly | Match filenames loosely, and show what was heard |
| Music from someone's speakers triggers the bot | Recommend headphones, and require the wake word for every command |

## Left out for now

Database, web dashboard, LLM parsing, playlists, spoken replies, volume control and multi-process scaling. None is needed for the core experience.
