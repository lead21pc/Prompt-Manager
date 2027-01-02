import test from 'node:test';
import assert from 'node:assert/strict';
import { USER_PLACEHOLDER, apiRequest, requestJson, requestPowerShell } from '../src/api-request';

const prompt =
  "# Role\nYou answer in Vietnamese. Don't promise refunds; say 'I do not know' when unsure.\n'@ stays text.";

test('an API request holds the text as the system prompt or the user message, in the shape each API takes', () => {
  const anthropic = apiRequest('anthropic', 'system', prompt, 'm') as any;
  assert.equal(anthropic.url, 'https://api.anthropic.com/v1/messages');
  assert.deepEqual(anthropic.body, {
    model: 'm',
    max_tokens: 16000,
    system: prompt,
    messages: [{ role: 'user', content: USER_PLACEHOLDER }],
  });
  assert.deepEqual(apiRequest('anthropic', 'user', prompt, 'm').body, {
    model: 'm',
    max_tokens: 16000,
    messages: [{ role: 'user', content: prompt }],
  });
  assert.deepEqual(apiRequest('openai', 'system', prompt, 'm').body, {
    model: 'm',
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content: USER_PLACEHOLDER },
    ],
  });
  const gemini = apiRequest('gemini', 'system', prompt, 'g');
  assert.equal(gemini.url, 'https://generativelanguage.googleapis.com/v1beta/models/g:generateContent');
  assert.deepEqual(gemini.body, {
    system_instruction: { parts: [{ text: prompt }] },
    contents: [{ role: 'user', parts: [{ text: USER_PLACEHOLDER }] }],
  });
  // Without a model the app's first model of that agent is used.
  assert.equal((apiRequest('openai', 'user', 'x').body as any).model, 'gpt-6.2-sol');
  assert.deepEqual(JSON.parse(requestJson(anthropic)), anthropic.body);
});

test('the PowerShell command names the key by its variable and keeps the prompt literal', () => {
  for (const api of ['anthropic', 'openai', 'gemini'] as const) {
    const command = requestPowerShell(apiRequest(api, 'system', prompt)),
      lines = command.split('\n');
    assert.equal(lines[0], "$body = @'");
    const end = lines.indexOf("'@");
    // The body between the here-string marks is the JSON itself, so a quote or "'@" in the prompt cannot end it early.
    assert.deepEqual(JSON.parse(lines.slice(1, end).join('\n')), apiRequest(api, 'system', prompt).body);
    assert.match(lines[end + 1], /^Invoke-RestMethod -Method Post -Uri 'https:\/\/[^']+' -Headers @\{ /);
    assert.match(lines[end + 1], /\[Text\.Encoding\]::UTF8\.GetBytes\(\$body\)\)$/);
    assert.match(command, /\$env:(ANTHROPIC|OPENAI|GEMINI)_API_KEY/);
    assert.doesNotMatch(command, /sk-|fixture-key/);
  }
  assert.match(requestPowerShell(apiRequest('openai', 'user', 'x')), /'Authorization' = "Bearer \$env:OPENAI_API_KEY"/);
  assert.match(requestPowerShell(apiRequest('anthropic', 'user', 'x')), /'anthropic-version' = '2023-06-01'/);
});
