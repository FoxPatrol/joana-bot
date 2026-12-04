import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_MESSAGE_LENGTH, QUEUE_PREVIEW_LENGTH, TEXT } from './consts.ts';
import type { Track } from './types.ts';

const SOURCE = 'song.mp3';
const CURRENT: Track = { title: 'Current', source: SOURCE };
const EXTRA_TRACKS = 2;
const LONG_TITLE = 'a'.repeat(MAX_MESSAGE_LENGTH);

test('queue with nothing upcoming shows only the track now playing', () => {
  assert.equal(TEXT.queue(CURRENT, []), 'Now playing: **Current**');
});

test('queue lists the preview and says how many more are left', () => {
  const upcoming = Array.from({ length: QUEUE_PREVIEW_LENGTH + EXTRA_TRACKS }, (_, index) => ({
    title: `Track ${index + 1}`,
    source: SOURCE,
  }));
  const expected = [
    'Now playing: **Current**',
    'Up next:',
    ...Array.from({ length: QUEUE_PREVIEW_LENGTH }, (_, index) => `${index + 1}. **Track ${index + 1}**`),
    `...and ${EXTRA_TRACKS} more`,
  ].join('\n');
  assert.equal(TEXT.queue(CURRENT, upcoming), expected);
});

test('queue with very long titles stays within the message limit', () => {
  const longTrack: Track = { title: LONG_TITLE, source: SOURCE };
  const text = TEXT.queue(longTrack, Array.from({ length: QUEUE_PREVIEW_LENGTH }, () => longTrack));
  assert.ok(text.length <= MAX_MESSAGE_LENGTH);
});

test('now playing names the artist and links the track', () => {
  const track: Track = { title: 'Song', artist: 'Artist', link: 'https://example.com/1', source: SOURCE };
  assert.equal(TEXT.nowPlaying(track), 'Now playing: **Song** by Artist (<https://example.com/1>)');
});

test('now playing escapes markdown in the title', () => {
  assert.equal(TEXT.nowPlaying({ title: 'a*b', source: SOURCE }), 'Now playing: **a\\*b**');
});
