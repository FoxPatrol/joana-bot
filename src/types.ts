import type { LEAVE_COMMAND, OTHER_COMMAND, PAUSE_COMMAND, PLAY_COMMAND, REMOVE_COMMAND, RESUME_COMMAND, SKIP_COMMAND, STOP_COMMAND } from './consts.ts';

export interface Track {
  title: string;
  /** File path or stream URL, as ffmpeg takes it. */
  source: string;
  artist?: string;
  link?: string;
}

/** What can be said about a track before it is downloaded. */
export type TrackInfo = Omit<Track, 'source'>;

export interface Video {
  title: string;
  artist: string;
  /** Name of the file inside the cache folder. */
  file: string;
}

/** Turns 16 kHz mono samples into text. */
export type Transcribe = (samples: Float32Array) => Promise<string>;

export type ControlName = typeof PAUSE_COMMAND | typeof RESUME_COMMAND | typeof SKIP_COMMAND | typeof STOP_COMMAND;

/** A name a spoken text can give without a song. */
export type SpokenName = ControlName | typeof OTHER_COMMAND | typeof LEAVE_COMMAND;

/** A command said with the wake word. */
export type SpokenCommand = { name: typeof PLAY_COMMAND | typeof REMOVE_COMMAND; query: string } | { name: SpokenName };
