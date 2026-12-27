import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { createJsonStore } from "../backend/persistence";
import { runText } from "../backend/execution";
import type { AIIntegrationState } from "../src/types";

test("JSON distinguishes missing, valid, corrupt and unreadable without resetting data", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pm-store-"));
  try {
    const file = path.join(directory, "db.json");
    const store = createJsonStore(file, () => ({ entries: [] as string[] }),
      (value): value is { entries: string[] } => Boolean(value && Array.isArray((value as any).entries)));
    assert.deepEqual(store.read(), { entries: [] });
    store.write({ entries: ["saved"] });
    assert.deepEqual(store.read(), { entries: ["saved"] });
    for (const invalid of ["{broken", "{}", "null"]) {
      fs.writeFileSync(file, invalid);
      assert.throws(() => store.read(), /corrupt/);
      assert.throws(() => store.write({ entries: ["replacement"] }), /corrupt/);
      assert.equal(fs.readFileSync(file, "utf8"), invalid);
    }
    const unreadable = createJsonStore(directory, () => ({}), (value): value is object => Boolean(value));
    assert.throws(() => unreadable.read(), /unreadable/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("Provider API: write-only keys, a trial run sends the text as it is, failures stay failures, a damaged file is never overwritten", async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pm-api-")), file = path.join(directory, "db.json");
  process.env.PROMPT_MANAGER_DB_PATH = file; process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, "data");
  process.env.PROMPT_MANAGER_NO_LISTEN = "1"; delete process.env.GEMINI_API_KEY;
  // A file from before 0.2: its prompt library and unknown fields must come back untouched after settings are saved.
  const old = { prompts: [
    { id: "p1", name: "Email: chào/khách", description: "Thư ngắn", activeVersionId: "b", versions: [{ id: "a", version: "1.0.0", systemInstruction: "", template: "Chào {{tên}}" }, { id: "b", version: "1.1.0", systemInstruction: "Lịch sự.", template: "Chào {{tên}}!", changelog: "Thêm giọng" }] },
    { id: "p2", name: "Email: chào/khách", versions: [{ id: "c", version: "1.0.0", template: "Bản khác" }] }, { id: "p3", name: "con", versions: [{ id: "d" }] }],
    runs: [{ id: "r" }], gitState: { made: "up" } };
  fs.writeFileSync(file, JSON.stringify(old));
  let failProvider = false, release: (() => void) | undefined, started: (() => void) | undefined;
  const calls: { body: any; authorization?: string }[] = [];
  const stub = http.createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    calls.push({ body: JSON.parse(body), authorization: req.headers.authorization });
    if (started) { started(); await new Promise<void>(resolve => { release = resolve; }); }
    await new Promise(resolve => setTimeout(resolve, 30));
    if (failProvider) { res.writeHead(503); res.end("stub-secret must never escape"); return; }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: "Actual stub answer" } }], usage: { total_tokens: 12 } }));
  }).listen(0, "127.0.0.1");
  await once(stub, "listening");
  const { app, localWorkspaceApi } = await import("../server");
  const server = app.listen(0, "127.0.0.1"); await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as any).port}`, baseUrl = `http://127.0.0.1:${(stub.address() as any).port}/v1`;
  const request = async (route: string, body?: any) => {
    const res = await fetch(url + route, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
  };
  const read = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const run = (text = "Chào {{tên}}") => request("/api/ai/run", { provider: "openai", model: "selected-model", text });
  try {
    await t.test("a provider that is off or has no key fails without an invented answer", async () => {
      const result = (await run()).body; assert.deepEqual([result.success, result.text, calls.length], [false, "", 0]);
      assert.equal((await run("  ")).status, 400);
    });
    await t.test("keys are write-only, survive blank updates, and old data is kept", async () => {
      const updated = await request("/api/ai/state", { providers: { openai: { enabled: true, apiKey: "stub-secret", baseUrl, defaultModel: "default-stub" } } });
      assert.equal(JSON.stringify(updated.body).includes("stub-secret"), false); assert.equal(updated.body.aiState.providers.openai.hasApiKey, true);
      await request("/api/ai/state", { providers: { openai: { apiKey: "", defaultModel: "updated-default" } } });
      assert.equal(read().aiState.providers.openai.apiKey, "stub-secret");
      assert.equal(JSON.stringify((await request("/api/ai/state")).body).includes("stub-secret"), false);
      const { aiState, ...rest } = read(); assert.deepEqual(rest, old);
    });
    await t.test("a run uses the chosen model and key, sends the text unchanged and measures the wait", async () => {
      const result = (await run()).body;
      assert.deepEqual([result.success, result.text, result.tokensUsed], [true, "Actual stub answer", 12]); assert.ok(result.latencyMs >= 25);
      assert.equal(calls.at(-1)!.body.model, "selected-model"); assert.equal(calls.at(-1)!.authorization, "Bearer stub-secret");
      assert.deepEqual(calls.at(-1)!.body.messages, [{ role: "user", content: "Chào {{tên}}" }]);
    });
    await t.test("a provider failure is a failure, with no leaked error body", async () => {
      failProvider = true; const result = (await run()).body; failProvider = false;
      assert.equal(result.success, false); assert.match(result.error, /503/); assert.equal(JSON.stringify(result).includes("stub-secret"), false);
    });
    await t.test("settings saved while a run waits are kept", async () => {
      const entered = new Promise<void>(resolve => { started = resolve; }), pending = run(); await entered; started = undefined;
      await request("/api/ai/state", { providers: { openai: { defaultModel: "edited-during-run" } } });
      release!(); assert.equal((await pending).body.success, true); assert.equal(read().aiState.providers.openai.defaultModel, "edited-during-run");
    });
    await t.test("the old library is written as files once, with same-named prompts apart, and is not removed", async () => {
      const root = path.join(directory, "root"); fs.mkdirSync(root);
      const workspace = (await request("/api/local/workspaces", { rootPath: root })).body.id;
      assert.equal((await request("/api/local/old-prompts")).body.prompts, 3);
      assert.deepEqual((await request(`/api/local/workspaces/${workspace}/old-prompts`, {})).body, { folder: "prompt-cu", created: 7, skipped: 0 });
      const file = (...parts: string[]) => fs.readFileSync(path.join(root, "prompt-cu", ...parts), "utf8");
      assert.equal(file("Email- chào-khách", "v1.1.0.md"), "<system>\nLịch sự.\n</system>\n\nChào {{tên}}!\n");
      assert.match(file("Email- chào-khách", "README.md"), /Thư ngắn[\s\S]*1\.1\.0 \(đang dùng\)[\s\S]*Thêm giọng/);
      assert.equal(file("Email- chào-khách (2)", "v1.0.0.md"), "Bản khác\n"); assert.equal(file("prompt con", "vd.md"), "\n");
      fs.writeFileSync(path.join(root, "prompt-cu", "Email- chào-khách", "v1.0.0.md"), "đã sửa tay");
      assert.deepEqual((await request(`/api/local/workspaces/${workspace}/old-prompts`, {})).body, { folder: "prompt-cu", created: 0, skipped: 7 });
      assert.equal(file("Email- chào-khách", "v1.0.0.md"), "đã sửa tay"); assert.deepEqual(read().prompts, old.prompts);
    });
    await t.test("a corrupt file blocks reading and writing and keeps its bytes", async () => {
      fs.writeFileSync(file, "{damaged-user-data");
      assert.equal((await request("/api/ai/state")).status, 500); assert.equal((await request("/api/ai/state", { providers: {} })).status, 500); assert.equal((await run()).status, 500);
      assert.equal(fs.readFileSync(file, "utf8"), "{damaged-user-data");
    });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve())); await new Promise<void>(resolve => stub.close(() => resolve())); localWorkspaceApi.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Gemini SDK uses the configured HTTP stub; absent usage stays unknown; a key is never lent to another provider", async () => {
  const requests: any[] = [];
  const stub = http.createServer(async (req, res) => {
    let body = ""; for await (const part of req) body += part;
    requests.push(JSON.parse(body)); await new Promise(resolve => setTimeout(resolve, 25));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gemini stub response" }], role: "model" }, finishReason: "STOP" }] }));
  }).listen(0, "127.0.0.1");
  await once(stub, "listening");
  const state: AIIntegrationState = { providers: { gemini: { id: "gemini", name: "Stub", enabled: true,
    apiKey: "fake-stub-key", baseUrl: `http://127.0.0.1:${(stub.address() as any).port}`, defaultModel: "unused-default" } } };
  try {
    const result = await runText({ provider: "gemini", model: "stub-model", text: "Input value" }, state);
    assert.equal(result.success, true, result.error); assert.equal(result.text, "Gemini stub response"); assert.ok(result.latencyMs >= 20); assert.equal(result.tokensUsed, undefined);
    assert.equal(requests[0].contents[0].parts[0].text, "Input value");
    process.env.GEMINI_API_KEY = "fake-other-provider-key";
    const noKey = await runText({ provider: "openai", model: "x", text: "y" }, { providers: {} });
    assert.equal(noKey.success, false); assert.match(noKey.error!, /API key for openai/);
  } finally {
    delete process.env.GEMINI_API_KEY;
    await new Promise<void>(resolve => stub.close(() => resolve()));
  }
});
