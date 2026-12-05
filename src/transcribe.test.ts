import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { MAX_UTTERANCE_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES } from './consts.ts';
import { LiveTranscript } from './transcribe.ts';

// 20 ms at 16 kHz mono.
const PACKET_SAMPLES = 320;
const HALF_SECOND_PACKETS = TRANSCRIPT_WINDOW_SAMPLES / PACKET_SAMPLES;
const PACKETS_TO_LIMIT = MAX_UTTERANCE_SAMPLES / PACKET_SAMPLES;
const REST_PACKETS = 10;
const REST_SAMPLES = REST_PACKETS * PACKET_SAMPLES;
const FAILING_CALL = 1;
const LIVE_CALL = 1;
const TEXT = 'hello there';
// Same words as TEXT, with different case and punctuation.
const FINAL_TEXT = 'Hello, there.';
const FAILURE = new Error('model failed');

// Records the length of each call. The answer for call n comes from answer(n).
function fakeTranscribe(answer: (call: number) => Promise<string> = async () => TEXT) {
  const lengths: number[] = [];
  const transcribe = (samples: Float32Array) => {
    lengths.push(samples.length);
    return answer(lengths.length);
  };
  return { lengths, transcribe };
}

function addPackets(transcript: LiveTranscript, packets: number) {
  for (let index = 0; index < packets; index++) transcript.add(new Float32Array(PACKET_SAMPLES));
}

// Lets the queued promise callbacks run before the test checks anything.
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('nothing is transcribed before half a second of speech, and at half a second it is', () => {
  const { lengths, transcribe } = fakeTranscribe();
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, HALF_SECOND_PACKETS - 1);
  assert.deepEqual(lengths, []);
  addPackets(transcript, 1);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES]);
});

test('each further half second transcribes the whole utterance so far', async () => {
  const { lengths, transcribe } = fakeTranscribe();
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, 2 * HALF_SECOND_PACKETS);
  await settle();
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, 2 * TRANSCRIPT_WINDOW_SAMPLES]);
});

test('end transcribes the speech shorter than half a second, with the whole utterance', async () => {
  const { lengths, transcribe } = fakeTranscribe();
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, HALF_SECOND_PACKETS + REST_PACKETS);
  transcript.end();
  await settle();
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES + REST_SAMPLES]);
});

test('the next utterance after end starts from zero', async () => {
  const { lengths, transcribe } = fakeTranscribe();
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, REST_PACKETS);
  transcript.end();
  await settle();
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  assert.deepEqual(lengths, [REST_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES]);
});

test('speech past the limit continues as a new utterance', async () => {
  const { lengths, transcribe } = fakeTranscribe();
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, PACKETS_TO_LIMIT);
  await settle();
  // The first packet here goes past the limit, so it starts the new utterance.
  assert.doesNotThrow(() => addPackets(transcript, HALF_SECOND_PACKETS));
  await settle();
  // The limit is transcribed live, then again as the final text when the next packet goes past it.
  assert.deepEqual(lengths, [
    TRANSCRIPT_WINDOW_SAMPLES,
    MAX_UTTERANCE_SAMPLES,
    MAX_UTTERANCE_SAMPLES,
    TRANSCRIPT_WINDOW_SAMPLES,
  ]);
});

test('while one transcription runs, only the newest waiting audio is kept', async () => {
  const held: Array<() => void> = [];
  const { lengths, transcribe } = fakeTranscribe(() => new Promise((resolve) => held.push(() => resolve(TEXT))));
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, HALF_SECOND_PACKETS);
  addPackets(transcript, HALF_SECOND_PACKETS);
  addPackets(transcript, HALF_SECOND_PACKETS);
  // Each release lets the running call finish, and the next waiting call start.
  held.shift()?.();
  await settle();
  held.shift()?.();
  await settle();
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, 3 * TRANSCRIPT_WINDOW_SAMPLES]);
});

test('the end of an utterance is kept when the next one starts during a transcription', async () => {
  const held: Array<() => void> = [];
  const { lengths, transcribe } = fakeTranscribe(() => new Promise((resolve) => held.push(() => resolve(TEXT))));
  const transcript = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(transcript, PACKETS_TO_LIMIT + HALF_SECOND_PACKETS);
  for (let call = 0; call < 3; call++) {
    held.shift()?.();
    await settle();
  }
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, MAX_UTTERANCE_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES]);
});

test('onEnd gets the final text once, and onText is not called again when the words are the same', async () => {
  const { transcribe } = fakeTranscribe(async (call) => (call === LIVE_CALL ? TEXT : FINAL_TEXT));
  const texts: string[] = [];
  const ends: string[] = [];
  const transcript = new LiveTranscript(transcribe, (text) => texts.push(text), (text) => ends.push(text));
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  addPackets(transcript, REST_PACKETS);
  transcript.end();
  await settle();
  assert.deepEqual(texts, [TEXT]);
  assert.deepEqual(ends, [FINAL_TEXT]);
});

test('text is reported again only when its words change', async () => {
  const answers = ['Hello John.', 'Hello Joanna.', 'Hello, joanna', 'Hello Joanna, play'];
  const { transcribe } = fakeTranscribe(async (call) => answers[call - 1]);
  const texts: string[] = [];
  const transcript = new LiveTranscript(transcribe, (text) => texts.push(text), () => {});
  for (const _ of answers) {
    addPackets(transcript, HALF_SECOND_PACKETS);
    await settle();
  }
  assert.deepEqual(texts, ['Hello John.', 'Hello Joanna.', 'Hello Joanna, play']);
});

test('the misheard "Chmov" and "Chmów" are reported as "remove", in the live text and at the end', async () => {
  // What the model wrote for "Joana, remove" in a real call. "Chmovs" is another word, so it stays.
  const answers = ['Joana Chmov.', 'Joana Chmów, Chmovs'];
  const { transcribe } = fakeTranscribe(async (call) => answers[call - 1]);
  const texts: string[] = [];
  const ends: string[] = [];
  const transcript = new LiveTranscript(transcribe, (text) => texts.push(text), (text) => ends.push(text));
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  transcript.end();
  await settle();
  assert.deepEqual(texts, ['Joana remove.', 'Joana remove, Chmovs']);
  assert.deepEqual(ends, ['Joana remove, Chmovs']);
});

test('empty text is not reported', async () => {
  const { lengths, transcribe } = fakeTranscribe(async () => '');
  const texts: string[] = [];
  const transcript = new LiveTranscript(transcribe, (text) => texts.push(text), () => {});
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  // Control: the transcription did run.
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES]);
  assert.deepEqual(texts, []);
});

test('a failed transcription is logged, and the next window still works', async (t: TestContext) => {
  const logged = t.mock.method(console, 'error', () => {});
  const { transcribe } = fakeTranscribe((call) => (call === FAILING_CALL ? Promise.reject(FAILURE) : Promise.resolve(TEXT)));
  const texts: string[] = [];
  const transcript = new LiveTranscript(transcribe, (text) => texts.push(text), () => {});
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  addPackets(transcript, HALF_SECOND_PACKETS);
  await settle();
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual(texts, [TEXT]);
});
