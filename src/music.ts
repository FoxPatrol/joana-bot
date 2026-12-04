import { readdir } from 'node:fs/promises';
import { extname, join, parse } from 'node:path';
import { AUDIO_EXTENSIONS, MISSING_FOLDER_CODE, MUSIC_FOLDER } from './consts.ts';
import { Library } from './library.ts';
import { matches, words } from './match.ts';
import type { Track, TrackInfo } from './types.ts';

const library = new Library();

/** Spoken requests are not remembered, for privacy. Files in the music folder never call `onDownload`. */
export async function findTrack(
  query: string, remember = true, onDownload?: (track: TrackInfo) => void,
): Promise<Track | undefined> {
  // Nothing to search for, such as "?!".
  if (!words(query).length) return;
  return await searchFolder(query, MUSIC_FOLDER) ?? library.find(query, remember, onDownload);
}

/** Finds a file whose name has every word of the query, ignoring case, accents and punctuation. */
export async function searchFolder(query: string, folder: string): Promise<Track | undefined> {
  const wanted = words(query);
  if (!wanted.length) return;
  const files = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === MISSING_FOLDER_CODE) return [];
    throw error;
  });
  const file = files.find((name) => {
    if (!AUDIO_EXTENSIONS.includes(extname(name).toLowerCase())) return false;
    return matches(wanted, parse(name).name);
  });
  return file ? { title: parse(file).name, source: join(folder, file) } : undefined;
}
