import {
  ADDRESSED_PATTERN,
  INTENT_COMMANDS,
  INTENT_CONFIDENCE_DECIMALS,
  INTENT_MIN_CONFIDENCE,
  INTENT_PLAY_MIN_CONFIDENCE,
  INTENT_QUERY_PATTERN,
  INTENT_TIMEOUT_MESSAGE,
  INTENT_TIMEOUT_MS,
  PAUSE_COMMAND,
  PLAY_COMMAND,
  RESUME_COMMAND,
} from './consts.ts';
import { intentModel } from './intentModel/client.ts';
import { USE_INTENT } from './settings.ts';
import type { SpokenCommand } from './types.ts';

/** Asks the intent model what a text said to Joana wants. Undefined when INTENT is off, it is not said to her, unsure, or the model fails or is too slow. A play request takes its song name from the model, or else from the text, and is undefined without one. */
export async function readIntent(text: string, paused: boolean): Promise<SpokenCommand | undefined> {
  if (!USE_INTENT || !ADDRESSED_PATTERN.test(text)) return;
  // Labels for the state we are not in are left out, so the model cannot pick a command that does nothing.
  const unwanted = paused ? PAUSE_COMMAND : RESUME_COMMAND;
  const labels = Object.keys(INTENT_COMMANDS).filter((label) => INTENT_COMMANDS[label] !== unwanted);
  let timer: NodeJS.Timeout | undefined;
  try {
    const { label, confidence, song } = await Promise.race([
      intentModel.classify(text, labels),
      new Promise<never>((_, reject) => {
        timer = setTimeout(reject, INTENT_TIMEOUT_MS, new Error(INTENT_TIMEOUT_MESSAGE));
      }),
    ]).finally(() => clearTimeout(timer));
    console.log(`Intent ${label} ${confidence.toFixed(INTENT_CONFIDENCE_DECIMALS)}`);
    if (confidence < INTENT_MIN_CONFIDENCE) return;
    const name = INTENT_COMMANDS[label];
    if (name === PLAY_COMMAND) {
      if (confidence < INTENT_PLAY_MIN_CONFIDENCE) return;
      // The model already drops song spans under GLiNER2's default 0.5 threshold.
      const query = song?.trim() || INTENT_QUERY_PATTERN.exec(text)?.[1];
      if (!query) return;
      return { name, query };
    }
    if (!name) return;
    return { name };
  } catch (error) {
    // The text is left out of the log, because it may be private talk.
    console.error('Intent request failed:', error);
  }
}
