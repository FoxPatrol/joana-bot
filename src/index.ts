import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { commands, handleCommand } from './commands.ts';

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing. Set it in .env.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, async (ready) => {
  await ready.application.commands.set(commands);
  console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.inCachedGuild()) return;
  try {
    await handleCommand(interaction);
  } catch (error) {
    console.error(`/${interaction.commandName} failed:`, error);
    const content = 'Something went wrong.';
    await (interaction.deferred
      ? interaction.editReply(content)
      : interaction.reply({ content, flags: MessageFlags.Ephemeral })
    ).catch(console.error);
  }
});

await client.login(process.env.DISCORD_TOKEN);
