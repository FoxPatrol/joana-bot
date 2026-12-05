// Compares the word list, the model, and both together on phrases.json. Run it with `npm run compare`.
import { readFileSync } from 'node:fs';
import { INTENT_COMMANDS, INTENT_MIN_CONFIDENCE, INTENT_URL } from '../../src/consts.ts';
import { readIntent } from '../../src/intent.ts';
import { parseCommand } from '../../src/parse.ts';

// Labels for the "model" column. The play label counts a 'play' guess as right, because the bot's word list plays songs, not the model. Edit them here to experiment: an edit in src/ restarts the bot under `npm run dev`.
const LABELS: Record<string, string | undefined> = {
  ...INTENT_COMMANDS,
  'play a specific song or artist': 'play',
};
const MIN_CONFIDENCE = INTENT_MIN_CONFIDENCE;

interface Phrase { set: string; expected: string; text: string; paused?: boolean }
interface Score { total: number; right: number; talk: number; falseHits: number }

// The model alone: no word list, and no rule that the name comes first.
async function askModel({ text, paused }: Phrase) {
  const unwanted = paused ? 'pause' : 'resume';
  const labels = Object.keys(LABELS).filter((label) => LABELS[label] !== unwanted);
  const response = await fetch(INTENT_URL, { method: 'POST', body: JSON.stringify({ text, labels }) });
  if (!response.ok) throw new Error(`Intent service answered ${response.status}`);
  const { label, confidence } = await response.json() as { label: string; confidence: number };
  return { name: confidence < MIN_CONFIDENCE ? undefined : LABELS[label], note: `${label} ${confidence.toFixed(2)}` };
}

const ways: Record<string, (phrase: Phrase) => Promise<{ name?: string; note?: string }>> = {
  list: async ({ text }) => ({ name: parseCommand(text)?.name }),
  model: askModel,
  // What the bot does while a song is loaded.
  both: async ({ text, paused }) => ({ name: parseCommand(text)?.name ?? await readIntent(text, !!paused) }),
};

// Skip and other both leave the song, and differ only when the queue is empty.
const sameAction = (a: string, b: string) => a === b || [a, b].sort().join() === 'other,skip';

const phrases: Phrase[] = JSON.parse(readFileSync(new URL('phrases.json', import.meta.url), 'utf8'));
// readIntent logs every answer, and only reports a failure, which would look like silence here.
console.log = () => {};
await askModel(phrases[0]);

const table: Record<string, Record<string, string>> = {};
const wrong: string[] = [];
for (const [way, decide] of Object.entries(ways)) {
  const scores: Record<string, Score> = {};
  for (const phrase of phrases) {
    const { name = 'none', note = '' } = await decide(phrase);
    const right = sameAction(name, phrase.expected);
    for (const set of [phrase.set, 'all']) {
      const score = scores[set] ??= { total: 0, right: 0, talk: 0, falseHits: 0 };
      score.total++;
      if (right) score.right++;
      if (phrase.expected === 'none') score.talk++;
      if (phrase.expected === 'none' && !right) score.falseHits++;
    }
    if (!right) wrong.push(`${way.padEnd(5)} ${phrase.set.padEnd(5)} ${phrase.expected} -> ${name} | ${phrase.text} ${note}`);
  }
  for (const [set, { total, right, talk, falseHits }] of Object.entries(scores)) {
    (table[set] ??= {})[way] = `${right}/${total}` + (talk ? `, false ${falseHits}/${talk}` : '');
  }
}
console.info = (text: string) => void process.stdout.write(`${text}\n`);
console.info(['set', ...Object.keys(ways)].map((cell) => cell.padEnd(22)).join(''));
for (const [set, row] of Object.entries(table)) console.info([set, ...Object.values(row)].map((cell) => cell.padEnd(22)).join(''));
console.info(`\nWrong answers:\n${wrong.join('\n')}`);
