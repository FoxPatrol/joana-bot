/** Measures the speech model the bot is set to use, saves the result, and prints all saved results side by side. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { PLAY_COMMAND, SPEECH_MODEL_FOLDER, SPEECH_SAMPLE_RATE, UTTERANCE_END_MS, WAKE_WORD } from '../src/consts.ts';
import { words } from '../src/match.ts';
import { parseCommand } from '../src/parse.ts';
import { LiveTranscript, loadTranscriber } from '../src/transcribe.ts';
import {
  CLIPS_FILE,
  CLIPS_FOLDER,
  COMMAND_SET,
  LANGUAGES,
  PACKET_MS,
  PACKET_SAMPLES,
  PAIR_SIZE,
  RESULT_EXTENSION,
  RESULTS_FOLDER,
  TRAP_SET,
  VOICE_FOLDER,
  VOICE_LANGUAGE,
  VOICE_LINES_FILE,
  VOICE_SET,
} from './consts.ts';
import { percentile, wordErrors } from './score.ts';

interface Clip {
  file: string;
  lang: string;
  set: string;
  text: string;
}

interface Heard extends Clip {
  heard: string;
  seconds: number;
  ms: number;
}

const name = process.argv[2];
if (!name) throw new Error('Name the result: npm run bench -- <name>');

const generated = JSON.parse(readFileSync(join(CLIPS_FOLDER, CLIPS_FILE), 'utf8')) as Clip[];
const voice: Clip[] = readFileSync(join(CLIPS_FOLDER, VOICE_FOLDER, VOICE_LINES_FILE), 'utf8').trim().split('\n').map((text, index) => (
  { file: join(VOICE_FOLDER, `${String(index + 1).padStart(2, '0')}.wav`), lang: VOICE_LANGUAGE, set: VOICE_SET, text }
));
const clips = [...generated, ...voice].map((clip) => {
  const pcm = execFileSync('ffmpeg', [
    '-v', 'error', '-i', join(CLIPS_FOLDER, clip.file), '-ac', '1', '-ar', String(SPEECH_SAMPLE_RATE), '-f', 'f32le', '-',
  ], { maxBuffer: Infinity });
  return { ...clip, samples: new Float32Array(new Uint8Array(pcm).buffer) };
});

const loadStart = performance.now();
const transcribe = await loadTranscriber();
const loadMs = performance.now() - loadStart;
// The first run is slower, so it must not count.
await transcribe(clips[0].samples);

// Accuracy and compute: each finished clip once, as fast as the model can.
const cpuStart = process.cpuUsage();
const heard: Heard[] = [];
for (const { samples, ...clip } of clips) {
  const start = performance.now();
  const text = await transcribe(samples);
  heard.push({ ...clip, heard: text, seconds: samples.length / SPEECH_SAMPLE_RATE, ms: performance.now() - start });
}
const cpu = process.cpuUsage(cpuStart);

/** Plays a clip in real time through the bot's own code. Returns the ms from the last packet to the final text. */
async function respond(samples: Float32Array) {
  let onEnd = () => {};
  const ended = new Promise<void>((resolve) => { onEnd = resolve; });
  const transcript = new LiveTranscript(transcribe, () => {}, () => onEnd());
  const start = performance.now();
  for (let packet = 0; packet * PACKET_SAMPLES < samples.length; packet++) {
    await sleep(Math.max(0, start + packet * PACKET_MS - performance.now()));
    transcript.add(samples.subarray(packet * PACKET_SAMPLES, (packet + 1) * PACKET_SAMPLES));
  }
  const spoken = performance.now();
  await sleep(UTTERANCE_END_MS);
  transcript.end();
  await ended;
  return performance.now() - spoken;
}

