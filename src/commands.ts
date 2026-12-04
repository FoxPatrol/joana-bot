import { AudioPlayerStatus, getVoiceConnection } from '@discordjs/voice';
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
import { getPlayer, playerFor } from './player.ts';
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
      return pause(interaction);
    case RESUME_COMMAND:
      return resume(interaction);
    case SKIP_COMMAND:
      return skip(interaction);
    case STOP_COMMAND:
      return stop(interaction);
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
  listener.onWake = (userId) => post(TEXT.heardName(userId));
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

async function pause(interaction: ChatInputCommandInteraction<'cached'>) {
  const audio = getPlayer(interaction.guildId)?.audio;
  // pause() returns false when the track is already paused.
  const paused = audio?.pause() || audio?.state.status === AudioPlayerStatus.Paused;
  await interaction.reply(paused ? TEXT.paused : TEXT.nothingPlaying);
}

async function resume(interaction: ChatInputCommandInteraction<'cached'>) {
  const resumed = getPlayer(interaction.guildId)?.audio.unpause();
  await interaction.reply(resumed ? TEXT.resumed : TEXT.nothingPaused);
}

async function skip(interaction: ChatInputCommandInteraction<'cached'>) {
  const skipped = getPlayer(interaction.guildId)?.skip();
  await interaction.reply(skipped ? TEXT.skipped(skipped) : TEXT.nothingPlaying);
}

async function stop(interaction: ChatInputCommandInteraction<'cached'>) {
  const stopped = getPlayer(interaction.guildId)?.stop();
  await interaction.reply(stopped ? TEXT.stopped : TEXT.nothingPlaying);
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
