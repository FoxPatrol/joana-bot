import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test, type TestContext } from 'node:test';
import { AudioPlayerStatus, createAudioResource, StreamType, type AudioResource } from '@discordjs/voice';
import { MAX_STATUS_LENGTH } from './consts.ts';
import { GuildPlayer, opusInputType, status } from './player.ts';
import type { Track } from './types.ts';

const GOOD_SOURCE = 'good';
const LONG_TITLE_LENGTH = 200;
const NOTE_PREFIX = '🎵 ';
const BROKEN_SOURCE = 'broken';
const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);
const BROKEN_STREAM_ERROR = 'broken stream';

const FIRST: Track = { title: 'First', source: GOOD_SOURCE };
const SECOND: Track = { title: 'Second', source: GOOD_SOURCE };
const BROKEN: Track = { title: 'broken title', source: BROKEN_SOURCE };

const NOW_PLAYING_SECOND = 'Now playing: **Second**';
const TRACK_FAILED_BROKEN = "I couldn't play **broken title**, so I skipped it.";
const ACTIVITY_TEXT = 'Invite me with !join';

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

// Collects the status texts instead of setting the Discord status. Restored after the test.
function recordStatus(t: TestContext) {
  const shown: string[] = [];
  const original = status.show;
  status.show = (text) => {
    shown.push(text);
  };
  t.after(() => {
    status.show = original;
  });
  return shown;
}

test('adding two tracks plays the first and queues the second', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  assert.equal(player.current, FIRST);
  assert.deepEqual(player.queue, [SECOND]);
  assert.deepEqual(announcements, []);
});

test('skip returns the skipped track and starts the next one', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  assert.equal(player.skip(), FIRST);
  assert.equal(player.current, SECOND);
  assert.deepEqual(announcements, [NOW_PLAYING_SECOND]);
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
  assert.deepEqual(announcements, [TRACK_FAILED_BROKEN, NOW_PLAYING_SECOND]);
  assert.equal(player.current, SECOND);
});

test('a track added after the queue ran dry starts at once', (t) => {
  const { player, announcements } = newPlayer(t);
  player.add(FIRST);
  player.skip();
  player.add(SECOND);
  assert.equal(player.current, SECOND);
  assert.deepEqual(announcements, []);
});

test('adding a track shows its title and artist as the status', (t) => {
  const shown = recordStatus(t);
  const { player } = newPlayer(t);
  player.add({ title: 'Africa', artist: 'Toto', source: GOOD_SOURCE });
  assert.deepEqual(shown, ['🎵 Africa – Toto']);
});

test('stop shows the invite text as the status', (t) => {
  const shown = recordStatus(t);
  const { player } = newPlayer(t);
  player.add(FIRST);
  player.stop();
  assert.deepEqual(shown, ['🎵 First', ACTIVITY_TEXT]);
});

test('skip shows the next track as the status', (t) => {
  const shown = recordStatus(t);
  const { player } = newPlayer(t);
  player.add(FIRST);
  player.add(SECOND);
  player.skip();
  assert.deepEqual(shown, ['🎵 First', '🎵 Second']);
});

test('a status longer than the limit is cut to the limit, keeping the prefix', (t) => {
  const shown = recordStatus(t);
  const { player } = newPlayer(t);
  player.add({ title: 'x'.repeat(LONG_TITLE_LENGTH), source: GOOD_SOURCE });
  const prefixLength = Array.from(NOTE_PREFIX).length;
  assert.equal(shown[0], NOTE_PREFIX + 'x'.repeat(MAX_STATUS_LENGTH - prefixLength));
  assert.equal(Array.from(shown[0]).length, MAX_STATUS_LENGTH);
});

const CURRENT_TRACK: Track = { title: 'Current', source: GOOD_SOURCE };
const FIRST_POSITION = 1;
const SECOND_POSITION = 2;
const NO_POSITION = 0;
const PAST_END_POSITION = 3;

const REMOVE_CASES: { position: number; removed: Track | undefined; queue: Track[] }[] = [
  { position: FIRST_POSITION, removed: FIRST, queue: [SECOND] },
  { position: SECOND_POSITION, removed: SECOND, queue: [FIRST] },
  { position: NO_POSITION, removed: undefined, queue: [FIRST, SECOND] },
  { position: PAST_END_POSITION, removed: undefined, queue: [FIRST, SECOND] },
];

for (const { position, removed, queue } of REMOVE_CASES) {
  test(`remove at position ${position}`, (t) => {
    const { player } = newPlayer(t);
    player.current = CURRENT_TRACK;
    player.add(FIRST);
    player.add(SECOND);
    assert.equal(player.remove(position), removed);
    assert.deepEqual(player.queue, queue);
  });
}

const CACHED_WEBM = 'cache/a.webm';
const UPPER_WEBM = 'music/A.WEBM';
const OGG_OPUS = 'music/a.opus';
const MP3 = 'music/a.mp3';

// An undefined input type means ffmpeg decodes the file, so the source must not be an Opus type.
const OPUS_INPUT_CASES: { name: string; source: string; inputType: StreamType | undefined }[] = [
  { name: 'a cached webm is read as WebmOpus', source: CACHED_WEBM, inputType: StreamType.WebmOpus },
  { name: 'an upper-case WEBM extension is read as WebmOpus', source: UPPER_WEBM, inputType: StreamType.WebmOpus },
  { name: 'an opus file is read as OggOpus', source: OGG_OPUS, inputType: StreamType.OggOpus },
  { name: 'an mp3 file has no input type, so ffmpeg decodes it', source: MP3, inputType: undefined },
];

for (const { name, source, inputType } of OPUS_INPUT_CASES) {
  test(name, () => {
    assert.equal(opusInputType(source), inputType);
  });
}
