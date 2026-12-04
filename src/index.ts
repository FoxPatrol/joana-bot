import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { commands, handleCommand } from './commands.ts';
import { TEXT } from './consts.ts';
import { DISCORD_TOKEN } from './settings.ts';
import { loadTranscriber } from './transcribe.ts';
import { leaveIfAlone } from './voice.ts';

if (!DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Set it in .env.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  // Track titles come from outside, so they must not ping anyone.
  allowedMentions: { parse: [] },
});

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set(commands);
  console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.VoiceStateUpdate, ({ guild }) => leaveIfAlone(guild));

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.inCachedGuild()) return;
  try {
    await handleCommand(interaction);
  } catch (error) {
    console.error(`/${interaction.commandName} failed:`, error);
    const content = TEXT.somethingWrong;
    await (interaction.deferred
      ? interaction.editReply(content)
      : interaction.reply({ content, flags: MessageFlags.Ephemeral })
    ).catch(console.error);
  }
});

// Loading the speech model takes a while and blocks, so it must not happen while music plays.
await loadTranscriber();
await client.login(DISCORD_TOKEN);
