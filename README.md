# joana-bot

A Discord music bot controlled by voice. It plays music through spoken commands and slash commands. [PLAN.md](PLAN.md) holds the design.

## Setup

Requires Docker with Compose. The type check and tests also need Node 22.12 or newer.

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under **Bot**, reset and copy the token. No privileged intents are needed.
2. Invite the bot, replacing `APP_ID` with your application ID:
   `https://discord.com/oauth2/authorize?client_id=1578399867053543537&scope=bot+applications.commands&permissions=3148800`
   (View Channels, Send Messages, Connect, Speak)
3. Run it:

   ```sh
   cp .env.example .env   # then paste the token into .env
   docker compose up --build --watch
   ```

4. Join a voice channel and type `/play` with a song name.

Songs come from the `music/` folder first, matched by filename, then from YouTube. `/play` also takes a YouTube link. Live videos and videos over an hour are refused.

Each YouTube song is saved in a Docker volume, so it is downloaded once and later requests such as "pokerface" or "poker lady gaga" find the saved copy. `docker compose down --volumes` deletes all saved songs.

If YouTube songs stop working, run the start command again. It fetches the latest `yt-dlp`, the tool that reads YouTube. Using it breaks YouTube's terms, so keep this bot private.

## Listening

The bot listens for "Joana" from everyone in its voice channel, and posts a notice saying so when it joins. Say the name and the command in one breath:

- "Joana, play Africa by Toto"
- "Joana, pause", "resume", "skip" or "stop"
- In Portuguese: "Joana, toca Garota de Ipanema", "pausa", "continua", "próxima" or "para a música"

Say English song titles with the English "play". In a Portuguese sentence the bot usually misspells them.

The bot posts the command it heard and what it did. If it heard its name but no command, it says only that.

Its log shows what each person says, with their name. It checks after each half second of speech, and prints the phrase again when its words change. `npm run dev` shows the log, and so does `docker compose logs --follow`. Docker keeps the last 1 MB of it.

Speech is turned into text inside the bot's container. Audio is never saved. Only commands leave the container: they are posted in the Discord text channel, and songs are looked up on YouTube. `/listen off` stops it listening to you, and keeps you out of the log, until you use `/listen on` or the bot restarts.

If a new command is missing in Discord, reload the app with Ctrl+R.

## Running

| Command                              | Shortcut      | What it does                                                                 |
| ------------------------------------ | ------------- | ---------------------------------------------------------------------------- |
| `docker compose up --build --watch`  | `npm run dev` | Development: shows the log, restarts on edits to `src/`, and Ctrl+C stops it |
| `docker compose up --build --detach` | `npm start`   | Deployed: runs in the background, and restarts after a crash or reboot       |
| `docker compose down`                | `npm stop`    | Stops and removes the bot                                                    |
| `docker compose logs --follow`       |               | Shows the log of a deployed bot                                              |

Run the start command again after changing `.env`.

`npm ci` installs what the checks need. `npm run check` checks types, and `npm test` runs the tests.
