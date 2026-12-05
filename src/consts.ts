import { escapeMarkdown, type VoiceBasedChannel } from "discord.js";
import { StreamType } from "@discordjs/voice";
import type { SpokenName, Track, TrackInfo } from "./types.ts";

export const MUSIC_FOLDER = "music";
export const AUDIO_EXTENSIONS = [
  ".mp3",
  ".flac",
  ".ogg",
  ".opus",
  ".m4a",
  ".wav",
];
export const MISSING_FOLDER_CODE = "ENOENT";
export const CACHE_FOLDER = "cache";
export const INDEX_FILE = "index.json";
export const INDEX_TEMP_SUFFIX = ".tmp";
export const YTDLP_COMMAND = "yt-dlp";
// Used to find and cut the silence at the start and end of a download.
export const FFMPEG_COMMAND = "ffmpeg";
// Files that already hold Opus, played without the ffmpeg step. Keyed by extension.
export const OPUS_STREAM_TYPES: Record<string, StreamType> = {
  ".webm": StreamType.WebmOpus,
  ".opus": StreamType.OggOpus,
};
// Of the yt-dlp clients tried on 2026-12-04, the only one that works without waiting 4 to 6 seconds for an ad.
export const FAST_CLIENT_ARGS = [
  "--extractor-args",
  "youtube:player_client=visionos",
];
export const SEARCH_TIMEOUT_MS = 30_000;
// Short, because a stuck fast download still has the default clients to fall back on.
export const FAST_DOWNLOAD_TIMEOUT_MS = 30_000;
export const DOWNLOAD_TIMEOUT_MS = 30_000;
// Quieter than this counts as silence.
export const SILENCE_THRESHOLD = "-50dB";
// Shorter pauses are not silence to cut.
export const SILENCE_MIN_S = 0.1;
// Padded after the song, so a song that ends loud still has a trailing silence to find.
export const SILENCE_PAD_S = 1;
// The original audio kept on each side of the music, so a quiet fade in or out is not lost.
export const SILENCE_KEEP_S = 1;
// A silence starting this close to 0 is the song's leading silence.
export const SILENCE_START_TOLERANCE_S = 0.1;
// Matches the times in silencedetect output, e.g. "silence_start: 5.02" and "silence_end: 6.00 | ...".
export const SILENCE_EVENT_PATTERN = /silence_(start|end): (-?[\d.]+)/g;
export const TRIM_TIMEOUT_MS = 30_000;
// silencedetect logs a line per silence, so a long song needs more than the default buffer.
export const TRIM_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
// Keeps the file's extension, so ffmpeg still picks the format from the name.
export const TRIM_TEMP_SUFFIX = ".trim";
// yt-dlp syntax; one hour.
export const VIDEO_FILTER = "!is_live & duration <= 3600";
export const YOUTUBE_WATCH_URL = "https://www.youtube.com/watch?v=";
// YouTube's mix for a video is the playlist RD plus the video's ID.
export const YOUTUBE_MIX_PARAM = "&list=RD";
// Item 1 of the mix is the song itself.
export const RELATED_ITEMS = "2:11";
export const YOUTUBE_HOSTS = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
];
export const SHORT_LINK_HOST = "youtu.be";
export const WEB_PROTOCOLS = ["http:", "https:"];
export const VIDEO_ID_PARAM = "v";
// Path names whose next segment is the video ID.
export const EMBED_SEGMENTS = ["shorts", "live", "embed"];
// YouTube IDs are 11 characters.
export const VIDEO_ID_PATTERN = /^[\w-]{11}$/;
// One word, such as "hello", fits too many songs to guess.
export const MIN_SIMILAR_WORDS = 2;
// A title with one of these only matches a request that says it too.
export const VARIANT_WORDS = [
  "live",
  "remix",
  "cover",
  "karaoke",
  "instrumental",
  "acoustic",
  "slowed",
  "sped",
  "nightcore",
  "mashup",
  "parody",
  "reaction",
  "tutorial",
  "piano",
];

