import {
  ADDRESSED_PATTERN,
  INTENT_COMMANDS,
  INTENT_CONFIDENCE_DECIMALS,
  INTENT_MIN_CONFIDENCE,
  INTENT_TIMEOUT_MS,
  INTENT_URL,
  PAUSE_COMMAND,
  RESUME_COMMAND,
} from './consts.ts';
import type { SpokenName } from './types.ts';

/** Asks the intent service what a text said to Joana wants. Undefined when it is not said to her, unsure, or the service fails. */
export async function readIntent(text: string, paused: boolean): Promise<SpokenName | undefined> {
  if (!ADDRESSED_PATTERN.test(text)) return;
  // Labels for the state we are not in are left out, so the model cannot pick a command that does nothing.
  const unwanted = paused ? PAUSE_COMMAND : RESUME_COMMAND;
  const labels = Object.keys(INTENT_COMMANDS).filter((label) => INTENT_COMMANDS[label] !== unwanted);
  try {
    const response = await fetch(INTENT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, labels }),
      signal: AbortSignal.timeout(INTENT_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Intent service answered ${response.status}`);
    const { label, confidence } = await response.json() as { label: string; confidence: number };
    console.log(`Intent ${label} ${confidence.toFixed(INTENT_CONFIDENCE_DECIMALS)}`);
    if (confidence < INTENT_MIN_CONFIDENCE) return;
    return INTENT_COMMANDS[label];
  } catch (error) {
    // The text is left out of the log, because it may be private talk.
    console.error('Intent request failed:', error);
  }
}
