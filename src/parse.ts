import { CONTROL_PATTERNS, PLAY_COMMAND, PLAY_PATTERN } from './consts.ts';
import type { ControlName, SpokenCommand } from './types.ts';

/** The command said after the wake word, or undefined when the text has none. */
export function parseCommand(text: string): SpokenCommand | undefined {
  const play = PLAY_PATTERN.exec(text);
  if (play) return { name: PLAY_COMMAND, query: play[1] };

  const name = (Object.keys(CONTROL_PATTERNS) as ControlName[]).find((key) => CONTROL_PATTERNS[key].test(text));
  if (name) return { name };
  return undefined;
}
