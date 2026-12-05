// Runs in a worker thread, so onnxruntime's session.run does not block the bot's event loop.
// Node runs this file as .ts through type stripping, not tsx, so keep it to erasable TypeScript.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type MessagePort, parentPort } from 'node:worker_threads';
import { Tokenizer } from '@huggingface/tokenizers';
import ort from 'onnxruntime-node';
import {
  INTENT_ATTENTION_MASK,
  INTENT_FLOAT_TYPE,
  INTENT_INT_TYPE,
  INTENT_MASK_SUFFIX,
  INTENT_MODEL_FILE,
  INTENT_MODEL_FOLDER,
  INTENT_SETTINGS_FILE,
  INTENT_THREADS,
  INTENT_TOKENIZER_CONFIG_FILE,
  INTENT_TOKENIZER_FILE,
} from './consts.ts';
import { buildInputs, decodeAnswer } from './inputs.ts';
import type { IntentRequest, IntentSettings } from './types.ts';

const port = parentPort as MessagePort;

function tensor(name: string, values: number[] | boolean[]) {
  const shape = [1, values.length];
  if (name.endsWith(INTENT_MASK_SUFFIX) && name !== INTENT_ATTENTION_MASK) {
    return new ort.Tensor(INTENT_FLOAT_TYPE, Float32Array.from(values as boolean[], Number), shape);
  }
  return new ort.Tensor(INTENT_INT_TYPE, BigInt64Array.from(values as number[], BigInt), shape);
}

try {
  const settings = JSON.parse(readFileSync(join(INTENT_MODEL_FOLDER, INTENT_SETTINGS_FILE), 'utf8')) as IntentSettings;
  const tokenizer = new Tokenizer(
    JSON.parse(readFileSync(join(INTENT_MODEL_FOLDER, INTENT_TOKENIZER_FILE), 'utf8')),
    JSON.parse(readFileSync(join(INTENT_MODEL_FOLDER, INTENT_TOKENIZER_CONFIG_FILE), 'utf8')),
  );
  const tokenize = (piece: string) => tokenizer.encode(piece, { add_special_tokens: false }).ids;
  const session = await ort.InferenceSession.create(join(INTENT_MODEL_FOLDER, INTENT_MODEL_FILE), { intraOpNumThreads: INTENT_THREADS });

  port.on('message', async ({ id, text, labels }: IntentRequest) => {
    try {
      const { feeds, starts, ends } = buildInputs(text, labels, tokenize);
      const input: Record<string, ort.Tensor> = {};
      for (const [name, values] of Object.entries(feeds)) input[name] = tensor(name, values);
      const out = await session.run(input);
      const answer = decodeAnswer(labels, text, starts, ends, settings, {
        cls_logits: out.cls_logits.data as Float32Array,
        pair_indices: out.pair_indices.data as BigInt64Array,
        pair_logits: out.pair_logits.data as Float32Array,
        pair_valid: out.pair_valid.data as Uint8Array,
        null_logits: out.null_logits.data as Float32Array,
      });
      port.postMessage({ id, answer });
    } catch (error) {
      port.postMessage({ id, error: String(error) });
    }
  });
  port.postMessage({ loaded: true });
} catch (error) {
  port.postMessage({ loaded: false, error: String(error) });
}
