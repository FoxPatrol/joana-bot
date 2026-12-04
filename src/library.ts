import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_FOLDER, INDEX_FILE, INDEX_TEMP_SUFFIX, MIN_SIMILAR_WORDS, TEXT, YOUTUBE_WATCH_URL } from './consts.ts';
import { matches, words } from './match.ts';
import { download, search, videoId } from './youtube.ts';
import type { Track, TrackInfo, Video } from './types.ts';

// shortcut: never deletes songs (about 4 MB each), remove the oldest once the disk fills up.

interface Index {
  videos: Record<string, Video>;
  queries: Record<string, string>;
}

export class Library {
  readonly #folder: string;
  readonly #youtube: { search: typeof search; download: typeof download };
  readonly #videos: Map<string, Video>;   // by video ID
  readonly #queries: Map<string, string>; // request -> video ID
  readonly #downloads = new Map<string, Promise<Video | undefined>>();

  // Tests pass their own folder and YouTube.
  constructor(folder = CACHE_FOLDER, youtube = { search, download }) {
    this.#folder = folder;
    this.#youtube = youtube;
    const path = join(folder, INDEX_FILE);
    const index: Index = existsSync(path)
      ? JSON.parse(readFileSync(path, 'utf8'))
      : { videos: {}, queries: {} };
    // Maps, because a request such as "constructor" is a property of every plain object.
    this.#videos = new Map(Object.entries(index.videos));
    this.#queries = new Map(Object.entries(index.queries));
  }

  /** Spoken requests are not remembered, for privacy. `onDownload` runs once, right before a download is waited for. */
  async find(query: string, remember = true, onDownload?: (track: TrackInfo) => void): Promise<Track | undefined> {
    // Without spaces, so "pokerface" and "poker face" are one request.
    const key = words(query).join('');
    let id = videoId(query) ?? this.#queries.get(key) ?? this.#similar(query);
    const searched = !id;
    const found = searched ? await this.#youtube.search(query) : undefined;
    id ??= found?.id;
    if (!id) return;
    const saved = this.#videos.get(id);
    const link = `${YOUTUBE_WATCH_URL}${id}`;
    const info: TrackInfo = {
      title: found?.title ?? saved?.title ?? TEXT.unknownTitle,
      artist: found?.artist ?? saved?.artist,
      link,
    };
    const video = await this.#video(id, () => onDownload?.(info));
    if (!video) return;
    if (searched && remember) { this.#queries.set(key, id); this.#save(); }
    return {
      title: video.title,
      artist: video.artist,
      link,
      source: join(this.#folder, video.file),
    };
  }

  /** The ID of the only saved video whose title and artist have every word of the request. */
  #similar(query: string) {
    const wanted = words(query);
    if (wanted.length < MIN_SIMILAR_WORDS) return;
    const found = [...this.#videos].filter(([, video]) => matches(wanted, `${video.title} ${video.artist}`));
    return found.length === 1 ? found[0][0] : undefined;
  }

  /** The saved video if its file still exists, otherwise a new download. `onDownload` runs before waiting for one. */
  async #video(id: string, onDownload?: () => void): Promise<Video | undefined> {
    const saved = this.#videos.get(id);
    if (saved && existsSync(join(this.#folder, saved.file))) return saved;
    onDownload?.();
    // Two requests for the same video at once share one download.
    const pending = this.#downloads.get(id) ?? this.#youtube.download(id, this.#folder);
    this.#downloads.set(id, pending);
    try {
      const video = await pending;
      if (video) { this.#videos.set(id, video); this.#save(); }
      return video;
    } finally {
      this.#downloads.delete(id);
    }
  }

  #save() {
    mkdirSync(this.#folder, { recursive: true });
    const path = join(this.#folder, INDEX_FILE);
    const index: Index = { videos: Object.fromEntries(this.#videos), queries: Object.fromEntries(this.#queries) };
    // A crash mid-write must not lose the index, so write a copy and rename it over the old one.
    writeFileSync(path + INDEX_TEMP_SUFFIX, JSON.stringify(index));
    renameSync(path + INDEX_TEMP_SUFFIX, path);
  }
}
