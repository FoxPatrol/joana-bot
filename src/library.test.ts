import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { INDEX_FILE, YOUTUBE_WATCH_URL } from './consts.ts';
import { words } from './match.ts';
import { Library } from './library.ts';
import type { TrackInfo } from './types.ts';

const POKER_FACE_QUERY = 'Poker Face';
// Not POKER_FACE_QUERY: a saved title would match that by its words, so YouTube is not asked again.
const SPOKEN_QUERY = 'poker face by lady gaga';
const POKER_FACE_ID = 'PokerFace01';
const POKER_FACE_TITLE = 'Lady Gaga - Poker Face (Official Music Video)';
const BAD_ROMANCE_QUERY = 'Bad Romance';
const BAD_ROMANCE_ID = 'BadRomance01';
const BAD_ROMANCE_TITLE = 'Lady Gaga - Bad Romance (Official Music Video)';
const ARTIST = 'Lady Gaga';
const JOINED_QUERY = 'pokerface';
const ADDED_ARTIST_QUERY = 'poker lady gaga';
const ARTIST_FIRST_QUERY = 'lady gaga pokerface';
const SAME_SONG_QUERIES = [POKER_FACE_QUERY, JOINED_QUERY, ADDED_ARTIST_QUERY, ARTIST_FIRST_QUERY];
const MISSPELLED_QUERY = 'poker fase';
const ONE_WORD_QUERY = 'gaga';
const ARTIST_QUERY = 'lady gaga';
const LINK_ID = 'LinkVideo01';
const LINK_TITLE = 'Linked Song';
const LINK_ARTIST = 'Linked Artist';
const LINK_QUERY = `https://youtu.be/${LINK_ID}`;
const LONG_QUERY = 'Ten Hour Mix';
const LONG_ID = 'LongVideo01';
const LONG_TITLE = 'Ten Hour Mix Upload';
const LONG_ARTIST = 'Long Uploader';
const PASTED_LINK_TITLE = 'YouTube video';
const UNKNOWN_QUERY = 'nothing here';
const CONSTRUCTOR_QUERY = 'constructor';
const AUDIO = 'fake audio';
const TEMP_PREFIX = 'library-test-';

// What YouTube "has". Ids missing here act as videos too long to download, but search still knows their title.
const VIDEOS = new Map([
  [POKER_FACE_ID, { title: POKER_FACE_TITLE, artist: ARTIST }],
  [BAD_ROMANCE_ID, { title: BAD_ROMANCE_TITLE, artist: ARTIST }],
  [LINK_ID, { title: LINK_TITLE, artist: LINK_ARTIST }],
]);
const LONG_VIDEO = { title: LONG_TITLE, artist: LONG_ARTIST };

const audioFile = (id: string) => `${id}.webm`;
const sourceOf = (folder: string, id: string) => join(folder, audioFile(id));

// A Map, so a request such as "constructor" finds nothing rather than an object property.
function fakeYoutube(results: Record<string, string>, gate: Promise<void> = Promise.resolve()) {
  const lookup = new Map(Object.entries(results));
  const searches: string[] = [];
  const downloads: string[] = [];
  const youtube = {
    search: async (query: string) => {
      searches.push(query);
      const id = lookup.get(query);
      if (!id) return undefined;
      return { id, ...(VIDEOS.get(id) ?? LONG_VIDEO) };
    },
    download: async (id: string, folder: string) => {
      downloads.push(id);
      await gate;
      const video = VIDEOS.get(id);
      if (!video) return undefined;
      writeFileSync(join(folder, audioFile(id)), AUDIO);
      return { ...video, file: audioFile(id) };
    },
  };
  return { youtube, searches, downloads };
}

async function withFolder(run: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
  try {
    await run(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

for (const query of SAME_SONG_QUERIES) {
  test(`finds the saved video for "${query}" without asking YouTube`, () => withFolder(async (folder) => {
    const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID });
    const library = new Library(folder, fake.youtube);
    await library.find(POKER_FACE_QUERY);
    const track = await library.find(query);
    assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
    assert.deepEqual(fake.searches, [POKER_FACE_QUERY]);
    assert.deepEqual(fake.downloads, [POKER_FACE_ID]);
  }));
}

test('a misspelling that YouTube resolves is searched once and remembered', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID, [MISSPELLED_QUERY]: POKER_FACE_ID });
  const library = new Library(folder, fake.youtube);
  await library.find(POKER_FACE_QUERY);
  const track = await library.find(MISSPELLED_QUERY);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(fake.searches, [POKER_FACE_QUERY, MISSPELLED_QUERY]);
  assert.deepEqual(fake.downloads, [POKER_FACE_ID]);
  await library.find(MISSPELLED_QUERY);
  assert.deepEqual(fake.searches, [POKER_FACE_QUERY, MISSPELLED_QUERY]);
}));

test('one word still asks YouTube, even when a saved title has it', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID, [ONE_WORD_QUERY]: POKER_FACE_ID });
  const library = new Library(folder, fake.youtube);
  await library.find(POKER_FACE_QUERY);
  const track = await library.find(ONE_WORD_QUERY);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(fake.searches, [POKER_FACE_QUERY, ONE_WORD_QUERY]);
}));

