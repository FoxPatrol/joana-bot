export const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
// Set by the Dockerfile to the SPEECH_MODEL the image was built with, because it holds only that model's files.
// Without Docker (the Windows app) only Parakeet is downloaded.
export const SPEECH_MODEL = process.env.IMAGE_SPEECH_MODEL || 'parakeet';
// INTENT=true in .env starts the intent container and asks it about unknown phrases. Off by default.
export const USE_INTENT = process.env.INTENT === 'true';
