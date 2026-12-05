import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildInputs, decodeAnswer } from './intentModel/inputs.ts';
import type { IntentOutputs, IntentSettings } from './intentModel/types.ts';

const LABELS = ['play', 'skip'];
const TEXT = 'Joana, play Africa Mama.';
const DONT_STOP_TEXT = "Joana, play Don't Stop";
// Two labels put the text after 20 pieces: 9 before the labels, and 11 for the labels' part of the prompt.
const TEXT_START = 20;
const EPSILON = 1e-6;
const SETTINGS: IntentSettings = { classification_temperature: 1, pair_temperature: 1, abstention_threshold: 0.5 };

// One token per piece, so a piece's token index is its position. Keeps the pieces in the order they were given.
function onePerPiece() {
  const pieces: string[] = [];
  const tokenize = (piece: string) => {
    pieces.push(piece);
    return [pieces.length];
  };
  return { pieces, tokenize };
}

function build(text: string) {
  const { pieces, tokenize } = onePerPiece();
  return { ...buildInputs(text, LABELS, tokenize), pieces };
}

// Model outputs for one label and no song, unless overridden.
function outputs(overrides: Partial<IntentOutputs> = {}): IntentOutputs {
  return { cls_logits: [0, 0], pair_indices: [], pair_logits: [], pair_valid: [], null_logits: [-2], ...overrides };
}

const FULL_STOP_CASES: { name: string; text: string; words: string[] }[] = [
  { name: 'keeps a full stop', text: 'Joana, play Africa.', words: ['joana', ',', 'play', 'africa', '.'] },
  { name: 'keeps an exclamation mark', text: 'Joana, play Africa!', words: ['joana', ',', 'play', 'africa', '!'] },
  { name: 'keeps a question mark', text: 'Joana, play Africa?', words: ['joana', ',', 'play', 'africa', '?'] },
  { name: 'adds a full stop when there is no end punctuation', text: 'Joana, play Africa', words: ['joana', ',', 'play', 'africa', '.'] },
  { name: 'gives only a full stop for an empty text', text: '', words: ['.'] },
];

for (const { name, text, words } of FULL_STOP_CASES) {
  test(`the text ${name}`, () => {
    const { pieces } = build(text);
    assert.deepEqual(pieces.slice(TEXT_START), words);
  });
}

test('words are split as gliner2 does, and lowercased', () => {
  const { pieces } = build(DONT_STOP_TEXT);
  assert.deepEqual(pieces.slice(TEXT_START), ['joana', ',', 'play', 'don', "'", 't', 'stop', '.']);
});

test('each word starts and ends at its place in the text', () => {
  const { starts, ends } = build(DONT_STOP_TEXT);
  assert.deepEqual(starts, [0, 5, 7, 12, 15, 16, 18, 22]);
  assert.deepEqual(ends, [5, 6, 11, 15, 16, 17, 22, 22]);
});

test('the added full stop ends at the text length, not after it', () => {
  const text = 'Joana, play Africa';
  const { ends } = build(text);
  assert.equal(ends.at(-1), text.length);
});

test('the query marker is the position of the [E] piece', () => {
  assert.deepEqual(build(TEXT).feeds.query_marker_indices, [4]);
});

test('each label has a class marker at its [L] piece', () => {
  assert.deepEqual(build(TEXT).feeds.cls_marker_indices, [13, 15]);
});

test('each word has its first token in text_word_indices', () => {
  assert.deepEqual(build(DONT_STOP_TEXT).feeds.text_word_indices, [20, 21, 22, 23, 24, 25, 26, 27]);
});

const { starts, ends } = build(TEXT);

const LABEL_CASES: { name: string; cls: number[]; label: string }[] = [
  { name: 'picks the first label when its logit is highest', cls: [3, -1], label: 'play' },
  { name: 'picks the second label when its logit is highest', cls: [0, 1], label: 'skip' },
];

for (const { name, cls, label } of LABEL_CASES) {
  test(`decoding ${name}`, () => {
    const answer = decodeAnswer(LABELS, TEXT, starts, ends, SETTINGS, outputs({ cls_logits: cls }));
    assert.equal(answer.label, label);
  });
}

test('the confidence is the softmax of the highest logit', () => {
  const answer = decodeAnswer(LABELS, TEXT, starts, ends, SETTINGS, outputs({ cls_logits: [0, 1] }));
  // e / (1 + e), for logits 0 and 1
  assert.ok(Math.abs(answer.confidence - 0.7310586) < EPSILON);
});

const SONG_CASES: { name: string; nullLogit: number; pairLogit: number; song: string | null }[] = [
  { name: 'gives no song when the model abstains', nullLogit: 2, pairLogit: 3, song: null },
  { name: 'gives no song when the best valid span is under 0.5', nullLogit: -2, pairLogit: -1, song: null },
  { name: 'gives the span words when the best valid span is at 0.5', nullLogit: -2, pairLogit: 0, song: 'Africa Mama' },
];

for (const { name, nullLogit, pairLogit, song } of SONG_CASES) {
  test(`${name}`, () => {
    const answer = decodeAnswer(LABELS, TEXT, starts, ends, SETTINGS, outputs({
      null_logits: [nullLogit],
      pair_indices: [3n, 5n],
      pair_logits: [pairLogit],
      pair_valid: [1],
    }));
    assert.equal(answer.song, song);
  });
}

test('a span that is not valid is ignored, even with a higher score', () => {
  const answer = decodeAnswer(LABELS, TEXT, starts, ends, SETTINGS, outputs({
    pair_indices: [0n, 1n, 3n, 5n],
    pair_logits: [5, 2],
    pair_valid: [0, 1],
  }));
  assert.equal(answer.song, 'Africa Mama');
});
