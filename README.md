<p align="center">
  <img src="avatar-red.png" alt="Joana bot icon" width="160">
</p>

<h1 align="center">Joana</h1>

<p align="center">A Discord music bot you control with your voice, in English or Portuguese.</p>

Say "Joana, play Africa by Toto" in a voice channel and she plays it. Pause, skip and queue songs without typing. Typed commands such as `!play` work too.

Speech becomes text on your own machine. Audio never leaves it and is never saved.

## Requirements

Install these first:

- [Docker](https://docs.docker.com/get-docker/) with Compose 2.22 or newer. Docker Desktop includes it. The bot, `ffmpeg`, `yt-dlp` and both models run in containers.
- [Node.js](https://nodejs.org/) 22.12 or newer with `npm`. It only runs the `npm start` and `npm stop` shortcuts, which call `docker compose`.
- [Git](https://git-scm.com/), to get this repo.
- A Discord account that can add bots to a server.

No GPU is needed. Everything runs on the CPU:

| Part                                    | CPU                                | RAM                     | Disk                 |
| --------------------------------------- | ---------------------------------- | ----------------------- | -------------------- |
| Bot (Node, ffmpeg, yt-dlp)              | Low, ffmpeg only while music plays | ~0.1 GB                 | ~1.8 GB              |
| Parakeet, the speech-to-text model      | 2 threads, while people talk       | ~0.85 GB                | ~0.7 GB              |
| GLiNER, the intent model (with PyTorch) | 2 cores, only for unusual phrases  | 1.6 GB, 2.8 GB at start | ~4 GB                |
| Saved songs                             | none                               | none                    | Grows with each song |
| **Total**                               | **4 cores**                        | **4 GB or more**        | **10 GB or more**    |

## Setup

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under **Bot**, reset and copy the token. Under **Privileged Gateway Intents**, turn on **Message Content Intent**. Without it the bot cannot log in.
2. Invite the bot to your server. Replace `APP_ID` with your application ID:
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot&permissions=3148800`
   This gives it View Channels, Send Messages, Connect and Speak.
3. Start it:

   ```sh
   cp .env.example .env   # then paste the token into .env
   npm start
   ```

   The first build downloads about 6 GB and takes a few minutes.

4. Join a voice channel and type `!join`, or `!play` with a song name.

> **Intent model:** off by default. Set `INTENT=true` in `.env` to build and run the `intent` container (about 4 GB more). The trained model is not in this repo: without `intent/model/` the container fails to start, and the bot only understands the fixed phrases listed below. Use the npm scripts, not plain `docker compose up`, and run `npm stop` before you turn it off, or the container keeps running.

## Talking to Joana

She listens to everyone in her voice channel and posts a notice when she joins. Say her name and the command in one breath:

- "Joana, play Africa by Toto"
- "Joana, pause", "resume", "skip" or "stop"
- "Joana, remove Africa", "Joana, remove last one"
- "Joana, leave"
- In Portuguese: "Joana, toca Garota de Ipanema", "pausa", "continua", "próxima", "para a música", "sai do canal"

With the intent model you can also just say what you want, such as "Joana, I hate this song" or "Joana, no more music". It guesses right about 4 times in 5.

Tips:

- Say English song titles with the English "play". In a Portuguese sentence she usually misspells them.
- She posts what she did, such as the song she plays or queues. If she heard her name but no command, she posts nothing.
- A new song from YouTube takes about 10 seconds to download the first time.

## Typed commands

Type these in any text channel the bot can see:

| Command                        | Short | What it does                                      |
| ------------------------------ | ----- | ------------------------------------------------- |
| `!join`                        | `!j`  | Join your voice channel                           |
| `!play <song, artist or link>` | `!p`  | Play a song, or add it to the queue               |
| `!pause`                       | `!ps` | Pause the music                                   |
| `!resume`                      |       | Resume the music                                  |
| `!skip`                        | `!s`  | Skip to the next song                             |
| `!stop`                        | `!st` | Stop the music and clear the queue                |
| `!queue`                       | `!q`  | Show what plays next                              |
| `!remove <number>`             | `!rm` | Remove that song from the queue, 0 skips this one |
| `!listen on` / `!listen off`   | `!l`  | Let the bot hear you, or not                      |
| `!leave`                       | `!dc` | Leave the voice channel                           |
| `!help`                        |       | Show this list in Discord                         |

The bot ignores all other messages, and never logs or saves them.

## Where songs come from

1. The `music/` folder, matched by file name. Put your own files there.
2. YouTube. `!play` also takes a YouTube link. Live videos and videos over an hour are refused.

Each YouTube song is saved once, so later requests such as "pokerface" or "poker lady gaga" find the saved copy. `docker compose down --volumes` deletes all saved songs.

If YouTube songs stop working, run `npm start` again. It fetches the latest `yt-dlp`.

## Windows without Docker

On Windows the bot can run with nothing else to install: no Docker, WSL, Node or Git. It has no intent model, so it understands only the fixed phrases above.

1. Do steps 1 and 2 of Setup above to get a token and invite the bot.
2. Download [Joana.cmd](https://raw.githubusercontent.com/FoxPatrol/joana-bot/main/Joana.cmd) (right-click, **Save link as**) into an empty folder, such as `C:\Joana`.
3. Double-click `Joana.cmd`. If Windows SmartScreen warns you, click **More info**, then **Run anyway**.
4. Notepad opens `.env`, the settings file. Paste the token after `DISCORD_TOKEN=`, save, then press Enter in the window.
5. The first start downloads the bot into a `joana` folder, then Node, the packages, the speech model (about 0.7 GB), `ffmpeg` and `yt-dlp`. It may ask once for admin rights, to install the Visual C++ Redistributable.

Each start updates `yt-dlp`, then runs the bot. The window shows the log, which is never saved. Close the window to stop the bot. Open only one window at a time: two bots on one token fight over the voice channel.

Your folder holds `Joana.cmd`, `.env` and the `joana` folder. Put your own songs in `joana\music`. To update the bot, move `joana\music` and `joana\cache` (saved songs) out, delete `joana`, and start again. Once the bot runs, close its window, move the two folders back, and start it again.

## Privacy

- Speech is turned into text inside the bot's container. Audio is never saved.
- The log shows what each person says, with their name. Docker keeps only the last 1 MB of it.
- Only commands leave your machine: results are posted in Discord, and songs are searched on YouTube.
- `!listen off` stops the bot listening to you and keeps you out of the log, until you use `!listen on` or the bot restarts.

## Running

| Command                        | What it does                                            |
| ------------------------------ | ------------------------------------------------------- |
| `npm start`                    | Run in the background. Restarts after a crash or reboot |
| `npm stop`                     | Stop and remove the bot                                 |
| `npm run dev`                  | Show the log and restart on code edits. Ctrl+C stops it |
| `docker compose logs --follow` | Show the log of a running bot                           |

Run `npm start` again after changing `.env`.

For developers: [PLAN.md](PLAN.md) holds the design, and `docs/` explains each part. `npm ci`, then `npm run check` checks types and `npm test` runs the tests.
