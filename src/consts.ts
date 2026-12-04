import { escapeMarkdown, type VoiceBasedChannel } from 'discord.js';
import type { ControlName, Track } from './types.ts';

export const MUSIC_FOLDER = 'music';
export const AUDIO_EXTENSIONS = ['.mp3', '.flac', '.ogg', '.opus', '.m4a', '.wav'];
export const MISSING_FOLDER_CODE = 'ENOENT';
export const CACHE_FOLDER = 'cache';
export const INDEX_FILE = 'index.json';
export const INDEX_TEMP_SUFFIX = '.tmp';
export const YTDLP_COMMAND = 'yt-dlp';
export const SEARCH_TIMEOUT_MS = 30_000;
export const DOWNLOAD_TIMEOUT_MS = 300_000;
// yt-dlp syntax; one hour.
export const VIDEO_FILTER = '!is_live & duration <= 3600';
export const YOUTUBE_WATCH_URL = 'https://www.youtube.com/watch?v=';
export const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
export const SHORT_LINK_HOST = 'youtu.be';
export const WEB_PROTOCOLS = ['http:', 'https:'];
export const VIDEO_ID_PARAM = 'v';
// Path names whose next segment is the video ID.
export const EMBED_SEGMENTS = ['shorts', 'live', 'embed'];
// YouTube IDs are 11 characters.
export const VIDEO_ID_PATTERN = /^[\w-]{11}$/;
// One word, such as "hello", fits too many songs to guess.
export const MIN_SIMILAR_WORDS = 2;
// A title with one of these only matches a request that says it too.
export const VARIANT_WORDS = [
  'live', 'remix', 'cover', 'karaoke', 'instrumental', 'acoustic', 'slowed', 'sped', 'nightcore', 'mashup', 'parody',
  'reaction', 'tutorial', 'piano',
];

export const JOIN_TIMEOUT_MS = 20_000;
export const RECONNECT_TIMEOUT_MS = 5_000;
export const MAX_QUERY_LENGTH = 200;
export const QUEUE_PREVIEW_LENGTH = 10;
// Discord's limit per message.
export const MAX_MESSAGE_LENGTH = 2_000;
// 20 ms each, so a stream may stall for 5 seconds before the track is dropped.
export const MAX_MISSED_FRAMES = 250;

export const SPEECH_SAMPLE_RATE = 16_000;
export const SPEECH_CHANNELS = 1;
export const SPEECH_FEATURE_DIM = 80;
export const SPEECH_PROVIDER = 'cpu';
export const INT16_SCALE = 32_768;
export const BYTES_PER_SAMPLE = 2;
export const UTTERANCE_END_MS = 500;

export const SPEECH_MODEL_FOLDER = 'models/speech';
export const SPEECH_ENCODER_FILE = 'encoder.int8.onnx';
export const SPEECH_DECODER_FILE = 'decoder.int8.onnx';
export const SPEECH_JOINER_FILE = 'joiner.int8.onnx';
export const SPEECH_TOKENS_FILE = 'tokens.txt';
export const SPEECH_MODEL_TYPE = 'nemo_transducer';
// As words() returns it.
export const WAKE_WORD = 'joana';
// "Joana" in pieces from the model's tokens.txt. The model would otherwise write "Jonah" or "Donna" in English.
export const WAKE_WORD_TOKENS = '▁Jo ana';
// Higher hears the name more often, also when nobody said it. Measured, see PLAN.md.
export const WAKE_WORD_SCORE = 4;
// Hints such as WAKE_WORD_TOKENS work only with this method.
export const SPEECH_DECODING = 'modified_beam_search';
// A third faster than one. Four gain little more.
export const SPEECH_THREADS = 2;
// Half a second.
export const TRANSCRIPT_WINDOW_SAMPLES = 8_000;
// Ten seconds. Longer speech continues as a new utterance, because each window transcribes the utterance again.
export const MAX_UTTERANCE_SAMPLES = 160_000;

export const JOIN_COMMAND = 'join';
export const LEAVE_COMMAND = 'leave';
export const PLAY_COMMAND = 'play';
export const PAUSE_COMMAND = 'pause';
export const RESUME_COMMAND = 'resume';
export const SKIP_COMMAND = 'skip';
export const STOP_COMMAND = 'stop';
export const QUEUE_COMMAND = 'queue';
export const QUERY_OPTION = 'query';
export const LISTEN_COMMAND = 'listen';
export const LISTEN_ON = 'on';
export const LISTEN_OFF = 'off';

