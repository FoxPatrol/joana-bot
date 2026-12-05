import type { Download } from './types.ts';

export const MODEL_FOLDER = 'models/speech';
export const BIN_FOLDER = 'bin';
export const DOWNLOADS_FOLDER = 'downloads';
export const PART_SUFFIX = '.part';
export const STAGE_SUFFIX = '.stage';
export const HASH_ALGORITHM = 'sha256';
export const HASH_ENCODING = 'hex';
export const CONTENT_LENGTH_HEADER = 'content-length';
export const TAR_COMMAND = 'tar';
export const TAR_EXTRACT_FLAG = '-xf';
export const TAR_DIR_FLAG = '-C';
export const TAR_STRIP_FLAG = '--strip-components=';
export const YTDLP_FILE = `${BIN_FOLDER}/yt-dlp.exe`;
export const YTDLP_UPDATE_ARGS = ['-U'];
export const YTDLP_UPDATE_TIMEOUT_MS = 60_000;
export const APP_NAME = 'Joana';
export const BOT_BUNDLE = 'dist/bot.js';
export const BOT_SERVICE_NAME = 'Joana bot';
export const PRELOAD_BUNDLE = 'dist/preload.cjs';
export const PAGE_FILE = 'desktop/index.html';
export const TOKEN_FILE = 'token.bin';
export const DISCORD_TOKEN_ENV = 'DISCORD_TOKEN';
export const PATH_VARIABLE = 'PATH';
export const WINDOW_WIDTH = 800;
export const WINDOW_HEIGHT = 600;
export const LOG_LINES = 1000;
export const BYTES_PER_MEGABYTE = 1024 * 1024;
export const PERCENT_MAX = 100;
export const BRIDGE_NAME = 'joana';

export const CHANNELS = {
  hasToken: 'has-token',
  saveToken: 'save-token',
  download: 'download',
  start: 'start',
  stop: 'stop',
  log: 'log',
  progress: 'progress',
  running: 'running',
};

export const IDS = {
  token: 'token',
  save: 'save',
  download: 'download',
  status: 'status',
  start: 'start',
  stop: 'stop',
  log: 'log',
};

export const DOWNLOADS: Download[] = [
  {
    name: 'speech model',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2',
    sha256: '1495e91b59d7fc53ddca91f3431758ec99f8fa253fdb0e1e851be0f72b14b0f9',
    file: `${MODEL_FOLDER}/tokens.txt`,
    unpack: { folder: MODEL_FOLDER, strip: 1, patterns: ['*.int8.onnx', '*/tokens.txt'] },
  },
  {
    name: 'ffmpeg',
    url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
    file: `${BIN_FOLDER}/ffmpeg.exe`,
    unpack: { folder: BIN_FOLDER, strip: 2, patterns: ['*/bin/ffmpeg.exe'] },
  },
  {
    name: 'yt-dlp',
    url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe',
    file: YTDLP_FILE,
  },
];

export const MESSAGES = {
  badStatus: (name: string, status: number) => `Could not download ${name}: the server answered ${status}.`,
  emptyBody: (name: string) => `Could not download ${name}: the server sent no data.`,
  checksumMismatch: (name: string) => `The download of ${name} is corrupt: its checksum does not match.`,
  noToken: 'No token saved. Save your Discord token first.',
  stopped: (code: number) => `Bot stopped with code ${code}.`,
  tokenSaved: 'Token saved. Type a new one to replace it.',
  downloadDone: 'Downloads finished.',
  updatingYtdlp: 'Updating yt-dlp...',
  progressPercent: (name: string, percent: number) => `${name}: ${percent}%`,
  progressMegabytes: (name: string, megabytes: number) => `${name}: ${megabytes} MB`,
};
