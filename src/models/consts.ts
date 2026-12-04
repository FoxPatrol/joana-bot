export const PARAKEET_ENCODER_FILE = 'encoder.int8.onnx';
export const PARAKEET_DECODER_FILE = 'decoder.int8.onnx';
export const PARAKEET_JOINER_FILE = 'joiner.int8.onnx';
export const PARAKEET_TOKENS_FILE = 'tokens.txt';
export const PARAKEET_TYPE = 'nemo_transducer';
export const PARAKEET_FEATURE_DIM = 80;
export const PARAKEET_PROVIDER = 'cpu';
// A third faster than one. Four gain little more.
export const PARAKEET_THREADS = 2;
// "Joana" in pieces from the model's tokens.txt. The model would otherwise write "Jonah" or "Donna" in English.
export const PARAKEET_WAKE_TOKENS = '▁Jo ana';
// Higher hears the name more often, also when nobody said it. Measured, see PLAN.md.
export const PARAKEET_WAKE_SCORE = 4;
// Hints such as PARAKEET_WAKE_TOKENS work only with this method.
export const PARAKEET_DECODING = 'modified_beam_search';

export const VOXTRAL_FILE = 'voxtral.gguf';
export const VOXTRAL_BACKEND = 'cpu';
// The fastest measured on a CPU with 6 cores. Twice as fast as two, and a tenth faster than six.
export const VOXTRAL_THREADS = 8;
