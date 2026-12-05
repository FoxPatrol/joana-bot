import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { test, type TestContext } from 'node:test';
import opus from '@discordjs/opus';
import { AudioReceiveStream, type AudioReceiveStreamOptions, VoiceConnectionStatus } from '@discordjs/voice';
import { TRANSCRIPT_WINDOW_SAMPLES } from './consts.ts';
import { listenerFor, optIn, optOut } from './listen.ts';
import type { Transcribe } from './types.ts';

const USER_ID = 'user-1';
const BOT_ID = 'bot-1';
const GUILD_ID = 'guild-1';

const DISCORD_SAMPLE_RATE = 48_000;
const DISCORD_CHANNELS = 2;
// 20 ms of 48 kHz stereo 16-bit PCM.
const FRAME_BYTES = 3_840;
// 20 ms at 16 kHz mono.
const PACKET_SAMPLES = 320;
// Speech that fills one transcription window, which is half a second.
const HALF_SECOND_PACKETS = TRANSCRIPT_WINDOW_SAMPLES / PACKET_SAMPLES;
const TEXT = 'hello there';
const WAKE_TEXT = 'Joana, play Africa.';
const SHOUTED_WAKE_TEXT = 'Hey JOANA';
const OTHER_TEXT = 'Johnny is here.';
const SILENT_TEXT = '';
// Packets said after the half-second guess, so the final text is longer than the guess.
const TAIL_PACKETS = 1;
const FRAME_PACKET = new opus.OpusEncoder(DISCORD_SAMPLE_RATE, DISCORD_CHANNELS).encode(Buffer.alloc(FRAME_BYTES));
const MALFORMED_PACKET = Buffer.from([0xff, 0xff, 0xff]);

// Stands in for VoiceReceiver. Its streams are real, so they behave like Discord's.
class FakeReceiver {
  readonly speaking = new EventEmitter();
  readonly subscriptions = new Map<string, AudioReceiveStream>();
  readonly streams: AudioReceiveStream[] = [];

  subscribe(userId: string, options: AudioReceiveStreamOptions) {
    const stream = new AudioReceiveStream(options);
    this.streams.push(stream);
    this.subscriptions.set(userId, stream);
    stream.once('close', () => this.subscriptions.delete(userId));
    return stream;
  }
}

// Fake clock, so the end timer never runs and the test never waits on it.
function newReceiver(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const receiver = new FakeReceiver();
  t.after(() => {
    for (const stream of receiver.streams) stream.destroy();
  });
  return receiver;
}

interface ListenerOptions {
  isPerson?: (userId: string) => boolean;
  transcribe?: Transcribe;
}

// Registers the listener for the guild, and ends the registration when the test ends.
// The default transcribe is fake, because the real one loads the model.
function newListener(
  t: TestContext,
  receiver: FakeReceiver,
  { isPerson = () => true, transcribe = async () => SILENT_TEXT }: ListenerOptions = {},
) {
  const connection = Object.assign(new EventEmitter(), { joinConfig: { guildId: GUILD_ID }, receiver });
  t.after(() => connection.emit(VoiceConnectionStatus.Destroyed));
  const wakes: string[] = [];
  const listener = listenerFor(connection as never, isPerson, transcribe);
  listener.onWake = (text) => wakes.push(text);
  return { connection, listener, wakes };
}

// Like Discord does after a 'start' event: the stream exists right after the emit.
function startSpeaking(receiver: FakeReceiver, userId: string) {
  receiver.speaking.emit('start', userId);
  return receiver.subscriptions.get(userId) as AudioReceiveStream;
}

// Pushes packets one at a time, and waits for each to be handled, so the order is fixed.
async function speak(stream: AudioReceiveStream, packets: number) {
  for (let index = 0; index < packets; index++) {
    const heard = once(stream, 'data');
    stream.push(FRAME_PACKET);
    await heard;
  }
}

// Lets the queued promise callbacks run before the test checks anything.
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Waits on 'close' with a plain listener, so a destroy with an error does not reject.
function closed(stream: AudioReceiveStream) {
  return new Promise<void>((resolve) => stream.once('close', () => resolve()));
}

// Discord ends the stream when the speaker goes quiet, and that ends the utterance.
function endUtterance(stream: AudioReceiveStream) {
  const done = closed(stream);
  stream.push(null);
  return done;
}

// Each case ends the utterance, so the whole utterance is transcribed once more as the final text.
const WAKE_CASES = [
  { name: 'a final text with the wake word calls onWake once', text: WAKE_TEXT, wakes: [WAKE_TEXT] },
  { name: 'a final text with the wake word in capitals calls onWake once', text: SHOUTED_WAKE_TEXT, wakes: [SHOUTED_WAKE_TEXT] },
  { name: 'a final text without the wake word never calls onWake', text: OTHER_TEXT, wakes: [] },
  { name: 'an empty final text never calls onWake', text: SILENT_TEXT, wakes: [] },
];

