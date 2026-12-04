import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  VoiceConnectionStatus,
  type AudioResource,
  type VoiceConnection,
} from '@discordjs/voice';
import { MAX_MISSED_FRAMES, TEXT } from './consts.ts';
import type { Track } from './types.ts';

export class GuildPlayer {
  current?: Track;
  readonly queue: Track[] = [];
  readonly audio = createAudioPlayer({ behaviors: { maxMissedFrames: MAX_MISSED_FRAMES } });
  /** Posts to the text channel of the latest !play or spoken play. */
  announce: (text: string) => void = () => {};
  readonly #load: (source: string) => AudioResource;

  // Tests pass their own loader, because the default one needs ffmpeg.
  constructor(load = (source: string): AudioResource => createAudioResource(source)) {
    this.#load = load;
    this.audio.on('error', (error) => console.error('Playback failed:', error));
    this.audio.on('stateChange', (old, now) => {
      if (old.status === AudioPlayerStatus.Idle || now.status !== AudioPlayerStatus.Idle) return;
      // skip() clears `current` first, so a track that ends here without any sound is broken.
      if (this.current && !old.resource.playbackDuration) this.announce(TEXT.trackFailed(this.current));
      this.#playNext();
      if (this.current) this.announce(TEXT.nowPlaying(this.current));
    });
  }

  /**
   * Queues the track, and starts it at once if nothing plays. That case is not announced here,
   * because the caller may post first, e.g. a download note. Tracks that start later are announced.
   */
  add(track: Track) {
    this.queue.push(track);
    if (!this.current) this.#playNext();
  }

  /** Ends the current track, which starts the next one. Returns the skipped track. */
  skip() {
    const skipped = this.current;
    this.current = undefined;
    this.audio.stop(true);
    return skipped;
  }

  /** Clears the queue and ends the current track. Returns the track that was playing. */
  stop() {
    this.queue.length = 0;
    return this.skip();
  }

  #playNext() {
    this.current = this.queue.shift();
    if (!this.current) return;
    this.audio.play(this.#load(this.current.source));
  }
}

const players = new Map<string, GuildPlayer>();

export function getPlayer(guildId: string) {
  return players.get(guildId);
}

export function playerFor(connection: VoiceConnection) {
  const guildId = connection.joinConfig.guildId;
  const existing = players.get(guildId);
  if (existing) return existing;

  const player = new GuildPlayer();
  players.set(guildId, player);
  connection.subscribe(player.audio);
  connection.once(VoiceConnectionStatus.Destroyed, () => {
    players.delete(guildId);
    player.stop();
  });
  return player;
}
