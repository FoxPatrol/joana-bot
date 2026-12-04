export const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
// Set by the Dockerfile to the SPEECH_MODEL the image was built with, because it holds only that model's files.
export const SPEECH_MODEL = process.env.IMAGE_SPEECH_MODEL ?? '';
