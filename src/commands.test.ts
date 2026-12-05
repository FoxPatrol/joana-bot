import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { test, type TestContext } from 'node:test';
import {
  AudioPlayerStatus,
  createAudioResource,
  joinVoiceChannel,
  StreamType,
  VoiceConnectionStatus,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Message } from 'discord.js';
import { handleCommand, handleSpoken } from './commands.ts';
import {
  HELP_COMMAND,
  JOIN_COMMAND,
  LEAVE_COMMAND,
  LISTEN_COMMAND,
  LISTEN_OFF,
  LISTEN_ON,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  QUEUE_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
  YOUTUBE_WATCH_URL,
} from './consts.ts';
import { intentModel } from './intentModel/client.ts';
import { optIn } from './listen.ts';
import { getPlayer, playerFor, type GuildPlayer } from './player.ts';
import type { Track, TrackInfo } from './types.ts';

const MEMBER_ID = 'member-1';
const GUILD_ID = '1';
const CHANNEL_ID = 'channel-1';
const NO_COMMAND = 'Joana, the weather is nice.';
const PLAY_TEXT = 'Joana play Africa by Toto.';
const PLAY_QUERY = 'Africa by Toto';
const PAUSE_TEXT = 'Joana, pausa a música.';
const TRACK_SOURCE = 'africa.webm';
const NEW_TRACK: Track = { title: 'Africa', source: TRACK_SOURCE };
const CURRENT_TRACK: Track = { title: 'Current', source: 'current.webm' };
const DOWNLOAD_INFO: TrackInfo = { title: 'Africa' };
const NOW_PLAYING_AFRICA = 'Now playing: **Africa**';
const DOWNLOADING_AFRICA = 'Now playing: **Africa** - downloading music, will start in a few seconds.';
const QUEUED_AFRICA = 'Added **Africa** to the queue.';
const NOT_FOUND_AFRICA = "I couldn't find \"Africa by Toto\", or it is live or longer than an hour.";
const PAUSED = 'Paused.';
const LEFT_TEXT = 'Left the voice channel.';
const LEAVE_TEXT = 'Joana, leave.';
const UNJOINABLE_CHANNEL_NAME = 'Lobby';
const TYPED_PLAY_AFRICA = `!${PLAY_COMMAND} Africa`;
const TYPED_LISTEN_UNKNOWN = `!${LISTEN_COMMAND} maybe`;
const ORDINARY_TEXT = 'play Africa';
const UNKNOWN_COMMAND_TEXT = '!dance';
const CURRENT_VIDEO_ID = 'current-1';
const CURRENT_LINK = `${YOUTUBE_WATCH_URL}${CURRENT_VIDEO_ID}`;
const CURRENT_LINK_TRACK: Track = { ...CURRENT_TRACK, link: CURRENT_LINK };
const RELATED_VIDEO_ID = 'related-1';
const RELATED_TITLE = 'Related Song';
const RELATED_ARTIST = 'Related Artist';
const RELATED_VIDEO = { id: RELATED_VIDEO_ID, title: RELATED_TITLE, artist: RELATED_ARTIST };
const RELATED_WATCH_LINK = `${YOUTUBE_WATCH_URL}${RELATED_VIDEO_ID}`;
const SKIPPED_CURRENT = 'Skipped **Current**.';
const SKIPPED_CURRENT_WITH_LINK = `Skipped **Current** (<${CURRENT_LINK}>).`;
const DOWNLOADING_RELATED = `Now playing: **${RELATED_TITLE}** by ${RELATED_ARTIST} - downloading music, will start in a few seconds.`;
const MODEL_CONFIDENCE = 0.9;
const OTHER_SONG_LABEL = 'play a different song';
const EVERYDAY_LABEL = 'everyday conversation';
const PLAY_SPECIFIC_SONG_LABEL = 'play a specific song or artist';
const YOUNG_BLOOD_TEXT = 'Joana, add young blood.';
const YOUNG_BLOOD_QUERY = 'young blood';
const BAD_SONG_TEXT = 'Joana, this song is bad';
const OTHER_TEXT = 'Joana, put something else.';
const DONE_REACTION = '✅';
const REACT_ERROR = 'Missing Add Reactions permission';
const HELP_HEADING = '**Commands**';
const HELP_JOIN_LINE = '`!join`';
const REMOVE_NO_ARGUMENT_TEXT = '!rm';
const REMOVE_NOT_A_NUMBER_TEXT = '!rm abc';
const REMOVE_FIRST_TEXT = '!rm 1';
const REMOVE_ZERO_TEXT = '!remove 0';
const NOTHING_PLAYING_REPLY = 'Nothing is playing.';
const FIRST_TITLE = 'A';
const SECOND_TITLE = 'B';
const FIRST_SOURCE = 'first.webm';
const SECOND_SOURCE = 'second.webm';
const QUEUED_FIRST: Track = { title: FIRST_TITLE, source: FIRST_SOURCE };
const QUEUED_SECOND: Track = { title: SECOND_TITLE, source: SECOND_SOURCE };
const REMOVE_USAGE_CASES = [REMOVE_NO_ARGUMENT_TEXT, REMOVE_NOT_A_NUMBER_TEXT, REMOVE_FIRST_TEXT];
// With a queue of two: Number() reads "0x2" as 2, and 3 is out of range. 0 is a skip now, see below.
const REMOVE_INVALID_CASES = [REMOVE_NOT_A_NUMBER_TEXT, '!rm 0x2', '!rm 3'];
const REMOVE_USAGE_REPLY = 'Use `!remove <number>` with a number from `!queue`.';
const REMOVE_AMOR_TEXT = 'Joana remove a música Amor de Tia';
const REMOVE_AFRICA_TEXT = 'Joana remove Africa';
// The name is only punctuation, so the query has no words.
const REMOVE_NO_NAME_TEXT = 'Joana, remove a música ...';
const YOUNGBLOOD_TITLE = 'Youngblood';
const YOUNGBLOOD_SOURCE = 'youngblood.webm';
const AMOR_TITLE = 'Amor de Tia 💖 Uma Música Linda';
const AMOR_SOURCE = 'amor.webm';
const QUEUED_YOUNGBLOOD: Track = { title: YOUNGBLOOD_TITLE, source: YOUNGBLOOD_SOURCE };
const QUEUED_AMOR: Track = { title: AMOR_TITLE, source: AMOR_SOURCE };
const REMOVED_AMOR_REPLY = 'Removed **Amor de Tia 💖 Uma Música Linda** from the queue.';
const NOT_IN_QUEUE_REPLY = 'No song in the queue has that name.';
const LAST_REMOVE_CASES = [
  'Joana, remove last one',
  'Joana, remove the last song',
  'Joana, remove a ultima',
  'Joana, retira a última música da fila',
  'Joana, remove o último',
];
const SKIPPED_AMOR_REPLY = 'Skipped **Amor de Tia 💖 Uma Música Linda**.';

