import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCommand, parseTyped } from './parse.ts';
import {
  JOIN_COMMAND,
  LEAVE_COMMAND,
  LISTEN_COMMAND,
  OTHER_COMMAND,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  QUEUE_COMMAND,
  REMOVE_COMMAND,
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
const REMOVE_AMOR_TEXT = 'Joana remove a música Amor de Tia.';
const REMOVE_AMOR_QUERY = 'Amor de Tia';
const REMOVE_YOUNGBLOOD_TEXT = 'Joana, delete Youngblood from the queue please';
const REMOVE_YOUNGBLOOD_QUERY = 'Youngblood';
const REMOVE_TIRA_TEXT = 'Joana, tira a música Youngblood.';
// "tira" and "apaga" alone are not about the queue.
const REMOVE_TIRA_NOTHING_TEXT = 'Joana, tira isso.';
const REMOVE_APAGA_LIGHT_TEXT = 'Joana, apaga a luz.';
const STOP_TIRA_TEXT = 'Joana, tira a música.';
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
const LEAVE_TEXT = 'Joana, leave.';
const LEAVE_CHANNEL_TEXT = 'Joana, leave the channel.';
const DISCONNECT_TEXT = 'Joana, disconnect.';
const LEAVE_SAI_TEXT = 'Joana, sai do canal.';
const LEAVE_VAI_TEXT = 'Joana, vai-te embora.';
const LEAVE_ALONE_TEXT = 'Joana, leave me alone.';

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
  // The first two are from a real call. The rest were written by hand.
  { text: 'Joana, sequipa esta merda.', command: { name: SKIP_COMMAND } },
  { text: 'Joana Skipa esta merda.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, esquipa.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, podes skipar esta música?', command: { name: SKIP_COMMAND } },
  { text: 'Joana, faz skip.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, mete a próxima.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, passa à próxima música.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, next song.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, play the next song.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, next one.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, mete em pausa.', command: { name: PAUSE_COMMAND } },
  { text: 'Joana, dá uma pausa.', command: { name: PAUSE_COMMAND } },
  { text: 'Joana, pausa esta merda.', command: { name: PAUSE_COMMAND } },
  { text: 'Joana, continue.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, para esta merda.', command: { name: STOP_COMMAND } },
  { text: 'Joana, mete a proxima.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, para isso.', command: { name: STOP_COMMAND } },
  { text: 'Joana, toque Evidências.', command: { name: PLAY_COMMAND, query: 'Evidências' } },
  { text: 'Joana, playa Wonderwall.', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, podes playar Wonderwall?', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, pleia Wonderwall.', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, stopa esta merda.', command: { name: STOP_COMMAND } },
  { text: 'Joana, podes stopar a música?', command: { name: STOP_COMMAND } },
  { text: 'Joana, estopa.', command: { name: STOP_COMMAND } },
  { text: 'Joana, resuma a música.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, começa o funk.', command: { name: PLAY_COMMAND, query: 'o funk' } },
  { text: 'Joana comeca o funk', command: { name: PLAY_COMMAND, query: 'o funk' } },
  { text: 'Joana, bota um funk aí.', command: { name: PLAY_COMMAND, query: 'um funk aí' } },
  { text: 'Joana, coloca Evidências, se faz favor.', command: { name: PLAY_COMMAND, query: 'Evidências' } },
  { text: 'Joana, quero ouvir funk.', command: { name: PLAY_COMMAND, query: 'funk' } },
  { text: 'Joana, olha, podes meter funk?', command: { name: PLAY_COMMAND, query: 'funk' } },
  { text: 'Joana, podes por Wonderwall?', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, mete-me lá um funk.', command: { name: PLAY_COMMAND, query: 'um funk' } },
  { text: 'Joana, põe a tocar Wonderwall.', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, start playing Wonderwall.', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, put on some funk.', command: { name: PLAY_COMMAND, query: 'some funk' } },
  { text: 'Joana, I want to hear Wonderwall.', command: { name: PLAY_COMMAND, query: 'Wonderwall' } },
  { text: 'Joana, play the music.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, começa a tocar.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, volta a tocar a música.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, put it on pause.', command: { name: PAUSE_COMMAND } },
  { text: 'Joana, pausa aí um bocado, pá.', command: { name: PAUSE_COMMAND } },
  { text: 'Joana, olha, podes por favor saltar esta porcaria?', command: { name: SKIP_COMMAND } },
  { text: 'Joana, skip to the next song.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, muda de música.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, mete outra.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, put something else.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, play something different.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, play another song.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, mete outra coisa.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, toca algo diferente.', command: { name: OTHER_COMMAND } },
  { text: 'Joana, play something else by Queen.', command: { name: PLAY_COMMAND, query: 'something else by Queen' } },
  { text: 'Joana, para com esta merda.', command: { name: STOP_COMMAND } },
  { text: 'Joana, desliga a música.', command: { name: STOP_COMMAND } },
  { text: 'Joana, turn off the music.', command: { name: STOP_COMMAND } },
  { text: 'Joana, stop this stupid song right now.', command: { name: STOP_COMMAND } },
  { text: 'Joana, para tudo.', command: { name: STOP_COMMAND } },
  { text: STOP_TIRA_TEXT, command: { name: STOP_COMMAND } },
  { text: REMOVE_AMOR_TEXT, command: { name: REMOVE_COMMAND, query: REMOVE_AMOR_QUERY } },
  { text: REMOVE_YOUNGBLOOD_TEXT, command: { name: REMOVE_COMMAND, query: REMOVE_YOUNGBLOOD_QUERY } },
  { text: REMOVE_TIRA_TEXT, command: { name: REMOVE_COMMAND, query: REMOVE_YOUNGBLOOD_QUERY } },
  { text: REMOVE_TIRA_NOTHING_TEXT, command: undefined },
  { text: 'Joana, remove.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, delete.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, take out.', command: { name: SKIP_COMMAND } },
  { text: 'Joana, retira.', command: { name: SKIP_COMMAND } },
  // Cut off before the name.
  { text: 'Joana, remove...', command: undefined },
  { text: 'Joana, remove a música...', command: undefined },
  { text: 'Joana, remove the song.', command: undefined },
  { text: 'Joana, remove please.', command: undefined },
  { text: REMOVE_APAGA_LIGHT_TEXT, command: undefined },
  { text: 'Joana, desliga o som.', command: { name: STOP_COMMAND } },
  { text: 'Joana, cala-te.', command: { name: STOP_COMMAND } },
  // The next two are what the model wrote for "cala-te" in a real call.
  { text: 'Joana Cala de.', command: { name: STOP_COMMAND } },
  { text: 'Joana call it.', command: { name: STOP_COMMAND } },
  { text: 'Joana, call it a day.', command: undefined },
  { text: 'Joana, toque a música.', command: { name: RESUME_COMMAND } },
  { text: 'Joana, put some funk on.', command: { name: PLAY_COMMAND, query: 'some funk on' } },
  { text: LEAVE_TEXT, command: { name: LEAVE_COMMAND } },
  { text: LEAVE_CHANNEL_TEXT, command: { name: LEAVE_COMMAND } },
  { text: DISCONNECT_TEXT, command: { name: LEAVE_COMMAND } },
  { text: LEAVE_SAI_TEXT, command: { name: LEAVE_COMMAND } },
  { text: LEAVE_VAI_TEXT, command: { name: LEAVE_COMMAND } },
  { text: LEAVE_ALONE_TEXT, command: undefined },
  { text: 'Joana, sai do canal de voz, por favor.', command: { name: LEAVE_COMMAND } },
  // "Leave it" means let the song be, so it must not kick the bot.
  { text: 'Joana, leave it.', command: undefined },
  // Unfinished or ordinary talk.
  { text: 'Joana, put the light on.', command: undefined },
  { text: 'Joana, vamos ouvir o que ele diz.', command: undefined },
  { text: 'Joana, para o', command: undefined },
  { text: 'Joana, por favor.', command: undefined },
  { text: 'Joana, por acaso viste o jogo?', command: undefined },
  { text: 'Joana, play Next.', command: { name: PLAY_COMMAND, query: 'Next' } },
  { text: 'Joana, mete Next to Me.', command: { name: PLAY_COMMAND, query: 'Next to Me' } },
  { text: 'Joana, next week we play.', command: undefined },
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
const TYPED_ALIAS_PLAY_TEXT = '!p Africa';
const TYPED_ALIAS_PLAY_ARGUMENT = 'Africa';
const TYPED_UPPER_ALIAS_TEXT = '!DC';
const TYPED_LONG_ALIAS_TEXT = '!disconnect';
const TYPED_REMOVE_TEXT = '!rm 1';
const TYPED_REMOVE_ARGUMENT = '1';
// Object prototype keys are not aliases, so the typed name is kept as it is.
const TYPED_PROTOTYPE_TEXT = '!constructor';
const PROTOTYPE_NAME = 'constructor';

const TYPED_CASES: { text: string; typed: ReturnType<typeof parseTyped> }[] = [
  { text: TYPED_PLAY_TEXT, typed: { name: PLAY_COMMAND, argument: TYPED_PLAY_ARGUMENT } },
  { text: TYPED_LISTEN_TEXT, typed: { name: LISTEN_COMMAND, argument: TYPED_LISTEN_ARGUMENT } },
  { text: TYPED_PAUSE_TEXT, typed: { name: PAUSE_COMMAND, argument: NO_ARGUMENT } },
  { text: WITHOUT_BANG_TEXT, typed: undefined },
  { text: LONE_BANG_TEXT, typed: undefined },
  { text: DOUBLE_BANG_TEXT, typed: undefined },
  { text: SPACED_BANG_TEXT, typed: undefined },
  { text: MID_TEXT, typed: undefined },
  { text: TYPED_ALIAS_PLAY_TEXT, typed: { name: PLAY_COMMAND, argument: TYPED_ALIAS_PLAY_ARGUMENT } },
  { text: TYPED_UPPER_ALIAS_TEXT, typed: { name: LEAVE_COMMAND, argument: NO_ARGUMENT } },
  { text: TYPED_LONG_ALIAS_TEXT, typed: { name: LEAVE_COMMAND, argument: NO_ARGUMENT } },
  { text: TYPED_REMOVE_TEXT, typed: { name: REMOVE_COMMAND, argument: TYPED_REMOVE_ARGUMENT } },
  { text: TYPED_PROTOTYPE_TEXT, typed: { name: PROTOTYPE_NAME, argument: NO_ARGUMENT } },
];

// The short names the user asked for, so a wrong target in the map fails here.
const SHORT_NAMES = [
  { short: 'j', name: JOIN_COMMAND },
  { short: 'p', name: PLAY_COMMAND },
  { short: 'ps', name: PAUSE_COMMAND },
  { short: 's', name: SKIP_COMMAND },
  { short: 'st', name: STOP_COMMAND },
  { short: 'q', name: QUEUE_COMMAND },
  { short: 'l', name: LISTEN_COMMAND },
  { short: 'dc', name: LEAVE_COMMAND },
  { short: 'rm', name: REMOVE_COMMAND },
];

for (const { short, name } of SHORT_NAMES) {
  test(`typed "!${short}" means ${name}`, () => {
    assert.equal(parseTyped(`!${short}`)?.name, name);
  });
}

for (const { text, typed } of TYPED_CASES) {
  test(`parses typed "${text}"`, () => {
    assert.deepEqual(parseTyped(text), typed);
  });
}
