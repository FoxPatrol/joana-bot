import { AudioPlayerStatus, getVoiceConnection, type VoiceConnection } from '@discordjs/voice';
import {
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type VoiceBasedChannel,
} from 'discord.js';
import {
  JOIN_COMMAND,
  LEAVE_COMMAND,
  LISTEN_COMMAND,
  LISTEN_OFF,
  LISTEN_ON,
  MAX_QUERY_LENGTH,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  QUERY_OPTION,
  QUEUE_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
  TEXT,
} from './consts.ts';
import { listenerFor, optIn, optOut } from './listen.ts';
import { findTrack } from './music.ts';
import { parseCommand } from './parse.ts';
import { getPlayer, playerFor } from './player.ts';
import type { ControlName } from './types.ts';
import { connect } from './voice.ts';

export const commands = [
  new SlashCommandBuilder().setName(JOIN_COMMAND).setDescription(TEXT.joinDescription),
  new SlashCommandBuilder().setName(LEAVE_COMMAND).setDescription(TEXT.leaveDescription),
  new SlashCommandBuilder()
    .setName(PLAY_COMMAND)
    .setDescription(TEXT.playDescription)
    .addStringOption((option) =>
      option
        .setName(QUERY_OPTION)
        .setDescription(TEXT.queryDescription)
        .setRequired(true)
        .setMaxLength(MAX_QUERY_LENGTH),
    ),
  new SlashCommandBuilder().setName(PAUSE_COMMAND).setDescription(TEXT.pauseDescription),
  new SlashCommandBuilder().setName(RESUME_COMMAND).setDescription(TEXT.resumeDescription),
  new SlashCommandBuilder().setName(SKIP_COMMAND).setDescription(TEXT.skipDescription),
  new SlashCommandBuilder().setName(STOP_COMMAND).setDescription(TEXT.stopDescription),
  new SlashCommandBuilder().setName(QUEUE_COMMAND).setDescription(TEXT.queueDescription),
  new SlashCommandBuilder()
    .setName(LISTEN_COMMAND)
    .setDescription(TEXT.listenDescription)
    .addSubcommand((command) => command.setName(LISTEN_ON).setDescription(TEXT.listenOnDescription))
    .addSubcommand((command) => command.setName(LISTEN_OFF).setDescription(TEXT.listenOffDescription)),
].map((command) => command.setContexts(InteractionContextType.Guild));

export async function handleCommand(interaction: ChatInputCommandInteraction<'cached'>) {
  switch (interaction.commandName) {
    case JOIN_COMMAND:
      return join(interaction);
    case LEAVE_COMMAND:
      return leave(interaction);
    case PLAY_COMMAND:
      return play(interaction);
    case PAUSE_COMMAND:
    case RESUME_COMMAND:
    case SKIP_COMMAND:
    case STOP_COMMAND:
      return interaction.reply(controls[interaction.commandName](interaction.guildId));
    case QUEUE_COMMAND:
      return queue(interaction);
    case LISTEN_COMMAND:
      return listen(interaction);
  }
}

