import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import {
  INTENT_MIN_CONFIDENCE,
  OTHER_COMMAND,
  PAUSE_COMMAND,
  RESUME_COMMAND,
  STOP_COMMAND,
} from './consts.ts';
import { readIntent } from './intent.ts';
import type { SpokenName } from './types.ts';

const ADDRESSED_TEXT = 'Joana, I hate this song.';
const ADDRESSED_HEY_TEXT = 'Hey Joana, I hate this song.';
const ADDRESSED_PT_TEXT = 'Olá Joana, odeio esta música.';
const TOLD_ABOUT_TEXT = 'I told Joana that the movie was terrible.';
const TALKED_ABOUT_TEXT = 'A Joana está farta do trabalho dela.';
const JOANAS_TEXT = 'Joanas are bad.';
const HIGH_CONFIDENCE = 0.9;
const CONFIDENCE_GAP = 0.01;
const SERVER_ERROR_STATUS = 500;
const FETCH_ERROR_MESSAGE = 'connection refused';
const PLAYING = false;
const PAUSED = true;

const CHANGE_SONG = 'change_song';
const BAD_SONG = 'bad_song';
const PAUSE_MUSIC = 'pause_music';
const RESUME_MUSIC = 'resume_music';
const STOP_MUSIC = 'stop_music';
const SHUT_UP = 'shut_up';
const ENOUGH_MUSIC = 'enough_music';
const GOOD_SONG = 'good_song';
const UNRELATED_CONVERSATION = 'unrelated_conversation';
const TALKING_ABOUT_A_PERSON = 'talking_about_a_person';

function quiet(t: TestContext) {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
}

// Replaces fetch, so the intent service answers with this label and confidence.
function answerWith(t: TestContext, label: string, confidence: number) {
  return t.mock.method(globalThis, 'fetch', async () => Response.json({ label, confidence }));
}

// The JSON body that readIntent sent to the service.
function sentBody(fetch: ReturnType<typeof answerWith>) {
  const [, init] = fetch.mock.calls[0].arguments as [string, RequestInit];
  return JSON.parse(init.body as string) as { text: string; labels: string[] };
}

const LABEL_CASES: { label: string; command: SpokenName | undefined; paused?: boolean }[] = [
  { label: CHANGE_SONG, command: OTHER_COMMAND },
  { label: BAD_SONG, command: OTHER_COMMAND },
  { label: PAUSE_MUSIC, command: PAUSE_COMMAND },
  { label: RESUME_MUSIC, command: RESUME_COMMAND, paused: PAUSED },
  { label: STOP_MUSIC, command: STOP_COMMAND },
  { label: SHUT_UP, command: STOP_COMMAND },
  { label: ENOUGH_MUSIC, command: STOP_COMMAND },
  { label: GOOD_SONG, command: undefined },
  { label: UNRELATED_CONVERSATION, command: undefined },
  { label: TALKING_ABOUT_A_PERSON, command: undefined },
];

for (const { label, command, paused = PLAYING } of LABEL_CASES) {
  test(`label ${label} gives ${command} when confident`, async (t) => {
    quiet(t);
    answerWith(t, label, HIGH_CONFIDENCE);
    assert.equal(await readIntent(ADDRESSED_TEXT, paused), command);
  });
}

test('a confidence just below the minimum gives nothing', async (t) => {
  quiet(t);
  answerWith(t, PAUSE_MUSIC, INTENT_MIN_CONFIDENCE - CONFIDENCE_GAP);
  assert.equal(await readIntent(ADDRESSED_TEXT, PLAYING), undefined);
});

test('a confidence at the minimum gives the command', async (t) => {
  quiet(t);
  answerWith(t, PAUSE_MUSIC, INTENT_MIN_CONFIDENCE);
  assert.equal(await readIntent(ADDRESSED_TEXT, PLAYING), PAUSE_COMMAND);
});

const ADDRESSED_CASES = [
  { text: ADDRESSED_TEXT, addressed: true },
  { text: ADDRESSED_HEY_TEXT, addressed: true },
  { text: ADDRESSED_PT_TEXT, addressed: true },
  { text: TOLD_ABOUT_TEXT, addressed: false },
  { text: TALKED_ABOUT_TEXT, addressed: false },
  { text: JOANAS_TEXT, addressed: false },
];

for (const { text, addressed } of ADDRESSED_CASES) {
  test(`"${text}" ${addressed ? 'sends a request' : 'sends no request and gives nothing'}`, async (t) => {
    quiet(t);
    // The service would answer with a command, so a missing result shows that no request was made.
    const fetch = answerWith(t, BAD_SONG, HIGH_CONFIDENCE);
    const command = await readIntent(text, PLAYING);
    assert.equal(fetch.mock.callCount(), addressed ? 1 : 0);
    assert.equal(command, addressed ? OTHER_COMMAND : undefined);
  });
}

const PAUSE_STATE_CASES = [
  { state: 'playing', paused: PLAYING, included: PAUSE_MUSIC, left: RESUME_MUSIC },
  { state: 'paused', paused: PAUSED, included: RESUME_MUSIC, left: PAUSE_MUSIC },
];

for (const { state, paused, included, left } of PAUSE_STATE_CASES) {
  test(`while ${state}, the labels include ${included} and leave out ${left}`, async (t) => {
    quiet(t);
    const fetch = answerWith(t, GOOD_SONG, HIGH_CONFIDENCE);
    await readIntent(ADDRESSED_TEXT, paused);
    const { labels } = sentBody(fetch);
    assert.ok(labels.includes(included));
    assert.ok(!labels.includes(left));
  });
}

const FAILURE_CASES: { name: string; answer: () => Promise<Response> }[] = [
  { name: 'the request rejects', answer: async () => { throw new Error(FETCH_ERROR_MESSAGE); } },
  { name: 'the service answers 500', answer: async () => new Response(null, { status: SERVER_ERROR_STATUS }) },
];

for (const { name, answer } of FAILURE_CASES) {
  test(`${name}, so it gives nothing without throwing`, async (t) => {
    quiet(t);
    t.mock.method(globalThis, 'fetch', answer);
    assert.equal(await readIntent(ADDRESSED_TEXT, PLAYING), undefined);
  });
}
