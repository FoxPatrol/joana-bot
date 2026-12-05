// The files intent/export.py writes. The folder is relative to the bot's folder, as SPEECH_MODEL_FOLDER is.
export const INTENT_MODEL_FOLDER = 'models/intent';
export const INTENT_MODEL_FILE = 'intent.onnx';
export const INTENT_TOKENIZER_FILE = 'tokenizer.json';
export const INTENT_TOKENIZER_CONFIG_FILE = 'tokenizer_config.json';
export const INTENT_SETTINGS_FILE = 'settings.json';
// The Python service used two threads too.
export const INTENT_THREADS = 2;

// The prompt gliner2 builds: one entity to find, and the labels to pick from.
export const INTENT_TASK = 'intent';
export const INTENT_ENTITY = 'song';
export const INTENT_ENTITY_DESCRIPTION = 'song title or artist name to play';
export const INTENT_OPEN = '(';
export const INTENT_CLOSE = ')';
export const INTENT_PROMPT = '[P]';
export const INTENT_ENTITIES = 'entities';
export const INTENT_DESCRIPTION = '[DESCRIPTION]';
export const INTENT_QUERY = '[E]';
export const INTENT_LABEL = '[L]';
export const INTENT_SEP_STRUCT = '[SEP_STRUCT]';
export const INTENT_SEP_TEXT = '[SEP_TEXT]';

// gliner2 adds a full stop when the text has no end punctuation.
export const INTENT_FULL_STOP = '.';
export const INTENT_END_PUNCTUATION = /[.!?]$/;
// gliner2's WhitespaceTokenSplitter. ‌ and ‍ are the zero-width non-joiner and joiner.
export const INTENT_WORD_PATTERN = new RegExp(
  String.raw`(?:https?://\S+|www\.\S+)|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|@[a-z0-9_]+|[\p{L}\p{N}\p{M}_‌‍]+(?:[-_][\p{L}\p{N}\p{M}_‌‍]+)*|\S`,
  'giu',
);

// Below this a song span is not used.
export const INTENT_SPAN_THRESHOLD = 0.5;

// Tensor names and types the model takes. Masks are float32, except attention_mask, and everything else is int64.
export const INTENT_ATTENTION_MASK = 'attention_mask';
export const INTENT_MASK_SUFFIX = '_mask';
export const INTENT_INT_TYPE = 'int64';
export const INTENT_FLOAT_TYPE = 'float32';

// ONNX Runtime sends telemetry to Microsoft unless this is set before it loads.
export const INTENT_TELEMETRY_ENV = 'ORT_DISABLE_TELEMETRY';
export const INTENT_TELEMETRY_OFF = '1';

export const INTENT_LOG = {
  ready: 'Intent model loaded.',
  failed: 'Intent model failed to load:',
  stopped: 'Intent model stopped.',
  unavailable: 'Intent model is not loaded.',
};
