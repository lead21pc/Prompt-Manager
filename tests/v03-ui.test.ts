import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, advanced, goTab, saveBoard } from './ui-helpers';
import { drawer, closeDrawer } from './graph-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v03-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test(
  'v0.3 browser: two folders, dragging, automatic diff, Ask Agents, splitter, recent pairs, own limits',
  { timeout: 100000 },
  async () => {
    const [mine, project] = ['global', 'project'].map(name => {
      const folder = path.join(directory, name);
      fs.mkdirSync(folder);
      return folder;
    });
    fs.writeFileSync(
      path.join(mine, 'Global v8.9.md'),
      '# Scope\n- Ask before any change to a file.\n- Mark every claim that was not checked.\n- Keep the scope of the request.\n\n# Report\n- Say plainly what failed.\n- Report what was not tested.\n',
    );
    fs.writeFileSync(
      path.join(project, 'FTH v3.4.md'),
      '# Scope\n- Ask only before a risky change to a file.\n- Report what was not tested.\n- Keep the scope of the request.\n\n# Report\n- Say plainly what failed.\n- List the files touched at the end.\n',
    );
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    delete process.env.GEMINI_API_KEY;
    const asked: any[] = [],
      askedBodies: any[] = [],
      answers: Record<string, object> = {
        changed: { meaning: 'weaker', explanation: 'Chỉ còn hỏi khi rủi ro.' },
        lost: { meaning: 'same', explanation: 'Vẫn còn.', quote: 'Câu này AI tự nghĩ ra.' },
        added: { meaning: 'new', explanation: 'Riêng của dự án.' },
        moved: { meaning: 'same', explanation: 'Chỉ dời chỗ.' },
      };
    const provider = http.createServer(async (req, res) => {
      let text = '';
      for await (const chunk of req) text += chunk;
      const body = JSON.parse(text),
        sent = JSON.parse(body.messages.at(-1).content);
      asked.push(sent);
      askedBodies.push(body);
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          model: 'fixture',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: sent.source.differences.map((d: any) => ({ id: d.id, quote: '', ...answers[d.kind] })),
                }),
              },
            },
          ],
          usage: { total_tokens: 9 },
        }),
      );
    });
    await new Promise<void>(r => provider.listen(0, '127.0.0.1', r));
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      context.setDefaultTimeout(8000);
      await context.addInitScript(() => {
        // This test reads the view with details off; a first run shows them.
        if (!localStorage.getItem('pm-settings')) localStorage.setItem('pm-settings', JSON.stringify({ adv: false }));
      });
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await addFolder(page, mine);
      await page.getByRole('button', { name: /Global v8\.9\.md markdown/ }).click();
      const editor = page.locator('.editor textarea');
      await editor.fill('bản nháp');
      await goTab(page, 'diff');
      const a = page.getByLabel('Tài liệu A'),
        b = page.getByLabel('Tài liệu B'),
        side = (name: string) => page.locator(`.side[data-side=${name}]`),
        row = (name: string) => page.locator('.tree label', { hasText: name });
      const chosen = async () =>
        Promise.all([a, b].map(s => s.evaluate((el: HTMLSelectElement) => el.selectedOptions[0].text.split(' · ')[0])));

      // A file dragged from each folder: the pair is compared without another click, and the draft in Write is untouched.
      const dash = page.getByRole('region', { name: 'Kết quả so sánh' }),
        strip = page.getByRole('group', { name: 'Cặp đang so' }),
        view = (name: string) => dash.getByRole('button', { name, exact: true }).click();
      const unfold = async () => {
        const button = strip.getByRole('button', { name: 'Chọn file khác' });
        if (await button.count()) await button.click();
      };
      await addFolder(page, project);
      await row('FTH v3.4').waitFor();
      const count = await page.locator('.react-flow__node').count();
      await row('Global v8.9').dragTo(side('A'));
      await row('FTH v3.4').dragTo(side('B'));
      await dash.waitFor();
      assert.equal(
        await page.locator('.react-flow__node').count(),
        count,
        'a drop handled by A/B must not create a source on the board',
      );
      assert.deepEqual(await chosen(), ['Global v8.9.md', 'FTH v3.4.md']);
      assert.equal(await editor.inputValue(), 'bản nháp');
      // The picker folds into one line with the folder of each side, and the overview comes first.
      assert.match(await strip.innerText(), /A\s+Global v8\.9\.md\s+global[\s\S]*B\s+FTH v3\.4\.md\s+project/);
      assert.equal(await row('Global v8.9').isVisible(), true);
      assert.equal(await side('A').isVisible(), false);
      const overview = dash.getByTestId('overview');
      assert.match(await overview.innerText(), /^1 câu của A không còn trong B\n/);
      assert.match(await overview.innerText(), /Mất · có “every”\s+Mark every claim that was not checked\./);
      assert.match(await overview.innerText(), /A 184 \/ 5\.000 ký tự/);
      await unfold();
      assert.deepEqual(await page.locator('.tree label > b').allInnerTexts(), ['A', 'B']);
      await view('Cả bài');
      assert.match(await page.getByTestId('diff-old-head').innerText(), /global › Global v8\.9\.md/);
      // Dropping a file on the other side makes the two change places.
      await row('FTH v3.4').dragTo(side('A'));
      assert.deepEqual(await chosen(), ['FTH v3.4.md', 'Global v8.9.md']);
      await page.getByTestId('physical-diff').waitFor();
      // An open picker stays open for the next pair, until it is folded again.
      await row('Global v8.9').scrollIntoViewIfNeeded();
      await page.waitForTimeout(100);
      await row('Global v8.9').dragTo(side('A'), {
        sourcePosition: { x: 35, y: 10 },
        targetPosition: { x: 20, y: 20 },
      });
      assert.deepEqual(await chosen(), ['Global v8.9.md', 'FTH v3.4.md']);
      await page.getByTestId('physical-diff').waitFor();
      assert.match(await page.getByTestId('diff-old-head').innerText(), /Global v8\.9/);
      assert.equal(await row('Global v8.9').isVisible(), true);
      await strip.getByRole('button', { name: 'Thu gọn khung chọn' }).click();
      assert.equal(await row('Global v8.9').isVisible(), true);
      assert.equal(await side('A').isVisible(), false);

      // Only the differences, by kind, filtered from the ring.
      const rows = dash.locator('article'),
        legend = dash.getByRole('group', { name: 'Lọc theo loại khác biệt' });
      await view('Khác biệt');
      assert.deepEqual(
        (await legend.locator('button').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')),
        ['Đổi 1', 'Mất 1', 'Thêm 1', 'Dời chỗ 1'],
      );
      assert.equal(await rows.count(), 4);
      await legend.getByRole('button', { name: 'Mất 1' }).click();
      assert.equal(await rows.count(), 1);
      assert.match(await rows.innerText(), /dòng 3 · Scope\s+Mark every claim/);
      // Without an AI the question can still be taken elsewhere, with only what is listed.
      await dash.getByText('Chưa kết nối agent nào').waitFor();
      await dash.getByRole('button', { name: 'Sao chép câu hỏi' }).click();
      await dash.getByRole('status').filter({ hasText: 'Đã sao chép câu hỏi' }).waitFor();
      const question = await page.evaluate(() => navigator.clipboard.readText());
      assert.match(question, /\[d\d\] Chỉ có ở A/);
      assert.doesNotMatch(question, /\] Đổi/);
      assert.match(question, /List the files touched/);

      assert.ok(
        (
          await page.request.post(base + '/api/ai/state', {
            data: {
              providers: {
                openai: {
                  enabled: true,
                  apiKey: 'fixture-key',
                  baseUrl: `http://127.0.0.1:${(provider.address() as any).port}/v1`,
                  defaultModel: 'gpt-6.2-sol',
                },
              },
            },
          })
        ).ok(),
      );
      await goTab(page, 'set');
      await goTab(page, 'diff');
      // ChatGPT through its key, at the quickest level, with an estimate before anything is sent.
      const agent = dash.getByRole('complementary', { name: 'Agent' });
      await agent.getByRole('radio', { name: /ChatGPT/, checked: true }).waitFor();
      assert.equal(await agent.getByRole('radio', { name: /Claude/ }).isDisabled(), true);
      await agent.getByText(/Instant/).waitFor();
      await agent.getByText(/≈ \d+/).waitFor();
      assert.equal(asked.length, 0);
      await dash.getByRole('button', { name: 'Hỏi về 1 chỗ' }).click();
      await dash.locator('[data-meaning]').waitFor();
      assert.equal(askedBodies[0].reasoning_effort, 'low');
      await agent.getByText('Đã dùng').waitFor();
      assert.deepEqual(
        asked[0].source.differences.map((d: any) => d.kind),
        ['lost'],
      );
      assert.match(asked[0].source.texts.b, /risky/);
      assert.match(await rows.innerText(), /Giữ nguyên\. Vẫn còn\.\s*AI chưa dẫn được nguyên văn/);
      assert.doesNotMatch(await rows.innerText(), /tự nghĩ ra/);
      // Each opinion says what it was given under.
      assert.equal(
        await dash.getByTestId('opinion-from').innerText(),
        'openai/fixture · mức suy luận low · đã đọc cả hai bản · không có lời dặn thêm',
      );
      await legend.getByRole('button', { name: 'Mất 1' }).click();
      await dash.getByRole('button', { name: 'Hỏi về 3 chỗ' }).click();
      await page.waitForFunction(() => document.querySelectorAll('[data-meaning]').length === 4);
      assert.deepEqual(asked[1].source.differences.map((d: any) => d.kind).sort(), ['added', 'changed', 'moved']);
      assert.match(await dash.locator('article[data-kind=changed]').innerText(), /Yếu đi\. Chỉ còn hỏi khi rủi ro/);
      // The overview counts what the agent said.
      await view('Tổng quan');
      assert.match(
        await overview.innerText(),
        /Ý kiến của agent\s+Yếu đi\s+1\s+Giữ nguyên\s+2\s+Mới\s+1\s+Đã hỏi 4 \/ 4 chỗ\./,
      );
      // Advanced: the route, the reasoning level and the size of each call are the person's to set, and the choice sends nothing by itself.
      await advanced(page);
      await agent.getByRole('radio', { name: 'API', exact: true, checked: true }).waitFor();
      assert.equal(await agent.getByRole('radio', { name: 'CLI', exact: true }).isDisabled(), true);
      await agent.getByRole('radio', { name: 'Cao', exact: true }).click();
      await agent.getByRole('radio', { name: 'Cao', exact: true, checked: true }).waitFor();
      await agent.getByLabel(/Mỗi lần gọi/).fill('5');
      await agent.getByText('tối đa 5 chỗ').waitFor();
      assert.equal(askedBodies.length, 2);
      // The Technical view shows the exact request, pairs sentences at the chosen threshold and filters with a regex; all of it reaches the agent.
      await view('Kỹ thuật');
      const tech = dash.getByTestId('technical');
      await tech.getByLabel('Chỉ dẫn hệ thống').waitFor();
      assert.match(await tech.getByLabel('Nội dung request').innerText(), /Mark every claim that was not checked/);
      await tech.getByLabel('Lời dặn thêm cho agent').fill('Trả lời ngắn.');
      await page.waitForFunction(() =>
        /Trả lời ngắn\./.test(document.querySelector('[aria-label="Nội dung request"]')?.textContent || ''),
      );
      // Another level and instruction: the four opinions are an earlier ask, counted nowhere, and each says what it was.
      await dash.getByTestId('stale-opinions').filter({ hasText: '4 ý kiến là của lần hỏi trước' }).waitFor();
      assert.equal(await dash.locator('[data-meaning]').count(), 0);
      await view('Khác biệt');
      await dash
        .locator('article[data-kind=changed] .earlier')
        .filter({
          hasText:
            'Ý kiến của lần hỏi trước (openai/fixture · mức suy luận low · đã đọc cả hai bản · không có lời dặn thêm): yếu đi.',
        })
        .waitFor();
      await view('Tổng quan');
      await overview
        .getByText(
          'Chưa có ý kiến nào theo agent, mức suy luận và lời dặn thêm đang chọn. 4 ý kiến của lần hỏi trước không được tính.',
        )
        .waitFor();
      await view('Kỹ thuật');
      await tech.getByLabel('Lọc bằng regex').fill('(never');
      await tech.getByRole('alert').waitFor();
      await tech.getByLabel('Lọc bằng regex').fill('claim|tested|touched');
      await tech.getByText('Khớp 3 / 4 chỗ').waitFor();
      await dash.getByRole('button', { name: 'Hỏi về 3 chỗ' }).click();
      await page.waitForFunction(() => document.querySelectorAll('.calls tbody tr').length === 3);
      assert.deepEqual(
        [askedBodies.length, askedBodies[2].reasoning_effort, askedBodies[2].temperature],
        [3, 'high', undefined],
      );
      assert.match(JSON.parse(askedBodies[2].messages.at(-1).content).userRequest, /Trả lời ngắn\./);
      await dash.getByTestId('stale-opinions').filter({ hasText: '1 ý kiến là của lần hỏi trước' }).waitFor();
      assert.match(await tech.locator('table tbody tr').first().innerText(), /openai\/fixture\s+high\s+3/);
      await tech.getByLabel('Lọc bằng regex').fill('');
      // A threshold of 90% no longer pairs the reworded rule; answers stay with their sentences, so only the two new ones are asked about, as the server lists them.
      await tech.getByLabel(/Ngưỡng giống nhau/).fill('90');
      await legend.getByRole('button', { name: 'Mất 2' }).waitFor();
      await legend.getByRole('button', { name: 'Thêm 2' }).waitFor();
      await dash.getByRole('button', { name: 'Hỏi về 2 chỗ' }).click();
      await page.waitForFunction(() => document.querySelectorAll('.calls tbody tr').length === 4);
      assert.deepEqual(
        asked.at(-1).source.differences.map((d: any) => [d.kind, d.oldText || d.newText]),
        [
          ['lost', 'Ask before any change to a file.'],
          ['added', 'Ask only before a risky change to a file.'],
        ],
      );
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        tech.getByRole('button', { name: 'Xuất .patch' }).click(),
      ]);
      assert.equal(download.suggestedFilename(), 'Global v8.9-vs-FTH v3.4.patch');
      assert.match(
        fs.readFileSync((await download.path())!, 'utf8'),
        /^=+\n--- a\/Global v8\.9\.md\n\+\+\+ b\/FTH v3\.4\.md\n@@[\s\S]*\n-- Ask before any change to a file\./m,
      );
      // The split rule is suggested as a rewording; joined, it is one change, for the server too, and stays joined for this pair of texts.
      await view('Tổng quan');
      const maybe = overview.locator('.maybe-list li'),
        join = 'Ghép thành một câu viết lại';
      assert.equal(await maybe.count(), 1);
      assert.match(
        await maybe.innerText(),
        /chung 75% số từ\s+A\s*Ask before any change to a file\.\s+B\s*Ask only before a risky change to a file\./,
      );
      await maybe.getByRole('button', { name: join }).click();
      await legend.getByRole('button', { name: 'Đổi 1' }).waitFor();
      await legend.getByRole('button', { name: 'Mất 1' }).waitFor();
      await overview.getByText('Bạn đã ghép 1 cặp, bỏ 0 cặp.').waitFor();
      await view('Khác biệt');
      const joined = dash.locator('article[data-kind=changed]');
      assert.match(await joined.innerText(), /^Đổi\s+bạn ghép/);
      await view('Khác biệt');
      await joined.getByRole('button', { name: 'Tách ra' }).click();
      await legend.getByRole('button', { name: 'Mất 2' }).waitFor();
      await dash.locator('article[data-kind=lost]', { hasText: 'Ask before' }).getByText('chung 75% số từ').waitFor();
      await dash
        .locator('article[data-kind=added]', { hasText: 'Ask only' })
        .getByText(/bản viết lại của câu ở A dòng 2/)
        .waitFor();
      await dash
        .locator('article[data-kind=lost]', { hasText: 'Ask before' })
        .getByRole('button', { name: 'Không phải' })
        .click();
      assert.equal(await dash.locator('.maybe').count(), 0);
      await view('Tổng quan');
      await overview.getByText('Không còn cặp câu Mất và Thêm nào').waitFor();
      await overview.getByRole('button', { name: 'Hiện lại các cặp đã bỏ' }).click();
      await maybe.getByRole('button', { name: join }).click();
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await page.locator('.recent button').first().click();
      await dash.waitFor();
      await legend.getByRole('button', { name: 'Mất 1' }).waitFor();
      await advanced(page);
      await view('Kỹ thuật');
      await tech.getByLabel(/Ngưỡng giống nhau/).fill('50');
      await advanced(page);

      // The change belongs to the folder of B, and its changelog opens from here.
      await dash.getByRole('button', { name: 'Ghi Change', exact: true }).click();
      await dash.getByRole('status').filter({ hasText: 'Nằm ở thư mục project' }).waitFor();
      await dash.getByRole('button', { name: 'Mở Nhật ký' }).click();
      await page.getByRole('region', { name: 'Changelog', exact: true }).getByText('Change đã ghi (1)').waitFor();

      // Drag the splitter; the height, the open folders and the pair come back after a restart.
      await goTab(page, 'diff');
      await unfold();
      const height = () => side('A').evaluate(el => el.closest('.sides')!.clientHeight),
        before = await height(),
        bar = (await page.getByRole('separator', { name: 'Chiều cao khung chọn file' }).boundingBox())!;
      const canvasScale = await side('A').evaluate(el => {
        const sides = el.closest('.sides') as HTMLElement;
        return sides.getBoundingClientRect().height / sides.clientHeight;
      });
      await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await page.mouse.down();
      await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2 - 80 * canvasScale, { steps: 4 });
      await page.mouse.up();
      assert.ok(Math.abs(before - (await height()) - 80) <= 2, `${before} ${await height()}`);
      const small = await height();
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await row('FTH v3.4').waitFor();
      await row('Global v8.9').waitFor();
      assert.ok(Math.abs((await height()) - small) <= 1);
      await page.locator('.recent button').first().click();
      await dash.waitFor();
      await unfold();
      assert.deepEqual(await chosen(), ['Global v8.9.md', 'FTH v3.4.md']);
      await page.getByRole('separator', { name: 'Chiều cao khung chọn file' }).focus();
      await page.keyboard.press('ArrowDown');
      assert.ok(Math.abs((await height()) - small - 24) <= 1);
      // The pair can be reopened even when its folder is not on the list.
      await page.getByRole('button', { name: 'Đóng thư mục project' }).click();
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await row('Global v8.9').waitFor();
      assert.equal(await row('FTH v3.4').count(), 0);
      await page.locator('.recent button').first().click();
      await dash.waitFor();
      await unfold();
      await row('FTH v3.4').waitFor();

      // Leaving the tab from inside a lifted panel closes it, so the next page takes clicks.
      await page.getByRole('button', { name: 'Phóng to kết quả so sánh' }).click();
      await page.getByRole('button', { name: 'Ghi Change' }).click();
      await page.getByRole('button', { name: 'Mở Nhật ký' }).click();
      assert.equal(await page.locator(':popover-open').count(), 0);
      await goTab(page, 'diff');
      assert.equal(await page.locator(':popover-open').count(), 0);

      // An agent without a saved model cannot be asked, and no other agent's model is taken over.
      const anthropic = (enabled: boolean) =>
        page.request.post(base + '/api/ai/state', {
          data: {
            providers: {
              anthropic: {
                enabled,
                apiKey: 'fixture-key',
                baseUrl: `http://127.0.0.1:${(provider.address() as any).port}`,
                defaultModel: '',
              },
            },
          },
        });
      await anthropic(true);
      await goTab(page, 'set');
      await goTab(page, 'diff');
      await agent.getByRole('radio', { name: /Claude/ }).click();
      await agent.getByRole('radio', { name: /Claude/, checked: true }).waitFor();
      await dash.getByRole('button', { name: /^Hỏi về/, disabled: true }).waitFor();
      await agent.getByRole('radio', { name: /ChatGPT/ }).click();
      await dash.getByRole('button', { name: /^Hỏi về/, disabled: false }).waitFor();
      await anthropic(false);

      // A slow folder does not replace what was picked meanwhile.
      await unfold();
      await row('Global v8.9').dragTo(side('B'));
      await dash.waitFor();
      await unfold();
      assert.equal(await page.getByLabel('Cặp gần đây').locator('option').count(), 3);
      await page.getByRole('button', { name: 'Đóng thư mục global' }).click();
      // Changelog no longer switches the board workspace. Start a project board explicitly so the closed global folder is genuinely unloaded after restart.
      await (await drawer(page, 'files')).getByLabel('Workspace đã đăng ký').selectOption({ label: project });
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await closeDrawer(page);
      await goTab(page, 'diff');
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await page.locator('.comparison-sources fieldset:enabled').waitFor();
      await row('FTH v3.4').waitFor();
      assert.equal(await row('Global v8.9').count(), 0);
      await a.selectOption('');
      await b.selectOption('');
      await page.route('**/scan', async route => {
        await new Promise(r => setTimeout(r, 700));
        await route.continue();
      });
      const forward = page.getByLabel('Cặp gần đây').locator('option', { hasText: /Global.*→.*FTH/ });
      await page.getByLabel('Cặp gần đây').selectOption((await forward.getAttribute('value'))!);
      await page.getByLabel('Văn bản dán B').fill('Pasted meanwhile.');
      await row('Global v8.9').waitFor();
      await page.waitForTimeout(400);
      assert.deepEqual([await a.inputValue(), await b.inputValue()], ['', '']);
      assert.equal(await page.getByLabel('Văn bản dán B').inputValue(), 'Pasted meanwhile.');
      await page.unroute('**/scan');

      // A corrected limit is used by the preview at once and can be taken back.
      await goTab(page, 'set');
      const limits = page.getByRole('region', { name: 'Giới hạn nền tảng' }),
        claude = limits.locator('li', { hasText: 'Claude · Project' });
      assert.equal(await claude.getByRole('spinbutton').inputValue(), '32768');
      assert.match(await claude.innerText(), /hãng không công bố/);
      await claude.getByRole('spinbutton').fill('5');
      await claude.getByRole('spinbutton').blur();
      await claude
        .getByText('số của bạn, app ghi 32.768')
        .waitFor()
        .catch(async error => {
          await page.screenshot({ path: '.cache/graph-v03-settings.png' });
          throw new Error(
            `${error.message} ${JSON.stringify(await page.evaluate(() => ({ settings: JSON.parse(localStorage.getItem('pm-settings') || '{}'), drawer: localStorage.getItem('pm-drawer'), active: document.activeElement?.outerHTML.slice(0, 200) })))}`,
          );
        });
      await claude.getByRole('spinbutton').fill('-3');
      await claude.getByRole('spinbutton').blur();
      assert.equal(await claude.getByRole('spinbutton').inputValue(), '5');
      await goTab(page, 'edit');
      await page.getByRole('button', { name: /FTH v3\.4\.md markdown/ }).click();
      await page.getByLabel('Nền tảng xem trước').selectOption('claude-project');
      assert.match(await page.getByTestId('preview-checks').innerText(), /\/5 ký tự, vượt giới hạn .*\(số của bạn\)/);
      await page.getByTestId('preview-overflow').waitFor();
      await goTab(page, 'set');
      await claude.getByRole('button').click();
      assert.equal(await claude.getByRole('spinbutton').inputValue(), '32768');
      await goTab(page, 'edit');
      assert.match(await page.getByTestId('preview-checks').innerText(), /\/32\.768 ký tự, còn/);
      // A draft that could not be written once is written again before it is discarded, and discarding then works.
      await page.route('**/draft', route =>
        route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: 'x' } }) : route.continue(),
      );
      await editor.fill('bản nháp thứ hai');
      await page.getByText('Chưa ghi được bản nháp vào thư mục dữ liệu').waitFor();
      page.on('dialog', d => void d.accept());
      await page.getByRole('button', { name: 'Bỏ draft / nạp lại' }).click();
      await page.getByText('nên chưa bỏ bản nháp').waitFor();
      assert.equal(await editor.inputValue(), 'bản nháp thứ hai');
      await page.unroute('**/draft');
      await page.getByRole('button', { name: 'Bỏ draft / nạp lại' }).click();
      await page.waitForFunction(() =>
        /^# Scope/.test((document.querySelector('.editor textarea') as HTMLTextAreaElement).value),
      );

      // The folder being written in is gone at the next start: the other folders stay listed.
      await goTab(page, 'diff');
      fs.renameSync(project, project + '-away');
      fs.renameSync(mine, mine + '-away');
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await page.getByRole('alert').first().waitFor();
      assert.equal(await page.getByRole('group', { name: /^(global|project)$/ }).count(), 2);
      fs.renameSync(mine + '-away', mine);
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'diff');
      await row('Global v8.9').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      await new Promise<void>(r => provider.close(() => r()));
    }
  },
);
