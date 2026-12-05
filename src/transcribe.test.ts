import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { MAX_TRANSCRIPT_DELAY_MS, MAX_UTTERANCE_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES } from './consts.ts';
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
const ONE_AT_A_TIME = 1;
const FINAL_TEXTS = ['first ending', 'second ending', 'third ending'];
// Clock times in ms since epoch, for the mocked Date.
const FIRST_HEARD_AT = 1_000;
const LAST_HEARD_AT = 2_000;
const LATER_TIME = 3_000;
const JUST_TOO_LATE_MS = MAX_TRANSCRIPT_DELAY_MS + 1;
// The older final is heard at FIRST_HEARD_AT, the newer one GAP_MS later. At CHECK_AT the older one is past
// the limit and the newer one is not.
const GAP_MS = 3_000;
const NEWER_HEARD_AT = FIRST_HEARD_AT + GAP_MS;
const CHECK_AT = FIRST_HEARD_AT + 2 * GAP_MS;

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

// Each call waits in held until the test releases it. Records the length of each call, and how many run at once.
function holdingTranscribe(answer: (call: number) => string = () => TEXT) {
  const lengths: number[] = [];
  const held: Array<() => void> = [];
  const concurrency = { running: 0, max: 0 };
  const transcribe = (samples: Float32Array) => {
    lengths.push(samples.length);
    const text = answer(lengths.length);
    concurrency.running++;
    concurrency.max = Math.max(concurrency.max, concurrency.running);
    return new Promise<string>((resolve) => {
      held.push(() => {
        concurrency.running--;
        resolve(text);
      });
    });
  };
  return { lengths, held, concurrency, transcribe };
}

// Finishes the oldest held call, then lets the queued callbacks run.
async function release(held: Array<() => void>) {
  held.shift()?.();
  await settle();
}

// Finishes held calls until none is left, including the ones that start after each release.
async function releaseAll(held: Array<() => void>) {
  while (held.length) await release(held);
}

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

test('two speakers never transcribe at the same time', async () => {
  const { lengths, held, concurrency, transcribe } = holdingTranscribe();
  const first = new LiveTranscript(transcribe, () => {}, () => {});
  const second = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(first, HALF_SECOND_PACKETS);
  addPackets(second, HALF_SECOND_PACKETS);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES]);
  await release(held);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, TRANSCRIPT_WINDOW_SAMPLES]);
  await releaseAll(held);
  assert.equal(concurrency.max, ONE_AT_A_TIME);
});

test('a waiting final runs before another speaker\'s waiting half-second update', async () => {
  const { lengths, held, transcribe } = holdingTranscribe();
  const speakerA = new LiveTranscript(transcribe, () => {}, () => {});
  const speakerB = new LiveTranscript(transcribe, () => {}, () => {});
  // A's first half second runs; its second waits as an update.
  addPackets(speakerA, HALF_SECOND_PACKETS);
  addPackets(speakerA, HALF_SECOND_PACKETS);
  addPackets(speakerB, REST_PACKETS);
  speakerB.end();
  await releaseAll(held);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, REST_SAMPLES, 2 * TRANSCRIPT_WINDOW_SAMPLES]);
});

test('every final waits its turn, in order', async () => {
  const answers = [TEXT, ...FINAL_TEXTS];
  const { lengths, held, transcribe } = holdingTranscribe((call) => answers[call - 1]);
  const ends: string[] = [];
  const running = new LiveTranscript(transcribe, () => {}, () => {});
  addPackets(running, HALF_SECOND_PACKETS);
  for (const _ of FINAL_TEXTS) {
    const speaker = new LiveTranscript(transcribe, () => {}, (text) => ends.push(text));
    addPackets(speaker, REST_PACKETS);
    speaker.end();
  }
  await releaseAll(held);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, REST_SAMPLES, REST_SAMPLES, REST_SAMPLES]);
  assert.deepEqual(ends, FINAL_TEXTS);
});

