import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleCommand } from './commands.ts';

async function replyTo(commandName: string, channel: unknown = null) {
  let content = '';
  await handleCommand({
    commandName,
    guildId: '1',
    member: { voice: { channel } },
    reply: async (message: { content: string }) => { content = message.content; },
  } as never);
  return content;
}

test('commands explain why they cannot run', async () => {
  assert.equal(await replyTo('join'), 'Join a voice channel first.');
  assert.match(await replyTo('join', { joinable: false }), /can't join/);
  assert.equal(await replyTo('leave'), "I'm not in a voice channel.");
});