// Stays open after one silence frame, so the track never ends on its own.
const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);
function silentStream() {
  const stream = new Readable({ read() {} });
  stream.push(SILENCE_FRAME);
  return stream;
}

function quiet(t: TestContext) {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
}

function recorder() {
  const posts: string[] = [];
  return { posts, post: (text: string) => void posts.push(text) };
}

// Replaces the model, so it answers with this label and confidence. `during` runs first.
function answerWith(t: TestContext, label: string, confidence: number, during?: () => void) {
  return t.mock.method(intentModel, 'classify', async () => {
    during?.();
    return { label, confidence, song: null };
  });
}

// Like add, but without loading audio, so no ffmpeg runs.
function keepAudioOff(t: TestContext, player: GuildPlayer) {
  t.mock.method(player, 'add', (track: Track) => {
    player.queue.push(track);
    if (!player.current) player.current = player.queue.shift();
  });
}

// Registered with the library, so getVoiceConnection finds it. Destroyed after the test, unless the test did it.
async function connectionFor(t: TestContext): Promise<VoiceConnection> {
  const connection = joinVoiceChannel({
    channelId: CHANNEL_ID,
    guildId: GUILD_ID,
    adapterCreator: () => ({ sendPayload: () => true, destroy() {} }),
  });
  t.after(() => {
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
  });
  return connection;
}

