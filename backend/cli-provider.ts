import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProviderResult, Usage } from './execution';

/** Stored as the model name when the tool should use the model it is set up with. */
export const TOOL_DEFAULT = 'default';
type Read = { text?: unknown; failed?: boolean; tokensUsed?: number; usage?: Usage; actualModel?: string };
type Tool = { command: string; args: string[]; modelFlag: string; effort: (level: string) => string[]; last?: string; read: (stdout: string) => Read };
const sum = (usage: Usage) => (usage.input || 0) + (usage.output || 0);
const json = (stdout: string) => JSON.parse(stdout.slice(stdout.indexOf('{')));
/** Only these programs can be started. Each uses the person's own sign-in, and none may change files: Claude gets no tools, Codex a read-only sandbox, Gemini refuses actions that need approval. */
const TOOLS: Record<string, Tool> = {
  'claude-cli': { command: 'claude', args: ['-p', '--safe-mode', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--no-session-persistence'], modelFlag: '--model', effort: level => ['--effort', level],
    read: stdout => { const d = json(stdout), u = d.usage, usage = u && { input: ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].reduce((n, key) => n + (u[key] || 0), 0), output: u.output_tokens || 0 };
      return { text: d.result, failed: d.is_error, actualModel: Object.keys(d.modelUsage || {})[0], usage, tokensUsed: usage && sum(usage) }; } },
  // Events, one JSON object a line: the answer is the last agent message, the usage is on each finished turn.
  'codex-cli': { command: 'codex', args: ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral', '--color', 'never', '--json'], modelFlag: '--model', last: '-',
    // A value that is not TOML is read as plain text, so the level needs no quotes on the command line.
    effort: level => ['-c', `model_reasoning_effort=${level}`],
    read: stdout => {
      let text: unknown, failed = false, usage: Usage | undefined;
      for (const line of stdout.split('\n')) {
        let event: any; try { event = JSON.parse(line); } catch { continue; }
        if (event?.type === 'item.completed' && event.item?.type === 'agent_message') text = event.item.text;
        if (event?.type === 'turn.failed' || event?.type === 'error') failed = true;
        if (event?.type === 'turn.completed' && event.usage) { const u = event.usage, before = usage || {};
          usage = { input: (before.input || 0) + (u.input_tokens || 0), output: (before.output || 0) + (u.output_tokens || 0), reasoning: (before.reasoning || 0) + (u.reasoning_output_tokens || 0) }; }
      }
      return { text, failed, usage, tokensUsed: usage && sum(usage) };
    } },
  'gemini-cli': { command: 'gemini', args: ['--output-format', 'json'], modelFlag: '--model', effort: () => [], read: stdout => { const d = json(stdout); return { text: d.response, failed: !!d.error }; } },
};
export const isCli = (provider: string) => Object.hasOwn(TOOLS, provider);

/** Looks along PATH without starting anything. */
export function findCli(provider: string): string | undefined {
  const names = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'].map(ext => TOOLS[provider].command + ext) : [TOOLS[provider].command];
  for (const folder of (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean)) for (const name of names) {
    const file = path.join(folder, name);
    try { if (fs.statSync(file).isFile()) { fs.accessSync(file, fs.constants.X_OK); return file; } } catch { /* Not here. */ }
  }
}

/** Reasoning levels the tools take. Nothing else reaches their command line. */
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
export async function callCli(provider: string, model: string, prompt: string, timeout = 300000, effort?: string): Promise<ProviderResult> {
  const tool = TOOLS[provider], fail = (error: string): ProviderResult => ({ text: '', success: false, error });
  const file = findCli(provider);
  if (!file) return fail(`Command-line tool ${tool.command} was not found on this computer.`);
  // The model is the only argument a person can type, and Windows runs .cmd files through a shell.
  if (model !== TOOL_DEFAULT && !/^[A-Za-z0-9][\w.:/-]*$/.test(model)) return fail(`Model name for ${tool.command} contains characters that are not allowed.`);
  if (effort && !EFFORTS.includes(effort)) return fail(`Reasoning level ${effort} is not allowed.`);
  const args = [...tool.args, ...(model === TOOL_DEFAULT ? [] : [tool.modelFlag, model]), ...(effort ? tool.effort(effort) : []), ...(tool.last ? [tool.last] : [])];
  // An empty folder, so the tool does not pick up any project's instructions or files. Claude's safe mode also leaves out the person's own global ones.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-cli-'));
  try {
    const shell = /\.(cmd|bat)$/i.test(file), options = { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] as ['pipe', 'pipe', 'ignore'] };
    const child = shell ? spawn(`"${file}" ${args.map(a => a || '""').join(' ')}`, { ...options, shell: true }) : spawn(file, args, options);
    const stop = () => { if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill()); else child.kill('SIGKILL'); };
    let stdout = '', stopped = false;
    const timer = setTimeout(() => { stopped = true; stop(); }, timeout);
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; if (stdout.length > 4_000_000 && !stopped) { stopped = true; stop(); } });
    child.stdin.on('error', () => { /* The tool closed early; its exit code says why. */ });
    child.stdin.end(prompt);
    const code = await new Promise<number | null>((resolve, reject) => { child.on('error', reject).on('close', resolve); }).finally(() => clearTimeout(timer));
    if (stopped) return fail(`Command-line tool ${tool.command} was stopped because it took too long or wrote too much.`);
    const result = code === 0 ? tool.read(stdout) : { failed: true };
    if (!result.failed && typeof result.text === 'string' && result.text) return { text: result.text, success: true, tokensUsed: result.tokensUsed, usage: result.usage, actualModel: result.actualModel };
  } catch { /* Reported below; the tool's own output can contain account details. */ }
  finally { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }); }
  return fail(`Command-line tool ${tool.command} gave no usable answer. Run it once in a terminal to check that it is up to date and signed in.`);
}