for (const { name, text, wakes: expected } of WAKE_CASES) {
  test(name, async (t) => {
    const receiver = newReceiver(t);
    const { wakes } = newListener(t, receiver, { transcribe: async () => text });
    const stream = startSpeaking(receiver, USER_ID);
    // A new stream delivers its first packet on the next tick, so wait for 'data'.
    const heard = once(stream, 'data');
    stream.push(FRAME_PACKET);
    await heard;
    await endUtterance(stream);
    await settle();
    assert.deepEqual(wakes, expected);
  });
}

test('onWake gets the final text', async (t) => {
  const receiver = newReceiver(t);
  const { listener } = newListener(t, receiver, { transcribe: async () => WAKE_TEXT });
  const calls: string[] = [];
  listener.onWake = (text) => calls.push(text);
  const stream = startSpeaking(receiver, USER_ID);
  const heard = once(stream, 'data');
  stream.push(FRAME_PACKET);
  await heard;
  await endUtterance(stream);
  await settle();
  assert.deepEqual(calls, [WAKE_TEXT]);
});

test('a half-second guess with the wake word does not call onWake when the final text lacks it', async (t) => {
  const receiver = newReceiver(t);
  const answers = [WAKE_TEXT, OTHER_TEXT];
  const { wakes } = newListener(t, receiver, { transcribe: async () => answers.shift() ?? SILENT_TEXT });
  const stream = startSpeaking(receiver, USER_ID);
  await speak(stream, HALF_SECOND_PACKETS);
  await endUtterance(stream);
  await settle();
  assert.deepEqual(wakes, []);
});

test('another bot is never subscribed to', (t) => {
  const receiver = newReceiver(t);
  newListener(t, receiver, { isPerson: (userId) => userId !== BOT_ID });
  receiver.speaking.emit('start', BOT_ID);
  assert.equal(receiver.subscriptions.has(BOT_ID), false);
  // Control: the same event subscribes a person.
  receiver.speaking.emit('start', USER_ID);
  assert.equal(receiver.subscriptions.has(USER_ID), true);
});

test('opting out stops an utterance in progress, and onWake is not called', async (t) => {
  const receiver = newReceiver(t);
  const { wakes } = newListener(t, receiver, { transcribe: async () => WAKE_TEXT });
  const stream = startSpeaking(receiver, USER_ID);
  const heard = once(stream, 'data');
  stream.push(FRAME_PACKET);
  await heard;
  t.after(() => optIn(USER_ID));
  const done = closed(stream);
  optOut(USER_ID);
  await done;
  assert.equal(stream.destroyed, true);
  assert.deepEqual(wakes, []);
});

test('after opting out a new start does not subscribe, and after opting in it does', (t) => {
  const receiver = newReceiver(t);
  newListener(t, receiver);
  t.after(() => optIn(USER_ID));
  optOut(USER_ID);
  receiver.speaking.emit('start', USER_ID);
  assert.equal(receiver.subscriptions.has(USER_ID), false);
  optIn(USER_ID);
  receiver.speaking.emit('start', USER_ID);
  assert.equal(receiver.subscriptions.has(USER_ID), true);
});

test('destroying the connection stops an utterance in progress', async (t) => {
  const receiver = newReceiver(t);
  const { connection, wakes } = newListener(t, receiver, { transcribe: async () => WAKE_TEXT });
  const stream = startSpeaking(receiver, USER_ID);
  stream.push(FRAME_PACKET);
  const done = closed(stream);
  connection.emit(VoiceConnectionStatus.Destroyed);
  await done;
  assert.equal(stream.destroyed, true);
  assert.deepEqual(wakes, []);
});

test('a malformed packet ends that listening, and the next start listens again', async (t) => {
  t.mock.method(console, 'error', () => {});
  const receiver = newReceiver(t);
  newListener(t, receiver);
  const broken = startSpeaking(receiver, USER_ID);
  const done = closed(broken);
  assert.doesNotThrow(() => broken.push(MALFORMED_PACKET));
  await done;
  const next = startSpeaking(receiver, USER_ID);
  assert.notEqual(next, broken);
  assert.equal(receiver.subscriptions.get(USER_ID), next);
});