// The model often puts an English command in the past tense: "Joana paused the music."
const CALL = String.raw`\bjoana[^\p{L}\p{N}]+(?:(?:(?:can|could|would|will) you|podes?)\s+)?(?:(?:please|por favor)[,\s]+)?`;
export const PLAY_PATTERN = new RegExp(String.raw`${CALL}(?:play(?:ed|s)?|tocar?|põe|mete)[,\s]+(?:a música\s+)?(.+?)(?:[,\s]+(?:please|por favor))?[^\p{L}\p{N}]*$`, 'iu');
// Only filler may follow, so "Joana stopped by yesterday" is not a command.
const FILLER = 'the|this|that|it|song|track|music|playing|please|a|esta|essa|música|de|tocar|por favor';
const control = (verbs: string) => new RegExp(String.raw`${CALL}(?:${verbs})(?:[,\s]+(?:${FILLER}))*[^\p{L}\p{N}]*$`, 'iu');
export const CONTROL_PATTERNS: Record<ControlName, RegExp> = {
  [PAUSE_COMMAND]: control('pause[ds]?|pausar?|faz(?:er)? (?:uma )?pausa'),
  [RESUME_COMMAND]: control('resume[ds]?|continuar?|retomar?'),
  [SKIP_COMMAND]: control('skip(?:s|ped)?|saltar?|próxima|passar? [àa] frente'),
  // The model also writes "para" as "pra" or "pare".
  [STOP_COMMAND]: control('stop(?:s|ped)?|p[aá]ra|parar|pare|pra'),
};

function trackName(track: Track) {
  const artist = track.artist ? ` by ${escapeMarkdown(track.artist)}` : '';
  // Angle brackets stop Discord from embedding the link.
  const link = track.link ? ` (<${track.link}>)` : '';
  return `**${escapeMarkdown(track.title)}**${artist}${link}`;
}

export const TEXT = {
  joinDescription: 'Join your voice channel',
  leaveDescription: 'Leave the voice channel',
  playDescription: 'Play a track, or add it to the queue',
  queryDescription: 'Song title, artist or YouTube link',
  pauseDescription: 'Pause the current track',
  resumeDescription: 'Resume the paused track',
  skipDescription: 'Skip the current track',
  stopDescription: 'Stop playing and clear the queue',
  queueDescription: 'Show the current track and what is next',
  listenDescription: 'Choose whether I listen when you speak',
  listenOnDescription: 'Let me listen when you speak, which is the default',
  listenOffDescription: 'Stop listening to you',
  joinFirst: 'Join a voice channel first.',
  cantJoin: (channel: VoiceBasedChannel) => `I can't join ${channel}.`,
  joined: (channel: VoiceBasedChannel) => `Joined ${channel}.`,
  left: 'Left the voice channel.',
  notInVoice: "I'm not in a voice channel.",
  nowPlaying: (track: Track) => `Now playing: ${trackName(track)}`,
  queued: (track: Track) => `Added ${trackName(track)} to the queue.`,
  notFound: (query: string) => `I couldn't find "${escapeMarkdown(query)}", or it is live or longer than an hour.`,
  trackFailed: (track: Track) => `I couldn't play ${trackName(track)}, so I skipped it.`,
  skipped: (track: Track) => `Skipped ${trackName(track)}.`,
  paused: 'Paused.',
  resumed: 'Resumed.',
  stopped: 'Stopped, and cleared the queue.',
  nothingPlaying: 'Nothing is playing.',
  nothingPaused: 'Nothing is paused.',
  listeningNotice: 'I listen to everyone in my voice channel. What you say is turned into text on my own machine and shown in my log with your name, where my owner can read it. Audio is never saved. Say "Joana, play" and a song, or "Joana, pause", "resume", "skip" or "stop". In Portuguese: "toca", "pausa", "continua", "próxima" or "para a música". I post the commands I hear in this chat, and look up songs on YouTube. Nothing else leaves my machine. Use /listen off if you don\'t want this.',
  listeningOn: 'I\'m listening when you speak. What you say appears in my log with your name.',
  listeningOff: "I've stopped listening to you. This lasts until you use /listen on, or until I restart.",
  heardName: (userId: string) => `I heard my name from <@${userId}>, but no command.`,
  heardCommand: (userId: string, command: string) => `I heard "${escapeMarkdown(command)}" from <@${userId}>.`,
  queue: (current: Track, upcoming: Track[]): string => {
    const lines = [TEXT.nowPlaying(current)];
    if (upcoming.length) {
      lines.push(
        'Up next:',
        ...upcoming.slice(0, QUEUE_PREVIEW_LENGTH).map((track, index) => `${index + 1}. ${trackName(track)}`),
      );
      if (upcoming.length > QUEUE_PREVIEW_LENGTH) {
        lines.push(`...and ${upcoming.length - QUEUE_PREVIEW_LENGTH} more`);
      }
    }
    return lines.join('\n').slice(0, MAX_MESSAGE_LENGTH);
  },
  somethingWrong: 'Something went wrong.',
};
