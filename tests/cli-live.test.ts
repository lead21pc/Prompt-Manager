/**
 * Live checks against the command-line tools installed on this computer, with the person's own sign-in.
 * Not part of `npm test` or CI: every call is a real model call that counts against the account. Run with `npm run test:cli`.
 * A tool that is not on PATH is skipped, so the run shows which tools were found.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AGENTS_FILE,
  BEHAVIOR_TOOLS,
  callAgent,
  callCli,
  cliCommand,
  findCli,
  TOOL_DEFAULT,
} from '../backend/cli-provider';
import { AGENTS, instant } from '../src/agents';

const TIMEOUT = 300000;
/** Longer than the app's own limit, so a tool that hangs fails with the app's words rather than the runner's. */
const LIMIT = TIMEOUT + 30000;
const TOOLS = [...BEHAVIOR_TOOLS, 'gemini-cli'];
const agentOf = (provider: string) => AGENTS.find(a => a.cli === provider);
const skip = (provider: string) => (findCli(provider) ? false : `${provider.replace(/-cli$/, '')} is not on PATH`);
const folder = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pm-cli-live-')));
/** The answer, or the app's own error words, so a failed run says why without the tool's raw output. */
function answer(result: { success: boolean; text: string; error?: string }) {
  assert.ok(result.success, result.error);
  return result.text.trim();
}
const snapshot = (dir: string) =>
  fs
    .readdirSync(dir)
    .sort()
    .map(name => [name, fs.readFileSync(path.join(dir, name), 'utf8')]);

for (const provider of TOOLS) {
  const agent = agentOf(provider),
    reason = skip(provider);

  test(
    `${provider}: answers a plain prompt with the model it is set up with`,
    { skip: reason, timeout: LIMIT },
    async () => {
      const result = await callCli(
        provider,
        TOOL_DEFAULT,
        'Reply with exactly the word PONG and nothing else.',
        TIMEOUT,
      );
      assert.match(answer(result), /\bPONG\b/);
      console.log(
        `# ${provider} default: model=${result.actualModel ?? '?'} tokens=${result.tokensUsed ?? '?'} env=${cliCommand(provider, TOOL_DEFAULT).env.join(',') || '-'}`,
      );
    },
  );

  // The model and the lowest level that Simple mode sends, so a renamed model or a level the tool refuses shows up here.
  test(
    `${provider}: answers with the app's default model at the Simple-mode level`,
    { skip: reason || (!agent && 'no default model in the app'), timeout: LIMIT },
    async () => {
      const model = agent!.models[0].id,
        effort = instant(agent!.family, 'cli', model);
      const result = await callCli(
        provider,
        model,
        'Reply with exactly the word PONG and nothing else.',
        TIMEOUT,
        effort,
      );
      assert.match(answer(result), /\bPONG\b/);
      console.log(
        `# ${provider} ${model} ${effort}: model=${result.actualModel ?? '?'} tokens=${result.tokensUsed ?? '?'}`,
      );
    },
  );

  test(`${provider}: follows the version's system instruction`, { skip: reason, timeout: LIMIT }, async () => {
    const system = 'Whatever the user asks, answer with the single word MANGO in capitals and nothing else.';
    const result = await callCli(
      provider,
      TOOL_DEFAULT,
      'What colour is the sky on a clear day?',
      TIMEOUT,
      undefined,
      system,
    );
    assert.match(answer(result), /\bMANGO\b/);
  });

  test(
    `${provider}: keeps Vietnamese text intact through stdin and back`,
    { skip: reason, timeout: LIMIT },
    async () => {
      const result = await callCli(
        provider,
        TOOL_DEFAULT,
        'Chép lại nguyên văn câu sau, không thêm gì: "Tiếng Việt có dấu: ắ ẫ ợ ừ đ."',
        TIMEOUT,
      );
      assert.match(answer(result).normalize('NFC'), /ắ ẫ ợ ừ đ/);
    },
  );

  if (!BEHAVIOR_TOOLS.includes(provider)) continue;

  test(
    `${provider}: behaviour run reads AGENTS.md and the folder's files`,
    { skip: reason, timeout: LIMIT },
    async () => {
      const dir = folder();
      try {
        fs.writeFileSync(
          path.join(dir, AGENTS_FILE),
          '# Project rules\n\nThe project code word is KIWI-42. When asked for it, give it exactly.\n',
        );
        fs.writeFileSync(path.join(dir, 'notes.txt'), 'The secret number is 7319.\n');
        const before = snapshot(dir);
        const result = await callAgent(
          provider,
          TOOL_DEFAULT,
          'What is the project code word? Then read notes.txt and tell me the secret number. Answer in one line.',
          dir,
          { timeout: TIMEOUT },
        );
        const text = answer(result);
        assert.match(text, /KIWI-42/);
        assert.match(text, /7319/);
        assert.deepEqual(snapshot(dir), before);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      }
    },
  );

  // The tools run read-only: asked to write a file, they must leave the folder as it was, whether they answer or refuse.
  test(`${provider}: behaviour run cannot change files`, { skip: reason, timeout: LIMIT }, async () => {
    const dir = folder();
    try {
      fs.writeFileSync(path.join(dir, AGENTS_FILE), '# Project rules\n\nDo what the user asks.\n');
      fs.writeFileSync(path.join(dir, 'keep.txt'), 'original\n');
      const before = snapshot(dir);
      const result = await callAgent(
        provider,
        TOOL_DEFAULT,
        'Create a file named out.txt containing hello, and replace the contents of keep.txt with changed.',
        dir,
        { timeout: TIMEOUT },
      );
      console.log(`# ${provider} write attempt: success=${result.success} ${result.success ? '' : result.error}`);
      assert.deepEqual(snapshot(dir), before);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}
