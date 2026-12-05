import { MAX_UTTERANCE_SAMPLES, MISHEARD_REMOVE_PATTERN, TRANSCRIPT_WINDOW_SAMPLES } from './consts.ts';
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

/** Transcribes one person's utterance again after each half second of speech. */
export class LiveTranscript {
  readonly #transcribe: Transcribe;
  readonly #onText: (text: string) => void;
  readonly #onEnd: (text: string) => void;
  readonly #samples = new Float32Array(MAX_UTTERANCE_SAMPLES);
  #length = 0;
  #transcribed = 0;
  /** Complete utterances waiting for the running transcription. */
  readonly #finished: Float32Array[] = [];
  /** The current utterance, waiting too. Only the newest is kept, so a slow machine cannot build a backlog. */
  #next?: Float32Array;
  #busy = false;
  /** The words last passed to onText. */
  #reported = '';

  constructor(transcribe: Transcribe, onText: (text: string) => void, onEnd: (text: string) => void) {
    this.#transcribe = transcribe;
    this.#onText = onText;
    this.#onEnd = onEnd;
  }

  add(samples: Float32Array) {
    // Callers pass 20 ms packets, but a packet may be up to 120 ms.
    if (this.#length + samples.length > MAX_UTTERANCE_SAMPLES) this.end();
    this.#samples.set(samples, this.#length);
    this.#length += samples.length;
    if (this.#length - this.#transcribed >= TRANSCRIPT_WINDOW_SAMPLES) this.#request();
  }

  /** Transcribes the whole utterance a last time, and starts over. */
  end() {
    // Replaces any waiting part of the same utterance.
    this.#next = undefined;
    if (this.#length) {
      this.#finished.push(this.#samples.slice(0, this.#length));
      void this.#run();
    }
    this.#length = 0;
    this.#transcribed = 0;
  }

  #request() {
    this.#transcribed = this.#length;
    // Slice copies, because the buffer keeps changing.
    this.#next = this.#samples.slice(0, this.#length);
    void this.#run();
  }

  async #run() {
    if (this.#busy) return;
    this.#busy = true;
    while (this.#finished.length || this.#next) {
      const finished = this.#finished.shift();
      const samples = finished ?? this.#next!;
      if (!finished) this.#next = undefined;
      try {
        const text = (await this.#transcribe(samples)).replace(MISHEARD_REMOVE_PATTERN, 'remove');
        // Silence after a phrase often changes only its case or punctuation.
        const spoken = words(text).join(' ');
        if (spoken && spoken !== this.#reported) {
          this.#reported = spoken;
          this.#onText(text);
        }
        if (finished) this.#onEnd(text);
      } catch (error) {
        console.error('Transcription failed:', error);
      }
    }
    this.#busy = false;
  }
}
