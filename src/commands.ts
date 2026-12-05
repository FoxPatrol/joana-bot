import { AudioPlayerStatus, getVoiceConnection, VoiceConnectionStatus, type VoiceConnection } from '@discordjs/voice';
import type { Message, VoiceBasedChannel } from 'discord.js';
import {
  HELP_COMMAND,
  ISO_TIME_END,
  ISO_TIME_START,
  JOIN_COMMAND,
  LAST_TRACK_PATTERN,
  LEAVE_COMMAND,
  LISTEN_COMMAND,
  LISTEN_OFF,
  LISTEN_ON,
  MAX_QUERY_LENGTH,
  NUMBER_PATTERN,
  OTHER_COMMAND,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  QUEUE_COMMAND,
  REMOVE_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
  TEXT,
  YOUTUBE_WATCH_URL,
} from './consts.ts';
import { readIntent } from './intent.ts';
import { listenerFor, optIn, optOut } from './listen.ts';
import { matches, words } from './match.ts';
import { findTrack } from './music.ts';
import { parseCommand, parseTyped } from './parse.ts';
import { blip, getPlayer, playerFor, type GuildPlayer } from './player.ts';
import type { ControlName, Track } from './types.ts';
import { connect } from './voice.ts';
import { related } from './youtube.ts';

/** Runs a typed command, such as "!play Africa". Says nothing when the message is not one. */
export async function handleCommand(message: Message<true>) {
  const command = parseTyped(message.content);
  // Other bots may use "!" too, so unknown names are ignored.
  if (!command) return;

  switch (command.name) {
    case JOIN_COMMAND:
      return join(message);
    case LEAVE_COMMAND:
      return leave(message);
    case PLAY_COMMAND:
      return play(message, command.argument);
    case PAUSE_COMMAND:
    case RESUME_COMMAND:
    case SKIP_COMMAND:
    case STOP_COMMAND: {
      const { done, reply } = controls[command.name](message.guildId);
      // A reaction is enough when it worked, and keeps the chat short.
      // Without the Add Reactions permission, the reply still says it worked.
      return done ? message.react(TEXT.doneReaction).catch(() => message.channel.send(reply)) : message.channel.send(reply);
    }
    case QUEUE_COMMAND:
      return queue(message);
    case REMOVE_COMMAND:
      return remove(message, command.argument);
    case LISTEN_COMMAND:
      return listen(message, command.argument);
    case HELP_COMMAND:
      return message.channel.send(TEXT.help);
  }
}

/** Answers and returns undefined when the member's voice channel cannot be joined. */
async function joinableChannel(message: Message<true>) {
  const channel = message.member?.voice.channel;
  if (channel?.joinable) return channel;

  await message.channel.send(channel ? TEXT.cantJoin(channel) : TEXT.joinFirst);
}

/** Current UTC time as HH:MM:SS.mmm, the same clock as the container log. */
function clock() {
  return new Date().toISOString().slice(ISO_TIME_START, ISO_TIME_END);
}

/** Joins the channel and listens there. Tells people so whenever the bot enters a channel. */
async function connectAndListen(message: Message<true>, channel: VoiceBasedChannel) {
  const { guild } = message;
  // After a restart Discord may still show the bot in the channel, so ask our own connection.
  const entering = getVoiceConnection(guild.id)?.joinConfig.channelId !== channel.id;
  const connection = await connect(channel);
  const post = (text: string) => void message.channel.send(text).catch(console.error);
  // Other bots, such as music bots, must not trigger this one.
  const listener = listenerFor(connection, (userId) => guild.members.cache.get(userId)?.user.bot === false);
  // Delay counts from the last audio packet, so a final text includes the UTTERANCE_END_MS silence wait.
  listener.onWake = (text, heardAt) => {
    const log = (event: string) => console.log(`${clock()} [${guild.name}] Spoken ${event} ${Date.now() - heardAt} ms after the speech`);
    // Set only when the utterance held a command, so "done" is never logged for talk the bot ignored.
    let name: string | undefined;
    void handleSpoken(connection, text, post, undefined, undefined, (recognized) => {
      name = recognized;
      log(`${name} recognized`);
    })
      .then(() => { if (name) log(`${name} done`); })
      .catch((error) => {
        console.error('Spoken command failed:', error);
        post(TEXT.somethingWrong);
      });
  };
  listener.onSpeech = (userId, text, heardAt) => console.log(`${clock()} [${guild.name}] ${guild.members.cache.get(userId)?.displayName}: ${text} (${Date.now() - heardAt} ms after the speech)`);
  if (entering) post(TEXT.listeningNotice);
  return connection;
}

