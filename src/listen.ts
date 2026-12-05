// CommonJS, so a named import fails at runtime.
import opus from '@discordjs/opus';
import { EndBehaviorType, type VoiceConnection, VoiceConnectionStatus, type VoiceReceiver } from '@discordjs/voice';
import {
  BYTES_PER_SAMPLE,
  INT16_SCALE,
  SPEECH_CHANNELS,
  SPEECH_SAMPLE_RATE,
  UTTERANCE_END_MS,
  WAKE_WORD,
} from './consts.ts';
import { words } from './match.ts';
import { LiveTranscript, loadTranscriber } from './transcribe.ts';
import type { Transcribe } from './types.ts';

/** People who used !listen off, in any server. Kept in memory, so a restart forgets them. */
const optedOut = new Set<string>();
/** How many times each person used !listen off, so audio heard before one is never used. */
const optOuts = new Map<string, number>();

export class Listener {
  /** Runs once for each utterance whose final text has the wake word. heardAt: when its last audio arrived, ms since epoch. */
  onWake: (text: string, heardAt: number) => void = () => {};
  /** Runs after each half second of someone's speech, with the text of the utterance so far. heardAt: when its last audio arrived, ms since epoch. */
  onSpeech: (userId: string, text: string, heardAt: number) => void = () => {};
  readonly #receiver: VoiceReceiver;
  readonly #transcribe: Transcribe;

  // Tests pass their own transcribe, because the default one needs the model.
  constructor(
    receiver: VoiceReceiver,
    isPerson: (userId: string) => boolean,
    transcribe: Transcribe = async (samples) => (await loadTranscriber())(samples),
  ) {
    this.#receiver = receiver;
    this.#transcribe = transcribe;
    receiver.speaking.on('start', (userId) => {
      if (optedOut.has(userId) || !isPerson(userId) || receiver.subscriptions.has(userId)) return;
      try {
        this.#listen(userId);
      } catch (error) {
        console.error('Listening failed:', error);
      }
    });
  }

  /** Drops the person's current utterance. */
  stop(userId: string) {
    this.#receiver.subscriptions.get(userId)?.destroy();
  }

  #listen(userId: string) {
    // Made before subscribing, so a failure leaves no subscription behind.
    const decoder = new opus.OpusEncoder(SPEECH_SAMPLE_RATE, SPEECH_CHANNELS);
    // Queued audio may wait past !listen off, even past a quick !listen on, so every step checks that no
    // opt-out happened since this audio was heard. The model then never runs on it; '' reports nothing.
    const optOutsBefore = optOuts.get(userId);
    const allowed = () => optOuts.get(userId) === optOutsBefore;
    const transcript = new LiveTranscript(
      async (samples) => (allowed() ? this.#transcribe(samples) : ''),
      (text, heardAt) => { if (allowed()) this.onSpeech(userId, text, heardAt); },
      (text, heardAt) => { if (allowed() && words(text).includes(WAKE_WORD)) this.onWake(text, heardAt); },
    );
    const stream = this.#receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterInactivity, duration: UTTERANCE_END_MS },
    });

    stream.on('data', (packet: Buffer) => {
      try {
        const pcm = decoder.decode(packet);
        const samples = new Float32Array(pcm.length / BYTES_PER_SAMPLE);
        for (let index = 0; index < samples.length; index++) {
          samples[index] = pcm.readInt16LE(index * BYTES_PER_SAMPLE) / INT16_SCALE;
        }
        transcript.add(samples);
      } catch (error) {
        // A malformed packet must not crash the bot.
        stream.destroy(error as Error);
      }
    });
    stream.on('end', () => transcript.end());
    stream.on('error', (error) => console.error('Listening failed:', error));
  }
}

const listeners = new Map<string, Listener>();

export function optOut(userId: string) {
  optedOut.add(userId);
  optOuts.set(userId, (optOuts.get(userId) ?? 0) + 1);
  for (const listener of listeners.values()) listener.stop(userId);
}

export function optIn(userId: string) {
  optedOut.delete(userId);
}

export function listenerFor(
  connection: VoiceConnection,
  isPerson: (userId: string) => boolean,
  transcribe?: Transcribe,
) {
  const guildId = connection.joinConfig.guildId;
  const existing = listeners.get(guildId);
  if (existing) return existing;

  const listener = new Listener(connection.receiver, isPerson, transcribe);
  listeners.set(guildId, listener);
  connection.once(VoiceConnectionStatus.Destroyed, () => {
    listeners.delete(guildId);
    for (const userId of connection.receiver.subscriptions.keys()) listener.stop(userId);
  });
  return listener;
}
