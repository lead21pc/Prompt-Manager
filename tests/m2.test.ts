import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { WorkspaceStore } from '../backend/workspace';
import { resolveOperation, runOperation, parseResult } from '../backend/llm-operation';
import type { OperationRequest, TextSelection } from '../src/operation-types';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m2-'));
  const root = path.join(dir, 'corpus');
  fs.mkdirSync(root);
  const store = new WorkspaceStore(path.join(dir, 'metadata'));
  const workspace = store.register(root);
  function doc(name: string, content: string) {
    fs.writeFileSync(path.join(root, name), content);
    const record = store.scan(workspace.id).documents.find(d => d.relativePath === name)!;
    return store.open(record.id);
  }
  function selection(d: ReturnType<typeof doc>, text: string, historical = false): TextSelection {
    const content = d.content.replace(/\r\n/g, '\n'),
      start = content.indexOf(text);
    return {
      documentId: d.document.id,
      source: historical
        ? { kind: 'revision', revisionId: d.revisions.at(-1)!.id }
        : { kind: 'current', documentId: d.document.id },
      contentHash: d.hash,
      range: { start, end: start + text.length },
      selectedText: text,
    };
  }
  function request(selections: TextSelection[]): OperationRequest {
    return {
      contractVersion: 'm2-v1',
      workspaceId: workspace.id,
      operation: 'explain',
      selections,
      provider: 'openai',
      model: 'fixture',
    };
  }
  return {
    dir,
    root,
    store,
    doc,
    selection,
    request,
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
export const outputs = {
  explain: { summary: 'Giải thích đúng nguồn', details: ['Chi tiết'], uncertainties: [] },
  audit: {
    findings: [{ finding: 'Mơ hồ', evidence: 'selected material', impact: 'Cục bộ', uncertainty: 'Chưa kiểm chứng' }],
  },
  improve: { replacement: 'đề xuất mới 😀', rationale: 'Thay nhỏ', preservedConstraints: ['Không tự lưu'] },
  predict: {
    observedChanges: ['wording'],
    semanticEffects: ['constraint'],
    predictedEffects: ['Có thể đổi hành vi'],
    uncertainties: ['Chưa kiểm chứng'],
  },
};

test('M2 selection: UTF-16 emoji, BOM/CRLF, one/two ranges, stale/tampered/bounds, historical stable and missing sources', () => {
  const f = fixture();
  try {
    const d = f.doc('unicode.md', '\ufeff# Đầu\r\nXin 😀 chào\r\n');
    const a = f.selection(d, '😀'),
      b = f.selection(d, 'chào');
    assert.equal(a.range.end - a.range.start, 2);
    assert.equal(resolveOperation(f.store, f.request([a])).selections[0].selectedText, '😀');
    assert.equal(resolveOperation(f.store, f.request([a, b])).selections.length, 2);
    assert.throws(() => resolveOperation(f.store, f.request([a, b, a])), /hai vùng/);
    assert.throws(() => resolveOperation(f.store, f.request([{ ...a, selectedText: 'tampered' }])), /đã cũ/);
    assert.throws(() => resolveOperation(f.store, f.request([{ ...a, range: { start: -1, end: 2 } }])), /Phạm vi/);
    assert.throws(() => resolveOperation(f.store, { ...f.request([a]), workspaceId: 'other' }), /workspace/);
    const historical = f.selection(d, '😀', true);
    fs.writeFileSync(path.join(f.root, 'unicode.md'), 'external');
    assert.throws(() => resolveOperation(f.store, f.request([a])), /đã cũ/);
    assert.equal(resolveOperation(f.store, f.request([historical])).selections[0].selectedText, '😀');
    fs.unlinkSync(path.join(f.root, 'unicode.md'));
    assert.throws(() => resolveOperation(f.store, f.request([a])));
    assert.equal(resolveOperation(f.store, f.request([historical])).selections.length, 1);
    assert.throws(
      () =>
        resolveOperation(f.store, f.request([{ ...historical, source: { kind: 'revision', revisionId: 'missing' } }])),
      /Revision/,
    );
  } finally {
    f.close();
  }
});

test('M2 context: Markdown section, YAML parent/path, invalid YAML raw, bounded TXT/full-document and size rejection', () => {
  const f = fixture();
  try {
    const d = f.doc('section.md', '# One\nselected\n# Secret\nUNRELATED');
    const resolved = resolveOperation(f.store, f.request([f.selection(d, 'selected')]));
    assert.match(resolved.context[0].reason, /One/);
    assert.doesNotMatch(resolved.context[0].selectedText, /UNRELATED/);
    const y = f.doc('source.yaml', 'parent:\n  child: selected\nother: excluded\n');
    assert.match(resolveOperation(f.store, f.request([f.selection(y, 'selected')])).context[0].reason, /parent/);
    const broken = f.doc('broken.yml', 'bad: [selected');
    assert.equal(resolveOperation(f.store, f.request([f.selection(broken, 'selected')])).selections.length, 1);
    const txt = f.doc('text.txt', 'a'.repeat(5000) + 'selected' + 'b'.repeat(5000));
    assert.equal(
      resolveOperation(f.store, f.request([f.selection(txt, 'selected')])).context[0].selectedText.length,
      1208,
    );
    assert.equal(
      resolveOperation(f.store, { ...f.request([f.selection(txt, 'selected')]), fullDocument: true }).context[0]
        .selectedText.length,
      10008,
    );
    const big = f.doc('big.md', '# Big\n' + 'x'.repeat(60000));
    assert.equal(resolveOperation(f.store, f.request([f.selection(big, 'xxx')])).context[0].truncated, true);
    assert.throws(
      () => resolveOperation(f.store, { ...f.request([f.selection(big, 'xxx')]), fullDocument: true }),
      /quá lớn/,
    );
    assert.throws(() => resolveOperation(f.store, f.request([f.selection(big, 'x'.repeat(50000))])), /quá lớn/);
  } finally {
    f.close();
  }
});

test('M2 diff: backend recomputes facts, exact old/new text, hashes and identifiers checked', () => {
  const f = fixture();
  try {
    const a = f.doc('a.txt', 'same\nold\n'),
      b = f.doc('b.txt', 'same\nnew\n');
    const diff = {
      left: { kind: 'current' as const, documentId: a.document.id },
      right: { kind: 'current' as const, documentId: b.document.id },
      leftHash: a.hash,
      rightHash: b.hash,
      factIds: ['change-1'],
    };
    const request = { ...f.request([]), operation: 'predict' as const, diff };
    const result = resolveOperation(f.store, request);
    assert.equal(result.diff!.facts[0].oldText, 'old');
    assert.equal(result.diff!.facts[0].newText, 'new');
    assert.throws(
      () => resolveOperation(f.store, { ...request, diff: { ...diff, factIds: ['fake'] } }),
      /không tồn tại/,
    );
    assert.throws(() => resolveOperation(f.store, { ...request, diff: { ...diff, leftHash: 'fake' } }), /đã cũ/);
    assert.throws(() => resolveOperation(f.store, { ...request, operation: 'improve' }), /vùng chọn A/);
    assert.equal((f.store.db.prepare('PRAGMA user_version').get() as any).user_version, 5);
  } finally {
    f.close();
  }
});

test('M2 operations: shared HTTP provider, four policies, provenance/usage, invalid JSON, missing key/disabled/HTTP/timeout, no writes and in-flight staleness', async () => {
  const f = fixture();
  let mode = 'success';
  const calls: any[] = [];
  const stub = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    calls.push(body);
    const payload = JSON.parse(body.messages.at(-1).content);
    if (mode === 'http') {
      res.writeHead(503);
      res.end('private secret');
      return;
    }
    if (mode === 'stale') fs.writeFileSync(path.join(f.root, 'source.md'), 'changed in flight');
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        model: 'actual-model',
        choices: [
          {
            message: {
              content: mode === 'json' ? '{bad' : JSON.stringify(outputs[payload.operation as keyof typeof outputs]),
            },
          },
        ],
      }),
    );
  });
  await new Promise<void>(r => stub.listen(0, '127.0.0.1', r));
  const state = {
    providers: {
      openai: {
        id: 'openai',
        name: 'Fixture',
        enabled: true,
        apiKey: 'fixture-private-key',
        baseUrl: `http://127.0.0.1:${(stub.address() as any).port}/v1`,
        defaultModel: 'fixture',
      },
    },
  };
  try {
    const d = f.doc('source.md', '# Heading\nselected material\n# Other\nsecret corpus');
    const request = f.request([f.selection(d, 'selected material')]);
    const revisions = f.store.revisions(d.document.id).length;
    assert.throws(() => resolveOperation(f.store, { ...request, operation: ['explain'] as any }), /không hợp lệ/);
    for (const operation of ['explain', 'audit', 'improve', 'predict'] as const) {
      const result = await runOperation(f.store, { ...request, operation }, state);
      assert.equal(result.result?.operation, operation);
      assert.equal(result.execution.success, true);
      assert.equal(result.execution.actualModel, 'actual-model');
      assert.equal(result.execution.tokensUsed, undefined);
      assert.ok(result.execution.latencyMs >= 0);
      assert.equal(JSON.stringify(result).includes('fixture-private-key'), false);
      const call = calls.at(-1);
      assert.equal(call.model, 'fixture');
      assert.doesNotMatch(call.messages[1].content, /secret corpus/);
      assert.equal(JSON.parse(call.messages[1].content).source.selections[0].selectedText, 'selected material');
    }
    assert.equal(new Set(calls.map(c => c.messages[0].content)).size, 4);
    assert.equal(fs.readFileSync(path.join(f.root, 'source.md'), 'utf8'), d.content);
    assert.equal(f.store.revisions(d.document.id).length, revisions);
    mode = 'json';
    assert.match((await runOperation(f.store, request, state)).execution.error!, /JSON/);
    mode = 'http';
    assert.match((await runOperation(f.store, request, state)).execution.error!, /HTTP 503/);
    const count = calls.length;
    assert.match((await runOperation(f.store, request, { providers: {} })).execution.error!, /API key/);
    assert.match(
      (await runOperation(f.store, request, { providers: { openai: { ...state.providers.openai, enabled: false } } }))
        .execution.error!,
      /disabled/,
    );
    assert.equal(calls.length, count, 'No fallback network call');
    const timeout = AbortSignal.timeout;
    AbortSignal.timeout = () => AbortSignal.abort(new DOMException('Timeout', 'TimeoutError'));
    try {
      assert.match((await runOperation(f.store, request, state)).execution.error!, /did not answer within 180 seconds/);
    } finally {
      AbortSignal.timeout = timeout;
    }
    mode = 'stale';
    await assert.rejects(runOperation(f.store, request, state), /đã cũ/);
    for (const op of ['explain', 'audit', 'improve', 'predict'] as const)
      assert.throws(() => parseResult(op, '{}'), /Cấu trúc/);
  } finally {
    await new Promise<void>(r => stub.close(() => r()));
    f.close();
  }
});
