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
import { handleCommand, handleSpoken } from './commands.ts';
import {
  LISTEN_COMMAND,
  LISTEN_OFF,
  LISTEN_ON,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  QUEUE_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
} from './consts.ts';
import { optIn } from './listen.ts';
import { getPlayer, playerFor } from './player.ts';
import type { Track } from './types.ts';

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
const HEARD_PAUSE = 'I heard "pause" from <@member-1>.';
const HEARD_PLAY = 'I heard "play Africa by Toto" from <@member-1>.';
const HEARD_NAME = 'I heard my name from <@member-1>, but no command.';
const QUEUED_AFRICA = 'Added **Africa** to the queue.';
const NOT_FOUND_AFRICA = "I couldn't find \"Africa by Toto\", or it is live or longer than an hour.";
const PAUSED = 'Paused.';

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

async function replyTo(commandName: string, channel: unknown = null, subcommand: string | null = null) {
  let content = '';
  await handleCommand({
    commandName,
    guildId: '1',
    member: { id: MEMBER_ID, voice: { channel } },
    options: { getSubcommand: () => subcommand },
    reply: async (message: string | { content: string }) => {
      content = typeof message === 'string' ? message : message.content;
    },
  } as never);
  return content;
}

test('commands explain why they cannot run', async () => {
  assert.equal(await replyTo('join'), 'Join a voice channel first.');
  assert.match(await replyTo('join', { joinable: false }), /can't join/);
  assert.equal(await replyTo('leave'), "I'm not in a voice channel.");
});

test('play asks for a voice channel first', async () => {
  assert.equal(await replyTo(PLAY_COMMAND), 'Join a voice channel first.');
});

const NO_PLAYER_REPLIES = [
  { command: PAUSE_COMMAND, reply: 'Nothing is playing.' },
  { command: SKIP_COMMAND, reply: 'Nothing is playing.' },
  { command: STOP_COMMAND, reply: 'Nothing is playing.' },
  { command: QUEUE_COMMAND, reply: 'Nothing is playing.' },
  { command: RESUME_COMMAND, reply: 'Nothing is paused.' },
];

for (const { command, reply } of NO_PLAYER_REPLIES) {
  test(`${command} says what is missing when there is no player`, async () => {
    assert.equal(await replyTo(command), reply);
  });
}

test('listen off says I stopped listening, until on or restart', async (t) => {
  t.after(() => optIn(MEMBER_ID));
  assert.equal(
    await replyTo(LISTEN_COMMAND, null, LISTEN_OFF),
    "I've stopped listening to you. This lasts until you use /listen on, or until I restart.",
  );
});

// Ends opted in, because listen on opts the member back in.
test('listen on says that speech appears in the log', async () => {
  assert.equal(
    await replyTo(LISTEN_COMMAND, null, LISTEN_ON),
    "I'm listening when you speak. What you say appears in my log with your name.",
  );
});

test('a spoken name with no command posts only that the name was heard', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, MEMBER_ID, NO_COMMAND, post);
  assert.deepEqual(posts, [HEARD_NAME]);
});

test('a spoken pause pauses the playing track and posts what it heard', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = await playingPlayer(connection);
  const { posts, post } = recorder();
  await handleSpoken(connection, MEMBER_ID, PAUSE_TEXT, post);
  assert.equal(player.audio.state.status, AudioPlayerStatus.Paused);
  assert.deepEqual(posts, [HEARD_PAUSE, PAUSED]);
});

test('a play command posts what it heard and the queued track, and queues it', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const player = playerFor(connection);
  // A current track keeps the new one queued, so no audio file is loaded.
  player.current = CURRENT_TRACK;
  const { posts, post } = recorder();
  const find = t.mock.fn(async (_query: string, _remember?: boolean) => NEW_TRACK);
  await handleSpoken(connection, MEMBER_ID, PLAY_TEXT, post, find);
  assert.deepEqual(find.mock.calls[0].arguments, [PLAY_QUERY, false]);
  assert.deepEqual(posts, [HEARD_PLAY, QUEUED_AFRICA]);
  assert.deepEqual(player.queue, [NEW_TRACK]);
});

test('a play command that finds nothing posts that it could not find the track', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, MEMBER_ID, PLAY_TEXT, post, async () => undefined);
  assert.deepEqual(posts, [HEARD_PLAY, NOT_FOUND_AFRICA]);
});

test('a connection destroyed during the search creates no player and posts nothing more', async (t) => {
  quiet(t);
  const connection = await connectionFor(t);
  const { posts, post } = recorder();
  await handleSpoken(connection, MEMBER_ID, PLAY_TEXT, post, async () => {
    connection.destroy();
    return NEW_TRACK;
  });
  assert.equal(getPlayer(GUILD_ID), undefined);
  assert.deepEqual(posts, [HEARD_PLAY]);
});
