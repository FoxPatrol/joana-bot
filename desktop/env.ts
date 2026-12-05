import { delimiter } from 'node:path';
import { DISCORD_TOKEN_ENV, PATH_VARIABLE } from './consts.ts';

// The bot's environment: bin first on the path, so the bot finds ffmpeg and yt-dlp, and the token.
export function botEnv(env: NodeJS.ProcessEnv, binFolder: string, token: string): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = { ...env, [DISCORD_TOKEN_ENV]: token };
  // Windows names it Path; a second PATH key would be ignored.
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === PATH_VARIABLE) ?? PATH_VARIABLE;
  result[pathKey] = !!env[pathKey] ? `${binFolder}${delimiter}${env[pathKey]}` : binFolder;
  return result;
}
