import type { Api } from './preload.ts';
import { BYTES_PER_MEGABYTE, IDS, LOG_LINES, MESSAGES, PERCENT_MAX } from './consts.ts';

declare global {
  interface Window {
    joana: Api;
  }
}

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const tokenInput = get<HTMLInputElement>(IDS.token);
const saveButton = get<HTMLButtonElement>(IDS.save);
const downloadButton = get<HTMLButtonElement>(IDS.download);
const status = get<HTMLElement>(IDS.status);
const startButton = get<HTMLButtonElement>(IDS.start);
const stopButton = get<HTMLButtonElement>(IDS.stop);
const logBox = get<HTMLPreElement>(IDS.log);

function appendLog(text: string) {
  const lines = `${logBox.textContent}${text}`.split('\n');
  logBox.textContent = lines.slice(-LOG_LINES).join('\n');
  logBox.scrollTop = logBox.scrollHeight;
}

async function attempt(action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    appendLog(`${(error as Error).message}\n`);
  }
}

saveButton.onclick = () => attempt(async () => {
  if (!tokenInput.value.trim()) return;
  await window.joana.saveToken(tokenInput.value);
  tokenInput.value = '';
  tokenInput.placeholder = MESSAGES.tokenSaved;
});

downloadButton.onclick = async () => {
  downloadButton.disabled = true;
  await attempt(async () => {
    await window.joana.download();
    status.textContent = MESSAGES.downloadDone;
  });
  downloadButton.disabled = false;
};

startButton.onclick = async () => {
  startButton.disabled = true;
  await attempt(() => window.joana.start());
  // onRunning(true) keeps it off once the bot runs.
  startButton.disabled = !stopButton.disabled;
};
stopButton.onclick = () => attempt(() => window.joana.stop());

window.joana.onLog(appendLog);
window.joana.onProgress((name, received, total) => {
  status.textContent = total > 0
    ? MESSAGES.progressPercent(name, Math.floor((received / total) * PERCENT_MAX))
    : MESSAGES.progressMegabytes(name, Math.floor(received / BYTES_PER_MEGABYTE));
});
window.joana.onRunning((running) => {
  startButton.disabled = running;
  stopButton.disabled = !running;
});

window.joana.hasToken().then((has) => { if (has) tokenInput.placeholder = MESSAGES.tokenSaved; });
