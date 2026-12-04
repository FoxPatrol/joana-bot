import { entersState, getVoiceConnection, joinVoiceChannel, VoiceConnectionStatus } from '@discordjs/voice';
import {
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from 'discord.js';

export const commands = [
  new SlashCommandBuilder().setName('join').setDescription('Join your voice channel'),
  new SlashCommandBuilder().setName('leave').setDescription('Leave the voice channel'),
].map((command) => command.setContexts(InteractionContextType.Guild));

export async function handleCommand(interaction: ChatInputCommandInteraction<'cached'>) {
  if (interaction.commandName === 'join') await join(interaction);
  if (interaction.commandName === 'leave') await leave(interaction);
}

async function join(interaction: ChatInputCommandInteraction<'cached'>) {
  const channel = interaction.member.voice.channel;
  if (!channel?.joinable) {
    const content = channel ? `I can't join ${channel}.` : 'Join a voice channel first.';
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply();
  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
  });
  // A repeated /join returns the same connection.
  if (!connection.listenerCount('error')) connection.on('error', console.error);
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (error) {
    // /leave may already have destroyed it, and destroying twice throws.
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    throw error;
  }
  await interaction.editReply(`Joined ${channel}.`);
}

async function leave(interaction: ChatInputCommandInteraction<'cached'>) {
  const connection = getVoiceConnection(interaction.guildId);
  connection?.destroy();
  await interaction.reply({
    content: connection ? 'Left the voice channel.' : "I'm not in a voice channel.",
    flags: MessageFlags.Ephemeral,
  });
}
