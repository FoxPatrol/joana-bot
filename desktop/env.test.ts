import assert from 'node:assert/strict';
import { delimiter } from 'node:path';
import { test } from 'node:test';
import { botEnv } from './env.ts';
import { DISCORD_TOKEN_ENV, PATH_VARIABLE } from './consts.ts';

const BIN_FOLDER = 'bin';
const TOKEN = 'token-sample';
const WINDOWS_PATH_KEY = 'Path';
const WINDOWS_PATH_VALUE = 'C:\\Windows';
const POSIX_PATH_VALUE = '/usr/bin';
const OTHER_KEY = 'LANG';
const OTHER_VALUE = 'en_US';

const PATH_CASES = [
  {
    name: 'Windows casing Path is merged, no PATH key added',
    env: { [WINDOWS_PATH_KEY]: WINDOWS_PATH_VALUE },
    expectedKey: WINDOWS_PATH_KEY,
    expectedValue: BIN_FOLDER + delimiter + WINDOWS_PATH_VALUE,
  },
  {
    name: 'PATH is merged with bin first',
    env: { [PATH_VARIABLE]: POSIX_PATH_VALUE },
    expectedKey: PATH_VARIABLE,
    expectedValue: BIN_FOLDER + delimiter + POSIX_PATH_VALUE,
  },
  {
    name: 'no path key gives bin alone',
    env: { [OTHER_KEY]: OTHER_VALUE },
    expectedKey: PATH_VARIABLE,
    expectedValue: BIN_FOLDER,
  },
];

for (const { name, env, expectedKey, expectedValue } of PATH_CASES) {
  test(`botEnv path: ${name}`, () => {
    const result = botEnv(env, BIN_FOLDER, TOKEN);
    assert.equal(result[expectedKey], expectedValue);
    // Exactly one path key, so the bot never sees a second one that is ignored.
    const pathKeys = Object.keys(result).filter((key) => key.toUpperCase() === PATH_VARIABLE);
    assert.deepEqual(pathKeys, [expectedKey]);
  });
}

test('botEnv sets the token and does not change the input env', () => {
  const env = { [PATH_VARIABLE]: POSIX_PATH_VALUE, [OTHER_KEY]: OTHER_VALUE };
  const before = { ...env };
  const result = botEnv(env, BIN_FOLDER, TOKEN);
  assert.equal(result[DISCORD_TOKEN_ENV], TOKEN);
  assert.deepEqual(env, before);
});
