export const PARAKEET_ENCODER_FILE = 'encoder.int8.onnx';
export const PARAKEET_DECODER_FILE = 'decoder.int8.onnx';
export const PARAKEET_JOINER_FILE = 'joiner.int8.onnx';
export const PARAKEET_TOKENS_FILE = 'tokens.txt';
export const PARAKEET_TYPE = 'nemo_transducer';
export const PARAKEET_FEATURE_DIM = 80;
export const PARAKEET_PROVIDER = 'cpu';
// More threads spin-wait: two used 440% CPU for one speaker instead of 94%, for a third more speed. Measured 2026-12-05.
export const PARAKEET_THREADS = 1;
// "Joana" and "toca" in pieces from the model's tokens.txt. The model would otherwise write "Jonah" or "Donna" in
// English, and often drop everything after the name when an English title follows "toca".
export const PARAKEET_HINT_TOKENS = '▁Jo ana/▁to ca';
// Higher hears the hints more often, also when nobody said them. Measured for the name, see PLAN.md.
export const PARAKEET_HINT_SCORE = 4;
// PARAKEET_HINT_TOKENS works only with this method.
export const PARAKEET_DECODING = 'modified_beam_search';
// 0.3 s of silence before and after the speech. Without it the model often writes only "Joana.", or nothing.
// Measured, see docs/speech-models.md.
export const PARAKEET_PADDING_SAMPLES = 4_800;
// How it sometimes writes a Portuguese "Joana": "Schwana", "Shwana", "Shuana" or "Swana". None is a word in either language.
export const PARAKEET_MISSPELLED_NAME = /\bs(?:c?h)?[wu]ana\b/gi;
export const PARAKEET_NAME = 'Joana';

export const VOXTRAL_FILE = 'voxtral.gguf';
export const VOXTRAL_BACKEND = 'cpu';
// The fastest measured on a CPU with 6 cores. Twice as fast as two, and a tenth faster than six.
export const VOXTRAL_THREADS = 8;
