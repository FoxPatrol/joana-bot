import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { FAST_CLIENT_ARGS, YTDLP_COMMAND } from './consts.ts';
import { download, videoId } from './youtube.ts';
import type { Video } from './types.ts';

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

const FILE_NAME = `${VIDEO_ID}.webm`;
const FILEPATH = `/downloads/${FILE_NAME}`;
const TITLE = 'Never Gonna Give You Up';
const CHANNEL = 'Rick Astley';
const FAST_LABEL = 'fast';
const DEFAULT_LABEL = 'default';
const RUNS_FAST_ONLY = [FAST_LABEL];
const RUNS_FAST_THEN_DEFAULT = [FAST_LABEL, DEFAULT_LABEL];
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const NO_OUTPUT = '';
const EXECUTABLE_MODE = 0o755;
const FAST_ARGS = FAST_CLIENT_ARGS.join(' ');
const OUTPUT = JSON.stringify({ title: TITLE, channel: CHANNEL, filepath: FILEPATH });
const VIDEO: Video = { title: TITLE, artist: CHANNEL, file: FILE_NAME };

interface FakeRun { exit: number; stdout: string }

const OK: FakeRun = { exit: EXIT_OK, stdout: OUTPUT };
const EMPTY_OK: FakeRun = { exit: EXIT_OK, stdout: NO_OUTPUT };
const FAILED: FakeRun = { exit: EXIT_FAILED, stdout: NO_OUTPUT };

let folder: string;
let logFile: string;
let originalPath: string;

beforeEach(async () => {
  originalPath = process.env.PATH ?? '';
  folder = await mkdtemp(join(tmpdir(), 'ytdlp-test-'));
  logFile = join(folder, 'runs.log');
  mock.method(console, 'error', () => {});
});

afterEach(async () => {
  mock.restoreAll();
  process.env.PATH = originalPath;
  await rm(folder, { recursive: true, force: true });
});

// Fake yt-dlp: logs "fast" when the fast client args are present, else "default".
async function installFakeYtdlp(fast: FakeRun, fallback: FakeRun): Promise<void> {
  const script = join(folder, YTDLP_COMMAND);
  await writeFile(script, `#!/bin/sh
case "$*" in
  *'${FAST_ARGS}'*)
    echo ${FAST_LABEL} >> '${logFile}'
    printf '%s' '${fast.stdout}'
    exit ${fast.exit}
    ;;
esac
echo ${DEFAULT_LABEL} >> '${logFile}'
printf '%s' '${fallback.stdout}'
exit ${fallback.exit}
`);
  await chmod(script, EXECUTABLE_MODE);
  process.env.PATH = `${folder}${delimiter}${originalPath}`;
}

async function readRuns(): Promise<string[]> {
  return (await readFile(logFile, 'utf8')).split('\n').filter(Boolean);
}

const DOWNLOAD_CASES: { title: string; fast: FakeRun; fallback: FakeRun; runs: string[]; expected: Video | undefined }[] = [
  { title: 'fast client works', fast: OK, fallback: FAILED, runs: RUNS_FAST_ONLY, expected: VIDEO },
  { title: 'fast client fails, default works', fast: FAILED, fallback: OK, runs: RUNS_FAST_THEN_DEFAULT, expected: VIDEO },
  { title: 'live or too long (exit 0, no output)', fast: EMPTY_OK, fallback: OK, runs: RUNS_FAST_ONLY, expected: undefined },
];

for (const { title, fast, fallback, runs, expected } of DOWNLOAD_CASES) {
  test(`download: ${title}`, async () => {
    await installFakeYtdlp(fast, fallback);
    assert.deepEqual(await download(VIDEO_ID, folder), expected);
    assert.deepEqual(await readRuns(), runs);
  });
}

test('download: rejects when the default run fails too', async () => {
  await installFakeYtdlp(FAILED, FAILED);
  await assert.rejects(download(VIDEO_ID, folder));
  assert.deepEqual(await readRuns(), RUNS_FAST_THEN_DEFAULT);
});
