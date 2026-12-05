import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import {
  INTENT_MIN_CONFIDENCE,
  INTENT_PLAY_MIN_CONFIDENCE,
  INTENT_TIMEOUT_MS,
  OTHER_COMMAND,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
} from './consts.ts';
import { intentModel } from './intentModel/client.ts';
import { readIntent } from './intent.ts';
import type { SpokenCommand, SpokenName } from './types.ts';

const ADDRESSED_TEXT = 'Joana, I hate this song.';
const ADDRESSED_HEY_TEXT = 'Hey Joana, I hate this song.';
const ADDRESSED_PT_TEXT = 'Olá Joana, odeio esta música.';
const TOLD_ABOUT_TEXT = 'I told Joana that the movie was terrible.';
const TALKED_ABOUT_TEXT = 'A Joana está farta do trabalho dela.';
const JOANAS_TEXT = 'Joanas are bad.';
const YOUNG_BLOOD_TEXT = 'Joana, add young blood.';
const YOUNG_BLOOD_QUERY = 'young blood';
const PT_YOUNG_BLOOD_TEXT = 'Joana, podes adicionar a música young blood?';
const PT_YOUNG_BLOOD_RULE_QUERY = 'a música young blood';
const HIGH_CONFIDENCE = 0.9;
const CONFIDENCE_GAP = 0.01;
const MODEL_ERROR_MESSAGE = 'model not loaded';
const PLAYING = false;
const PAUSED = true;

const OTHER_SONG = 'play a different song';
const SKIP_SONG = 'skip to the next song';
const PAUSE_MUSIC = 'pause the music';
const RESUME_MUSIC = 'resume the music';
const STOP_MUSIC = 'stop the music';
const PLAY_SPECIFIC_SONG = 'play a specific song or artist';
const EVERYDAY_CONVERSATION = 'everyday conversation';

function quiet(t: TestContext) {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
}

// Replaces the model, so it answers with this label, confidence and song (none unless given).
function answerWith(t: TestContext, label: string, confidence: number, song: string | null = null) {
  return t.mock.method(intentModel, 'classify', async () => ({ label, confidence, song }));
}

// The labels that readIntent asked the model about.
function sentLabels(classify: ReturnType<typeof answerWith>) {
  const [, labels] = classify.mock.calls[0].arguments as [string, string[]];
  return labels;
}

const LABEL_CASES: { label: string; command: SpokenName | undefined; paused?: boolean }[] = [
  { label: OTHER_SONG, command: OTHER_COMMAND },
  { label: SKIP_SONG, command: SKIP_COMMAND },
  { label: PAUSE_MUSIC, command: PAUSE_COMMAND },
  { label: RESUME_MUSIC, command: RESUME_COMMAND, paused: PAUSED },
  { label: STOP_MUSIC, command: STOP_COMMAND },
  { label: EVERYDAY_CONVERSATION, command: undefined },
];

for (const { label, command, paused = PLAYING } of LABEL_CASES) {
  test(`label ${label} gives ${command} when confident`, async (t) => {
    quiet(t);
    answerWith(t, label, HIGH_CONFIDENCE);
    assert.deepEqual(await readIntent(ADDRESSED_TEXT, paused), !!command ? { name: command } : undefined);
  });
}

// The model gives only the label, so the song name comes from the text.
const PLAY_CASES: { text: string; command: SpokenCommand | undefined }[] = [
  { text: 'Joana, add young blood.', command: { name: PLAY_COMMAND, query: 'young blood' } },
  { text: 'Joana, could you queue Africa please.', command: { name: PLAY_COMMAND, query: 'Africa' } },
  { text: 'Joana, add.', command: undefined },
];

for (const { text, command } of PLAY_CASES) {
  test(`play label on "${text}" ${!!command ? 'gives the song' : 'gives nothing'}`, async (t) => {
    quiet(t);
    answerWith(t, PLAY_SPECIFIC_SONG, HIGH_CONFIDENCE);
    assert.deepEqual(await readIntent(text, PLAYING), command);
  });
}

