import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { downloadMissing } from './download.ts';
import {
  BYTES_PER_MEGABYTE, CARRIAGE_RETURN, MESSAGES, NEWLINE, PERCENT_MAX, YTDLP_FILE, YTDLP_UPDATE_ARGS, YTDLP_UPDATE_TIMEOUT_MS,
} from './consts.ts';
import { USE_INTENT } from '../src/settings.ts';

const run = promisify(execFile);

let current = '';
const progress = (name: string, received: number, total: number) => {
  if (name !== current) {
    if (!!current) process.stdout.write(NEWLINE);
    current = name;
  }
  const line = !!total
    ? MESSAGES.progressPercent(name, Math.floor((received * PERCENT_MAX) / total))
    : MESSAGES.progressMegabytes(name, Math.floor(received / BYTES_PER_MEGABYTE));
  process.stdout.write(CARRIAGE_RETURN + line);
};

await downloadMissing(process.cwd(), progress, USE_INTENT);
if (!!current) process.stdout.write(NEWLINE);
console.log(MESSAGES.downloadDone);

console.log(MESSAGES.updatingYtdlp);
try {
  const { stdout } = await run(YTDLP_FILE, YTDLP_UPDATE_ARGS, { timeout: YTDLP_UPDATE_TIMEOUT_MS });
  process.stdout.write(stdout);
} catch (error) {
  // YouTube changes break old versions, so a failed update must not stop the bot.
  console.log(MESSAGES.ytdlpUpdateFailed(String(error)));
}
