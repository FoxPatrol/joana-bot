/** What the model answers: the label that fits best, how sure it is, and the song it heard, if any. */
export interface IntentAnswer {
  label: string;
  confidence: number;
  song: string | null;
}

/** From settings.json, which intent/export.py writes. */
export interface IntentSettings {
  classification_temperature: number;
  pair_temperature: number;
  abstention_threshold: number;
}

/** The model's eight feeds, and where each word starts and ends in the text. */
export interface IntentInputs {
  feeds: Record<string, number[] | boolean[]>;
  starts: number[];
  ends: number[];
}

/** The model's raw outputs, as flat arrays. */
export interface IntentOutputs {
  cls_logits: ArrayLike<number>;
  pair_indices: ArrayLike<bigint>;
  pair_logits: ArrayLike<number>;
  pair_valid: ArrayLike<number>;
  null_logits: ArrayLike<number>;
}

export interface IntentRequest {
  id: number;
  text: string;
  labels: string[];
}

/** Sent by the worker: first whether the model loaded, then one answer or error per request. */
export type IntentWorkerMessage =
  | { loaded: true }
  | { loaded: false; error: string }
  | { id: number; answer: IntentAnswer }
  | { id: number; error: string };
