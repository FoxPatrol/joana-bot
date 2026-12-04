import { entersState, getVoiceConnection, joinVoiceChannel, VoiceConnectionStatus } from '@discordjs/voice';
import type { Guild, VoiceBasedChannel } from 'discord.js';
import { JOIN_TIMEOUT_MS, RECONNECT_TIMEOUT_MS } from './consts.ts';

export async function connect(channel: VoiceBasedChannel) {
  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: false,
  });
  // A repeated /join returns the same connection.
  if (!connection.listenerCount('error')) {
    connection.on('error', console.error);
    // Moving the bot to another channel reconnects by itself; being kicked does not.
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, RECONNECT_TIMEOUT_MS),
          entersState(connection, VoiceConnectionStatus.Connecting, RECONNECT_TIMEOUT_MS),
        ]);
      } catch {
        if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      }
    });
  }
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, JOIN_TIMEOUT_MS);
  } catch (error) {
    // /leave may already have destroyed it, and destroying twice throws.
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    throw error;
  }
  return connection;
}

/** Leaves when the bot's channel has no people left, only bots. */
export function leaveIfAlone(guild: Guild) {
  const channel = guild.members.me?.voice.channel;
  if (channel?.members.every((member) => member.user.bot)) getVoiceConnection(guild.id)?.destroy();
}
