import sherpa, { type OfflineRecognizer } from 'sherpa-onnx-node';
import { join } from 'node:path';
import {
  MAX_UTTERANCE_SAMPLES,
  SPEECH_DECODER_FILE,
  SPEECH_DECODING,
  SPEECH_ENCODER_FILE,
  SPEECH_FEATURE_DIM,
  SPEECH_JOINER_FILE,
  SPEECH_MODEL_FOLDER,
  SPEECH_MODEL_TYPE,
  SPEECH_PROVIDER,
  SPEECH_SAMPLE_RATE,
  SPEECH_THREADS,
  SPEECH_TOKENS_FILE,
  TRANSCRIPT_WINDOW_SAMPLES,
  WAKE_WORD_SCORE,
  WAKE_WORD_TOKENS,
} from './consts.ts';
import { words } from './match.ts';
import type { Transcribe } from './types.ts';

let recognizer: OfflineRecognizer | undefined;

/** Loads the model once, and returns a function that transcribes one utterance. */
export function loadTranscriber(): Transcribe {
  const loaded = (recognizer ??= new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SPEECH_SAMPLE_RATE, featureDim: SPEECH_FEATURE_DIM },
    modelConfig: {
      transducer: {
        encoder: join(SPEECH_MODEL_FOLDER, SPEECH_ENCODER_FILE),
        decoder: join(SPEECH_MODEL_FOLDER, SPEECH_DECODER_FILE),
        joiner: join(SPEECH_MODEL_FOLDER, SPEECH_JOINER_FILE),
      },
      tokens: join(SPEECH_MODEL_FOLDER, SPEECH_TOKENS_FILE),
      modelType: SPEECH_MODEL_TYPE,
      numThreads: SPEECH_THREADS,
      provider: SPEECH_PROVIDER,
    },
    decodingMethod: SPEECH_DECODING,
    hotwordsScore: WAKE_WORD_SCORE,
  }));

  return async (samples) => {
    const stream = loaded.createStream(WAKE_WORD_TOKENS);
    stream.acceptWaveform({ samples, sampleRate: SPEECH_SAMPLE_RATE });
    return (await loaded.decodeAsync(stream)).text.trim();
  };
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
        const text = await this.#transcribe(samples);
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
