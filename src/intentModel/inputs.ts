import {
  INTENT_CLOSE,
  INTENT_DESCRIPTION,
  INTENT_END_PUNCTUATION,
  INTENT_ENTITIES,
  INTENT_ENTITY,
  INTENT_ENTITY_DESCRIPTION,
  INTENT_FULL_STOP,
  INTENT_LABEL,
  INTENT_OPEN,
  INTENT_PROMPT,
  INTENT_QUERY,
  INTENT_SEP_STRUCT,
  INTENT_SEP_TEXT,
  INTENT_SPAN_THRESHOLD,
  INTENT_TASK,
  INTENT_WORD_PATTERN,
} from './consts.ts';
import type { IntentAnswer, IntentInputs, IntentOutputs, IntentSettings } from './types.ts';

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Builds the model's inputs as gliner2 does. Each piece is tokenized alone, so `tokenize` gets one piece at a time. */
export function buildInputs(text: string, labels: string[], tokenize: (piece: string) => number[]): IntentInputs {
  const pieces = [
    INTENT_OPEN, INTENT_PROMPT, `${INTENT_ENTITIES} ${INTENT_DESCRIPTION} ${INTENT_ENTITY}: ${INTENT_ENTITY_DESCRIPTION}`,
    INTENT_OPEN, INTENT_QUERY, INTENT_ENTITY, INTENT_CLOSE, INTENT_CLOSE, INTENT_SEP_STRUCT,
    INTENT_OPEN, INTENT_PROMPT, INTENT_TASK, INTENT_OPEN, ...labels.flatMap((label) => [INTENT_LABEL, label]), INTENT_CLOSE, INTENT_CLOSE,
    INTENT_SEP_TEXT,
  ];
  const modelText = !text ? INTENT_FULL_STOP : INTENT_END_PUNCTUATION.test(text) ? text : `${text}${INTENT_FULL_STOP}`;
  const words = [...modelText.matchAll(INTENT_WORD_PATTERN)];
  const inputIds: number[] = [];
  const query: number[] = [];
  const choices: number[] = [];
  const wordStarts: number[] = [];
  for (const piece of pieces) {
    if (piece === INTENT_QUERY) query.push(inputIds.length);
    if (piece === INTENT_LABEL) choices.push(inputIds.length);
    inputIds.push(...tokenize(piece));
  }
  for (const word of words) {
    wordStarts.push(inputIds.length);
    inputIds.push(...tokenize(word[0].toLowerCase()));
  }
  return {
    feeds: {
      input_ids: inputIds, attention_mask: inputIds.map(() => 1),
      text_word_indices: wordStarts, text_word_mask: wordStarts.map(() => true),
      query_marker_indices: query, query_marker_mask: query.map(() => true),
      cls_marker_indices: choices, cls_marker_mask: choices.map(() => true),
    },
    starts: words.map((word) => word.index),
    // The added full stop is not in the text, so a word ends at the text's end at most.
    ends: words.map((word) => Math.min(word.index + word[0].length, text.length)),
  };
}

/** Picks the label with the highest score, and the song when the model does not abstain and a valid span scores high enough. */
export function decodeAnswer(
  labels: string[],
  text: string,
  starts: number[],
  ends: number[],
  settings: IntentSettings,
  out: IntentOutputs,
): IntentAnswer {
  // The graph already divides the label logits by classification_temperature.
  const logits = Array.from(out.cls_logits);
  const top = Math.max(...logits);
  const exps = logits.map((logit) => Math.exp(logit - top));
  const sum = exps.reduce((a, b) => a + b, 0);
  const best = logits.indexOf(top);
  const answer: IntentAnswer = { label: labels[best], confidence: exps[best] / sum, song: null };

  const abstained = sigmoid(out.null_logits[0]) > settings.abstention_threshold;
  let bestScore = INTENT_SPAN_THRESHOLD;
  let bestPair = -1;
  for (let c = 0; c < out.pair_logits.length; c++) {
    const score = sigmoid(out.pair_logits[c] / settings.pair_temperature);
    if (out.pair_valid[c] && score >= bestScore) {
      bestScore = score;
      bestPair = c;
    }
  }
  if (!abstained && bestPair >= 0) {
    // Each pair is a first and an end word index, and the end is exclusive.
    const first = Number(out.pair_indices[bestPair * 2]);
    const end = Number(out.pair_indices[bestPair * 2 + 1]);
    answer.song = text.slice(starts[first], ends[end - 1]).trim();
  }
  return answer;
}
