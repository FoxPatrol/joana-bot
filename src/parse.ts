import { CONTROL_PATTERNS, PLAY_COMMAND, PLAY_PATTERN, TYPED_PATTERN } from './consts.ts';
import type { ControlName, SpokenCommand } from './types.ts';

/** The command said after the wake word, or undefined when the text has none. */
export function parseCommand(text: string): SpokenCommand | undefined {
  // Before play, because "mete a próxima" would otherwise search for a song.
  const name = (Object.keys(CONTROL_PATTERNS) as ControlName[]).find((key) => CONTROL_PATTERNS[key].test(text));
  if (name) return { name };

  const play = PLAY_PATTERN.exec(text);
  if (play) return { name: PLAY_COMMAND, query: play[1] };
  return undefined;
}

/** The typed command in a message, such as "!play Africa", or undefined when the text is not one. */
export function parseTyped(content: string): { name: string; argument: string } | undefined {
  const match = TYPED_PATTERN.exec(content.trim());
  if (!match) return undefined;
  return { name: match[1].toLowerCase(), argument: match[2]?.trim() ?? '' };
}