async function playingPlayer(connection: VoiceConnection) {
  const player = playerFor(connection);
  const playing = once(player.audio, AudioPlayerStatus.Playing);
  player.audio.play(createAudioResource(silentStream(), { inputType: StreamType.Opus }));
  await playing;
  return player;
}

// Records every post and reaction, so a test sees all the replies a message gets.
// Pass `react` to replace the recording reaction, e.g. one that rejects.
async function sendTo(content: string, channel: unknown = null, react?: (emoji: string) => Promise<unknown>) {
  const posts: string[] = [];
  const reactions: string[] = [];
  await handleCommand({
    content,
    guildId: GUILD_ID,
    author: { id: MEMBER_ID },
    member: { voice: { channel } },
    guild: { id: GUILD_ID },
    channel: { send: async (text: string) => void posts.push(text) },
    react: react ?? (async (emoji: string) => void reactions.push(emoji)),
  } as unknown as Message<true>);
  return { posts, reactions };
}

async function replyTo(content: string, channel: unknown = null): Promise<string[]> {
  return (await sendTo(content, channel)).posts;
}

test('join says to join a voice channel first', async () => {
  assert.deepEqual(await replyTo(`!${JOIN_COMMAND}`), ['Join a voice channel first.']);
});

test('join says it cannot join an unjoinable channel', async () => {
  const channel = { joinable: false, toString: () => UNJOINABLE_CHANNEL_NAME };
  assert.deepEqual(await replyTo(`!${JOIN_COMMAND}`, channel), [`I can't join ${UNJOINABLE_CHANNEL_NAME}.`]);
});

test('leave says it is not in a voice channel', async () => {
  assert.deepEqual(await replyTo(`!${LEAVE_COMMAND}`), ["I'm not in a voice channel."]);
});

test('play asks for a voice channel first', async () => {
  assert.deepEqual(await replyTo(TYPED_PLAY_AFRICA), ['Join a voice channel first.']);
});

test('play without a song says how to add one', async () => {
  assert.deepEqual(
    await replyTo(`!${PLAY_COMMAND}`),
    ['Add a song title, artist or YouTube link, such as `!play Africa`.'],
  );
});

test(`${QUEUE_COMMAND} says what is missing when there is no player`, async () => {
  assert.deepEqual(await replyTo(`!${QUEUE_COMMAND}`), ['Nothing is playing.']);
});

const CONTROL_NOTHING_REPLIES = [
  { command: PAUSE_COMMAND, reply: 'Nothing is playing.' },
  { command: SKIP_COMMAND, reply: 'Nothing is playing.' },
  { command: STOP_COMMAND, reply: 'Nothing is playing.' },
  { command: RESUME_COMMAND, reply: 'Nothing is paused.' },
];

for (const { command, reply } of CONTROL_NOTHING_REPLIES) {
  test(`${command} says what is missing, with no reaction, when there is no player`, async () => {
    const { posts, reactions } = await sendTo(`!${command}`);
    assert.deepEqual(posts, [reply]);
    assert.deepEqual(reactions, []);
  });
}

test('help lists the commands', async () => {
  const [text] = await replyTo(`!${HELP_COMMAND}`);
  assert.ok(text.startsWith(HELP_HEADING));
  assert.ok(text.includes(HELP_JOIN_LINE));
});

const LISTEN_USAGE_REPLY = 'Use `!listen on` or `!listen off`.';

for (const content of [`!${LISTEN_COMMAND}`, TYPED_LISTEN_UNKNOWN]) {
  test(`"${content}" says how to listen`, async () => {
    assert.deepEqual(await replyTo(content), [LISTEN_USAGE_REPLY]);
  });
}

