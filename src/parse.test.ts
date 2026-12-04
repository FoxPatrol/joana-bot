import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCommand, parseTyped } from './parse.ts';
import {
  LISTEN_COMMAND,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  RESUME_COMMAND,
  SKIP_COMMAND,
  STOP_COMMAND,
} from './consts.ts';

// The texts are what the v3 model wrote for computer-generated voices, except where noted, and
// the undefined rows and "Don't Stop.", which were written by hand.
const PLAY_AFRICA_TEXT = 'Joana play Africa by Toto';
const PLAY_AFRICA_QUERY = 'Africa by Toto';
const PLAY_BOHEMIAN_TEXT = 'Joana, can you play Bohemian Rhapsody?';
const PLAY_BOHEMIAN_QUERY = 'Bohemian Rhapsody';
const PLAY_WONDERWALL_TEXT = 'Joana, please play Wonderwall.';
const PLAY_WONDERWALL_QUERY = 'Wonderwall';
const PLAY_POKERFACE_TEXT = 'Joana, play pokerface by Lady Gaga please.';
const PLAY_POKERFACE_QUERY = 'pokerface by Lady Gaga';
const PLAY_IPANEMA_TEXT = 'Joana, toca garota de Ipanema, por favor.';
const PLAY_IPANEMA_QUERY = 'garota de Ipanema';
const PLAY_LIGIANE_TEXT = 'Joana. Toca a música do Ligiane.';
const PLAY_LIGIANE_QUERY = 'do Ligiane';
const PLAY_EPISODE_TEXT = 'Joana, podes tocar uma episódia.';
const PLAY_EPISODE_QUERY = 'uma episódia';
const PLAY_UNDERWAL_TEXT = 'Joana, põe um underwal.';
const PLAY_UNDERWAL_QUERY = 'um underwal';
// Written for a real voice that said "toca", "põe" and "mete".
const PLAY_TALKA_TEXT = 'Joana, talka the winner takes it all.';
const PLAY_TOKA_TEXT = 'Uh Joana Toka the winner takes it all.';
const PLAY_WINNER_QUERY = 'the winner takes it all';
const PLAY_POINT_TEXT = 'Joana Point Wonderwall';
const PLAY_POIN_TEXT = 'Joana Poin Wonderwall';
const PLAY_MET_TEXT = 'Joana met dancing queen.';
const PLAY_MATT_TEXT = 'Joana Matt Dancing Queen.';
const PLAY_DANCING_QUERY = 'dancing queen';
const PLAY_DANCING_CAPITALS_QUERY = 'Dancing Queen';
// The song name "Don't Stop" contains the stop command.
const PLAY_DONT_STOP_TEXT = "Joana, play Don't Stop.";
const PLAY_DONT_STOP_QUERY = "Don't Stop";
const PAUSE_QUESTION_TEXT = 'Joana pause?';
const PAUSE_PAST_TEXT = 'Joana paused the music.';
const PAUSE_PT_TEXT = 'Joana, pausa a música.';
const PAUSE_FAZ_TEXT = 'Joana faz pausa.';
const RESUME_TEXT = 'Joana resume the music.';
const RESUME_CONTINUA_TEXT = 'Joana. Continua.';
const RESUME_RETOMA_TEXT = 'Joana, retoma.';
const SKIP_TEXT = 'Joana, skip the song.';
const SKIP_SALTA_TEXT = 'Joana, salta esta música.';
const SKIP_PROXIMA_TEXT = 'Joana. Próxima música.';
const SKIP_FRENTE_TEXT = 'Joana, passa a frente.';
const STOP_TEXT = 'Joana stop playing.';
const STOP_PARA_TEXT = 'Joana, para a música.';
const STOP_PRA_TEXT = 'Joana pra música.';
const STOP_PARE_TEXT = 'Joana, pare de tocar.';
const STOPPED_BY_YESTERDAY_TEXT = 'Joana stopped by yesterday.';
const PARA_COM_ISSO_TEXT = 'Joana, para com isso.';
const NO_NAME_STOP_TEXT = 'Donna stop.';
const NAME_ONLY_TEXT = 'Joana.';
const PLAY_WITHOUT_SONG_TEXT = 'Joana, play.';

