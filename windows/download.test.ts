import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { download, downloadMissing } from './download.ts';
import { CONTENT_LENGTH_HEADER, DOWNLOADS, HASH_ALGORITHM, HASH_ENCODING, PART_SUFFIX } from './consts.ts';

const LOCALHOST = '127.0.0.1';
const ANY_PORT = 0;
const URL_PATH = '/file';
const TEMP_PREFIX = 'download-test-';
const DEST_NAME = 'model.bin';
const BODY = Buffer.from('joana sample bytes');
const SHA256_HEX_LENGTH = 64;
const WRONG_SHA256 = '0'.repeat(SHA256_HEX_LENGTH);
const NOT_FOUND = 404;
const DECLARED_LENGTH = 1000;
const PARTIAL_LENGTH = 10;
const EXISTING_CONTENT = 'already here';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

function sha256Of(data: Buffer): string {
  return createHash(HASH_ALGORITHM).update(data).digest(HASH_ENCODING);
}

async function serve(t: TestContext, handler: Handler): Promise<string> {
  const server = createServer(handler);
  server.listen(ANY_PORT, LOCALHOST);
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return `http://${LOCALHOST}:${port}${URL_PATH}`;
}

async function tempFolder(t: TestContext): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), TEMP_PREFIX));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('download writes the exact bytes when the sha256 matches', async (t) => {
  const url = await serve(t, (_req, res) => {
    res.writeHead(200, { [CONTENT_LENGTH_HEADER]: String(BODY.length) });
    res.end(BODY);
  });
  const dest = join(await tempFolder(t), DEST_NAME);
  const progress: Array<[number, number]> = [];

  await download(url, dest, sha256Of(BODY), (received, total) => progress.push([received, total]));

  assert.deepEqual(await readFile(dest), BODY);
  assert.equal(existsSync(`${dest}${PART_SUFFIX}`), false);
  assert.deepEqual(progress.at(-1), [BODY.length, BODY.length]);
});

test('download rejects and leaves no file when the sha256 does not match', async (t) => {
  const url = await serve(t, (_req, res) => {
    res.writeHead(200, { [CONTENT_LENGTH_HEADER]: String(BODY.length) });
    res.end(BODY);
  });
  const dest = join(await tempFolder(t), DEST_NAME);

  await assert.rejects(download(url, dest, WRONG_SHA256), {
    message: 'The download of model.bin is corrupt: its checksum does not match.',
  });

  assert.equal(existsSync(dest), false);
  assert.equal(existsSync(`${dest}${PART_SUFFIX}`), false);
});

test('download rejects and leaves no file when the server answers 404', async (t) => {
  const url = await serve(t, (_req, res) => {
    res.writeHead(NOT_FOUND);
    res.end();
  });
  const dest = join(await tempFolder(t), DEST_NAME);

  await assert.rejects(download(url, dest), {
    message: 'Could not download model.bin: the server answered 404.',
  });

  assert.equal(existsSync(dest), false);
  assert.equal(existsSync(`${dest}${PART_SUFFIX}`), false);
});

test('download rejects and leaves no file when the connection drops mid-body', async (t) => {
  const url = await serve(t, (req, res) => {
    res.writeHead(200, { [CONTENT_LENGTH_HEADER]: String(DECLARED_LENGTH) });
    res.write(BODY.subarray(0, PARTIAL_LENGTH), () => req.socket.destroy());
  });
  const dest = join(await tempFolder(t), DEST_NAME);

  await assert.rejects(download(url, dest));

  assert.equal(existsSync(dest), false);
  assert.equal(existsSync(`${dest}${PART_SUFFIX}`), false);
});

// With the intent model off, its files are not needed, so only the others are put in place.
const MISSING_CASES = [
  { name: 'every file already exists', useIntent: true, present: DOWNLOADS },
  { name: 'the intent model is off and every other file exists', useIntent: false, present: DOWNLOADS.filter((item) => !item.intent) },
];

for (const { name, useIntent, present } of MISSING_CASES) {
  test(`downloadMissing makes no request when ${name}`, async (t) => {
    const dataFolder = await tempFolder(t);
    for (const item of present) {
      const target = join(dataFolder, item.file);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, EXISTING_CONTENT);
    }
    const calls: unknown[] = [];

    await downloadMissing(dataFolder, (...args) => calls.push(args), useIntent);

    assert.deepEqual(calls, []);
  });
}