export const JOIN_TIMEOUT_MS = 20_000;
export const RECONNECT_TIMEOUT_MS = 5_000;
// The blip played when a spoken command is heard: three rising tones, loud enough to hear over the music.
export const BLIP_TONES_HZ = [660, 880, 1320];
export const BLIP_TONE_MS = 50;
export const BLIP_VOLUME = 0.75;
// Longer than the blip, so a stuck player cannot hold back the command.
export const BLIP_TIMEOUT_MS = 1_000;
export const MAX_QUERY_LENGTH = 200;
export const QUEUE_PREVIEW_LENGTH = 10;
// Discord's limit per message.
export const MAX_MESSAGE_LENGTH = 2_000;
export const MAX_STATUS_LENGTH = 128;
// 20 ms each, so a stream may stall for 5 seconds before the track is dropped.
export const MAX_MISSED_FRAMES = 250;

export const SPEECH_SAMPLE_RATE = 16_000;
export const SPEECH_CHANNELS = 1;
export const INT16_SCALE = 32_768;
export const BYTES_PER_SAMPLE = 2;
export const UTTERANCE_END_MS = 700;

export const SPEECH_MODEL_FOLDER = "models/speech";
// As words() returns it.
export const WAKE_WORD = "joana";
// Half a second.
export const TRANSCRIPT_WINDOW_SAMPLES = 8_000;
// Ten seconds. Longer speech continues as a new utterance, because each window transcribes the utterance again.
export const MAX_UTTERANCE_SAMPLES = 160_000;
// Audio heard longer ago than this is dropped unread, so a backlog cannot delay new commands without end.
export const MAX_TRANSCRIPT_DELAY_MS = 5_000;
// The speech model writes the Portuguese "remove" as "Chmov" or "Chmów". Fixed before the log and the parser see it.
export const MISHEARD_REMOVE_PATTERN = /(?<![\p{L}\p{N}])chm[oó][vw](?![\p{L}\p{N}])/giu;

// A typed command such as "!play Africa": the name, then the rest as the argument.
export const TYPED_PATTERN = /^!([a-z]+)(?:\s+(.+))?$/is;
export const JOIN_COMMAND = "join";
export const LEAVE_COMMAND = "leave";
export const PLAY_COMMAND = "play";
export const PAUSE_COMMAND = "pause";
export const RESUME_COMMAND = "resume";
export const SKIP_COMMAND = "skip";
export const OTHER_COMMAND = "other";
export const STOP_COMMAND = "stop";
export const QUEUE_COMMAND = "queue";
export const LISTEN_COMMAND = "listen";
export const HELP_COMMAND = "help";
export const REMOVE_COMMAND = "remove";
export const LISTEN_ON = "on";
export const LISTEN_OFF = "off";

// Short names for typed commands, such as "!p Africa".
export const TYPED_ALIASES: Record<string, string> = {
  j: JOIN_COMMAND, p: PLAY_COMMAND, ps: PAUSE_COMMAND, s: SKIP_COMMAND, st: STOP_COMMAND,
  q: QUEUE_COMMAND, l: LISTEN_COMMAND, dc: LEAVE_COMMAND, disconnect: LEAVE_COMMAND, rm: REMOVE_COMMAND,
};

// The position argument of !remove, as !queue numbers it: plain digits only.
export const NUMBER_PATTERN = /^\d+$/;