async function join(message: Message<true>) {
  const channel = await joinableChannel(message);
  if (!channel) return;

  await connectAndListen(message, channel);
  await message.channel.send(TEXT.joined(channel));
}

async function leave(message: Message<true>) {
  const connection = getVoiceConnection(message.guildId);
  connection?.destroy();
  await message.channel.send(connection ? TEXT.left : TEXT.notInVoice);
}

async function play(message: Message<true>, query: string) {
  // Checked before the voice channel, so a missing song is reported first.
  if (!query) return message.channel.send(TEXT.playUsage);
  const channel = await joinableChannel(message);
  if (!channel) return;

  const post = (text: string) => void message.channel.send(text).catch(console.error);
  await request(
    message.guildId,
    query.slice(0, MAX_QUERY_LENGTH),
    true,
    post,
    async () => playerFor(await connectAndListen(message, channel)),
  );
}

/** Finds and adds a track, and posts once whether it plays now or waits in the queue. */
async function request(
  guildId: string, query: string, remember: boolean, post: (text: string) => void,
  openPlayer: () => Promise<GuildPlayer | undefined>, find = findTrack,
) {
  // Posted before a download, so nobody waits in silence.
  let saidPlaying: boolean | undefined;
  const track = await find(query, remember, (info) => {
    saidPlaying = !getPlayer(guildId)?.current;
    post(saidPlaying ? TEXT.downloading(info) : TEXT.queued(info));
  });
  if (!track) return post(TEXT.notFound(query));
  const player = await openPlayer();
  if (!player) return;
  // Tracks that start later are announced in the same place.
  player.announce = post;
  player.add(track);
  // The queue may have changed during the download.
  const playing = player.current === track;
  if (playing !== saidPlaying) post(playing ? TEXT.nowPlaying(track) : TEXT.queued(track));
}

/** Used by the typed commands and by spoken ones. Each returns whether it worked, and the reply. */
const controls: Record<ControlName, (guildId: string) => { done: boolean; reply: string }> = {
  [PAUSE_COMMAND]: (guildId) => {
    const audio = getPlayer(guildId)?.audio;
    // pause() returns false when the track is already paused.
    const done = !!audio?.pause() || audio?.state.status === AudioPlayerStatus.Paused;
    return { done, reply: done ? TEXT.paused : TEXT.nothingPlaying };
  },
  [RESUME_COMMAND]: (guildId) => {
    const done = !!getPlayer(guildId)?.audio.unpause();
    return { done, reply: done ? TEXT.resumed : TEXT.nothingPaused };
  },
  [SKIP_COMMAND]: (guildId) => {
    const skipped = getPlayer(guildId)?.skip();
    return { done: !!skipped, reply: skipped ? TEXT.skipped(skipped) : TEXT.nothingPlaying };
  },
  [STOP_COMMAND]: (guildId) => {
    const stopped = getPlayer(guildId)?.stop();
    return { done: !!stopped, reply: stopped ? TEXT.stopped : TEXT.nothingPlaying };
  },
};

/** The player for a spoken request. Undefined when the connection was destroyed meanwhile. */
async function spokenPlayer(connection: VoiceConnection) {
  // A player for a destroyed connection would never be cleaned up.
  if (getVoiceConnection(connection.joinConfig.guildId) !== connection) return;
  return playerFor(connection);
}

