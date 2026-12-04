import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches, words } from './match.ts';

const POKER_FACE = 'Poker Face';
const POKER_FACE_LIVE = 'Poker Face (Live)';
const HEART = 'Heart';
const DONT_STOP = "Don't Stop";
const REORDERED_REQUEST = 'face poker';
const POKER_FACE_REQUEST = 'poker face';
const LIVE_REQUEST = 'poker face live';
const JOINED_REQUEST = 'pokerface';
const MISSING_WORD_REQUEST = 'poker bad';
const PART_OF_WORD_REQUEST = 'art';
const APOSTROPHE_REQUEST = 'dont stop';

const CASES = [
  { title: 'every word in any order', request: REORDERED_REQUEST, name: POKER_FACE, expected: true },
  { title: 'neighbouring words joined', request: JOINED_REQUEST, name: POKER_FACE, expected: true },
  { title: 'a missing word', request: MISSING_WORD_REQUEST, name: POKER_FACE, expected: false },
  { title: 'part of a word', request: PART_OF_WORD_REQUEST, name: HEART, expected: false },
  { title: 'a variant word the request leaves out', request: POKER_FACE_REQUEST, name: POKER_FACE_LIVE, expected: false },
  { title: 'a variant word the request includes', request: LIVE_REQUEST, name: POKER_FACE_LIVE, expected: true },
  { title: 'an apostrophe in the name', request: APOSTROPHE_REQUEST, name: DONT_STOP, expected: true },
];

for (const { title, request, name, expected } of CASES) {
  test(`matches: ${title}`, () => {
    assert.equal(matches(words(request), name), expected);
  });
}
