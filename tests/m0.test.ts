import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { once } from "node:events";
import { createJsonStore } from "../backend/persistence";
import { executeVersion } from "../backend/execution";
import type { PromptVersion, AIIntegrationState } from "../src/types";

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

test("M0 API uses real execution semantics and preserves latest persistent state", async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pm-api-"));
  const file = path.join(directory, "db.json");
  process.env.PROMPT_MANAGER_DB_PATH = file;
  process.env.PROMPT_MANAGER_NO_LISTEN = "1";
  delete process.env.GEMINI_API_KEY;
  let failProvider = false;
  let hold: Promise<void> | undefined;
  let started: (() => void) | undefined;
  const calls: { url?: string; body: any; authorization?: string }[] = [];
  const stub = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push({ url: req.url, body: JSON.parse(body), authorization: req.headers.authorization });
    started?.();
    if (hold) await hold;
    await new Promise(resolve => setTimeout(resolve, 30));
    if (failProvider) { res.writeHead(503); res.end("stub-secret must never escape"); return; }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: "Actual stub answer" } }], usage: { total_tokens: 12 } }));
  }).listen(0, "127.0.0.1");
  await once(stub, "listening");
  const { app } = await import("../server");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  const baseUrl = `http://127.0.0.1:${(stub.address() as any).port}/v1`;
  const request = async (route: string, body?: any, method = "POST") => {
    const res = await fetch(url + route, body === undefined ? {} : {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() as any };
  };
  const read = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const write = (db: any) => fs.writeFileSync(file, JSON.stringify(db));
  const run = () => request("/api/prompts/prompt-1/run", { versionId: "ver-1-2", variables: { customerName: "Ada" } });
  try {
    await t.test("missing key fails normal, stream and benchmark without synthetic output", async () => {
      const library = await request("/api/prompts");
      assert.equal(library.body.prompts[0].id, "prompt-1");
      assert.deepEqual(Object.keys(library.body).sort(), ["prompts", "runs"]);
      assert.equal((await run()).body.success, false);
      const res = await fetch(url + "/api/prompts/prompt-1/run/stream", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId: "ver-1-2", variables: {} }) });
      const events = (await res.text()).split("\n\n").filter(Boolean).map(line => JSON.parse(line.slice(6)));
      assert.equal(events.at(-1).execution.success, false);
      assert.equal(events.at(-1).execution.response, "");
      assert.equal(calls.length, 0);
    });
    let suiteId: string;
    await t.test("failed execution with no assertions cannot pass", async () => {
      const suite = await request("/api/prompts/prompt-1/benchmarks", { name: "M0 fixture", testCases: [{ id: "case", name: "No assertion", variables: {}, assertions: [] }] });
      suiteId = suite.body.id;
      const result = (await request(`/api/prompts/prompt-1/benchmarks/${suiteId}/run`, { versionId: "ver-1-2" })).body;
      assert.equal(result.passRate, 0);
      assert.equal(result.score, 0);
      assert.equal(result.results[0].executionSuccess, false);
      assert.equal(result.results[0].assertionStatus, "skipped");
      assert.equal(result.results[0].success, false);
    });
    await t.test("keys are write-only and survive blank settings updates", async () => {
      const updated = await request("/api/ai/state", { providers: { openai: { enabled: true, apiKey: "stub-secret", baseUrl, defaultModel: "default-stub" } } });
      assert.equal(JSON.stringify(updated.body).includes("stub-secret"), false);
      assert.equal(updated.body.aiState.providers.openai.hasApiKey, true);
      await request("/api/ai/state", { providers: { openai: { apiKey: "", defaultModel: "updated-default" } } });
      assert.equal(read().aiState.providers.openai.apiKey, "stub-secret");
      assert.equal(JSON.stringify((await request("/api/ai/state")).body).includes("stub-secret"), false);
      const db = read();
      db.prompts[0].versions.find((v: any) => v.id === "ver-1-2").modelConfig = { provider: "openai", modelName: "selected-model", temperature: 0.2 };
      write(db);
    });
    await t.test("normal, streaming, benchmark use same config and measured latency", async () => {
      const normal = (await run()).body;
      assert.equal(normal.success, true);
      assert.equal(normal.response, "Actual stub answer");
      assert.equal(normal.tokensUsed, 12);
      assert.ok(normal.latencyMs >= 25);
      const res = await fetch(url + "/api/prompts/prompt-1/run/stream", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId: "ver-1-2", variables: {} }) });
      const events = (await res.text()).split("\n\n").filter(Boolean).map(line => JSON.parse(line.slice(6)));
      assert.equal(events.filter(e => e.type === "chunk").length, 1);
      assert.equal(events.at(-1).execution.success, true);
      assert.ok(events.at(-1).execution.latencyMs >= 25);
      const result = (await request(`/api/prompts/prompt-1/benchmarks/${suiteId!}/run`, { versionId: "ver-1-2" })).body;
      assert.equal(result.results[0].executionSuccess, true);
      assert.equal(result.results[0].assertionStatus, "none");
      assert.equal(result.passRate, 100);
      assert.ok(calls.every(call => call.body.model === "selected-model" && call.authorization === "Bearer stub-secret"));
    });
    await t.test("provider failure is failure for every route, with no leaked error body", async () => {
      failProvider = true;
      const normal = (await run()).body;
      assert.equal(normal.success, false);
      assert.match(normal.error, /503/);
      assert.equal(JSON.stringify(normal).includes("stub-secret"), false);
      const result = (await request(`/api/prompts/prompt-1/benchmarks/${suiteId!}/run`, { versionId: "ver-1-2" })).body;
      assert.equal(result.results[0].success, false);
      assert.equal(result.passRate, 0);
      assert.equal(result.score, 0);
      failProvider = false;
    });
    await t.test("edits and simultaneous runs survive network await", async () => {
      let release!: () => void;
      hold = new Promise(resolve => { release = resolve; });
      const entered = new Promise<void>(resolve => { started = resolve; });
      const pending = run();
      await entered;
      const before = read().runs.length;
      await request("/api/prompts/prompt-1", { description: "Edited during provider request" }, "PATCH");
      release(); hold = undefined; started = undefined;
      assert.equal((await pending).body.success, true);
      assert.equal(read().prompts[0].description, "Edited during provider request");
      assert.equal(read().runs.length, before + 1);
      const [a, b] = await Promise.all([run(), run()]);
      assert.notEqual(a.body.id, b.body.id);
      assert.equal(read().runs.length, before + 3);
    });
    await t.test("benchmark preserves concurrent edits and reopened state", async () => {
      let release!: () => void;
      hold = new Promise(resolve => { release = resolve; });
      const entered = new Promise<void>(resolve => { started = resolve; });
      const pending = request(`/api/prompts/prompt-1/benchmarks/${suiteId!}/run`, { versionId: "ver-1-2" });
      await entered;
      await request("/api/prompts/prompt-1", { description: "Edited during benchmark" }, "PATCH");
      release(); hold = undefined; started = undefined;
      assert.equal((await pending).status, 201);
      assert.equal((await request("/api/prompts")).body.prompts[0].description, "Edited during benchmark");
    });
    await t.test("corrupt database blocks read and mutation and leaves bytes intact", async () => {
      const original = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, "{damaged-user-data");
      assert.equal((await request("/api/prompts")).status, 500);
      assert.equal((await request("/api/prompts", { name: "Must not overwrite" })).status, 500);
      assert.equal((await run()).status, 500);
      assert.equal(fs.readFileSync(file, "utf8"), "{damaged-user-data");
      fs.writeFileSync(file, original);
    });
    await t.test("fallback and disabled provider are explicit", async () => {
      const state: AIIntegrationState = { providers: {
        openai: { id: "openai", name: "stub", enabled: false, apiKey: "stub-secret", baseUrl, defaultModel: "default" },
        lmstudio: { id: "lmstudio", name: "stub", enabled: true, baseUrl, defaultModel: "fallback-model" },
      } };
      const version = read().prompts[0].versions[1] as PromptVersion;
      version.modelConfig = { provider: "openai", modelName: "primary", temperature: 0, enableFallback: true, fallbackProvider: "lmstudio" };
      const result = await executeVersion(version, {}, state);
      assert.equal(result.success, true);
      assert.equal(calls.at(-1)?.body.model, "fallback-model");
      version.modelConfig.enableFallback = false;
      assert.equal((await executeVersion(version, {}, state)).success, false);
    });
    await t.test("corruption during execution blocks completion without overwriting bytes", async () => {
      let release!: () => void;
      hold = new Promise(resolve => { release = resolve; });
      const entered = new Promise<void>(resolve => { started = resolve; });
      const original = fs.readFileSync(file, "utf8");
      const pending = run();
      await entered;
      fs.writeFileSync(file, "{corrupt-during-await");
      release(); hold = undefined; started = undefined;
      assert.equal((await pending).status, 500);
      assert.equal(fs.readFileSync(file, "utf8"), "{corrupt-during-await");
      fs.writeFileSync(file, original);
    });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await new Promise<void>(resolve => stub.close(() => resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Gemini SDK normal/streaming uses configured HTTP stub; absent usage stays unknown", async () => {
  const requests: any[] = [];
  const stub = http.createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    requests.push(JSON.parse(body));
    await new Promise(resolve => setTimeout(resolve, 25));
    const result = { candidates: [{ content: { parts: [{ text: "Gemini stub response" }], role: "model" }, finishReason: "STOP" }] };
    if (req.url?.includes("streamGenerateContent")) {
      res.setHeader("Content-Type", "text/event-stream");
      res.end(`data: ${JSON.stringify(result)}\n\n`);
    } else {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    }
  }).listen(0, "127.0.0.1");
  await once(stub, "listening");
  const version: PromptVersion = { id: "v", promptId: "p", version: "1", createdAt: "", changelog: "",
    variables: ["input"], template: "Input {{ input }}", systemInstruction: "System fixture",
    modelConfig: { provider: "gemini", modelName: "stub-model", temperature: 0.3, topP: 0.8 },
  };
  const state: AIIntegrationState = { providers: { gemini: { id: "gemini", name: "Stub", enabled: true,
    apiKey: "fake-stub-key", baseUrl: `http://127.0.0.1:${(stub.address() as any).port}`, defaultModel: "unused-default" } } };
  try {
    const normal = await executeVersion(version, { input: "value" }, state);
    const chunks: string[] = [];
    const streamed = await executeVersion(version, { input: "value" }, state, text => chunks.push(text));
    assert.equal(normal.success, true, normal.error);
    assert.equal(streamed.success, true, streamed.error);
    assert.equal(chunks.join(""), normal.text);
    assert.ok(normal.latencyMs >= 20 && streamed.latencyMs >= 20);
    assert.equal(normal.tokensUsed, undefined);
    assert.equal(streamed.tokensUsed, undefined);
    assert.deepEqual(requests[0], requests[1]);
    process.env.GEMINI_API_KEY = "fake-other-provider-key";
    const noKey = await executeVersion({ ...version, modelConfig: { ...version.modelConfig, provider: "openai" } }, {}, { providers: {} });
    assert.equal(noKey.success, false);
    assert.match(noKey.error!, /API key for openai/);
  } finally {
    delete process.env.GEMINI_API_KEY;
    await new Promise<void>(resolve => stub.close(() => resolve()));
  }
});
