import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleCommand } from './commands.ts';
import { PAUSE_COMMAND, PLAY_COMMAND, QUEUE_COMMAND, RESUME_COMMAND, SKIP_COMMAND, STOP_COMMAND } from './consts.ts';

async function replyTo(commandName: string, channel: unknown = null) {
  let content = '';
  await handleCommand({
    commandName,
    guildId: '1',
    member: { voice: { channel } },
    reply: async (message: string | { content: string }) => {
      content = typeof message === 'string' ? message : message.content;
    },
  } as never);
  return content;
}

test('commands explain why they cannot run', async () => {
  assert.equal(await replyTo('join'), 'Join a voice channel first.');
  assert.match(await replyTo('join', { joinable: false }), /can't join/);
  assert.equal(await replyTo('leave'), "I'm not in a voice channel.");
});

test('play asks for a voice channel first', async () => {
  assert.equal(await replyTo(PLAY_COMMAND), 'Join a voice channel first.');
});

const NO_PLAYER_REPLIES = [
  { command: PAUSE_COMMAND, reply: 'Nothing is playing.' },
  { command: SKIP_COMMAND, reply: 'Nothing is playing.' },
  { command: STOP_COMMAND, reply: 'Nothing is playing.' },
  { command: QUEUE_COMMAND, reply: 'Nothing is playing.' },
  { command: RESUME_COMMAND, reply: 'Nothing is paused.' },
];

for (const { command, reply } of NO_PLAYER_REPLIES) {
  test(`${command} says what is missing when there is no player`, async () => {
    assert.equal(await replyTo(command), reply);
  });
}