test('listen off says I stopped listening, until on or restart', async (t) => {
  t.after(() => optIn(MEMBER_ID));
  assert.deepEqual(
    await replyTo(`!${LISTEN_COMMAND} ${LISTEN_OFF}`),
    ["I've stopped listening to you. This lasts until you use !listen on, or until I restart."],
  );
});

// Ends opted in, because listen on opts the member back in.
test('listen on says that speech appears in the log', async () => {
  assert.deepEqual(
    await replyTo(`!${LISTEN_COMMAND} ${LISTEN_ON}`),
    ["I'm listening when you speak. What you say appears in my log with your name."],
  );
});

const IGNORED_MESSAGES = [
  { name: 'ordinary text', content: ORDINARY_TEXT },
  { name: 'an unknown command', content: UNKNOWN_COMMAND_TEXT },
];

for (const { name, content } of IGNORED_MESSAGES) {
  test(`${name} posts nothing`, async () => {
    assert.deepEqual(await replyTo(content), []);
  });
}

test('a spoken name with no command posts nothing', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, NO_COMMAND, post);
  assert.deepEqual(posts, []);
});

test('a spoken pause pauses the playing track and posts only that it paused', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = await playingPlayer(connection);
  const { posts, post } = recorder();
  await handleSpoken(connection, PAUSE_TEXT, post);
  assert.equal(player.audio.state.status, AudioPlayerStatus.Paused);
  assert.deepEqual(posts, [PAUSED]);
});

test('a spoken leave destroys the connection and posts that it left', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, LEAVE_TEXT, post);
  assert.equal(connection.state.status, VoiceConnectionStatus.Destroyed);
  assert.deepEqual(posts, [LEFT_TEXT]);
});

const RECOGNIZED_CASES: {
  name: string;
  text: string;
  setup?: (t: TestContext, connection: VoiceConnection) => unknown;
  names: string[];
}[] = [
  {
    name: 'a known command calls recognized once with its name',
    text: PAUSE_TEXT,
    setup: (_t, connection) => playingPlayer(connection),
    names: [PAUSE_COMMAND],
  },
  {
    name: 'a wake-word phrase with no command never calls recognized',
    text: NO_COMMAND,
    setup: (t) => answerWith(t, EVERYDAY_LABEL, MODEL_CONFIDENCE),
    names: [],
  },
];

for (const { name, text, setup, names } of RECOGNIZED_CASES) {
  test(name, async (t) => {
    quiet(t);
    const connection = await connectionFor(t);
    await setup?.(t, connection);
    const recognized: string[] = [];
    await handleSpoken(connection, text, recorder().post, undefined, undefined, (heard) => void recognized.push(heard));
    assert.deepEqual(recognized, names);
  });
}

const PLAY_CASES: {
  name: string;
  current?: Track;
  download: boolean;
  during?: (player: GuildPlayer) => void;
  posts: string[];
  queue: Track[];
}[] = [
  { name: 'a saved song plays at once when nothing plays', download: false, posts: [NOW_PLAYING_AFRICA], queue: [] },
  { name: 'a download says it will start soon when nothing plays', download: true, posts: [DOWNLOADING_AFRICA], queue: [] },
  { name: 'a saved song is queued when something plays', current: CURRENT_TRACK, download: false, posts: [QUEUED_AFRICA], queue: [NEW_TRACK] },
  { name: 'a download is queued when something plays', current: CURRENT_TRACK, download: true, posts: [QUEUED_AFRICA], queue: [NEW_TRACK] },
  {
    name: 'a download says it will start soon, then is queued when another track starts during it',
    download: true,
    during: (player) => {
      player.current = CURRENT_TRACK;
    },
    posts: [DOWNLOADING_AFRICA, QUEUED_AFRICA],
    queue: [NEW_TRACK],
  },
  {
    name: 'a download is queued, then plays when the current track ends during it',
    current: CURRENT_TRACK,
    download: true,
    during: (player) => {
      player.current = undefined;
    },
    posts: [QUEUED_AFRICA, NOW_PLAYING_AFRICA],
    queue: [],
  },
];

