import { execFile } from 'node:child_process';
import { rename, rm, stat } from 'node:fs/promises';
import { join, parse } from 'node:path';
import { promisify } from 'node:util';
import {
  FFMPEG_COMMAND,
  SILENCE_EVENT_PATTERN,
  SILENCE_KEEP_S,
  SILENCE_MIN_S,
  SILENCE_PAD_S,
  SILENCE_START_TOLERANCE_S,
  SILENCE_THRESHOLD,
  TRIM_MAX_BUFFER_BYTES,
  TRIM_TEMP_SUFFIX,
  TRIM_TIMEOUT_MS,
} from './consts.ts';

const run = promisify(execFile);

type Silence = { start: number; end?: number };

/** The part of a file to keep, from silencedetect's log. Undefined when there is no silence or nothing would be left. */
export function silenceBounds(log: string): { start: number; end: number } | undefined {
  const silences: Silence[] = [];
  for (const [, kind, time] of log.matchAll(SILENCE_EVENT_PATTERN)) {
    const open = silences.at(-1);
    if (kind === 'start') silences.push({ start: Number(time) });
    else if (open) open.end = Number(time);
  }
  const first = silences.at(0);
  const last = silences.at(-1);
  if (!first || !last) return;
  // The analysis pads silence at the end, so the last silence is always the trailing one.
  const end = last.start;
  const start = first.start <= SILENCE_START_TOLERANCE_S ? first.end : 0;
  if (start === undefined || start >= end) return;
  // Keeps some of the original silence, so a fade in or out is still heard. An end past the file is fine for ffmpeg.
  return { start: Math.max(0, start - SILENCE_KEEP_S), end: end + SILENCE_KEEP_S };
}

/** Cuts the silence at the very start and end of an audio file in place, down to `SILENCE_KEEP_S` each, without re-encoding. */
export async function trimSilence(file: string): Promise<void> {
  const { stderr } = await run(FFMPEG_COMMAND, [
    '-hide_banner', '-nostats', '-i', file,
    '-af', `apad=pad_dur=${SILENCE_PAD_S},silencedetect=n=${SILENCE_THRESHOLD}:d=${SILENCE_MIN_S}`,
    '-f', 'null', '-',
  ], { timeout: TRIM_TIMEOUT_MS, maxBuffer: TRIM_MAX_BUFFER_BYTES });
  const bounds = silenceBounds(stderr);
  if (!bounds) return;
  const { dir, name, ext } = parse(file);
  const temp = join(dir, `${name}${TRIM_TEMP_SUFFIX}${ext}`);
  try {
    await run(FFMPEG_COMMAND, [
      // Seek after -i: before it, ffmpeg skips the seek in a webm without cues and keeps the leading silence.
      '-v', 'error', '-y', '-i', file, '-ss', String(bounds.start), '-to', String(bounds.end), '-c', 'copy', temp,
    ], { timeout: TRIM_TIMEOUT_MS });
    // An empty cut must not replace the song.
    if (!(await stat(temp)).size) throw new Error(`ffmpeg wrote an empty file: ${temp}`);
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}
