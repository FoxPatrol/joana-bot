import assert from 'node:assert/strict';
import { test } from 'node:test';
import { videoId } from './youtube.ts';

const VIDEO_ID = 'dQw4w9WgXcQ';
const MALFORMED_ID = 'too-short';
const PLAYLIST_ID = 'PLplaylist01';
const SHARE_TOKEN = 'shareToken';
const START_SECONDS = '42';
const PLAIN_TEXT = 'poker face';
const EVIL_HOST = 'youtube.com.evil.com';
const OTHER_HOST = 'example.com';

const CASES: { title: string; text: string; expected: string | undefined }[] = [
  {
    title: 'watch link with extra params',
    text: `https://www.youtube.com/watch?v=${VIDEO_ID}&list=${PLAYLIST_ID}&si=${SHARE_TOKEN}`,
    expected: VIDEO_ID,
  },
  { title: 'youtu.be link with a start time', text: `https://youtu.be/${VIDEO_ID}?t=${START_SECONDS}`, expected: VIDEO_ID },
  { title: 'shorts link', text: `https://www.youtube.com/shorts/${VIDEO_ID}`, expected: VIDEO_ID },
  { title: 'music.youtube.com link', text: `https://music.youtube.com/watch?v=${VIDEO_ID}`, expected: VIDEO_ID },
  { title: 'plain text', text: PLAIN_TEXT, expected: undefined },
  { title: 'another host with a v param', text: `https://${OTHER_HOST}/watch?v=${VIDEO_ID}`, expected: undefined },
  { title: 'a host that only starts with youtube.com', text: `https://${EVIL_HOST}/watch?v=${VIDEO_ID}`, expected: undefined },
  { title: 'a malformed video ID', text: `https://www.youtube.com/watch?v=${MALFORMED_ID}`, expected: undefined },
];

for (const { title, text, expected } of CASES) {
  test(`videoId: ${title}`, () => {
    assert.equal(videoId(text), expected);
  });
}
