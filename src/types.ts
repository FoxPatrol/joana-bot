export interface Track {
  title: string;
  /** File path or stream URL, as ffmpeg takes it. */
  source: string;
  artist?: string;
  link?: string;
}

export interface Video {
  title: string;
  artist: string;
  /** Name of the file inside the cache folder. */
  file: string;
}
