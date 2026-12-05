import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import {
  CONTENT_LENGTH_HEADER, DOWNLOADS, DOWNLOADS_FOLDER, HASH_ALGORITHM, HASH_ENCODING, MESSAGES, PART_SUFFIX, STAGE_SUFFIX,
  TAR_COMMAND, TAR_DIR_FLAG, TAR_EXTRACT_FLAG, TAR_STRIP_FLAG,
} from './consts.ts';

const run = promisify(execFile);

export async function download(url: string, dest: string, sha256?: string, onProgress?: (received: number, total: number) => void): Promise<void> {
  const part = `${dest}${PART_SUFFIX}`;
  const name = basename(dest);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(MESSAGES.badStatus(name, res.status));
    if (!res.body) throw new Error(MESSAGES.emptyBody(name));
    const total = Number(res.headers.get(CONTENT_LENGTH_HEADER)) || 0;
    const hash = !!sha256 ? createHash(HASH_ALGORITHM) : undefined;
    let received = 0;
    await mkdir(dirname(dest), { recursive: true });
    await pipeline(
      Readable.fromWeb(res.body as ReadableStream),
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash?.update(chunk);
          received += chunk.length;
          onProgress?.(received, total);
          yield chunk;
        }
      },
      createWriteStream(part),
    );
    if (!!hash && hash.digest(HASH_ENCODING) !== sha256) throw new Error(MESSAGES.checksumMismatch(name));
    await rename(part, dest);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

export async function unpack(archive: string, folder: string, strip: number, patterns: string[]): Promise<void> {
  await mkdir(folder, { recursive: true });
  // Windows 10+ ships bsdtar as tar.exe, which reads .tar.bz2 and .zip.
  await run(TAR_COMMAND, [TAR_EXTRACT_FLAG, archive, TAR_DIR_FLAG, folder, `${TAR_STRIP_FLAG}${strip}`, ...patterns]);
}

export async function downloadMissing(dataFolder: string, onProgress: (name: string, received: number, total: number) => void, useIntent: boolean): Promise<void> {
  // The intent model is skipped with INTENT=false, as the bot then does not load it
  for (const item of DOWNLOADS.filter((download) => useIntent || !download.intent)) {
    const target = join(dataFolder, item.file);
    if (existsSync(target)) continue;
    const progress = (received: number, total: number) => onProgress(item.name, received, total);
    if (!!item.unpack) {
      const archive = join(dataFolder, DOWNLOADS_FOLDER, basename(new URL(item.url).pathname));
      const stage = `${archive}${STAGE_SUFFIX}`;
      const folder = join(dataFolder, item.unpack.folder);
      const marker = basename(item.file);
      await download(item.url, archive, item.sha256, progress);
      try {
        await rm(stage, { recursive: true, force: true });
        await unpack(archive, stage, item.unpack.strip, item.unpack.patterns);
        await mkdir(folder, { recursive: true });
        // The marker file moves last, so an interrupted move is downloaded again on the next run.
        const files = (await readdir(stage)).sort((a, b) => Number(a === marker) - Number(b === marker));
        for (const file of files) await rename(join(stage, file), join(folder, file));
      } finally {
        await rm(archive, { force: true });
        await rm(stage, { recursive: true, force: true });
      }
    } else {
      await download(item.url, target, item.sha256, progress);
    }
  }
}
