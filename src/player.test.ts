import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test, type TestContext } from 'node:test';
import { AudioPlayerStatus, createAudioResource, StreamType, type AudioResource } from '@discordjs/voice';
import { GuildPlayer } from './player.ts';
import type { Track } from './types.ts';

const GOOD_SOURCE = 'good';
const BROKEN_SOURCE = 'broken';
const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);
const BROKEN_STREAM_ERROR = 'broken stream';

const FIRST: Track = { title: 'First', source: GOOD_SOURCE };
const SECOND: Track = { title: 'Second', source: GOOD_SOURCE };
const BROKEN: Track = { title: 'broken title', source: BROKEN_SOURCE };

const NOW_PLAYING_FIRST = 'Now playing: **First**';
const NOW_PLAYING_SECOND = 'Now playing: **Second**';
const NOW_PLAYING_BROKEN = 'Now playing: **broken title**';
const TRACK_FAILED_BROKEN = "I couldn't play **broken title**, so I skipped it.";

// Stays open after one silence frame, so the track never ends on its own.
function silentStream() {
  const stream = new Readable({ read() {} });
  stream.push(SILENCE_FRAME);
  return stream;
}

function brokenStream() {
  return new Readable({
    read() {
      this.destroy(new Error(BROKEN_STREAM_ERROR));
    },
  });
}

function load(source: string): AudioResource {
  const stream = source === BROKEN_SOURCE ? brokenStream() : silentStream();
  return createAudioResource(stream, { inputType: StreamType.Opus });
}

// Stops the player after the test, so nothing keeps the process alive.
function newPlayer(t: TestContext) {
  const player = new GuildPlayer(load);
  const announcements: string[] = [];
  const waiting = new Map<string, () => void>();
  player.announce = (text) => {
    announcements.push(text);
    waiting.get(text)?.();
  };
  t.after(() => player.stop());
  // Call before the event can fire. The promise resolves when `text` is announced.
  const announced = (text: string) => new Promise<void>((resolve) => waiting.set(text, resolve));
  return { player, announcements, announced };
}

test('adding two tracks plays the first and queues the second', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  assert.equal(player.current, FIRST);
  assert.deepEqual(player.queue, [SECOND]);
  assert.deepEqual(announcements, [NOW_PLAYING_FIRST]);
});

test('skip returns the skipped track and starts the next one', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  assert.equal(player.skip(), FIRST);
  assert.equal(player.current, SECOND);
  assert.deepEqual(announcements, [NOW_PLAYING_FIRST, NOW_PLAYING_SECOND]);
});

test('skip on an empty player returns undefined', (t) => {
  const { player } = newPlayer(t);
  assert.equal(player.skip(), undefined);
});

test('stop clears the queue and leaves nothing playing', (t) => {
  const { player } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  player.stop();
  assert.deepEqual(player.queue, []);
  assert.equal(player.current, undefined);
  assert.equal(player.audio.state.status, AudioPlayerStatus.Idle);
});

test('a broken track is announced and the next track starts', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { player, announcements, announced } = newPlayer(t);
  player.add(BROKEN);
  player.add(SECOND);
  await announced(NOW_PLAYING_SECOND);
  assert.deepEqual(announcements, [NOW_PLAYING_BROKEN, TRACK_FAILED_BROKEN, NOW_PLAYING_SECOND]);
  assert.equal(player.current, SECOND);
});

test('a track added after the queue ran dry starts at once', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.skip();
  player.add(SECOND);
  assert.equal(player.current, SECOND);
  assert.deepEqual(announcements, [NOW_PLAYING_FIRST, NOW_PLAYING_SECOND]);
});
