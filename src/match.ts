import { VARIANT_WORDS } from './consts.ts';

/** Whether `name` has every word of the request, in any order. */
export function matches(query: string[], name: string) {
  const present = words(name);
  // Neighbours joined, so "pokerface" finds "Poker Face".
  const known = new Set(present.flatMap((word, index) => [word, word + (present[index + 1] ?? '')]));
  return query.every((word) => known.has(word))
    && VARIANT_WORDS.every((variant) => !present.includes(variant) || query.includes(variant));
}

export function words(text: string) {
  // NFD splits an accented letter into the letter and a mark, which is then dropped.
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
