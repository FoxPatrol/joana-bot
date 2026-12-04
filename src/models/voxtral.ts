import { join } from 'node:path';
import { TranscribeModel } from 'transcribe-cpp';
import { SPEECH_MODEL_FOLDER } from '../consts.ts';
import type { Transcribe } from '../types.ts';
import { VOXTRAL_BACKEND, VOXTRAL_FILE, VOXTRAL_THREADS } from './consts.ts';

export async function load(): Promise<Transcribe> {
  const model = await TranscribeModel.load(join(SPEECH_MODEL_FOLDER, VOXTRAL_FILE), { backend: VOXTRAL_BACKEND });
  const session = model.createSession({ nThreads: VOXTRAL_THREADS });
  return async (samples) => (await session.run(samples)).text.trim();
}
