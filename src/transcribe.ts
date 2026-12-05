import { MAX_TRANSCRIPT_DELAY_MS, MAX_UTTERANCE_SAMPLES, MISHEARD_REMOVE_PATTERN, TRANSCRIPT_WINDOW_SAMPLES } from './consts.ts';
import { words } from './match.ts';
import { SPEECH_MODEL } from './settings.ts';
import type { Transcribe } from './types.ts';

// Imported on demand, so only the model in use loads its native library. See docs/speech-models.md to add one.
const MODELS: Record<string, () => Promise<{ load: () => Promise<Transcribe> }>> = {
  parakeet: () => import('./models/parakeet.ts'),
  voxtral: () => import('./models/voxtral.ts'),
};

let loading: Promise<Transcribe> | undefined;

/** Loads the model once, and returns a function that transcribes one utterance. */
export function loadTranscriber() {
  return (loading ??= loadModel());
}

async function loadModel() {
  const importModel = MODELS[SPEECH_MODEL];
  if (!importModel) throw new Error(`SPEECH_MODEL is "${SPEECH_MODEL}", but must be one of: ${Object.keys(MODELS).join(', ')}`);
  return (await importModel()).load();
}

/** One queued transcription of one utterance. heardAt: when its latest audio arrived, in ms since epoch. */
type Job = { heardAt: number; run: () => Promise<void> };

// One transcription at a time for everyone, so all speakers take turns on the model.
/** Finals of complete utterances, oldest first. Dropped once their audio is more than MAX_TRANSCRIPT_DELAY_MS old. */
const finals: Job[] = [];
/** Each speaker's newest half-second update. Runs only when no final waits. */
const partials = new Map<LiveTranscript, Job>();
let running = false;

async function drain() {
  if (running) return;
  running = true;
  try {
    while (finals.length || partials.size) {
      const job = finals.shift() ?? nextPartial();
      if (Date.now() - job.heardAt > MAX_TRANSCRIPT_DELAY_MS) {
        console.log(`Dropped a transcription more than ${MAX_TRANSCRIPT_DELAY_MS} ms behind`);
        continue;
      }
      await job.run();
    }
  } finally {
    running = false;
  }
}

/** Takes the first speaker's waiting update out of the queue. */
function nextPartial() {
  const [speaker, job] = partials.entries().next().value!;
  partials.delete(speaker);
  return job;
}

/**
 * Transcribes one person's utterance again after each half second of speech.
 * All instances share one queue: one transcription at a time, finals oldest first and dropped once their audio
 * is more than MAX_TRANSCRIPT_DELAY_MS old, and a half-second update only when no final waits, newest per utterance.
 */
export class LiveTranscript {
  readonly #transcribe: Transcribe;
  readonly #onText: (text: string, heardAt: number) => void;
  readonly #onEnd: (text: string, heardAt: number) => void;
  readonly #samples = new Float32Array(MAX_UTTERANCE_SAMPLES);
  #length = 0;
  #transcribed = 0;
  /** When the latest audio arrived, in ms since epoch. */
  #heardAt = 0;
  /** The words last passed to onText. */
  #reported = '';

  /** onText and onEnd get heardAt: when the last audio of this text arrived, in ms since epoch. */
  constructor(transcribe: Transcribe, onText: (text: string, heardAt: number) => void, onEnd: (text: string, heardAt: number) => void) {
    this.#transcribe = transcribe;
    this.#onText = onText;
    this.#onEnd = onEnd;
  }

  add(samples: Float32Array) {
    // Callers pass 20 ms packets, but a packet may be up to 120 ms.
    if (this.#length + samples.length > MAX_UTTERANCE_SAMPLES) this.end();
    this.#samples.set(samples, this.#length);
    this.#length += samples.length;
    this.#heardAt = Date.now();
    if (this.#length - this.#transcribed >= TRANSCRIPT_WINDOW_SAMPLES) this.#request();
  }

  /** Transcribes the whole utterance a last time, and starts over. */
  end() {
    // Replaces any waiting part of the same utterance.
    partials.delete(this);
    if (this.#length) {
      const samples = this.#samples.slice(0, this.#length);
      const heardAt = this.#heardAt;
      finals.push({ heardAt, run: () => this.#transcribeOne(samples, true, heardAt) });
      void drain();
    }
    this.#length = 0;
    this.#transcribed = 0;
  }

  #request() {
    this.#transcribed = this.#length;
    // Slice copies, because the buffer keeps changing.
    const samples = this.#samples.slice(0, this.#length);
    const heardAt = this.#heardAt;
    partials.set(this, { heardAt, run: () => this.#transcribeOne(samples, false, heardAt) });
    void drain();
  }

  async #transcribeOne(samples: Float32Array, final: boolean, heardAt: number) {
    try {
      const text = (await this.#transcribe(samples)).replace(MISHEARD_REMOVE_PATTERN, 'remove');
      // Silence after a phrase often changes only its case or punctuation.
      const spoken = words(text).join(' ');
      if (spoken && spoken !== this.#reported) {
        this.#reported = spoken;
        this.#onText(text, heardAt);
      }
      if (final) this.#onEnd(text, heardAt);
    } catch (error) {
      console.error('Transcription failed:', error);
    }
  }
}
