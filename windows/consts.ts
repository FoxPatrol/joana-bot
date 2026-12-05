import type { Download } from './types.ts';
import { INTENT_MODEL_FOLDER } from '../src/intentModel/consts.ts';

export const MODEL_FOLDER = 'models/speech';
// Fixed release that holds the speech and intent models. The SHA-256 of each file is pinned below.
export const MODELS_RELEASE_URL = 'https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/';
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
export const BYTES_PER_MEGABYTE = 1024 * 1024;
export const PERCENT_MAX = 100;
export const CARRIAGE_RETURN = '\r';
export const NEWLINE = '\n';

// Build: windows/build.ts bundles the bot into one folder, which becomes the release zip
export const BUILD_OUT_DIR = 'dist/windows';
export const BUILD_ENTRY_POINTS = { bot: 'src/index.ts', setup: 'windows/setup.ts', intentWorker: 'src/intentModel/intentWorker.ts' };
export const BUILD_TARGET = 'node22';
export const BUILD_PLATFORM = 'node';
export const BUILD_FORMAT = 'esm';
// Native add-ons cannot be bundled, so npm installs them into the zip folder
export const BUILD_PACKAGES = 'external';
export const BUILD_OUT_EXTENSION = { '.js': '.mjs' };
export const BUILD_COPY_FILES = ['windows/setup.ps1', '.env.example', 'package.json', 'package-lock.json'];

export const DOWNLOADS: Download[] = [
  {
    name: 'speech model',
    url: `${MODELS_RELEASE_URL}sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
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
  {
    name: 'intent model',
    url: `${MODELS_RELEASE_URL}intent.onnx`,
    sha256: 'cc03062ea1f068d7c777e7fc1872681bc3c3dd85ee467313d51a715aa9b8ef21',
    file: `${INTENT_MODEL_FOLDER}/intent.onnx`,
    intent: true,
  },
  {
    name: 'intent tokenizer',
    url: `${MODELS_RELEASE_URL}intent-tokenizer.json`,
    sha256: 'c62446df87ae18ec98b133f8f84fc449a07cc89bbf8ef192a4cb5f9c53777a7a',
    file: `${INTENT_MODEL_FOLDER}/tokenizer.json`,
    intent: true,
  },
  {
    name: 'intent tokenizer config',
    url: `${MODELS_RELEASE_URL}intent-tokenizer_config.json`,
    sha256: '8b3c1969bb7eb4be436b91fd5231b1136d8c89a210f3505dd5f7dc9126319032',
    file: `${INTENT_MODEL_FOLDER}/tokenizer_config.json`,
    intent: true,
  },
  {
    name: 'intent settings',
    url: `${MODELS_RELEASE_URL}intent-settings.json`,
    sha256: '506e6ba6ee76b5b2a339ca8e7c132a00f6ba0e04132c6ebf21a9dad6343ab0e5',
    file: `${INTENT_MODEL_FOLDER}/settings.json`,
    intent: true,
  },
];

export const MESSAGES = {
  badStatus: (name: string, status: number) => `Could not download ${name}: the server answered ${status}.`,
  emptyBody: (name: string) => `Could not download ${name}: the server sent no data.`,
  checksumMismatch: (name: string) => `The download of ${name} is corrupt: its checksum does not match.`,
  downloadDone: 'Downloads finished.',
  updatingYtdlp: 'Updating yt-dlp...',
  ytdlpUpdateFailed: (error: string) => `Could not update yt-dlp, the old version stays: ${error}`,
  progressPercent: (name: string, percent: number) => `${name}: ${percent}%`,
  progressMegabytes: (name: string, megabytes: number) => `${name}: ${megabytes} MB`,
};