test('half a second of speech calls onSpeech with the person id and the text', async (t) => {
  const receiver = newReceiver(t);
  const { listener } = newListener(t, receiver, { transcribe: async () => TEXT });
  const spoken = new Promise<[string, string]>((resolve) => {
    listener.onSpeech = (userId, text) => resolve([userId, text]);
  });
  const stream = startSpeaking(receiver, USER_ID);
  await speak(stream, HALF_SECOND_PACKETS);
  assert.deepEqual(await spoken, [USER_ID, TEXT]);
});

test('a transcription that finishes after opting out is reported to neither onSpeech nor onWake', async (t) => {
  const receiver = newReceiver(t);
  // Each call waits until the test releases it, in the order the calls were made.
  const held: Array<(text: string) => void> = [];
  const transcribe: Transcribe = () => new Promise((resolve) => held.push(resolve));
  const { listener, wakes } = newListener(t, receiver, { transcribe });
  const spoken: string[] = [];
  listener.onSpeech = (_userId, text) => {
    spoken.push(text);
  };
  t.after(() => optIn(USER_ID));
  const stream = startSpeaking(receiver, USER_ID);
  await speak(stream, HALF_SECOND_PACKETS);
  // The utterance ends while the half-second guess still runs, so the final text waits behind it.
  await endUtterance(stream);
  optOut(USER_ID);
  assert.equal(held.length, 1);
  held.shift()?.(WAKE_TEXT);
  await settle();
  // The final text runs after opting out, but the model is not called for it.
  assert.equal(held.length, 0);
  assert.deepEqual(spoken, []);
  assert.deepEqual(wakes, []);
});

test('audio queued before opting out never reaches the model', async (t) => {
  const receiver = newReceiver(t);
  // Each call waits until the test releases it. The calls are recorded by their samples.
  const calls: Float32Array[] = [];
  const held: Array<(text: string) => void> = [];
  const transcribe: Transcribe = (samples) => {
    calls.push(samples);
    return new Promise((resolve) => held.push(resolve));
  };
  const { listener, wakes } = newListener(t, receiver, { transcribe });
  const spoken: string[] = [];
  listener.onSpeech = (_userId, text) => {
    spoken.push(text);
  };
  t.after(() => optIn(USER_ID));
  const stream = startSpeaking(receiver, USER_ID);
  // The half-second guess starts and holds the queue.
  await speak(stream, HALF_SECOND_PACKETS);
  // The utterance goes on and ends, so its final text waits behind the guess.
  await speak(stream, TAIL_PACKETS);
  await endUtterance(stream);
  optOut(USER_ID);
  // Release the guess. The queued final must run without calling the model.
  held.shift()?.(WAKE_TEXT);
  await settle();
  assert.deepEqual(calls.map((samples) => samples.length), [TRANSCRIPT_WINDOW_SAMPLES]);
  assert.deepEqual(spoken, []);
  assert.deepEqual(wakes, []);
  assert.equal(held.length, 0);
});

test('audio queued before opting out stays unused after opting back in', async (t) => {
  const receiver = newReceiver(t);
  // Each call waits until the test releases it. The calls are recorded by their samples.
  const calls: Float32Array[] = [];
  const held: Array<(text: string) => void> = [];
  const transcribe: Transcribe = (samples) => {
    calls.push(samples);
    return new Promise((resolve) => held.push(resolve));
  };
  const { listener, wakes } = newListener(t, receiver, { transcribe });
  const spoken: string[] = [];
  listener.onSpeech = (_userId, text) => {
    spoken.push(text);
  };
  t.after(() => optIn(USER_ID));
  const stream = startSpeaking(receiver, USER_ID);
  // The half-second guess starts and holds the queue.
  await speak(stream, HALF_SECOND_PACKETS);
  // The utterance goes on and ends, so its final text waits behind the guess.
  await speak(stream, TAIL_PACKETS);
  await endUtterance(stream);
  // Opting back in before the queue runs must not make the queued audio usable again.
  optOut(USER_ID);
  optIn(USER_ID);
  held.shift()?.(WAKE_TEXT);
  await settle();
  assert.deepEqual(calls.map((samples) => samples.length), [TRANSCRIPT_WINDOW_SAMPLES]);
  assert.deepEqual(spoken, []);
  assert.deepEqual(wakes, []);
  assert.equal(held.length, 0);

  // A new utterance after opting back in is transcribed as usual.
  const next = startSpeaking(receiver, USER_ID);
  await speak(next, HALF_SECOND_PACKETS);
  assert.equal(held.length, 1);
  held.shift()?.(TEXT);
  await settle();
  assert.deepEqual(spoken, [TEXT]);

  // Ends the new utterance and releases its final text, so the shared queue is empty again.
  await endUtterance(next);
  await settle();
  assert.equal(held.length, 1);
  held.shift()?.(TEXT);
  await settle();
  assert.equal(held.length, 0);
  assert.deepEqual(wakes, []);
});