test('the texts carry the time their last audio arrived', async (t: TestContext) => {
  t.mock.timers.enable({ apis: ['Date'], now: FIRST_HEARD_AT });
  const { held, transcribe } = holdingTranscribe();
  const liveHeardAt: number[] = [];
  const endHeardAt: number[] = [];
  const transcript = new LiveTranscript(transcribe, (_, heardAt) => liveHeardAt.push(heardAt), (_, heardAt) => endHeardAt.push(heardAt));
  addPackets(transcript, HALF_SECOND_PACKETS);
  // The end is queued while the half-second update still runs on the held call.
  t.mock.timers.setTime(LAST_HEARD_AT);
  addPackets(transcript, REST_PACKETS);
  transcript.end();
  // The clock moves on before the queued final runs, so it must keep LAST_HEARD_AT.
  t.mock.timers.setTime(LATER_TIME);
  await releaseAll(held);
  assert.deepEqual(liveHeardAt, [FIRST_HEARD_AT]);
  assert.deepEqual(endHeardAt, [LAST_HEARD_AT]);
});

const AGE_CASES = [
  {
    name: 'a final heard exactly the limit ago is still transcribed',
    ageMs: MAX_TRANSCRIPT_DELAY_MS,
    expectedLengths: [TRANSCRIPT_WINDOW_SAMPLES, REST_SAMPLES],
    expectedEnds: [FINAL_TEXT],
  },
  {
    name: 'a final heard one millisecond past the limit is dropped',
    ageMs: JUST_TOO_LATE_MS,
    expectedLengths: [TRANSCRIPT_WINDOW_SAMPLES],
    expectedEnds: [],
  },
];

for (const { name, ageMs, expectedLengths, expectedEnds } of AGE_CASES) {
  test(name, async (t: TestContext) => {
    t.mock.timers.enable({ apis: ['Date'], now: FIRST_HEARD_AT });
    const { lengths, held, transcribe } = holdingTranscribe((call) => (call === LIVE_CALL ? TEXT : FINAL_TEXT));
    const ends: string[] = [];
    const running = new LiveTranscript(transcribe, () => {}, () => {});
    const speaker = new LiveTranscript(transcribe, () => {}, (text) => ends.push(text));
    addPackets(running, HALF_SECOND_PACKETS);
    addPackets(speaker, REST_PACKETS);
    speaker.end();
    t.mock.timers.setTime(FIRST_HEARD_AT + ageMs);
    await releaseAll(held);
    assert.deepEqual(lengths, expectedLengths);
    assert.deepEqual(ends, expectedEnds);
  });
}

test('the oldest waiting finals are dropped and newer ones still run', async (t: TestContext) => {
  t.mock.timers.enable({ apis: ['Date'], now: FIRST_HEARD_AT });
  const { lengths, held, transcribe } = holdingTranscribe((call) => (call === LIVE_CALL ? TEXT : FINAL_TEXT));
  const endHeardAt: number[] = [];
  const running = new LiveTranscript(transcribe, () => {}, () => {});
  const older = new LiveTranscript(transcribe, () => {}, (_, heardAt) => endHeardAt.push(heardAt));
  const newer = new LiveTranscript(transcribe, () => {}, (_, heardAt) => endHeardAt.push(heardAt));
  addPackets(running, HALF_SECOND_PACKETS);
  addPackets(older, REST_PACKETS);
  older.end();
  t.mock.timers.setTime(NEWER_HEARD_AT);
  addPackets(newer, REST_PACKETS);
  newer.end();
  t.mock.timers.setTime(CHECK_AT);
  await releaseAll(held);
  // Only the running call and the newer final reach the model.
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES, REST_SAMPLES]);
  assert.deepEqual(endHeardAt, [NEWER_HEARD_AT]);
});

test('a stale half-second update is dropped without onText', async (t: TestContext) => {
  t.mock.timers.enable({ apis: ['Date'], now: FIRST_HEARD_AT });
  const { lengths, held, transcribe } = holdingTranscribe();
  const texts: string[] = [];
  const running = new LiveTranscript(transcribe, () => {}, () => {});
  const stale = new LiveTranscript(transcribe, (text) => texts.push(text), () => {});
  addPackets(running, HALF_SECOND_PACKETS);
  addPackets(stale, HALF_SECOND_PACKETS);
  t.mock.timers.setTime(FIRST_HEARD_AT + JUST_TOO_LATE_MS);
  await releaseAll(held);
  assert.deepEqual(lengths, [TRANSCRIPT_WINDOW_SAMPLES]);
  assert.deepEqual(texts, []);
});
