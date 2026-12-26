import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { advanced, goTab } from "./ui-helpers";

// Supply the existing browser tooling path; no application dependency is needed.
test("browser: edit/save, failed save retains draft, reopen, basic tabs, loopback", async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pm-ui-"));
  const file = path.join(directory, "db.json");
  process.env.PROMPT_MANAGER_DB_PATH = file;
  process.env.PROMPT_MANAGER_NO_LISTEN = "1";
  process.env.NODE_ENV = "production";
  delete process.env.GEMINI_API_KEY;
  const { startServer } = await import("../server");
  const server = await startServer();
  if (!server.listening) await once(server, "listening");
  assert.equal((server.address() as any).address, "127.0.0.1");
  let browser: any;
  try {
    browser = await chromium.launch({ headless: true, channel: "msedge" });
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => errors.push(error.message));
    // The old library moved from the top bar to Settings › Advanced.
    const openLegacy = async () => { await advanced(page); await goTab(page, "set"); await page.getByRole("button", { name: "Mở thư viện prompt cũ", exact: true }).click(); };
    await page.goto("http://127.0.0.1:3000");
    await openLegacy();
    await page.locator("#editor-workspace-canvas").waitFor();
    const textarea = page.locator("#editor-workspace-canvas textarea").first();
    const original = await textarea.inputValue();
    const key = "draft-prompt-prompt-1-ver-1-2";
    const draft = original + "\nM0 retained draft";
    await textarea.fill(draft);
    await page.locator("#input-changelog-msg").fill("M0 save fixture");
    await page.route("**/api/prompts/prompt-1/versions", (route: any) => route.fulfill({
      status: 500, contentType: "application/json", body: JSON.stringify({ error: "Intentional save failure" }),
    }));
    await page.locator("#btn-release-commit").click();
    await page.getByRole("alert").filter({ hasText: "Intentional save failure" }).waitFor();
    assert.equal(await textarea.inputValue(), draft);
    assert.equal(await page.evaluate((k: string) => JSON.parse(localStorage.getItem(k)!).systemInstruction, key), draft);
    await page.reload();
    await openLegacy();
    await page.locator("#editor-workspace-canvas").waitFor();
    assert.equal(await textarea.inputValue(), draft);
    await page.unroute("**/api/prompts/prompt-1/versions");
    await page.locator("#input-changelog-msg").fill("Successful fixture save");
    await page.locator("#btn-release-commit").click();
    await page.waitForFunction(() => document.body.textContent?.includes("TARGET: 1.2.0"));
    assert.equal(await page.evaluate((k: string) => localStorage.getItem(k), key), null);
    // Pending autosave must not recreate the old draft after a successful save.
    await page.waitForTimeout(1400);
    assert.equal(await page.evaluate((k: string) => localStorage.getItem(k), key), null);
    const db = JSON.parse(fs.readFileSync(file, "utf8"));
    const saved = db.prompts[0].versions.find((v: any) => v.id === db.prompts[0].activeVersionId);
    assert.equal(saved.systemInstruction, draft);
    await page.reload();
    await openLegacy();
    await page.locator("#editor-workspace-canvas").waitFor();
    assert.equal(await textarea.inputValue(), draft);
    // The existing navigation controls stay mounted and functional.
    for (const [tab, panel] of [["versions", "version-manager"], ["diff", "semantic-diff-view"], ["benchmark", "benchmark-view"], ["playground", "playground-container"]]) {
      await page.locator(`#tab-btn-${tab}`).click();
      if (["benchmark", "playground"].includes(tab)) await page.locator(`#${panel}`).waitFor();
    }
    await page.locator("#tab-btn-editor").click();
    await page.locator("#editor-workspace-canvas").waitFor();
    await page.locator("#select-target-active-version").selectOption("ver-1-1");
    await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>("#editor-workspace-canvas textarea")?.value.includes("elite customer experience"));
    await page.locator("#select-target-active-version").selectOption(saved.id);
    await page.waitForFunction((value: string) => document.querySelector<HTMLTextAreaElement>("#editor-workspace-canvas textarea")?.value === value, draft);
    assert.equal(errors.length, 0, errors.join("\n"));
    await page.screenshot({ path: path.join(directory, "m0-ui.png"), fullPage: true });
  } finally {
    await browser?.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("development server does not serve backend data as static files", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pm-dev-"));
  const dataDir = path.resolve("data");
  const existed = fs.existsSync(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const fixture = path.join(dataDir, `m0-fixture-${randomUUID()}.json`);
  fs.writeFileSync(fixture, JSON.stringify({ marker: "backend-only-fixture" }));
  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    cwd: process.cwd(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: "development", DISABLE_HMR: "true", PROMPT_MANAGER_NO_LISTEN: "0",
      PROMPT_MANAGER_DB_PATH: path.join(directory, "db.json"), GEMINI_API_KEY: "" },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Development server startup timed out")), 15000);
      child.stdout.on("data", data => { if (data.toString().includes("Booted successfully")) { clearTimeout(timeout); resolve(); } });
      child.on("exit", () => { clearTimeout(timeout); reject(new Error("Development server exited before readiness")); });
    });
    const response = await fetch(`http://127.0.0.1:3000/data/${path.basename(fixture)}`);
    assert.equal(response.status, 403);
    assert.equal((await response.text()).includes("backend-only-fixture"), false);
  } finally {
    child.kill();
    if (child.exitCode === null) await once(child, "exit");
    fs.unlinkSync(fixture);
    if (!existed && fs.readdirSync(dataDir).length === 0) fs.rmdirSync(dataDir);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
