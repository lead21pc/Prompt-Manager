import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, advanced, goTab } from './ui-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-local-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test(
  'local AI browser: a fourth agent for Ollama, turned on from the box, its models, context and tokens, answers from this computer',
  { timeout: 100000 },
  async () => {
    const folder = path.join(directory, 'rules');
    fs.mkdirSync(folder);
    fs.writeFileSync(
      path.join(folder, 'core v1.md'),
      '# Scope\n- Ask before any change to a file.\n- Keep the scope of the request.\n',
    );
    fs.writeFileSync(
      path.join(folder, 'core v2.md'),
      '# Scope\n- Ask only before a risky change to a file.\n- Keep the scope of the request.\n- Report what was not tested.\n',
    );
    const chats: any[] = [];
    // Answers as Ollama 0.40 does, with a model that holds 32k tokens.
    const ollama = http.createServer(async (req, res) => {
      let text = '';
      for await (const chunk of req) text += chunk;
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/tags')
        res.end(
          JSON.stringify({
            models: [
              {
                name: 'qwen3:4b',
                size: 2_500_000_000,
                details: { family: 'qwen3', parameter_size: '4.0B', quantization_level: 'Q4_K_M' },
              },
              { name: 'llama3.2:3b', size: 2_000_000_000, details: { parameter_size: '3.2B' } },
            ],
          }),
        );
      else if (req.url === '/api/show') res.end(JSON.stringify({ model_info: { 'qwen3.context_length': 32768 } }));
      else if (req.url === '/api/chat') {
        const body = JSON.parse(text),
          sent = JSON.parse(body.messages.at(-1).content);
        chats.push(body);
        res.end(
          JSON.stringify({
            model: body.model,
            message: {
              role: 'assistant',
              content: JSON.stringify({
                items: sent.source.differences.map((d: any) => ({
                  id: d.id,
                  meaning: d.kind === 'changed' ? 'weaker' : 'new',
                  explanation: 'Trả lời từ máy này.',
                  quote: '',
                })),
              }),
            },
            done_reason: 'stop',
            prompt_eval_count: 900,
            eval_count: 60,
          }),
        );
      } else {
        res.statusCode = 404;
        res.end('{}');
      }
    });
    await new Promise<void>(r => ollama.listen(0, '127.0.0.1', r));
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      context.setDefaultTimeout(10000);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      // Ollama at its address, not yet turned on; LM Studio is not running.
      assert.ok(
        (
          await page.request.post(base + '/api/ai/state', {
            data: {
              providers: {
                ollama: { baseUrl: `http://127.0.0.1:${(ollama.address() as any).port}/v1` },
                lmstudio: { baseUrl: 'http://127.0.0.1:9/v1' },
              },
            },
          })
        ).ok(),
      );
      await page.goto(base);
      await addFolder(page, folder);
      await goTab(page, 'diff');
      for (const name of ['core v1.md', 'core v2.md'])
        await page.getByRole('checkbox', { name: `Chọn so sánh ${name}` }).check();
      // Two files picked are compared at once.
      const dash = page.getByRole('region', { name: 'Kết quả so sánh' }),
        agent = dash.getByRole('complementary', { name: 'Agent' });
      const tile = agent.getByRole('radio', { name: /Trên máy/ });
      await tile.getByText('Ollama').waitFor();
      // No other agent is connected, so nothing is picked until the person turns Ollama on.
      assert.equal(await tile.getAttribute('aria-checked'), 'false');
      await tile.click();
      await agent.getByText('Ollama đang chạy nhưng chưa được bật trong app.').waitFor();
      assert.equal(await dash.getByRole('button', { name: /^Hỏi về/ }).isDisabled(), true);
      await agent.getByRole('button', { name: 'Bật Ollama', exact: true }).click();
      const model = agent.getByLabel('Model');
      await agent.getByText('Bật Ollama').waitFor({ state: 'detached' });
      assert.deepEqual(await model.locator('option').allInnerTexts(), [
        'qwen3:4b · 2,5 GB · 4.0B · Q4_K_M · 32k',
        'llama3.2:3b · 2 GB · 3.2B · 32k',
      ]);
      assert.equal((await (await page.request.get(base + '/api/ai/state')).json()).providers.ollama.enabled, true);
      await agent.getByText(/Ngữ cảnh\s*32k/).waitFor();
      await agent.getByText(/≈ \d+/).waitFor();
      assert.equal(chats.length, 0);

      await dash
        .getByRole('group', { name: 'Cách xem' })
        .getByRole('button', { name: 'Khác biệt', exact: true })
        .click();
      await dash.getByRole('button', { name: /^Hỏi về \d+ chỗ$/ }).click();
      await dash.locator('[data-meaning]').first().waitFor();
      assert.equal(chats[0].model, 'qwen3:4b');
      assert.equal(chats[0].stream, false);
      assert.ok(chats[0].options.num_ctx >= 8192 && chats[0].options.num_ctx <= 32768);
      assert.match(await dash.locator('article').first().innerText(), /Trả lời từ máy này\./);
      await agent.getByText(/Đã dùng\s*900\s*vào\s*·\s*60\s*ra/).waitFor();
      // The choice stays, and Advanced sets the size of each call for local models from a smaller default.
      await page.reload();
      await goTab(page, 'diff');
      await page.locator('.recent button').first().click();
      await page
        .getByRole('region', { name: 'Kết quả so sánh' })
        .getByRole('radio', { name: /Trên máy/, checked: true })
        .waitFor();
      await advanced(page);
      await page.getByText('Mỗi lần gọi: tối đa 8 chỗ khác biệt').waitFor();
      await page.getByRole('complementary', { name: 'Agent' }).getByLabel('Model').selectOption('llama3.2:3b');
      assert.equal(
        JSON.parse(await page.evaluate(() => localStorage.getItem('prompt-manager-agent') || '{}')).model,
        'llama3.2:3b',
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      await new Promise<void>(r => ollama.close(() => r()));
    }
  },
);
