import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { INTENT_LOG, INTENT_TELEMETRY_ENV, INTENT_TELEMETRY_OFF } from './consts.ts';
import type { IntentAnswer, IntentRequest, IntentWorkerMessage } from './types.ts';

interface Pending {
  resolve: (answer: IntentAnswer) => void;
  reject: (error: Error) => void;
}

interface Session {
  worker: Worker;
  // Resolves true once the model is loaded, and false if it fails or the worker exits first.
  ready: Promise<boolean>;
  pending: Map<number, Pending>;
  nextId: number;
}

let session: Session | undefined;

function createSession(): Session {
  // Must be set before ONNX Runtime loads, and the worker loads it, so it is set here.
  process.env[INTENT_TELEMETRY_ENV] = INTENT_TELEMETRY_OFF;
  // .ts when run from source, .mjs in the Windows bundle, where this file and the worker sit in the same folder.
  // Only the telemetry setting, so the worker's code never sees the Discord token.
  const env = { [INTENT_TELEMETRY_ENV]: INTENT_TELEMETRY_OFF };
  const worker = new Worker(new URL(`./intentWorker${extname(fileURLToPath(import.meta.url))}`, import.meta.url), { env });
  const pending = new Map<number, Pending>();
  let markReady: (loaded: boolean) => void = () => {};
  const ready = new Promise<boolean>((resolve) => { markReady = resolve; });
  const self: Session = { worker, ready, pending, nextId: 0 };
  let loaded = false;
  const rejectAll = (error: Error) => {
    for (const call of pending.values()) call.reject(error);
    pending.clear();
  };

  worker.on('message', (message: IntentWorkerMessage) => {
    if (!('id' in message)) {
      if (message.loaded) {
        console.log(INTENT_LOG.ready);
        loaded = true;
        markReady(true);
      } else {
        // The text is left out of the log, because it may be private talk. This is only the model's files.
        console.error(INTENT_LOG.failed, message.error);
        markReady(false);
      }
      return;
    }
    const call = pending.get(message.id);
    pending.delete(message.id);
    if (!call) return;
    if ('answer' in message) call.resolve(message.answer);
    else call.reject(new Error(message.error));
  });
  worker.on('error', (error) => {
    console.error(INTENT_LOG.failed, error);
    markReady(false);
    rejectAll(error);
  });
  worker.on('exit', () => {
    markReady(false);
    rejectAll(new Error(INTENT_LOG.stopped));
    // Only a crash after loading starts a new worker on the next call. A failed load stays failed, so a
    // missing model or too little memory is not loaded again for every phrase.
    if (session === self && loaded) session = undefined;
  });
  return self;
}

function startSession(): Session {
  if (!session) session = createSession();
  return session;
}

export const intentModel = {
  /** Loads the model in a worker thread, so the first phrase does not wait for it. Does nothing when it is running. */
  start(): void {
    startSession();
  },
  /** Ranks the labels for a text. Rejects when the model is not loaded, or the worker stops before it answers. */
  async classify(text: string, labels: string[]): Promise<IntentAnswer> {
    const current = startSession();
    if (!(await current.ready)) throw new Error(INTENT_LOG.unavailable);
    // shortcut: a call that readIntent gave up on stays pending until the worker answers or exits; add a per-call timeout here if the worker is ever seen to hang.
    return new Promise<IntentAnswer>((resolve, reject) => {
      const id = current.nextId++;
      current.pending.set(id, { resolve, reject });
      const request: IntentRequest = { id, text, labels };
      current.worker.postMessage(request);
    });
  },
  /** Stops the worker. The next classify starts it again. */
  async stop(): Promise<void> {
    const current = session;
    session = undefined;
    await current?.worker.terminate();
  },
};