const live = clips.filter(({ set }) => set === COMMAND_SET);
const alone: number[] = [];
for (const { samples } of live) alone.push(await respond(samples));
const together: number[] = [];
// A clip left without a partner is skipped, since it would be measured alone.
for (let at = 0; at + PAIR_SIZE <= live.length; at += PAIR_SIZE) {
  together.push(...await Promise.all(live.slice(at, at + PAIR_SIZE).map(({ samples }) => respond(samples))));
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(2)} GB`;
const count = (list: Heard[], test: (clip: Heard) => boolean) => `${list.filter(test).length} of ${list.length}`;
const woke = (clip: Heard) => words(clip.heard).includes(WAKE_WORD);
const errorRate = (list: Heard[]) => {
  const errors = total(list.map((clip) => wordErrors(words(clip.text), words(clip.heard))));
  return `${((100 * errors) / total(list.map((clip) => words(clip.text).length))).toFixed(1)}%`;
};
const song = (text: string) => {
  const command = parseCommand(text);
  return command?.name === PLAY_COMMAND ? words(command.query).join(' ') : undefined;
};

const commandMs = heard.filter(({ set }) => set === COMMAND_SET).map(({ ms }) => ms);
const audioSeconds = total(heard.map((clip) => clip.seconds));
const metrics: Record<string, string> = {
  'Response, one speaker, median': seconds(percentile(alone, 0.5)),
  'Response, one speaker, 95% under': seconds(percentile(alone, 0.95)),
  'Response, two speakers, median': seconds(percentile(together, 0.5)),
  'Response, two speakers, 95% under': seconds(percentile(together, 0.95)),
  'Finished command to text, median': seconds(percentile(commandMs, 0.5)),
  'Audio seconds transcribed per second': ((1000 * audioSeconds) / total(heard.map(({ ms }) => ms))).toFixed(1),
  'CPU seconds per audio second': ((cpu.user + cpu.system) / 1e6 / audioSeconds).toFixed(2),
  // Reported in kilobytes.
  'Peak memory': gigabytes(process.resourceUsage().maxRSS * 1024),
  'Load time': seconds(loadMs),
  'Model on disk': gigabytes(total(readdirSync(SPEECH_MODEL_FOLDER).map((file) => statSync(join(SPEECH_MODEL_FOLDER, file)).size))),
};
const rightCommand = (clip: Heard) => parseCommand(clip.heard)?.name === parseCommand(clip.text)?.name;
metrics['Right command, real voice'] = count(heard.filter(({ set }) => set === VOICE_SET), rightCommand);
for (const lang of LANGUAGES) {
  const of = (set: string) => heard.filter((clip) => clip.set === set && clip.lang === lang);
  const commands = of(COMMAND_SET);
  metrics[`Word errors, commands, ${lang}`] = errorRate(commands);
  metrics[`Name heard, ${lang}`] = count(commands, woke);
  metrics[`False wakes, ${lang}`] = count(of(TRAP_SET), woke);
  metrics[`Right command, ${lang}`] = count(commands, rightCommand);
  metrics[`Right song name, ${lang}`] = count(commands.filter(({ text }) => song(text)), (clip) => song(clip.heard) === song(clip.text));
}

mkdirSync(RESULTS_FOLDER, { recursive: true });
writeFileSync(
  join(RESULTS_FOLDER, name + RESULT_EXTENSION),
  JSON.stringify({ name, date: new Date().toISOString(), cpu: cpus()[0].model, metrics, alone, together, heard }, null, 1),
);

const results = readdirSync(RESULTS_FOLDER).filter((file) => file.endsWith(RESULT_EXTENSION)).map((file) => (
  JSON.parse(readFileSync(join(RESULTS_FOLDER, file), 'utf8')) as { name: string; metrics: Record<string, string> }
));
console.log(`| | ${results.map((result) => result.name).join(' | ')} |`);
console.log(`|---|${'---|'.repeat(results.length)}`);
for (const metric of Object.keys(metrics)) {
  console.log(`| ${metric} | ${results.map((result) => result.metrics[metric] ?? '-').join(' | ')} |`);
}