test('two saved videos that both fit the request make it ask YouTube', () => withFolder(async (folder) => {
  const fake = fakeYoutube({
    [POKER_FACE_QUERY]: POKER_FACE_ID,
    [BAD_ROMANCE_QUERY]: BAD_ROMANCE_ID,
    [ARTIST_QUERY]: POKER_FACE_ID,
  });
  const library = new Library(folder, fake.youtube);
  await library.find(POKER_FACE_QUERY);
  await library.find(BAD_ROMANCE_QUERY);
  const track = await library.find(ARTIST_QUERY);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(fake.searches, [POKER_FACE_QUERY, BAD_ROMANCE_QUERY, ARTIST_QUERY]);
}));

test('a new Library on the same folder remembers the request', () => withFolder(async (folder) => {
  const first = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID });
  await new Library(folder, first.youtube).find(POKER_FACE_QUERY);
  const second = fakeYoutube({});
  const track = await new Library(folder, second.youtube).find(POKER_FACE_QUERY);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(second.searches, []);
  assert.deepEqual(second.downloads, []);
}));

test('a saved file deleted from disk is downloaded again', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID });
  const library = new Library(folder, fake.youtube);
  await library.find(POKER_FACE_QUERY);
  rmSync(sourceOf(folder, POKER_FACE_ID));
  const track = await library.find(POKER_FACE_QUERY);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(fake.searches, [POKER_FACE_QUERY]);
  assert.deepEqual(fake.downloads, [POKER_FACE_ID, POKER_FACE_ID]);
}));

test('a request found with remember false is searched again, and its words are not saved', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [SPOKEN_QUERY]: POKER_FACE_ID });
  const library = new Library(folder, fake.youtube);
  await library.find(SPOKEN_QUERY, false);
  const track = await library.find(SPOKEN_QUERY, false);
  assert.equal(track?.source, sourceOf(folder, POKER_FACE_ID));
  assert.deepEqual(fake.searches, [SPOKEN_QUERY, SPOKEN_QUERY]);
  assert.deepEqual(fake.downloads, [POKER_FACE_ID]);
  const index = readFileSync(join(folder, INDEX_FILE), 'utf8');
  assert.equal(index.includes(SPOKEN_QUERY), false);
  assert.equal(index.includes(words(SPOKEN_QUERY).join('')), false);
}));

test('a YouTube link downloads its own video ID, with no search', () => withFolder(async (folder) => {
  const fake = fakeYoutube({});
  const track = await new Library(folder, fake.youtube).find(LINK_QUERY);
  assert.equal(track?.source, sourceOf(folder, LINK_ID));
  assert.deepEqual(fake.searches, []);
  assert.deepEqual(fake.downloads, [LINK_ID]);
}));

test('two requests for the same new video at once download it once', () => withFolder(async (folder) => {
  let finishDownload: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    finishDownload = resolve;
  });
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID }, gate);
  const library = new Library(folder, fake.youtube);
  const first = library.find(POKER_FACE_QUERY);
  const second = library.find(POKER_FACE_QUERY);
  // Lets both finds reach the shared download before it finishes.
  await new Promise((resolve) => setImmediate(resolve));
  finishDownload();
  const tracks = await Promise.all([first, second]);
  assert.deepEqual(fake.downloads, [POKER_FACE_ID]);
  assert.deepEqual(tracks.map((track) => track?.source), [
    sourceOf(folder, POKER_FACE_ID),
    sourceOf(folder, POKER_FACE_ID),
  ]);
}));

test('nothing found by search gives undefined', () => withFolder(async (folder) => {
  const fake = fakeYoutube({});
  assert.equal(await new Library(folder, fake.youtube).find(UNKNOWN_QUERY), undefined);
}));

test('a video too long to download gives undefined and is not remembered', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [LONG_QUERY]: LONG_ID });
  const library = new Library(folder, fake.youtube);
  assert.equal(await library.find(LONG_QUERY), undefined);
  assert.equal(await library.find(LONG_QUERY), undefined);
  assert.deepEqual(fake.searches, [LONG_QUERY, LONG_QUERY]);
}));

test('a request named like an object property gives undefined when nothing is found', () => withFolder(async (folder) => {
  const fake = fakeYoutube({});
  assert.equal(await new Library(folder, fake.youtube).find(CONSTRUCTOR_QUERY), undefined);
}));

test('a new song from search tells onDownload its title, artist and link, once', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID });
  const announced: TrackInfo[] = [];
  await new Library(folder, fake.youtube).find(POKER_FACE_QUERY, true, (info) => {
    announced.push(info);
  });
  assert.deepEqual(announced, [
    { title: POKER_FACE_TITLE, artist: ARTIST, link: `${YOUTUBE_WATCH_URL}${POKER_FACE_ID}` },
  ]);
}));

test('a saved song does not tell onDownload anything', () => withFolder(async (folder) => {
  const fake = fakeYoutube({ [POKER_FACE_QUERY]: POKER_FACE_ID });
  const library = new Library(folder, fake.youtube);
  await library.find(POKER_FACE_QUERY);
  const announced: TrackInfo[] = [];
  await library.find(POKER_FACE_QUERY, true, (info) => {
    announced.push(info);
  });
  assert.deepEqual(announced, []);
}));

test('a pasted link tells onDownload an unknown title and no artist, once', () => withFolder(async (folder) => {
  const fake = fakeYoutube({});
  const announced: TrackInfo[] = [];
  await new Library(folder, fake.youtube).find(LINK_QUERY, true, (info) => {
    announced.push(info);
  });
  assert.deepEqual(announced, [
    { title: PASTED_LINK_TITLE, artist: undefined, link: `${YOUTUBE_WATCH_URL}${LINK_ID}` },
  ]);
}));
