import { join } from 'node:path';
import sherpa from 'sherpa-onnx-node';
import { SPEECH_MODEL_FOLDER, SPEECH_SAMPLE_RATE } from '../consts.ts';
import type { Transcribe } from '../types.ts';
import {
  PARAKEET_DECODER_FILE,
  PARAKEET_DECODING,
  PARAKEET_ENCODER_FILE,
  PARAKEET_FEATURE_DIM,
  PARAKEET_JOINER_FILE,
  PARAKEET_PROVIDER,
  PARAKEET_THREADS,
  PARAKEET_TOKENS_FILE,
  PARAKEET_TYPE,
  PARAKEET_WAKE_SCORE,
  PARAKEET_WAKE_TOKENS,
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
    hotwordsScore: PARAKEET_WAKE_SCORE,
  });

  return async (samples) => {
    const stream = recognizer.createStream(PARAKEET_WAKE_TOKENS);
    stream.acceptWaveform({ samples, sampleRate: SPEECH_SAMPLE_RATE });
    return (await recognizer.decodeAsync(stream)).text.trim();
  };
}
