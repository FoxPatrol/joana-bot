import { escapeMarkdown, type VoiceBasedChannel } from 'discord.js';
import type { Track } from './types.ts';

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

export const JOIN_COMMAND = 'join';
export const LEAVE_COMMAND = 'leave';
export const PLAY_COMMAND = 'play';
export const PAUSE_COMMAND = 'pause';
export const RESUME_COMMAND = 'resume';
export const SKIP_COMMAND = 'skip';
export const STOP_COMMAND = 'stop';
export const QUEUE_COMMAND = 'queue';
export const QUERY_OPTION = 'query';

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
