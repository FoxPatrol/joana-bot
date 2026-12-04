import { join } from 'node:path';
import sherpa from 'sherpa-onnx-node';
import { SPEECH_MODEL_FOLDER, SPEECH_SAMPLE_RATE } from '../consts.ts';
import type { Transcribe } from '../types.ts';
import {
  PARAKEET_DECODER_FILE,
  PARAKEET_DECODING,
  PARAKEET_ENCODER_FILE,
  PARAKEET_FEATURE_DIM,
  PARAKEET_HINT_SCORE,
  PARAKEET_HINT_TOKENS,
  PARAKEET_JOINER_FILE,
  PARAKEET_MISSPELLED_NAME,
  PARAKEET_NAME,
  PARAKEET_PADDING_SAMPLES,
  PARAKEET_PROVIDER,
  PARAKEET_THREADS,
  PARAKEET_TOKENS_FILE,
  PARAKEET_TYPE,
} from './consts.ts';

export async function load(): Promise<Transcribe> {
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SPEECH_SAMPLE_RATE, featureDim: PARAKEET_FEATURE_DIM },
    modelConfig: {
      transducer: {
        encoder: join(SPEECH_MODEL_FOLDER, PARAKEET_ENCODER_FILE),
        decoder: join(SPEECH_MODEL_FOLDER, PARAKEET_DECODER_FILE),
        joiner: join(SPEECH_MODEL_FOLDER, PARAKEET_JOINER_FILE),
      },
      tokens: join(SPEECH_MODEL_FOLDER, PARAKEET_TOKENS_FILE),
      modelType: PARAKEET_TYPE,
      numThreads: PARAKEET_THREADS,
      provider: PARAKEET_PROVIDER,
    },
    decodingMethod: PARAKEET_DECODING,
    hotwordsScore: PARAKEET_HINT_SCORE,
  });

  return async (samples) => {
    const stream = recognizer.createStream(PARAKEET_HINT_TOKENS);
    const padded = new Float32Array(samples.length + 2 * PARAKEET_PADDING_SAMPLES);
    padded.set(samples, PARAKEET_PADDING_SAMPLES);
    stream.acceptWaveform({ samples: padded, sampleRate: SPEECH_SAMPLE_RATE });
    const { text } = await recognizer.decodeAsync(stream);
    return text.trim().replace(PARAKEET_MISSPELLED_NAME, PARAKEET_NAME);
  };
}
