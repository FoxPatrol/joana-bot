import { ActivityType, Client, Events, GatewayIntentBits } from 'discord.js';
import { handleCommand } from './commands.ts';
import { TEXT } from './consts.ts';
import { intentModel } from './intentModel/client.ts';
import { status } from './player.ts';
import { DISCORD_TOKEN, USE_INTENT } from './settings.ts';
import { loadTranscriber } from './transcribe.ts';
import { leaveIfAlone } from './voice.ts';

if (!DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Set it in .env.');
  process.exit(1);
}

// A custom status shows `state` alone, with no "Playing" in front.
function activity(text: string) {
  return { activities: [{ name: text, type: ActivityType.Custom, state: text }] };
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    // Privileged, so it must be enabled in the Developer Portal.
    GatewayIntentBits.MessageContent,
  ],
  // Track titles come from outside, so they must not ping anyone.
  allowedMentions: { parse: [] },
  presence: activity(TEXT.activity),
});
status.show = (text) => client.user?.setPresence(activity(text));

client.once(Events.ClientReady, async (ready) => {
  // Removes the slash commands that older versions registered.
  await ready.application.commands.set([]);
  console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.VoiceStateUpdate, ({ guild }) => leaveIfAlone(guild));

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.inGuild()) return;
  try {
    await handleCommand(message);
  } catch (error) {
    console.error('Typed command failed:', error);
    await message.channel.send(TEXT.somethingWrong).catch(console.error);
  }
});

// The intent model loads in its own thread, so it can load while the speech model does.
if (USE_INTENT) intentModel.start();
// Loading the speech model takes a while and blocks, so it must not happen while music plays.
await loadTranscriber();
await client.login(DISCORD_TOKEN);
