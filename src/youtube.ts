import { execFile } from 'node:child_process';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import {
  DOWNLOAD_TIMEOUT_MS,
  EMBED_SEGMENTS,
  FAST_CLIENT_ARGS,
  FAST_DOWNLOAD_TIMEOUT_MS,
  SEARCH_TIMEOUT_MS,
  SHORT_LINK_HOST,
  VIDEO_FILTER,
  VIDEO_ID_PARAM,
  VIDEO_ID_PATTERN,
  WEB_PROTOCOLS,
  YOUTUBE_HOSTS,
  YOUTUBE_WATCH_URL,
  YTDLP_COMMAND,
} from './consts.ts';
import type { Video } from './types.ts';

const run = promisify(execFile);

/** The video ID in a YouTube link, or undefined for any other text. */
export function videoId(text: string): string | undefined {
  const url = URL.parse(text.trim());
  if (!url || !WEB_PROTOCOLS.includes(url.protocol) || !YOUTUBE_HOSTS.includes(url.hostname)) return;
  const [first, second] = url.pathname.split('/').filter(Boolean);
  const candidate = url.hostname === SHORT_LINK_HOST
    ? first
    : url.searchParams.get(VIDEO_ID_PARAM) ?? (EMBED_SEGMENTS.includes(first) ? second : undefined);
  return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : undefined;
}

/** Finds the best video for a request, without downloading it. */
export async function search(query: string): Promise<{ id: string; title: string; artist: string } | undefined> {
  const { stdout } = await run(YTDLP_COMMAND, [
    '--flat-playlist',
    '--print', '%(.{id,title,channel})j',
    `ytsearch1:${query}`,
  ], { timeout: SEARCH_TIMEOUT_MS });
  const line = stdout.trim();
  if (!line) return;
  const { id, title, channel } = JSON.parse(line) as { id: string; title: string; channel?: string | null };
  return { id, title, artist: channel ?? '' };
}

/** Saves a video's audio in `folder`. Returns undefined if the video is live or too long. */
export async function download(id: string, folder: string): Promise<Video | undefined> {
  const attempt = (clientArgs: string[], timeout: number) => run(YTDLP_COMMAND, [
    ...clientArgs,
    '--js-runtimes', 'node',
    '--no-playlist',
    // A retry may pick another format, which must not be appended to the first one's partial file.
    '--no-continue',
    '--format', 'bestaudio/best',
    '--match-filters', VIDEO_FILTER,
    '--output', join(folder, `${id}.%(ext)s`),
    '--print', 'after_move:%(.{title,channel,filepath})j',
    `${YOUTUBE_WATCH_URL}${id}`,
  ], { timeout });
  const { stdout } = await attempt(FAST_CLIENT_ARGS, FAST_DOWNLOAD_TIMEOUT_MS).catch((error) => {
    console.error('Fast download failed, retrying with default clients:', error);
    return attempt([], DOWNLOAD_TIMEOUT_MS);
  });
  const line = stdout.trim();
  if (!line) return;
  const { title, channel, filepath } = JSON.parse(line) as { title: string; channel?: string | null; filepath: string };
  return { title, artist: channel ?? '', file: basename(filepath) };
}