/** Replies and returns undefined when the member's voice channel cannot be joined. */
async function joinableChannel(interaction: ChatInputCommandInteraction<'cached'>) {
  const channel = interaction.member.voice.channel;
  if (channel?.joinable) return channel;

  const content = channel ? TEXT.cantJoin(channel) : TEXT.joinFirst;
  await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

/** Joins the channel and listens there. Tells people so whenever the bot enters a channel. */
async function connectAndListen(interaction: ChatInputCommandInteraction<'cached'>, channel: VoiceBasedChannel) {
  const { guild } = interaction;
  // After a restart Discord may still show the bot in the channel, so ask our own connection.
  const entering = getVoiceConnection(guild.id)?.joinConfig.channelId !== channel.id;
  const connection = await connect(channel);
  const post = (text: string) => void interaction.channel?.send(text).catch(console.error);
  // Other bots, such as music bots, must not trigger this one.
  const listener = listenerFor(connection, (userId) => guild.members.cache.get(userId)?.user.bot === false);
  listener.onWake = (userId, text) => void handleSpoken(connection, userId, text, post).catch((error) => {
    console.error('Spoken command failed:', error);
    post(TEXT.somethingWrong);
  });
  listener.onSpeech = (userId, text) => console.log(`${guild.members.cache.get(userId)?.displayName}: ${text}`);
  if (entering) post(TEXT.listeningNotice);
  return connection;
}

async function join(interaction: ChatInputCommandInteraction<'cached'>) {
  const channel = await joinableChannel(interaction);
  if (!channel) return;

  await interaction.deferReply();
  await connectAndListen(interaction, channel);
  await interaction.editReply(TEXT.joined(channel));
}

async function leave(interaction: ChatInputCommandInteraction<'cached'>) {
  const connection = getVoiceConnection(interaction.guildId);
  connection?.destroy();
  await interaction.reply({
    content: connection ? TEXT.left : TEXT.notInVoice,
    flags: MessageFlags.Ephemeral,
  });
}

async function play(interaction: ChatInputCommandInteraction<'cached'>) {
  const channel = await joinableChannel(interaction);
  if (!channel) return;

  await interaction.deferReply();
  const query = interaction.options.getString(QUERY_OPTION, true);
  const track = await findTrack(query);
  if (!track) {
    await interaction.editReply(TEXT.notFound(query));
    return;
  }

  const player = playerFor(await connectAndListen(interaction, channel));
  player.announce = (text) => void interaction.channel?.send(text).catch(console.error);
  player.add(track);
  await interaction.editReply(TEXT.queued(track));
}

/** Used by the slash commands and by spoken ones. Each returns the reply. */
const controls: Record<ControlName, (guildId: string) => string> = {
  [PAUSE_COMMAND]: (guildId) => {
    const audio = getPlayer(guildId)?.audio;
    // pause() returns false when the track is already paused.
    const paused = audio?.pause() || audio?.state.status === AudioPlayerStatus.Paused;
    return paused ? TEXT.paused : TEXT.nothingPlaying;
  },
  [RESUME_COMMAND]: (guildId) => {
    const resumed = getPlayer(guildId)?.audio.unpause();
    return resumed ? TEXT.resumed : TEXT.nothingPaused;
  },
  [SKIP_COMMAND]: (guildId) => {
    const skipped = getPlayer(guildId)?.skip();
    return skipped ? TEXT.skipped(skipped) : TEXT.nothingPlaying;
  },
  [STOP_COMMAND]: (guildId) => {
    const stopped = getPlayer(guildId)?.stop();
    return stopped ? TEXT.stopped : TEXT.nothingPlaying;
  },
};

/** Runs the command in an utterance that has the wake word. */
export async function handleSpoken(
  connection: VoiceConnection, userId: string, text: string,
  post: (text: string) => void, find = findTrack,
) {
  const guildId = connection.joinConfig.guildId;
  const command = parseCommand(text);
  // The text itself is not posted, because it may be private talk.
  if (!command) {
    post(TEXT.heardName(userId));
    return;
  }
  if (command.name !== PLAY_COMMAND) {
    post(TEXT.heardCommand(userId, command.name));
    post(controls[command.name](guildId));
    return;
  }

  post(TEXT.heardCommand(userId, `play ${command.query}`));
  const track = await find(command.query, false);
  if (!track) {
    post(TEXT.notFound(command.query));
    return;
  }
  // A player for a destroyed connection would never be cleaned up.
  if (getVoiceConnection(guildId) !== connection) return;
  const player = playerFor(connection);
  player.announce = post;
  player.add(track);
  // Otherwise "Now playing" was already posted.
  if (player.current !== track) post(TEXT.queued(track));
}

async function queue(interaction: ChatInputCommandInteraction<'cached'>) {
  const player = getPlayer(interaction.guildId);
  await interaction.reply(player?.current ? TEXT.queue(player.current, player.queue) : TEXT.nothingPlaying);
}

async function listen(interaction: ChatInputCommandInteraction<'cached'>) {
  if (interaction.options.getSubcommand() === LISTEN_ON) {
    optIn(interaction.member.id);
    await interaction.reply({ content: TEXT.listeningOn, flags: MessageFlags.Ephemeral });
  } else {
    optOut(interaction.member.id);
    await interaction.reply({ content: TEXT.listeningOff, flags: MessageFlags.Ephemeral });
  }
}