// The model often puts an English command in the past tense: "Joana paused the music."
const POLITE = "please|por favor|(?:se )?faz favor";
// Any number of these may come between the name and the verb: "Joana, olha, podes por favor saltar".
const OPENERS = [
  POLITE,
  "(?:can|could|would|will) you|just|now|then|ok|okay|hey",
  "podes?|podias|consegues|agora|então|olha|vá|lá|pá",
].join("|");
const CALL = String.raw`\bjoana[^\p{L}\p{N}]+(?:(?:${OPENERS})[^\p{L}\p{N}]+)*`;
const PLAY_VERBS = [
  "play(?:ed|s)?|pl(?:ay|ai|ei)ar?|put on|put(?= some )|start(?: playing)?",
  "(?:i want to|i wanna|let's) (?:hear|listen to|play)",
  "toca[rs]?|toque|toka|talka|põe|pões|pôr|point?|mete[rs]?|met|matt",
  // "Por" is how the model may write "pôr", but alone it also starts "por acaso".
  "(?<=podes? )por",
  "come[çc]ar?(?: com)?|botar?|colocar?|(?:quero|queria|queremos) ouvir",
].join("|");
// English verbs also work with Portuguese endings, such as "playa", "stopa" and "skipa", in the spellings the model may use.
// Before an English title it also writes "toca" as "toka" or "talka", "põe" as "poin" or "point", and "mete" as "met" or "matt".
export const PLAY_PATTERN = new RegExp(
  String.raw`${CALL}(?:${PLAY_VERBS})(?:-me|-nos)?[,\s]+(?:a tocar\s+)?(?:(?:aí|lá)\s+(?=(?:o|a|os|as|uma?|uns|umas)\s))?(?:a música\s+)?(.+?)(?:[,\s]+(?:${POLITE}))?[^\p{L}\p{N}]*$`,
  "iu",
);
const REMOVE_VERBS = "remove[drs]?|retira[rs]?|delete[ds]?|take out";
// "Joana, remove a música Amor de Tia" or "Joana, delete Youngblood from the queue". Checked after the controls, so "tira a música" alone still stops.
// "Tira" needs "a música", because "tira isso" or "apaga a luz" is not about the queue.
export const REMOVE_PATTERN = new RegExp(
  String.raw`${CALL}(?:(?:${REMOVE_VERBS})[,\s]+(?:(?:a|the) (?:música|musica|song|track)\s+)?|tira[rs]?[,\s]+a música\s+)(?!(?:(?:a|the) (?:música|musica|song|track)|${POLITE})[^\p{L}\p{N}]*$)(.+?)(?:[,\s]+(?:da|from the|from|out of the) (?:fila|lista|queue|list))?(?:[,\s]+(?:${POLITE}))?[^\p{L}\p{N}]*$`,
  "iu",
);
// The song name of a spoken remove that means the last song in the queue: "last one", "the last song", "a última", "o último".
export const LAST_TRACK_PATTERN = /^(?:(?:the|a|o)\s+)?(?:last|[úu]ltim[ao])(?:\s+(?:one|song|track|música|musica))?$/iu;
// Fallback when the model finds no song for a play request: the first word after the name is taken as the verb and the rest as the song.
// shortcut: a verb of several words, as in "add to the queue X", stays in the query; upgrade if such phrases show up in the log.
export const INTENT_QUERY_PATTERN = new RegExp(
  String.raw`${CALL}\S+[,\s]+(.+?)(?:[,\s]+(?:${POLITE}))?[^\p{L}\p{N}]*$`,
  "iu",
);
// Only filler may follow, so "Joana stopped by yesterday" is not a command.
// A lone "o" is left out, so the unfinished "Joana, para o" does not stop the music.
const FILLER = [
  POLITE,
  "the|this|that|it|one|song|track|tune|music|thing|playing",
  "now|right now|already|again|here|for (?:a|one) (?:bit|moment|minute|second|sec)",
  "fucking|damn|stupid|shit|crap|bullshit|thanks|thank you|man|bro",
  "a|esta|essa|isto|isso|música|musica|faixa|canção|malha|coisa|(?:o|este|esse) (?:som|tema)|de|tocar",
  "com (?:a|esta|essa) (?:música|merda)",
  "agora|já|aí|lá|então|outra vez|de novo|(?:por )?um (?:bocado|pouco|momento|segundo|minuto)",
  "merda|porra|porcaria|treta|bosta|caralho|foda-se|pá|mano|obrigad[oa]",
].join("|");
// Verbs that play a song, unless a control word such as "pausa" or "próxima" follows.
const PUT = "toca[rs]?|toque|mete[rs]?|põe|pôr|botar?|colocar?";
const control = (verbs: string, tail = FILLER) =>
  new RegExp(
    String.raw`${CALL}(?:${verbs})(?:[,\s]+(?:${tail}))*[^\p{L}\p{N}]*$`,
    "iu",
  );