for (const { name, current, download, during, posts: expected, queue } of PLAY_CASES) {
  test(`play: ${name}`, async (t) => {
    quiet(t);
    const connection = await connectionFor(t);
    const player = playerFor(connection);
    player.current = current;
    keepAudioOff(t, player);
    const find = t.mock.fn(async (_query: string, _remember?: boolean, onDownload?: (info: TrackInfo) => void) => {
      if (download) onDownload?.(DOWNLOAD_INFO);
      during?.(player);
      return NEW_TRACK;
    });
    const { posts, post } = recorder();
    await handleSpoken(connection, PLAY_TEXT, post, find);
    const [query, remember] = find.mock.calls[0].arguments;
    assert.equal(query, PLAY_QUERY);
    assert.equal(remember, false);
    assert.deepEqual(posts, expected);
    assert.deepEqual(player.queue, queue);
  });
}

test('a play command that finds nothing posts that it could not find the track', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, PLAY_TEXT, post, async () => undefined);
  assert.deepEqual(posts, [NOT_FOUND_AFRICA]);
});

test('a connection destroyed during the search creates no player and posts nothing', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, PLAY_TEXT, post, async () => {
    connection.destroy();
    return NEW_TRACK;
  });
  assert.equal(getPlayer(GUILD_ID), undefined);
  assert.deepEqual(posts, []);
});

test('a phrase with no command pattern skips the song when the model hears a bad song', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  playerFor(connection).current = CURRENT_TRACK;
  answerWith(t, OTHER_SONG_LABEL, MODEL_CONFIDENCE);
  const { posts, post } = recorder();
  await handleSpoken(connection, BAD_SONG_TEXT, post);
  assert.deepEqual(posts, [SKIPPED_CURRENT]);
});

test('an other-song request heard by the model posts nothing when nothing plays', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  answerWith(t, OTHER_SONG_LABEL, MODEL_CONFIDENCE);
  const { posts, post } = recorder();
  await handleSpoken(connection, BAD_SONG_TEXT, post);
  assert.deepEqual(posts, []);
});

test('a play request heard by the model starts its song when nothing plays', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  keepAudioOff(t, player);
  answerWith(t, PLAY_SPECIFIC_SONG_LABEL, MODEL_CONFIDENCE);
  const find = t.mock.fn(async (_query: string) => NEW_TRACK);
  const { post } = recorder();
  await handleSpoken(connection, YOUNG_BLOOD_TEXT, post, find);
  assert.equal(find.mock.calls[0].arguments[0], YOUNG_BLOOD_QUERY);
  assert.equal(getPlayer(GUILD_ID)?.current, NEW_TRACK);
});

test('a play request heard by the model does nothing when the bot left during the answer', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  answerWith(t, PLAY_SPECIFIC_SONG_LABEL, MODEL_CONFIDENCE, () => connection.destroy());
  const find = t.mock.fn(async (_query: string) => NEW_TRACK);
  const { posts, post } = recorder();
  await handleSpoken(connection, YOUNG_BLOOD_TEXT, post, find);
  assert.equal(find.mock.callCount(), 0);
  assert.equal(getPlayer(GUILD_ID), undefined);
  assert.deepEqual(posts, []);
});

test('"put something else" with an empty queue plays a related video named after it', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = CURRENT_LINK_TRACK;
  keepAudioOff(t, player);
  const other = t.mock.fn(async () => RELATED_VIDEO);
  const find = t.mock.fn(async (_query: string, _remember?: boolean, onDownload?: (info: TrackInfo) => void) => {
    onDownload?.(DOWNLOAD_INFO);
    return NEW_TRACK;
  });
  const { posts, post } = recorder();
  await handleSpoken(connection, OTHER_TEXT, post, find, other);
  assert.deepEqual(other.mock.calls[0].arguments, [CURRENT_LINK]);
  const [query, remember] = find.mock.calls[0].arguments;
  assert.equal(query, RELATED_WATCH_LINK);
  assert.equal(remember, false);
  assert.deepEqual(posts, [SKIPPED_CURRENT_WITH_LINK, DOWNLOADING_RELATED]);
});