test('a confidence just below the minimum gives nothing', async (t) => {
  quiet(t);
  answerWith(t, PAUSE_MUSIC, INTENT_MIN_CONFIDENCE - CONFIDENCE_GAP);
  assert.deepEqual(await readIntent(ADDRESSED_TEXT, PLAYING), undefined);
});

test('a confidence at the minimum gives the command', async (t) => {
  quiet(t);
  answerWith(t, PAUSE_MUSIC, INTENT_MIN_CONFIDENCE);
  assert.deepEqual(await readIntent(ADDRESSED_TEXT, PLAYING), { name: PAUSE_COMMAND });
});

const PLAY_MIN_CASES: { name: string; confidence: number; command: SpokenCommand | undefined }[] = [
  { name: 'just below the play minimum gives nothing', confidence: INTENT_PLAY_MIN_CONFIDENCE - CONFIDENCE_GAP, command: undefined },
  { name: 'at the play minimum gives the song', confidence: INTENT_PLAY_MIN_CONFIDENCE, command: { name: PLAY_COMMAND, query: YOUNG_BLOOD_QUERY } },
];

for (const { name, confidence, command } of PLAY_MIN_CASES) {
  test(`play label on "${YOUNG_BLOOD_TEXT}" ${name}`, async (t) => {
    quiet(t);
    answerWith(t, PLAY_SPECIFIC_SONG, confidence);
    assert.deepEqual(await readIntent(YOUNG_BLOOD_TEXT, PLAYING), command);
  });
}

// The model's song wins when it is confident enough. Otherwise the text rule gives the query.
const SONG_CASES: { name: string; song: string | null; command: SpokenCommand }[] = [
  { name: 'uses the model song', song: YOUNG_BLOOD_QUERY, command: { name: PLAY_COMMAND, query: YOUNG_BLOOD_QUERY } },
  { name: 'uses the rule when the model finds no song', song: null, command: { name: PLAY_COMMAND, query: PT_YOUNG_BLOOD_RULE_QUERY } },
];

for (const { name, song, command } of SONG_CASES) {
  test(`play label on "${PT_YOUNG_BLOOD_TEXT}" ${name}`, async (t) => {
    quiet(t);
    answerWith(t, PLAY_SPECIFIC_SONG, HIGH_CONFIDENCE, song);
    assert.deepEqual(await readIntent(PT_YOUNG_BLOOD_TEXT, PLAYING), command);
  });
}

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
    // The model would answer with a command, so a missing result shows that no request was made.
    const classify = answerWith(t, OTHER_SONG, HIGH_CONFIDENCE);
    const command = await readIntent(text, PLAYING);
    assert.equal(classify.mock.callCount(), addressed ? 1 : 0);
    assert.deepEqual(command, addressed ? { name: OTHER_COMMAND } : undefined);
  });
}

const PAUSE_STATE_CASES = [
  { state: 'playing', paused: PLAYING, included: PAUSE_MUSIC, left: RESUME_MUSIC },
  { state: 'paused', paused: PAUSED, included: RESUME_MUSIC, left: PAUSE_MUSIC },
];

for (const { state, paused, included, left } of PAUSE_STATE_CASES) {
  test(`while ${state}, the labels include ${included} and leave out ${left}`, async (t) => {
    quiet(t);
    const classify = answerWith(t, EVERYDAY_CONVERSATION, HIGH_CONFIDENCE);
    await readIntent(ADDRESSED_TEXT, paused);
    const labels = sentLabels(classify);
    assert.ok(labels.includes(included));
    assert.ok(!labels.includes(left));
  });
}

test('a rejected model call gives nothing without throwing', async (t) => {
  quiet(t);
  t.mock.method(intentModel, 'classify', async () => { throw new Error(MODEL_ERROR_MESSAGE); });
  assert.deepEqual(await readIntent(ADDRESSED_TEXT, PLAYING), undefined);
});

test('an answer that never comes gives nothing after the timeout', async (t) => {
  quiet(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(intentModel, 'classify', () => new Promise<never>(() => {}));
  const command = readIntent(ADDRESSED_TEXT, PLAYING);
  t.mock.timers.tick(INTENT_TIMEOUT_MS);
  assert.deepEqual(await command, undefined);
});
