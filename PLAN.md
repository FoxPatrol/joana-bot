# Joana: voice-controlled Discord music bot

Someone in a voice channel says "Joana, play Clair de Lune", and the bot finds the track and plays it there.

Prices and policies were checked on 2026-12-04.

## Decisions

| Decision | Choice | Status |
|---|---|---|
| Where music comes from | The `music/` folder, then YouTube through `yt-dlp`, saving each song so it is fetched once | Decided. Private bot for friends only |
| Spoken language | English to start | Decided |
| How speech becomes text | Wake word detected on our machine, then Deepgram | Recommended, needed by phase 2 |
| How the bot runs | Docker Compose, in development and when deployed | Decided |

**Using `yt-dlp` breaks YouTube's policies.** Jamendo was tried first and lacks popular songs, so the risk was accepted for a private bot. Do not offer this bot publicly. See [Music options](#music-options).

## How it works

```mermaid
flowchart LR
  U[Opted-in speaker] -->|encrypted Opus| R[Voice receiver]
  R -->|16 kHz mono PCM| W{Wake word?<br/>runs locally}
  W -->|no| X[Discard audio]
  W -->|yes| S[Speech-to-text]
  S -->|text| P[Command parser]
  C[Slash commands] --> Q[Player and queue]
  P --> Q
  Q -->|search| M[Music folder<br/>and saved songs]
  M -->|not found| Y[YouTube<br/>through yt-dlp]
  Y -->|save| M
  M -->|file| F[ffmpeg]
  F -->|Opus| V[Voice channel]
```

1. **Receive.** Discord sends each speaker's audio separately, so the bot knows who spoke. An utterance ends after about 0.8 seconds of silence and is capped at 10 seconds.
2. **Wake word.** A small local model listens for "Joana". Utterances without it are discarded and never leave the machine.
3. **Transcribe.** The whole utterance is sent to speech-to-text, so "Joana, play X" works in one breath.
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
| Wake word | `sherpa-onnx-node` | Added in phase 2. Free, offline, and takes custom keywords without training |
| Music | `yt-dlp` | Searches YouTube and downloads the audio. Each image build fetches the latest version |
| Storage | A Docker volume with saved songs and an `index.json` | Queues and consent stay in memory, and last only as long as the voice session |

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

- Listening is **off by default for each person**. `/listen on` opts in, and `/listen off` opts out immediately.
- The bot subscribes only to the audio of people who opted in.
- Consent ends when the bot leaves the channel.
- Audio stays in memory and is dropped after processing. Audio and transcripts are never saved or logged.
- The song index saves the text of typed `/play` requests, without who asked. Spoken requests must not be added to it, or appear in logged `yt-dlp` errors.
- The opt-in message names the speech-to-text provider that receives the audio.

Read the [Discord Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) before inviting the bot to a server you don't run. The page blocked automated access, so its rules on voice data are not confirmed here. Local recording and privacy laws may also apply.

## Speech-to-text options

The monthly estimate assumes 200 commands a day at 4 seconds each, which is 400 minutes a month, with the wake word filtering out everything else.

| Option | Price | Monthly estimate | Pros | Cons |
|---|---|---|---|---|
| **[Deepgram](https://deepgram.com/pricing) Nova-3** (recommended) | $0.0043/min, plus $0.0013/min for keyterms | About $2.25 | $200 free credit, per-second billing, keyterms can improve artist names | Audio goes to a third party |
| [Groq](https://console.groq.com/docs/speech-to-text) Whisper v3 Turbo | $0.04/hour, 10-second minimum per request | About $0.70 | Cheapest hosted option at this usage | File upload only, and short commands are billed as 10 seconds |
| [OpenAI](https://developers.openai.com/api/docs/pricing) gpt-4o-mini-transcribe | $0.003/min | About $1.20 | Simple if you already have an account | No free credit listed |
| [AssemblyAI](https://www.assemblyai.com/pricing) Universal-2 | $0.15/hour | About $1.00 | $50 free credit | Its streaming product bills for idle connection time |
| Local model through `sherpa-onnx-node` | Free | $0 | Audio never leaves the machine, and it is the same package as the wake word | Uses our CPU, and likely weaker on song titles |

**Recommendation: Deepgram's pre-recorded API.** Song and artist names are the hard part, and keyterms target them. At this usage the free credit would last for years. If audio must never leave the machine, use the local model.

Streaming transcription is unnecessary because commands are short and complete before we send them.

### Wake word

- **`sherpa-onnx` (recommended):** free and offline. Its [keyword spotter](https://k2-fsa.github.io/sherpa/onnx/kws/index.html) accepts custom phrases. The models found cover English and Chinese, so "Joana" must be tested with your own voices.
- **Picovoice Porcupine:** a [community report](https://community.home-assistant.io/t/fyi-picovoice-confirmed-free-tier-accesskeys-will-stop-working-after-june-30-2026/1012744) says free keys stopped working after June 30, 2026.
- **No wake word:** simpler, but every opted-in person's conversation would go to the provider. Not recommended.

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
- [ ] Join undeafened (`selfDeaf: false`) and add `/listen on` and `/listen off`
- [ ] Convert each speaker's audio to 16 kHz mono and detect the wake word
- [ ] Test the wake word with real voices: 20 commands per person, plus 30 minutes of normal conversation

**Done when** at least 18 of 20 commands trigger it, with no more than one false trigger in 30 minutes.

### Phase 3: voice commands
- [ ] Send triggered utterances to speech-to-text with a timeout
- [ ] Parse commands, with tests based on real transcripts
- [ ] Keep spoken requests out of the song index and out of logged `yt-dlp` errors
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
| Receiving encrypted voice is unreliable. The library contains the decryption code, but we have not tested it in a live call | Test it first in phase 2, before building on it |
| The wake word model mishears "Joana" | Try a longer phrase such as "Hey Joana", or another name |
| Song titles are transcribed wrongly | Use keyterms, match filenames loosely, and show what was heard |
| Music from someone's speakers triggers the bot | Recommend headphones, and require the wake word for every command |

## Left out for now

Database, web dashboard, LLM parsing, playlists, spoken replies, volume control and multi-process scaling. None is needed for the core experience.
