import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { build, type BuildOptions } from 'esbuild';
import { BOT_BUNDLE, PRELOAD_BUNDLE } from './consts.ts';

const common: BuildOptions = { bundle: true, platform: 'node', logLevel: 'info' };
// Electron loads main and a sandboxed preload as single CJS files (.cjs, since package.json says "type": "module").
const electronFile: BuildOptions = { ...common, format: 'cjs', external: ['electron'] };

await Promise.all([
  build({ ...electronFile, entryPoints: ['desktop/main.ts'], outfile: 'dist/main.cjs' }),
  build({ ...electronFile, entryPoints: ['desktop/preload.ts'], outfile: PRELOAD_BUNDLE }),
  build({ ...common, platform: 'browser', format: 'iife', entryPoints: ['desktop/renderer.ts'], outfile: 'dist/renderer.js' }),
  // ESM, because src/index.ts uses top-level await. Packages stay in node_modules, since native add-ons cannot be bundled.
  build({ ...common, format: 'esm', packages: 'external', entryPoints: ['src/index.ts'], outfile: BOT_BUNDLE }),
]);

// @discordjs/opus is N-API, so its Node binary loads in Electron too, but it looks for it in a folder named after Electron.
const require = createRequire(import.meta.url);
const { find } = require('@discordjs/node-pre-gyp');
const opusPackage = require.resolve('@discordjs/opus/package.json');
const electronOpus = find(opusPackage, { runtime: 'electron', target: require('electron/package.json').version });
await mkdir(dirname(electronOpus), { recursive: true });
await copyFile(find(opusPackage), electronOpus);