const CASES: { text: string; command: ReturnType<typeof parseCommand> }[] = [
  { text: PLAY_AFRICA_TEXT, command: { name: PLAY_COMMAND, query: PLAY_AFRICA_QUERY } },
  { text: PLAY_BOHEMIAN_TEXT, command: { name: PLAY_COMMAND, query: PLAY_BOHEMIAN_QUERY } },
  { text: PLAY_WONDERWALL_TEXT, command: { name: PLAY_COMMAND, query: PLAY_WONDERWALL_QUERY } },
  { text: PLAY_POKERFACE_TEXT, command: { name: PLAY_COMMAND, query: PLAY_POKERFACE_QUERY } },
  { text: PLAY_IPANEMA_TEXT, command: { name: PLAY_COMMAND, query: PLAY_IPANEMA_QUERY } },
  { text: PLAY_LIGIANE_TEXT, command: { name: PLAY_COMMAND, query: PLAY_LIGIANE_QUERY } },
  { text: PLAY_EPISODE_TEXT, command: { name: PLAY_COMMAND, query: PLAY_EPISODE_QUERY } },
  { text: PLAY_UNDERWAL_TEXT, command: { name: PLAY_COMMAND, query: PLAY_UNDERWAL_QUERY } },
  { text: PLAY_TALKA_TEXT, command: { name: PLAY_COMMAND, query: PLAY_WINNER_QUERY } },
  { text: PLAY_TOKA_TEXT, command: { name: PLAY_COMMAND, query: PLAY_WINNER_QUERY } },
  { text: PLAY_POINT_TEXT, command: { name: PLAY_COMMAND, query: PLAY_WONDERWALL_QUERY } },
  { text: PLAY_POIN_TEXT, command: { name: PLAY_COMMAND, query: PLAY_WONDERWALL_QUERY } },
  { text: PLAY_MET_TEXT, command: { name: PLAY_COMMAND, query: PLAY_DANCING_QUERY } },
  { text: PLAY_MATT_TEXT, command: { name: PLAY_COMMAND, query: PLAY_DANCING_CAPITALS_QUERY } },
  { text: PLAY_DONT_STOP_TEXT, command:{ name: PLAY_COMMAND, query: PLAY_DONT_STOP_QUERY } },
  { text: PAUSE_QUESTION_TEXT, command: { name: PAUSE_COMMAND } },
  { text: PAUSE_PAST_TEXT, command: { name: PAUSE_COMMAND } },
  { text: PAUSE_PT_TEXT, command: { name: PAUSE_COMMAND } },
  { text: PAUSE_FAZ_TEXT, command: { name: PAUSE_COMMAND } },
  { text: RESUME_TEXT, command: { name: RESUME_COMMAND } },
  { text: RESUME_CONTINUA_TEXT, command: { name: RESUME_COMMAND } },
  { text: RESUME_RETOMA_TEXT, command: { name: RESUME_COMMAND } },
  { text: SKIP_TEXT, command: { name: SKIP_COMMAND } },
  { text: SKIP_SALTA_TEXT, command: { name: SKIP_COMMAND } },
  { text: SKIP_PROXIMA_TEXT, command: { name: SKIP_COMMAND } },
  { text: SKIP_FRENTE_TEXT, command: { name: SKIP_COMMAND } },
  { text: STOP_TEXT, command: { name: STOP_COMMAND } },
  { text: STOP_PARA_TEXT, command: { name: STOP_COMMAND } },
  { text: STOP_PRA_TEXT, command: { name: STOP_COMMAND } },
  { text: STOP_PARE_TEXT, command: { name: STOP_COMMAND } },
  { text: STOPPED_BY_YESTERDAY_TEXT, command: undefined },
  { text: PARA_COM_ISSO_TEXT, command: undefined },
  { text: NO_NAME_STOP_TEXT, command: undefined },
  { text: NAME_ONLY_TEXT, command: undefined },
  { text: PLAY_WITHOUT_SONG_TEXT, command: undefined },
];

for (const { text, command } of CASES) {
  test(`parses "${text}"`, () => {
    assert.deepEqual(parseCommand(text), command);
  });
}

const TYPED_PLAY_TEXT = '!play Africa by Toto';
const TYPED_PLAY_ARGUMENT = 'Africa by Toto';
// The name is lowercased and the spaces around the message are trimmed.
const TYPED_LISTEN_TEXT = '  !Listen  OFF ';
const TYPED_LISTEN_ARGUMENT = 'OFF';
const TYPED_PAUSE_TEXT = '!pause';
const NO_ARGUMENT = '';
const WITHOUT_BANG_TEXT = 'play Africa';
const LONE_BANG_TEXT = '!';
const DOUBLE_BANG_TEXT = '!!!';
const SPACED_BANG_TEXT = '! play';
const MID_TEXT = 'hey !play Africa';

const TYPED_CASES: { text: string; typed: ReturnType<typeof parseTyped> }[] = [
  { text: TYPED_PLAY_TEXT, typed: { name: PLAY_COMMAND, argument: TYPED_PLAY_ARGUMENT } },
  { text: TYPED_LISTEN_TEXT, typed: { name: LISTEN_COMMAND, argument: TYPED_LISTEN_ARGUMENT } },
  { text: TYPED_PAUSE_TEXT, typed: { name: PAUSE_COMMAND, argument: NO_ARGUMENT } },
  { text: WITHOUT_BANG_TEXT, typed: undefined },
  { text: LONE_BANG_TEXT, typed: undefined },
  { text: DOUBLE_BANG_TEXT, typed: undefined },
  { text: SPACED_BANG_TEXT, typed: undefined },
  { text: MID_TEXT, typed: undefined },
];

for (const { text, typed } of TYPED_CASES) {
  test(`parses typed "${text}"`, () => {
    assert.deepEqual(parseTyped(text), typed);
  });
}