export const CONTROL_PATTERNS: Record<SpokenName, RegExp> = {
  [PAUSE_COMMAND]: control(
    `pause[ds]?|pausar?|(?:faz(?:er)?|dá|${PUT}) (?:(?:isto|isso|a música) )?(?:uma |em )?pausa|put (?:(?:it|this|the (?:song|music)) )?on pause`,
  ),
  // "Play the music" names no song, so it means the paused one.
  [RESUME_COMMAND]: control(
    `resume[ds]?|resum(?:ar?|ir)|continue[ds]?|continuar?|retomar?|unpause[ds]?|despausar?|keep (?:playing|going)|start|come[çc]ar?|voltar? a tocar|tirar? (?:a|da) pausa|play the music|(?:${PUT}) a música`,
  ),
  // The model also writes "skipa" as "sequipa".
  [SKIP_COMMAND]: control(
    [
      "(?:(?:faz|dá|mete) (?:um )?)?skip(?:s|ped)?(?: to)?(?: the next)?|(?:s|es|is|se)(?:k|c|qu)ipp?(?:ar?|e)",
      "(?:(?:play |put on |go to )?the )?next|change (?:the|this) (?:song|music|track)",
      `saltar?|avançar?|pular?|passar? [àa] frente|(?:(?:${PUT}|passar?|saltar?|avançar?) )?(?:(?:para )?[àa] )?(?:pr[óo]xima|seguinte)`,
      "(?:mudar?|trocar?) (?:de|a|esta|essa) (?:música|faixa)",
      // A bare "Joana, remove." takes out the playing song, as `!remove 0` does. Not "remove a música...", which was cut off before the name.
      String.raw`(?:${REMOVE_VERBS})(?=[.!]?\s*$)`,
    ].join("|"),
  ),
  // Plays something else, so the skipped song may be replaced by a related one.
  [OTHER_COMMAND]: control(
    `(?:play|put|put on) (?:another (?:one|song)|something (?:else|different))|(?:${PUT}) (?:outra(?: música)?|algo diferente)`,
  ),
  // The model also writes "para" as "pra" or "pare", and "cala-te" as "cala de" or "call it".
  [STOP_COMMAND]: control(
    "stop(?:s|ped)?|cala(?:[- ][td]e)?|call it|(?:s|es|is)topp?(?:ar?|e)|p[aá]ra(?: tudo)?|parar|pare|pra|turn (?:off (?:the|this) (?:song|music)|(?:the|this) (?:song|music) off)|(?:desligar?|tirar?) (?:(?:a|esta|essa) (?:música|merda)|o som)",
  ),
  // Leaves the voice channel, as `!leave` does. Only polite words may follow, so "Joana, leave it" does not kick the bot.
  [LEAVE_COMMAND]: control(
    "leave(?: (?:the )?(?:channel|call|voice(?: channel)?))?|disconnect|go away|get out|sai(?:r)?(?: d[aoe] (?:canal(?: de voz)?|chamada|call))?|vai(?:-te| te)? embora|desconecta(?:r)?",
    POLITE,
  ),
};

// The name at the start, after at most one of these words. "I told Joana that..." talks about her, not to her.
export const ADDRESSED_PATTERN = new RegExp(
  String.raw`^(?:(?:hey|ok|okay|oi|olá|ó|olha)[^\p{L}\p{N}]+)?joana(?![\p{L}\p{N}])`,
  "iu",
);
export const INTENT_TIMEOUT_MS = 3_000;
export const INTENT_TIMEOUT_MESSAGE = "Intent answer timed out";
// Below this it was mostly wrong in tests.
export const INTENT_MIN_CONFIDENCE = 0.25;
// A wrong play posts and searches the speaker's own words, so it needs more. Talk such as "do you want to play Minecraft?" scored up to 0.63.
export const INTENT_PLAY_MIN_CONFIDENCE = 0.7;
export const INTENT_CONFIDENCE_DECIMALS = 2;
// The labels are the ones the local model in intent/model was trained on, so changing them needs retraining.
export const INTENT_COMMANDS: Record<string, SpokenName | typeof PLAY_COMMAND | undefined> = {
  // The song name comes from the model, or from INTENT_QUERY_PATTERN when it finds none.
  "play a specific song or artist": PLAY_COMMAND,
  "play a different song": OTHER_COMMAND,
  "skip to the next song": SKIP_COMMAND,
  "pause the music": PAUSE_COMMAND,
  "resume the music": RESUME_COMMAND,
  "stop the music": STOP_COMMAND,
  "everyday conversation": undefined,
};

function trackName(track: TrackInfo) {
  const artist = track.artist ? ` by ${escapeMarkdown(track.artist)}` : "";
  // Angle brackets stop Discord from embedding the link.
  const link = track.link ? ` (<${track.link}>)` : "";
  return `**${escapeMarkdown(track.title)}**${artist}${link}`;
}

