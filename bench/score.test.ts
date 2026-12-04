import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentile, wordErrors } from './score.ts';

for (const [name, said, heard, errors] of [
  ['the same words', 'joana stop the music', 'joana stop the music', 0],
  ['a changed word', 'joana stop the music', 'donna stop the music', 1],
  ['a missing word', 'joana stop the music', 'joana stop music', 1],
  ['an added word', 'joana stop', 'joana please stop', 1],
  ['nothing heard', 'joana stop', '', 2],
] as const) {
  test(`word errors count ${name}`, () => {
    assert.equal(wordErrors(said.split(' '), heard.split(' ').filter(Boolean)), errors);
  });
}

test('percentile sorts the values by size', () => {
  assert.equal(percentile([100, 20, 3], 0.5), 20);
});