test('"put something else" with a track that has no link only skips', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  playerFor(connection).current = CURRENT_TRACK;
  const other = t.mock.fn(async () => RELATED_VIDEO);
  const find = t.mock.fn(async () => undefined);
  const { posts, post } = recorder();
  await handleSpoken(connection, OTHER_TEXT, post, find, other);
  assert.equal(other.mock.callCount(), 0);
  assert.deepEqual(posts, [SKIPPED_CURRENT]);
});

test('"put something else" with a queued song looks for no related video', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = CURRENT_LINK_TRACK;
  player.queue.push(NEW_TRACK);
  const other = t.mock.fn(async () => RELATED_VIDEO);
  const { posts, post } = recorder();
  await handleSpoken(connection, OTHER_TEXT, post, undefined, other);
  assert.equal(other.mock.callCount(), 0);
  assert.deepEqual(posts, [SKIPPED_CURRENT_WITH_LINK]);
});

test('a song that changes while the model answers is not skipped', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = CURRENT_TRACK;
  answerWith(t, OTHER_SONG_LABEL, MODEL_CONFIDENCE, () => {
    player.current = NEW_TRACK;
  });
  const { posts, post } = recorder();
  await handleSpoken(connection, BAD_SONG_TEXT, post);
  assert.equal(player.current, NEW_TRACK);
  assert.deepEqual(posts, []);
});

test('a play request heard by the model gives its song name to find', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  playerFor(connection).current = CURRENT_TRACK;
  answerWith(t, PLAY_SPECIFIC_SONG_LABEL, MODEL_CONFIDENCE);
  const find = t.mock.fn(async (_query: string) => undefined);
  const { post } = recorder();
  await handleSpoken(connection, YOUNG_BLOOD_TEXT, post, find);
  assert.equal(find.mock.calls[0].arguments[0], YOUNG_BLOOD_QUERY);
});

test('a spoken remove takes out the matching track and leaves the rest of the queue', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.queue.push(QUEUED_YOUNGBLOOD, QUEUED_AMOR);
  const { posts, post } = recorder();
  await handleSpoken(connection, REMOVE_AMOR_TEXT, post);
  assert.deepEqual(player.queue, [QUEUED_YOUNGBLOOD]);
  assert.deepEqual(posts, [REMOVED_AMOR_REPLY]);
});

test('a spoken remove of the playing song skips it', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = QUEUED_AMOR;
  player.queue.push(QUEUED_YOUNGBLOOD);
  const { posts, post } = recorder();
  await handleSpoken(connection, REMOVE_AMOR_TEXT, post);
  assert.deepEqual(posts, [SKIPPED_AMOR_REPLY]);
  assert.deepEqual(player.queue, [QUEUED_YOUNGBLOOD]);
});

test('a spoken remove with no match leaves the queue and says no song matches', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.queue.push(QUEUED_YOUNGBLOOD, QUEUED_AMOR);
  const { posts, post } = recorder();
  await handleSpoken(connection, REMOVE_AFRICA_TEXT, post);
  assert.deepEqual(player.queue, [QUEUED_YOUNGBLOOD, QUEUED_AMOR]);
  assert.deepEqual(posts, [NOT_IN_QUEUE_REPLY]);
});

test('a spoken remove with no song name changes nothing', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = QUEUED_AMOR;
  player.queue.push(QUEUED_YOUNGBLOOD);
  const { posts, post } = recorder();
  await handleSpoken(connection, REMOVE_NO_NAME_TEXT, post);
  assert.deepEqual(posts, [NOT_IN_QUEUE_REPLY]);
  assert.deepEqual(player.current, QUEUED_AMOR);
  assert.deepEqual(player.queue, [QUEUED_YOUNGBLOOD]);
});