// Where HH:MM:SS.mmm starts and ends in an ISO date string, such as 2026-12-05T10:20:30.123Z.
export const ISO_TIME_START = 11;
export const ISO_TIME_END = 23;

export const TEXT = {
  activity: "Invite me with !join",
  status: (track: TrackInfo) =>
    `🎵 ${track.title}${track.artist ? ` – ${track.artist}` : ""}`,
  // Added to a typed command that worked, instead of a reply.
  doneReaction: "✅",
  help: [
    "**Commands**",
    "`!join` - join your voice channel",
    "`!play <song, artist or YouTube link>` - play a song, or add it to the queue",
    "`!pause`, `!resume`, `!skip`, `!stop` - control the music",
    "`!queue` - show what plays next",
    "`!remove <number>` - remove that song from the queue, or skip the playing one with 0",
    "`!listen on` / `!listen off` - let me hear you, or not",
    "`!leave` or `!disconnect` - leave the voice channel",
    "Short names: `!j`, `!p`, `!ps`, `!s`, `!st`, `!q`, `!rm`, `!l`, `!dc`",
    'Or just say "Joana, play Africa", "Joana, pause", "Joana, skip" in the voice channel.',
    'Or say "Joana, remove Africa" to take a song out of the queue.',
    'Or say "Joana, leave" to make me leave the voice channel.',
  ].join("\n"),
  playUsage:
    "Add a song title, artist or YouTube link, such as `!play Africa`.",
  listenUsage: "Use `!listen on` or `!listen off`.",
  joinFirst: "Join a voice channel first.",
  cantJoin: (channel: VoiceBasedChannel) => `I can't join ${channel}.`,
  joined: (channel: VoiceBasedChannel) => `Joined ${channel}.`,
  left: "Left the voice channel.",
  notInVoice: "I'm not in a voice channel.",
  nowPlaying: (track: TrackInfo) => `Now playing: ${trackName(track)}`,
  queued: (track: TrackInfo) => `Added ${trackName(track)} to the queue.`,
  // Annotated, because it refers to TEXT itself.
  downloading: (track: TrackInfo): string =>
    `${TEXT.nowPlaying(track)} - downloading music, will start in a few seconds.`,
  // A pasted link has no known title until it is downloaded.
  unknownTitle: "YouTube video",
  notFound: (query: string) =>
    `I couldn't find "${escapeMarkdown(query)}", or it is live or longer than an hour.`,
  trackFailed: (track: Track) =>
    `I couldn't play ${trackName(track)}, so I skipped it.`,
  skipped: (track: Track) => `Skipped ${trackName(track)}.`,
  removed: (track: Track) => `Removed ${trackName(track)} from the queue.`,
  // The spoken name is not repeated, because the words may be private talk.
  notInQueue: "No song in the queue has that name.",
  removeUsage: "Use `!remove <number>` with a number from `!queue`.",
  paused: "Paused.",
  resumed: "Resumed.",
  stopped: "Stopped, and cleared the queue.",
  nothingPlaying: "Nothing is playing.",
  nothingPaused: "Nothing is paused.",
  listeningNotice:
    'I listen to everyone here. Your words are my music, and your audio is never saved. Say "Joana, play Africa" to start, or !help for more. !listen off to opt out.',
  listeningOn:
    "I'm listening when you speak. What you say appears in my log with your name.",
  listeningOff:
    "I've stopped listening to you. This lasts until you use !listen on, or until I restart.",
  queue: (current: Track, upcoming: Track[]): string => {
    const lines = [TEXT.nowPlaying(current)];
    if (upcoming.length) {
      lines.push(
        "Up next:",
        ...upcoming
          .slice(0, QUEUE_PREVIEW_LENGTH)
          .map((track, index) => `${index + 1}. ${trackName(track)}`),
      );
      if (upcoming.length > QUEUE_PREVIEW_LENGTH) {
        lines.push(`...and ${upcoming.length - QUEUE_PREVIEW_LENGTH} more`);
      }
    }
    return lines.join("\n").slice(0, MAX_MESSAGE_LENGTH);
  },
  somethingWrong: "Something went wrong.",
};
