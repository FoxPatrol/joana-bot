import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  StreamType,
  VoiceConnectionStatus,
  type AudioResource,
  type VoiceConnection,
} from '@discordjs/voice';
import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import {
  BLIP_TIMEOUT_MS,
  BLIP_TONE_MS,
  BLIP_TONES_HZ,
  BLIP_VOLUME,
  MAX_MISSED_FRAMES,
  MAX_STATUS_LENGTH,
  OPUS_STREAM_TYPES,
  TEXT,
} from './consts.ts';
import type { Track } from './types.ts';

/** Sets the bot's Discord status. index.ts replaces it once the client exists. */
export const status = { show: (_text: string): void => {} };

export function opusInputType(source: string): StreamType | undefined {
  return OPUS_STREAM_TYPES[extname(source).toLowerCase()];
}

function loadTrack(source: string): AudioResource {
  // Opus goes out as is, no ffmpeg re-encode. shortcut: assumes .webm holds Opus, as YouTube's does; probe with demuxProbe if a webm with Vorbis ever shows up.
  const inputType = opusInputType(source);
  return inputType ? createAudioResource(createReadStream(source), { inputType }) : createAudioResource(source);
}

export class GuildPlayer {
  current?: Track;
  readonly queue: Track[] = [];
  readonly audio = createAudioPlayer({ behaviors: { maxMissedFrames: MAX_MISSED_FRAMES } });
  /** Posts to the text channel of the latest !play or spoken play. */
  announce: (text: string) => void = () => {};
  readonly #load: (source: string) => AudioResource;

  // Tests pass their own loader, because the default one needs ffmpeg.
  constructor(load = loadTrack) {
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

  /** Takes the track at a 1-based position out of the queue, as !queue numbers it. Returns it, or undefined when there is none there. */
  remove(position: number) {
    if (!Number.isInteger(position) || position < 1 || position > this.queue.length) return undefined;
    return this.queue.splice(position - 1, 1)[0];
  }

  /** Clears the queue and ends the current track. Returns the track that was playing. */
  stop() {
    this.queue.length = 0;
    return this.skip();
  }

  #playNext() {
    this.current = this.queue.shift();
    // shortcut: the status is global, so with several servers the latest change wins; track it per server if the bot joins more.
    // Each track change sends one update; discord.js queues a burst of skips, so the status may lag behind.
    // Array.from counts characters, so the cut never splits an emoji.
    status.show(this.current ? Array.from(TEXT.status(this.current)).slice(0, MAX_STATUS_LENGTH).join('') : TEXT.activity);
    if (!this.current) return;
    this.audio.play(this.#load(this.current.source));
  }
}

const SAMPLE_RATE = 48_000;
// Ramps each tone in and out over 5 ms, so it does not click.
const FADE_SAMPLES = 240;

/** The blip as raw 48 kHz 16-bit stereo PCM, the format Discord's encoder takes without ffmpeg. */
const BLIP_PCM = Buffer.concat(BLIP_TONES_HZ.map((hz) => {
  const samples = SAMPLE_RATE * BLIP_TONE_MS / 1000;
  const pcm = Buffer.alloc(samples * 4);
  for (let i = 0; i < samples; i++) {
    const fade = Math.min(1, i / FADE_SAMPLES, (samples - i) / FADE_SAMPLES);
    const value = Math.round(Math.sin(2 * Math.PI * hz * i / SAMPLE_RATE) * fade * BLIP_VOLUME * 32767);
    pcm.writeInt16LE(value, i * 4);
    pcm.writeInt16LE(value, i * 4 + 2);
  }
  return pcm;
}));

/** Plays the blip and resolves when it ends. The music pauses for it. Does nothing when not connected. */
export async function blip(connection: VoiceConnection) {
  if (connection.state.status !== VoiceConnectionStatus.Ready) return;
  const audio = createAudioPlayer();
  audio.play(createAudioResource(Readable.from([BLIP_PCM]), { inputType: StreamType.Raw }));
  // The music player loses its listener, so it pauses by itself until subscribed again.
  connection.subscribe(audio);
  // shortcut: a second blip within ~140 ms auto-pauses this one, so it waits the full timeout; end on 'unsubscribe' if that bites.
  await entersState(audio, AudioPlayerStatus.Idle, BLIP_TIMEOUT_MS).catch(() => audio.stop(true));
  // A command may have subscribed another player meanwhile.
  // A destroyed connection has no subscription, so this covers it too.
  if (connection.state.subscription?.player !== audio) return;
  const music = getPlayer(connection.joinConfig.guildId)?.audio;
  if (!music) return connection.state.subscription.unsubscribe();
  connection.subscribe(music);
  // pause() fails while auto-paused, so a spoken pause must wait for the music to play again.
  if (music.state.status === AudioPlayerStatus.AutoPaused) {
    await entersState(music, AudioPlayerStatus.Playing, BLIP_TIMEOUT_MS).catch(() => {});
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
