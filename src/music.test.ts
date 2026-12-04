import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { searchFolder } from './music.ts';

const BEYONCE_FILE = 'Beyoncé - Halo.mp3';
const BEYONCE_TITLE = 'Beyoncé - Halo';
const DEBUSSY_FILE = 'Debussy - Clair de Lune.flac';
const DEBUSSY_TITLE = 'Debussy - Clair de Lune';
const NOTES_FILE = 'Clair de Lune notes.txt';
const MISSING_SUBFOLDER = 'no-such-folder';

const QUERY_ORDER_AND_CASE = 'LUNE clair';
const QUERY_WITHOUT_ACCENT = 'beyonce halo';
const QUERY_MISSING_WORD = 'clair de soleil';
const QUERY_PART_OF_WORD = 'hal';
const QUERY_TEXT_FILE = 'clair notes';
const QUERY_PUNCTUATION_ONLY = '?!';

const FOLDER_CASES = [
  { name: 'words in another order and case', query: QUERY_ORDER_AND_CASE, expected: DEBUSSY_TITLE },
  { name: 'accent ignored in query', query: QUERY_WITHOUT_ACCENT, expected: BEYONCE_TITLE },
  { name: 'one word missing from the name', query: QUERY_MISSING_WORD, expected: undefined },
  { name: 'part of a word only', query: QUERY_PART_OF_WORD, expected: undefined },
  { name: 'a file that is not audio', query: QUERY_TEXT_FILE, expected: undefined },
  { name: 'only punctuation', query: QUERY_PUNCTUATION_ONLY, expected: undefined },
];

let folder: string;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'music-test-'));
  await writeFile(join(folder, BEYONCE_FILE), '');
  await writeFile(join(folder, DEBUSSY_FILE), '');
  await writeFile(join(folder, NOTES_FILE), '');
});

after(async () => {
  await rm(folder, { recursive: true, force: true });
});

for (const { name, query, expected } of FOLDER_CASES) {
  test(`searchFolder: ${name}`, async () => {
    const track = await searchFolder(query, folder);
    assert.equal(track?.title, expected);
  });
}

test('searchFolder returns undefined for a folder that does not exist', async () => {
  assert.equal(await searchFolder(QUERY_WITHOUT_ACCENT, join(folder, MISSING_SUBFOLDER)), undefined);
});
