# Joana: voice-controlled Discord music bot

Someone in a voice channel says "Joana, play Clair de Lune", and the bot finds the track and plays it there.

Prices and policies were checked on 2026-12-04.

## Decisions

| Decision | Choice | Status |
|---|---|---|
| Where music comes from | Jamendo, which the bot searches and streams online, plus a local folder for songs Jamendo lacks | YouTube is not essential. Sources are recommended |
| Spoken language | English to start | Decided |
| How speech becomes text | Wake word detected on our machine, then Deepgram | Recommended, needed by phase 2 |

**The YouTube API cannot supply the audio.** It provides search and metadata, not audio streams, and YouTube's policies prohibit the workarounds. See [Music options](#music-options).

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
  Q -->|search| M[Music source]
  M -->|file or URL| F[ffmpeg]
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
| Audio | `ffmpeg`, `@discordjs/opus` | Added in phase 1 |
| Wake word | `sherpa-onnx-node` | Added in phase 2. Free, offline, and takes custom keywords without training |
| Storage | None | Queues and consent last only as long as the voice session |

### Privacy

The bot hears people talking, so these rules are part of the design:

- Listening is **off by default for each person**. `/listen on` opts in, and `/listen off` opts out immediately.
- The bot subscribes only to the audio of people who opted in.
- Consent ends when the bot leaves the channel.
- Audio stays in memory and is dropped after processing. Audio and transcripts are never saved or logged.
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
| **Local folder** | Files you own | No platform terms, but you need the rights to play the music to others | Low | **Phase 1**, fills the gaps in Jamendo |
| **[Jamendo API](https://developer.jamendo.com/v3.0/tracks)** | Independent artists, few mainstream hits | Free for non-commercial use, with credit and a link for each track. Up to 35,000 requests a month | Low | **Phase 1**, main source |
| Internet radio | Whatever the station plays | Depends on the station | Low | Good extra, but no song requests |
| [SoundCloud API](https://developers.soundcloud.com/docs/api/terms-of-use) | Large, mixed | Unclear. Public streaming is allowed, but "webcasting radio" apps and multi-artist on-demand services are not | Medium | Ask SoundCloud first |
| YouTube player in a Discord Activity | YouTube | Possibly, because it keeps YouTube's visible player | High | The route to explore if YouTube is essential |
| YouTube audio through `yt-dlp` or Lavalink | YouTube | No | Medium, plus constant upkeep | Not recommended |
| Spotify | Spotify | No. Its [policy](https://developer.spotify.com/policy) rules out playing one source to several listeners | n/a | Ruled out |

### Why not YouTube audio?

[YouTube's developer policies](https://developers.google.com/youtube/terms/developer-policies) prohibit downloading or caching its content, separating audio from video, and playing from a hidden background player. An audio-only bot needs at least one of these.

Tools such as `yt-dlp` fetch the audio without the official API. Besides breaking the rules, they are fragile:

- YouTube can require [proof-of-origin tokens](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide), and requests without them may fail or get the IP address blocked.
- `yt-dlp` needs a [JavaScript runtime](https://github.com/yt-dlp/yt-dlp/wiki/EJS) and frequent updates.
- Signing in [risks a ban](https://github.com/yt-dlp/yt-dlp/wiki/Extractors) of the Google account.

### If YouTube becomes essential later

A Discord Activity is a web app that opens inside the voice channel. Joana could handle the voice commands and queue, while the Activity shows YouTube's own player to each person. The trade-off is that **everyone must open the Activity to hear music**.

Before choosing this, build a small test to confirm that the YouTube player loads inside Discord's frame and that YouTube's embedding rules allow it. It would replace the ffmpeg playback path.

## Build plan

### Phase 0: foundation (code in place)
- [x] Project setup, `/join` and `/leave`
- [ ] Create the Discord application and confirm `/join` works in a real server

### Phase 1: playback
- [ ] Install `ffmpeg` and `@discordjs/opus`
- [ ] Register a free Jamendo app and add its client ID to `.env`
- [ ] Search the `music/` folder by filename first, then Jamendo
- [ ] Show the artist credit and track link in each "now playing" message, as Jamendo requires
- [ ] Add a queue for each server, with `/play`, `/pause`, `/resume`, `/skip`, `/stop` and `/queue`
- [ ] Skip tracks that fail, and clean up when the bot is disconnected or left alone

**Done when** a Jamendo track and a local file play back to back and the bot recovers from a broken file.

### Phase 2: listening
- [ ] Join undeafened (`selfDeaf: false`) and add `/listen on` and `/listen off`
- [ ] Convert each speaker's audio to 16 kHz mono and detect the wake word
- [ ] Test the wake word with real voices: 20 commands per person, plus 30 minutes of normal conversation

**Done when** at least 18 of 20 commands trigger it, with no more than one false trigger in 30 minutes.

### Phase 3: voice commands
- [ ] Send triggered utterances to speech-to-text with a timeout
- [ ] Parse commands, with tests based on real transcripts
- [ ] Pause music while a command is processed, then resume
- [ ] Post what the bot heard and did, so mistakes are visible

**Done when** "Joana, play X" starts the right song within about 3 seconds.

### Phase 4: hosting
- [ ] Add a Dockerfile with ffmpeg, and run it on an always-on machine

## Main risks

| Risk | Response |
|---|---|
| Receiving encrypted voice is unreliable. The library contains the decryption code, but we have not tested it in a live call | Test it first in phase 2, before building on it |
| The wake word model mishears "Joana" | Try a longer phrase such as "Hey Joana", or another name |
| Song titles are transcribed wrongly | Use keyterms, match filenames loosely, and show what was heard |
| Music from someone's speakers triggers the bot | Recommend headphones, and require the wake word for every command |

## Left out for now

Database, web dashboard, LLM parsing, playlists, spoken replies, volume control and multi-process scaling. None is needed for the core experience.
