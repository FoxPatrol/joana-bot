import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARAKEET_MISSPELLED_NAME, PARAKEET_NAME } from './models/consts.ts';

for (const [heard, corrected] of [
  ['Schwana Point Wonderwall.', 'Joana Point Wonderwall.'],
  ['Shwana Poin Wonderwall', 'Joana Poin Wonderwall'],
  ['Shuana toca infinity.', 'Joana toca infinity.'],
  ['Swana Poin Wonderwall', 'Joana Poin Wonderwall'],
  ['Botswana is warm.', 'Botswana is warm.'],
]) {
  test(`corrects the name in "${heard}"`, () => {
    assert.equal(heard.replace(PARAKEET_MISSPELLED_NAME, PARAKEET_NAME), corrected);
  });
}
