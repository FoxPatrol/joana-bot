import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  BUILD_COPY_FILES, BUILD_ENTRY_POINTS, BUILD_FORMAT, BUILD_OUT_DIR, BUILD_OUT_EXTENSION, BUILD_PACKAGES, BUILD_PLATFORM, BUILD_TARGET,
} from './consts.ts';

// Clean first, so a chunk from an older build never ends up in the zip
await rm(BUILD_OUT_DIR, { recursive: true, force: true });
await build({
  entryPoints: BUILD_ENTRY_POINTS,
  outdir: BUILD_OUT_DIR,
  bundle: true,
  platform: BUILD_PLATFORM,
  target: BUILD_TARGET,
  format: BUILD_FORMAT,
  packages: BUILD_PACKAGES,
  // Keeps each speech model's lazy import() in its own chunk, so transcribe-cpp loads only when used
  splitting: true,
  outExtension: BUILD_OUT_EXTENSION,
});
for (const file of BUILD_COPY_FILES) await cp(file, join(BUILD_OUT_DIR, basename(file)));
