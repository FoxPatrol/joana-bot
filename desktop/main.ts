import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app, BrowserWindow, ipcMain, safeStorage, utilityProcess, type UtilityProcess } from 'electron';
import {
  APP_NAME, BIN_FOLDER, BOT_BUNDLE, BOT_SERVICE_NAME, CHANNELS, MESSAGES, PAGE_FILE,
  PRELOAD_BUNDLE, TOKEN_FILE, WINDOW_HEIGHT, WINDOW_WIDTH, YTDLP_FILE, YTDLP_UPDATE_ARGS, YTDLP_UPDATE_TIMEOUT_MS,
} from './consts.ts';
import { downloadMissing } from './download.ts';
import { botEnv } from './env.ts';

const run = promisify(execFile);

// Two bots on one token fight over the voice connection.
// exit, not quit: quit waits, and whenReady would still open a window.
if (!app.requestSingleInstanceLock()) app.exit();

app.setPath('userData', join(app.getPath('appData'), APP_NAME));
const data = app.getPath('userData');
const tokenPath = join(data, TOKEN_FILE);

let win: BrowserWindow | undefined;
let bot: UtilityProcess | undefined;
// True while yt-dlp updates, so a second Start does not run a second update on the same exe.
let starting = false;

// The log only goes to the window, never to disk (privacy rule in PLAN.md).
function send(channel: string, ...args: unknown[]) {
  win?.webContents.send(channel, ...args);
}

function log(text: string) {
  send(CHANNELS.log, `${text}\n`);
}

async function readToken() {
  if (!existsSync(tokenPath)) return '';
  // A token saved by another Windows user or PC cannot be decrypted here, so it counts as missing.
  return safeStorage.decryptStringAsync(await readFile(tokenPath)).then(({ result }) => result, () => '');
}

async function start() {
  if (!!bot || starting) return;
  starting = true;
  try {
    const token = await readToken();
    if (!token) throw new Error(MESSAGES.noToken);
    const env = botEnv(process.env, join(data, BIN_FOLDER), token);

    log(MESSAGES.updatingYtdlp);
    try {
      // YouTube changes break old yt-dlp versions, but a failed update must not stop the bot.
      const { stdout } = await run(join(data, YTDLP_FILE), YTDLP_UPDATE_ARGS, { cwd: data, env, windowsHide: true, timeout: YTDLP_UPDATE_TIMEOUT_MS });
      send(CHANNELS.log, stdout);
    } catch (error) {
      log((error as Error).message);
    }

    bot = utilityProcess.fork(join(app.getAppPath(), BOT_BUNDLE), [], { cwd: data, env, stdio: 'pipe', serviceName: BOT_SERVICE_NAME });
  } finally {
    starting = false;
  }
  // Decoded as a stream, so a character split between two chunks stays whole.
  bot.stdout?.setEncoding('utf8');
  bot.stderr?.setEncoding('utf8');
  bot.stdout?.on('data', (text: string) => send(CHANNELS.log, text));
  bot.stderr?.on('data', (text: string) => send(CHANNELS.log, text));
  bot.on('exit', (code) => {
    bot = undefined;
    log(MESSAGES.stopped(code));
    send(CHANNELS.running, false);
  });
  send(CHANNELS.running, true);
}

function stop() {
  // On Windows, killing the bot alone would leave its ffmpeg and yt-dlp running.
  if (process.platform === 'win32' && !!bot?.pid) execFile('taskkill', ['/pid', String(bot.pid), '/t', '/f']);
  else bot?.kill();
}

function createWindow() {
  win = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    webPreferences: { preload: join(app.getAppPath(), PRELOAD_BUNDLE), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.setMenu(null);
  // Without this, a bot exit after the window closed would send to a destroyed window.
  win.on('closed', () => {
    win = undefined;
  });
  win.loadFile(join(app.getAppPath(), PAGE_FILE));
}

ipcMain.handle(CHANNELS.hasToken, async () => !!(await readToken()));
ipcMain.handle(CHANNELS.saveToken, async (_event, token: string) => {
  const clean = token.trim();
  if (!clean) return;
  await mkdir(data, { recursive: true });
  await writeFile(tokenPath, await safeStorage.encryptStringAsync(clean));
});
ipcMain.handle(CHANNELS.download, () => downloadMissing(data, (name, received, total) => send(CHANNELS.progress, name, received, total)));
ipcMain.handle(CHANNELS.start, start);
ipcMain.handle(CHANNELS.stop, stop);

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  stop();
  app.quit();
});
