# joana-bot

A Discord music bot controlled by voice. It can currently join and leave a voice channel. Playback and listening are planned in [PLAN.md](PLAN.md).

## Setup

Requires Node 22.12 or newer.

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under **Bot**, reset and copy the token. No privileged intents are needed.
2. Invite the bot, replacing `APP_ID` with your application ID:
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot+applications.commands&permissions=3148800`
   (View Channels, Send Messages, Connect, Speak)
3. Run it:

   ```sh
   npm install
   cp .env.example .env   # then paste the token into .env
   npm run dev
   ```

4. Join a voice channel and type `/join`.

`npm run check` checks types. `npm test` runs the tests.