/** Runs the command in an utterance that has the wake word. Says nothing unless it is a command. */
export async function handleSpoken(
  connection: VoiceConnection, text: string, post: (text: string) => void, find = findTrack, other = related,
  recognized: (name: string) => void = () => {},
) {
  const guildId = connection.joinConfig.guildId;
  const current = getPlayer(guildId)?.current;
  let command = parseCommand(text);
  // Without a known phrase, the intent service may still hear a command.
  if (!command) {
    const paused = getPlayer(guildId)?.audio.state.status === AudioPlayerStatus.Paused;
    const heard = await readIntent(text, paused);
    // The bot may have left while the service answered, and a play would still download and post.
    if (getVoiceConnection(guildId) !== connection) return;
    // A play request starts or queues a song either way. Other commands act on the song that was loaded,
    // so they do nothing when none was, or when it ended or the bot left while the service answered.
    if (heard?.name === PLAY_COMMAND || (current && getPlayer(guildId)?.current === current)) command = heard;
  }
  // The text itself is not posted, because it may be private talk.
  if (!command) return;
  recognized(command.name);
  // Tells the speaker the command was heard, before any slow lookup.
  await blip(connection);
  if (command.name === LEAVE_COMMAND) {
    // !leave or a kick may have destroyed it during the blip, and destroying twice throws.
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    post(TEXT.left);
    return;
  }
  if (command.name === PLAY_COMMAND) {
    await request(guildId, command.query, false, post, () => spokenPlayer(connection), find);
    return;
  }
  if (command.name === REMOVE_COMMAND) {
    const player = getPlayer(guildId);
    const query = words(command.query);
    // No words, as in "Joana, remove...", would match every track.
    const named = (track: Track) => query.length > 0 && matches(query, `${track.title} ${track.artist ?? ''}`);
    if (player?.current && named(player.current)) return post(removeAt(guildId, 0)!.reply);
    let index = player?.queue.findIndex(named) ?? -1;
    // After the name search, so a song called "Última" is still removed by name.
    if (index < 0 && LAST_TRACK_PATTERN.test(command.query)) index = (player?.queue.length ?? 0) - 1;
    post(index < 0 ? TEXT.notInQueue : removeAt(guildId, index + 1)!.reply);
    return;
  }
  if (command.name === OTHER_COMMAND) {
    // Read before the skip, which ends the song and may leave the queue empty.
    const link = current?.link;
    const queueEmpty = !getPlayer(guildId)?.queue.length;
    post(controls[SKIP_COMMAND](guildId).reply);
    if (!link || !queueEmpty) return;
    // The skip worked, so a failed lookup is only logged.
    const video = await other(link).catch(console.error);
    // Someone may have picked a song, or the bot may have left, during the lookup.
    if (!video || getPlayer(guildId)?.current || getVoiceConnection(guildId) !== connection) return;
    // The watch link is a pasted link, so its title would be "YouTube video" without this.
    await request(guildId, `${YOUTUBE_WATCH_URL}${video.id}`, false, post, () => spokenPlayer(connection),
      async (query, remember, onDownload) => find(query, remember, (info) =>
        onDownload?.({ ...info, title: video.title, artist: video.artist })));
    return;
  }
  post(controls[command.name](guildId).reply);
}

async function queue(message: Message<true>) {
  const player = getPlayer(message.guildId);
  await message.channel.send(player?.current ? TEXT.queue(player.current, player.queue) : TEXT.nothingPlaying);
}

async function remove(message: Message<true>, argument: string) {
  // Plain digits only: Number() would also read "0x2" or "1e0" as a position.
  const result = NUMBER_PATTERN.test(argument) ? removeAt(message.guildId, Number(argument)) : undefined;
  if (!result) return message.channel.send(TEXT.removeUsage);
  // The reply names the song, so a missing Add Reactions permission loses nothing.
  await Promise.all([result.done && message.react(TEXT.doneReaction).catch(() => {}), message.channel.send(result.reply)]);
}

/** Takes the track at a 1-based queue position out, or skips the playing one at 0. Undefined when there is none there. */
function removeAt(guildId: string, position: number) {
  if (position === 0) return controls[SKIP_COMMAND](guildId);
  const removed = getPlayer(guildId)?.remove(position);
  return removed && { done: true, reply: TEXT.removed(removed) };
}

async function listen(message: Message<true>, argument: string) {
  const choice = argument.toLowerCase();
  if (choice === LISTEN_ON) {
    optIn(message.author.id);
    await message.channel.send(TEXT.listeningOn);
  } else if (choice === LISTEN_OFF) {
    optOut(message.author.id);
    await message.channel.send(TEXT.listeningOff);
  } else {
    await message.channel.send(TEXT.listenUsage);
  }
}