for (const text of LAST_REMOVE_CASES) {
  test(`a spoken remove of "${text}" takes out the last track of the queue`, async (t) => {
    quiet(t);
    const connection = await connectionFor(t);
    const player = playerFor(connection);
    player.current = CURRENT_TRACK;
    player.queue.push(QUEUED_YOUNGBLOOD, QUEUED_AMOR);
    const { posts, post } = recorder();
    await handleSpoken(connection, text, post);
    assert.deepEqual(player.queue, [QUEUED_YOUNGBLOOD]);
    assert.deepEqual(posts, [REMOVED_AMOR_REPLY]);
  });
}

test('a spoken remove of the last track with an empty queue keeps the playing song', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.current = CURRENT_TRACK;
  const { posts, post } = recorder();
  await handleSpoken(connection, LAST_REMOVE_CASES[0], post);
  assert.deepEqual(posts, [NOT_IN_QUEUE_REPLY]);
  assert.deepEqual(player.current, CURRENT_TRACK);
});

test('a spoken remove of a song named like "last" takes out that song, not the last one', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.queue.push({ ...QUEUED_YOUNGBLOOD, title: 'Última' }, QUEUED_AMOR);
  const { posts, post } = recorder();
  await handleSpoken(connection, 'Joana, remove última', post);
  assert.deepEqual(player.queue, [QUEUED_AMOR]);
  assert.deepEqual(posts, ['Removed **Última** from the queue.']);
});

test('a typed pause that works reacts and posts nothing', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  await playingPlayer(connection);
  const { posts, reactions } = await sendTo(`!${PAUSE_COMMAND}`);
  assert.deepEqual(reactions, [DONE_REACTION]);
  assert.deepEqual(posts, []);
});

test('a typed pause that works but cannot react posts the reply instead', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  await playingPlayer(connection);
  const { posts } = await sendTo(`!${PAUSE_COMMAND}`, null, () => Promise.reject(new Error(REACT_ERROR)));
  assert.deepEqual(posts, [PAUSED]);
});

for (const text of REMOVE_USAGE_CASES) {
  test(`remove replies with usage for "${text}" when there is no player`, async () => {
    assert.deepEqual(await replyTo(text), [REMOVE_USAGE_REPLY]);
  });
}

for (const text of REMOVE_INVALID_CASES) {
  test(`remove replies with usage for "${text}" and keeps the queue`, async (t) => {
    const connection = await connectionFor(t);
    const player = playerFor(connection);
    player.queue.push(QUEUED_FIRST, QUEUED_SECOND);
    assert.deepEqual(await replyTo(text), [REMOVE_USAGE_REPLY]);
    assert.deepEqual(player.queue, [QUEUED_FIRST, QUEUED_SECOND]);
    connection.destroy();
  });
}

test('remove takes the track at the position and leaves the rest of the queue', async (t) => {
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.queue.push(QUEUED_FIRST, QUEUED_SECOND);
  const { posts, reactions } = await sendTo(REMOVE_FIRST_TEXT);
  assert.deepEqual(posts, ['Removed **A** from the queue.']);
  assert.deepEqual(reactions, [DONE_REACTION]);
  assert.deepEqual(player.queue, [QUEUED_SECOND]);
  connection.destroy();
});

test('remove that cannot react still removes and replies', async (t) => {
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  player.queue.push(QUEUED_FIRST, QUEUED_SECOND);
  const { posts } = await sendTo(REMOVE_FIRST_TEXT, null, () => Promise.reject(new Error(REACT_ERROR)));
  assert.deepEqual(posts, ['Removed **A** from the queue.']);
  assert.deepEqual(player.queue, [QUEUED_SECOND]);
  connection.destroy();
});

test('remove 0 skips the playing track and posts the skip reply', async (t) => {
  const connection = await connectionFor(t);
  playerFor(connection).current = CURRENT_TRACK;
  const { posts } = await sendTo(REMOVE_ZERO_TEXT);
  assert.deepEqual(posts, [SKIPPED_CURRENT]);
});

test('remove 0 says nothing is playing when there is no player', async () => {
  assert.deepEqual(await replyTo(REMOVE_ZERO_TEXT), [NOTHING_PLAYING_REPLY]);
});
