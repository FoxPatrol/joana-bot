import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FFMPEG_COMMAND } from './consts.ts';
import { silenceBounds, trimSilence } from './trim.ts';

const hasFfmpeg = spawnSync(FFMPEG_COMMAND, ['-version']).status === 0;
// Generated song: 3 s silence, 3 s tone, 1 s silence, 3 s tone, 4 s silence. Trimmed to 1 s of each end silence it is 9 s.
const TRIMMED_MIN_S = 8.8;
const TRIMMED_MAX_S = 9.3;

const CASES: { title: string; log: string; expected: { start: number; end: number } | undefined }[] = [
  {
    title: 'leading and trailing silence',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 0',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 2.5 | silence_duration: 2.5',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 9.25',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 14 | silence_duration: 4.75',
    ].join('\n'),
    expected: { start: 1.5, end: 10.25 },
  },
  {
    title: 'loud start keeps everything from 0',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 5',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 6.00704 | silence_duration: 1.00704',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 9',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 14 | silence_duration: 5',
    ].join('\n'),
    expected: { start: 0, end: 10 },
  },
  {
    title: 'mid-song silence is ignored',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 0',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 2 | silence_duration: 2',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 5',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 6 | silence_duration: 1',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 9',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 13 | silence_duration: 4',
    ].join('\n'),
    expected: { start: 1, end: 10 },
  },
  {
    title: 'only the pad silence, so the song ends loud',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 12',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 13 | silence_duration: 1',
    ].join('\n'),
    expected: { start: 0, end: 13 },
  },
  {
    title: 'leading silence shorter than the kept second starts at 0',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 0',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 0.5 | silence_duration: 0.5',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 9',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 14 | silence_duration: 5',
    ].join('\n'),
    expected: { start: 0, end: 10 },
  },
  {
    title: 'whole file silent',
    log: [
      '[silencedetect @ 0x55d0c1a2b3c0] silence_start: 0.007',
      '[silencedetect @ 0x55d0c1a2b3c0] silence_end: 14 | silence_duration: 13.993',
    ].join('\n'),
    expected: undefined,
  },
  {
    title: 'no silences',
    log: 'Input #0, matroska,webm, from song.webm:\n  Duration: 00:00:13.00, start: 0.000000, bitrate: 128 kb/s',
    expected: undefined,
  },
];

for (const { title, log, expected } of CASES) {
  test(`silenceBounds: ${title}`, () => {
    assert.deepEqual(silenceBounds(log), expected);
  });
}

/** The length of a file, from the Duration line ffmpeg prints before it fails on having no output. */
function durationSeconds(file: string): number {
  const { stderr } = spawnSync(FFMPEG_COMMAND, ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const match = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr);
  assert.ok(match, stderr);
  const [, hours, minutes, seconds] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

test('trimSilence cuts the leading and trailing silence to 1 s and keeps the pause in the middle', { skip: !hasFfmpeg }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'trim-test-'));
  try {
    const file = join(folder, 'song.webm');
    const generated = spawnSync(FFMPEG_COMMAND, [
      '-v', 'error',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=3',
      '-f', 'lavfi', '-i', 'sine=f=440:d=3:r=48000',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=1',
      '-f', 'lavfi', '-i', 'sine=f=440:d=3:r=48000',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=4',
      '-filter_complex', '[1]aformat=channel_layouts=stereo[a];[3]aformat=channel_layouts=stereo[b];[0][a][2][b][4]concat=n=5:v=0:a=1',
      '-c:a', 'libopus',
      file,
    ], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);

    await trimSilence(file);

    const seconds = durationSeconds(file);
    assert.ok(seconds >= TRIMMED_MIN_S && seconds <= TRIMMED_MAX_S, `duration was ${seconds}s`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// The cut's end lands past the end of a song that ends loud.
test('trimSilence cuts the leading silence of a song that ends loud', { skip: !hasFfmpeg }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'trim-test-'));
  try {
    const file = join(folder, 'song.webm');
    const generated = spawnSync(FFMPEG_COMMAND, [
      '-v', 'error',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=3',
      '-f', 'lavfi', '-i', 'sine=f=440:d=3:r=48000',
      '-filter_complex', '[1]aformat=channel_layouts=stereo[a];[0][a]concat=n=2:v=0:a=1',
      '-c:a', 'libopus',
      file,
    ], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);

    await trimSilence(file);

    // 1 s kept silence + 3 s tone.
    const seconds = durationSeconds(file);
    assert.ok(seconds >= 3.8 && seconds <= 4.3, `duration was ${seconds}s`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('trimSilence rejects a file ffmpeg cannot read and leaves it as it was', { skip: !hasFfmpeg }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'trim-test-'));
  try {
    const file = join(folder, 'song.webm');
    await writeFile(file, 'not audio');

    await assert.rejects(trimSilence(file));

    assert.equal(await readFile(file, 'utf8'), 'not audio');
    assert.deepEqual(await readdir(folder), ['song.webm']);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
