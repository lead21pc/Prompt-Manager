import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProviderResult, Usage } from './execution';

/** Stored as the model name when the tool should use the model it is set up with. */
export const TOOL_DEFAULT = 'default';
/** failure: the tool's own words about what went wrong. They are only sorted into a cause and never shown, since they can hold account details. */
/** denied: the tool asked to run a command, which a run without prompts refuses, and then ended without an answer. */
type Read = {
  text?: unknown;
  failed?: boolean;
  failure?: string;
  denied?: boolean;
  tokensUsed?: number;
  usage?: Usage;
  actualModel?: string;
};
/** system: how the app's instructions reach the tool; by default they open the prompt. env: switches that keep the person's own setup out. */
/** levels: the only reasoning levels a tool takes, when it takes fewer than all. slug: a tool that names the model and its level in one word. input: how the prompt is written to stdin. */
/** isolate: prepares the tool's own home for the app's calls and gives its environment, or nothing when the person's setup cannot be kept out that way. */
type Tool = {
  command: string;
  args: string[];
  modelFlag: string;
  effort: (level: string) => string[];
  last?: string[];
  system?: string[];
  env?: Record<string, string>;
  isolate?: () => Record<string, string> | undefined;
  levels?: string[];
  slug?: (model: string, level?: string) => string;
  input?: (prompt: string) => string;
  read: (stdout: string) => Read;
};
/** Written into the tool's empty folder, so that no text from the app goes on a command line. */
const SYSTEM_FILE = 'system.md';
const sum = (usage: Usage) => (usage.input || 0) + (usage.output || 0);
const json = (stdout: string) => JSON.parse(stdout.slice(stdout.indexOf('{')));
const lines = (stdout: string) =>
  stdout.split('\n').flatMap(line => {
    try {
      const value = JSON.parse(line);
      return value && typeof value === 'object' ? [value] : [];
    } catch {
      return [];
    }
  });
const words = (value: unknown) =>
  typeof value === 'string' ? value : value && typeof value === 'object' ? JSON.stringify(value) : '';
/** Only these programs can be started. Each uses the person's own sign-in, and none may change files: Claude gets no tools, Codex a read-only sandbox, Gemini refuses actions that need approval.
 * The person's own instructions for a tool (CLAUDE.md, Codex's config) stay out: they would change the answer and cost tokens on every call. */
const TOOLS: Record<string, Tool> = {
  // The app's instructions replace the tool's own, which are long and written for coding. Only the settings of the empty folder load,
  // so the person's own hooks and permissions stay out; the sign-in is not a setting and still works.
  'claude-cli': {
    command: 'claude',
    args: [
      '-p',
      '--output-format',
      'json',
      '--tools',
      '',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--disable-slash-commands',
      '--setting-sources',
      'project',
    ],
    modelFlag: '--model',
    effort: level => ['--effort', level],
    system: ['--system-prompt-file', SYSTEM_FILE],
    env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
    read: stdout => {
      const d = json(stdout),
        u = d.usage,
        usage = u && {
          input: ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].reduce(
            (n, key) => n + (u[key] || 0),
            0,
          ),
          output: u.output_tokens || 0,
        };
      return {
        text: d.result,
        failed: d.is_error,
        failure: d.is_error ? `${words(d.result)} ${words(d.subtype)} ${words(d.api_error_status)}` : '',
        actualModel: Object.keys(d.modelUsage || {})[0],
        usage,
        tokensUsed: usage && sum(usage),
      };
    },
  },
  // Events, one JSON object a line: the answer is the last agent message, the usage is on each finished turn.
  'codex-cli': {
    command: 'codex',
    args: [
      'exec',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '--ephemeral',
      '--color',
      'never',
      '--json',
      '--ignore-user-config',
    ],
    modelFlag: '--model',
    last: ['-'],
    system: ['-c', `model_instructions_file=${SYSTEM_FILE}`],
    isolate: () => codexHome(),
    // A value that is not TOML is read as plain text, so the level needs no quotes on the command line.
    effort: level => ['-c', `model_reasoning_effort=${level}`],
    read: stdout => {
      let text: unknown,
        failed = false,
        failure = '',
        usage: Usage | undefined;
      for (const event of lines(stdout)) {
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') text = event.item.text;
        if (event.type === 'turn.failed' || event.type === 'error') {
          failed = true;
          failure += ` ${words(event.message)} ${words(event.error)}`;
        }
        if (event?.type === 'turn.completed' && event.usage) {
          const u = event.usage,
            before = usage || {};
          usage = {
            input: (before.input || 0) + (u.input_tokens || 0),
            output: (before.output || 0) + (u.output_tokens || 0),
            reasoning: (before.reasoning || 0) + (u.reasoning_output_tokens || 0),
          };
        }
      }
      return { text, failed, failure, usage, tokensUsed: usage && sum(usage) };
    },
  },
  // Antigravity, which serves Gemini to personal Google accounts. In a sandbox, where print mode refuses anything that needs approval, and with the prompt as one JSON message on stdin, since -p would take it on the command line.
  'agy-cli': {
    command: 'agy',
    args: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--sandbox', '--disable-slash-commands'],
    modelFlag: '--model',
    last: ['-p', ''],
    effort: () => [],
    levels: ['low', 'medium', 'high', 'xhigh'],
    slug: (model, level) => (/-(low|medium|high|xhigh)$/.test(model) ? model : `${model}-${level || 'low'}`),
    input: prompt => `${JSON.stringify({ event: 'user', message: { role: 'user', content: prompt } })}\n`,
    // Events such as {"event":"step_update",...}; the last, {"event":"result","result":{status, response, error, usage}}, holds the answer.
    read: stdout => {
      const events = lines(stdout),
        found = events.filter(e => e.event === 'result' && e.result && typeof e.result === 'object').at(-1)?.result;
      if (!found) return { failed: true };
      // A step such as run_command that needed an approval nobody can give; Antigravity then ends the turn with an empty answer.
      const denied = events.some(
        e =>
          e.event === 'step_update' &&
          e.step_update?.state === 'ERROR' &&
          /permission/i.test(words(e.step_update?.tool_info?.error)),
      );
      const u = found.usage,
        usage: Usage | undefined =
          u && typeof u === 'object'
            ? {
                input: u.input_tokens || 0,
                output: (u.output_tokens || 0) + (u.thinking_tokens || 0),
                reasoning: u.thinking_tokens || 0,
              }
            : undefined;
      const failed = found.status !== 'SUCCESS' || !!found.error;
      return {
        text: found.response,
        failed,
        denied,
        failure: failed ? `${words(found.error)} ${words(found.status)} ${words(found.finished_reason)}` : '',
        usage,
        tokensUsed: usage && sum(usage),
      };
    },
  },
  // Gemini CLI serves Google Workspace accounts and API keys, no longer personal accounts.
  'gemini-cli': {
    command: 'gemini',
    args: ['--output-format', 'json'],
    modelFlag: '--model',
    effort: () => [],
    read: stdout => {
      const d = json(stdout);
      return { text: d.response, failed: !!d.error, failure: words(d.error) };
    },
  },
};
export const isCli = (provider: string) => Object.hasOwn(TOOLS, provider);

/** The commands the app's Codex calls may run: PowerShell's own for reading a file, listing a folder and searching text. */
const READ_COMMANDS = ['Get-Content', 'Get-ChildItem', 'Select-String'];
/** Only read by the Codex home below; the home's own config.toml must then load. */
const IGNORE_USER_CONFIG = '--ignore-user-config';
/** The person's own Codex home, which holds their sign-in, their global AGENTS.md and their skills. */
const personalCodexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
/**
 * The Codex home of the app's calls, next to the app's data. --ignore-user-config only drops config.toml: Codex still reads the
 * global AGENTS.md and the skills of the person's home, and the skills in ~/.agents/skills, which change answers and cost tokens.
 * This home holds only the person's sign-in, as a hard link so that it stays the same file, and a config.toml that turns off
 * apps and plugins, the bundled skills and each skill in ~/.agents/skills, which Codex finds through Windows itself rather than through HOME.
 * Its rules allow only three reading commands, in place of the person's own rules.
 * Gives nothing, so that the call keeps --ignore-user-config, when the sign-in is not a file of that home or cannot be linked.
 */
export function codexHome(
  personal = personalCodexHome(),
  skills = path.join(os.homedir(), '.agents', 'skills'),
  home = path.join(
    path.dirname(process.env.PROMPT_MANAGER_DB_PATH || path.join(process.cwd(), 'data', 'db.json')),
    'codex-home',
  ),
): Record<string, string> | undefined {
  try {
    const auth = path.join(personal, 'auth.json'),
      link = path.join(home, 'auth.json');
    if (!fs.statSync(auth).isFile()) return;
    fs.mkdirSync(home, { recursive: true });
    // Codex can replace the file when it signs in again; the link then points at the old one and is made again.
    const id = (file: string) => {
      try {
        const s = fs.statSync(file, { bigint: true });
        return `${s.dev}:${s.ino}`;
      } catch {
        return '';
      }
    };
    if (id(link) !== id(auth)) {
      fs.rmSync(link, { force: true });
      fs.linkSync(auth, link);
    }
    let listed: string[] = [];
    try {
      listed = fs
        .readdirSync(skills, { withFileTypes: true })
        .filter(e => e.isDirectory() && !e.name.startsWith('.'))
        .map(e => path.join(skills, e.name, 'SKILL.md'))
        .filter(f => fs.existsSync(f))
        .sort();
    } catch {
      /* No skills there. */
    }
    // TOML basic strings take JSON's escapes, which covers the backslashes of a Windows path.
    // Apps and plugins are the connectors of the person's ChatGPT account: they reach files outside the sandbox and add their tools to every call.
    const config = [
      '# Written by Capability-PromptManager for its own Codex calls. Your own Codex setup is not used here.',
      '[features]',
      'apps = false',
      'plugins = false',
      '',
      '[skills.bundled]',
      'enabled = false',
      ...listed.flatMap(file => ['', '[[skills.config]]', `path = ${JSON.stringify(file)}`, 'enabled = false']),
      '',
    ].join('\n');
    const write = (file: string, text: string) => {
      if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== text) fs.writeFileSync(file, text);
    };
    write(path.join(home, 'config.toml'), config);
    // On Windows Codex runs without its sandbox and refuses every command a rule does not allow, so it could not read the folder of a behaviour run.
    // Only these three reading commands are allowed; they run outside the sandbox and can read any file the person can.
    fs.mkdirSync(path.join(home, 'rules'), { recursive: true });
    write(
      path.join(home, 'rules', 'default.rules'),
      [
        '# Written by Capability-PromptManager: the only commands its Codex calls may run, all of them reading.',
        ...READ_COMMANDS.map(command => `prefix_rule(pattern=[${JSON.stringify(command)}], decision="allow")`),
        '',
      ].join('\n'),
    );
    return { CODEX_HOME: home };
  } catch {
    return;
  }
}

/** Looks along PATH without starting anything. */
export function findCli(provider: string): string | undefined {
  const names =
    process.platform === 'win32'
      ? ['.exe', '.cmd', '.bat'].map(ext => TOOLS[provider].command + ext)
      : [TOOLS[provider].command];
  for (const folder of (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean))
    for (const name of names) {
      const file = path.join(folder, name);
      try {
        if (fs.statSync(file).isFile()) {
          fs.accessSync(file, fs.constants.X_OK);
          return file;
        }
      } catch {
        /* Not here. */
      }
    }
}

/** Sorts a tool's own error words into a cause a person can act on. The words themselves are never shown. */
export function cause(failure: string): 'sign-in' | 'quota' | 'model' | 'retired' | undefined {
  if (
    /rate.?limit|usage limit|quota|too many requests|\b429\b|limit (reached|exceeded)|resource.?exhausted/i.test(
      failure,
    )
  )
    return 'quota';
  if (
    /\bmodel\b/i.test(failure) &&
    /not (found|available|supported)|does not exist|unknown|invalid|no access|not allowed/i.test(failure)
  )
    return 'model';
  // Gemini CLI tells personal Google accounts to move to Antigravity.
  if (/no longer supported|migrate to the antigravity/i.test(failure)) return 'retired';
  if (/log ?in|sign ?in|unauthori[sz]ed|authenticat|credential|\b401\b|expired/i.test(failure)) return 'sign-in';
}
/** Reasoning levels the tools take. Nothing else reaches their command line. */
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
/** The arguments of a call. The prompt is not among them: it goes through stdin. own: the app's instructions go in a file of the tool's folder. */
export function cliArgs(provider: string, model: string, effort?: string, system = '') {
  const tool = TOOLS[provider],
    named = model === TOOL_DEFAULT ? [] : [tool.modelFlag, tool.slug ? tool.slug(model, effort) : model];
  const own = !!(system && tool.system);
  return {
    own,
    args: [
      ...tool.args,
      ...named,
      ...(effort ? tool.effort(effort) : []),
      ...(own ? tool.system! : []),
      ...(tool.last || []),
    ],
  };
}
/** The call as a person would type it, for the Technical view. */
export function cliCommand(provider: string, model: string, effort?: string, system = '') {
  const tool = TOOLS[provider],
    { own, args } = cliArgs(provider, model, effort, system),
    quote = (a: string) => (/^[\w.:/=-]+$/.test(a) ? a : JSON.stringify(a));
  // Shown as the call will run, without preparing anything: Codex gets its own home when the person's sign-in is a file.
  const isolated = !!tool.isolate && fs.existsSync(path.join(personalCodexHome(), 'auth.json'));
  return {
    line: [tool.command, ...(isolated ? args.filter(a => a !== IGNORE_USER_CONFIG) : args)].map(quote).join(' '),
    systemFile: own ? SYSTEM_FILE : undefined,
    env: [...Object.keys(tool.env || {}), ...(isolated ? ['CODEX_HOME'] : [])],
    stdin: tool.input ? 'stream-json' : 'text',
  };
}
export async function callCli(
  provider: string,
  model: string,
  prompt: string,
  timeout = 300000,
  effort?: string,
  system = '',
): Promise<ProviderResult> {
  const checked = check(provider, model, effort);
  if (typeof checked === 'string') return fail(checked);
  const { own, args } = cliArgs(provider, model, effort, system);
  // An empty folder, so the tool does not pick up any project's instructions or files.
  const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-cli-')));
  try {
    if (own) fs.writeFileSync(path.join(cwd, SYSTEM_FILE), system);
    return await run(provider, checked, args, own || !system ? prompt : `${system}\n\n${prompt}`, cwd, timeout, model);
  } finally {
    removeFolder(cwd);
  }
}
/**
 * Deletes a tool's temporary folder. On Windows a tool or its child processes can hold a file there for a moment after exiting,
 * so it retries for about two seconds and then leaves the empty folder to the system's temporary files: the answer is already in.
 */
export function removeFolder(folder: string) {
  try {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    /* Left in the temporary folder. */
  }
}

/** The tools that read an AGENTS.md from their folder, and so can be tested on how they follow one. */
export const BEHAVIOR_TOOLS = ['claude-cli', 'codex-cli', 'agy-cli'];
/** Where the version under test is written in the copied folder. */
export const AGENTS_FILE = 'AGENTS.md';
/**
 * The arguments of a behaviour run: the tool's own instructions, read tools only, and the AGENTS.md of the folder.
 * Codex and Antigravity read AGENTS.md by themselves. Claude Code reads CLAUDE.md instead, so the file is added to its instructions,
 * while CLAUDE.md files, the person's included, stay off; that way both versions meet the same setup.
 */
export function behaviorArgs(provider: string, model: string, effort?: string) {
  const { args } = cliArgs(provider, model, effort);
  if (provider !== 'claude-cli') return args;
  const tools = args.indexOf('--tools');
  return [
    ...args.slice(0, tools),
    '--tools',
    'Read,Glob,Grep',
    ...args.slice(tools + 2),
    '--append-system-prompt-file',
    AGENTS_FILE,
  ];
}
/** Runs a tool in a folder prepared by the caller, which holds the AGENTS.md to follow. The task goes through stdin as it is. */
export async function callAgent(
  provider: string,
  model: string,
  task: string,
  cwd: string,
  { timeout = 600000, effort, signal }: { timeout?: number; effort?: string; signal?: AbortSignal } = {},
) {
  if (!BEHAVIOR_TOOLS.includes(provider)) return fail(`Command-line tool for ${provider} cannot run behaviour tests.`);
  const checked = check(provider, model, effort);
  if (typeof checked === 'string') return fail(checked);
  return run(provider, checked, behaviorArgs(provider, model, effort), task, cwd, timeout, model, signal);
}

const fail = (error: string): ProviderResult => ({ text: '', success: false, error });
/** The tool's file on PATH, or why it cannot run with this model and level. */
function check(provider: string, model: string, effort?: string): string | { file: string } {
  const tool = TOOLS[provider],
    file = findCli(provider);
  if (!file) return `Command-line tool ${tool.command} was not found on this computer.`;
  // The model is the only argument a person can type, and Windows runs .cmd files through a shell.
  if (model !== TOOL_DEFAULT && !/^[A-Za-z0-9][\w.:/-]*$/.test(model))
    return `Model name for ${tool.command} contains characters that are not allowed.`;
  if (effort && (!EFFORTS.includes(effort) || (tool.levels && !tool.levels.includes(effort))))
    return `Reasoning level ${effort} is not allowed.`;
  return { file };
}
async function run(
  provider: string,
  { file }: { file: string },
  args: string[],
  text: string,
  cwd: string,
  timeout: number,
  model: string,
  signal?: AbortSignal,
): Promise<ProviderResult> {
  const tool = TOOLS[provider];
  try {
    if (signal?.aborted) return fail(`Command-line tool ${tool.command} was stopped.`);
    const isolated = tool.isolate?.();
    if (isolated) args = args.filter(a => a !== IGNORE_USER_CONFIG);
    const shell = /\.(cmd|bat)$/i.test(file),
      options = {
        cwd,
        windowsHide: true,
        env: { ...process.env, ...tool.env, ...isolated },
        stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'],
      };
    const child = shell
      ? spawn(`"${file}" ${args.map(a => a || '""').join(' ')}`, { ...options, shell: true })
      : spawn(file, args, options);
    const stop = () => {
      if (process.platform === 'win32' && child.pid)
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on(
          'error',
          () => child.kill(),
        );
      else child.kill('SIGKILL');
    };
    // stderr is only sorted into a cause, like the tool's other error words: Gemini CLI writes its errors nowhere else.
    let stdout = '',
      stderr = '',
      stopped = '' as '' | 'time' | 'asked';
    const timer = setTimeout(() => {
        stopped = 'time';
        stop();
      }, timeout),
      abort = () => {
        stopped = 'asked';
        stop();
      };
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 4_000_000 && !stopped) {
        stopped = 'time';
        stop();
      }
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      if (stderr.length < 65536) stderr += chunk;
    });
    child.stdin.on('error', () => {
      /* The tool closed early; its exit code says why. */
    });
    child.stdin.end(tool.input ? tool.input(text) : text);
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on('error', reject).on('close', resolve);
    }).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    });
    if (stopped === 'asked') return fail(`Command-line tool ${tool.command} was stopped.`);
    if (stopped)
      return fail(`Command-line tool ${tool.command} was stopped because it took too long or wrote too much.`);
    let result: Read = { failed: true };
    try {
      result = tool.read(stdout);
    } catch {
      /* Not the tool's usual output. */
    }
    if (code === 0 && !result.failed && typeof result.text === 'string' && result.text)
      return {
        text: result.text,
        success: true,
        tokensUsed: result.tokensUsed,
        usage: result.usage,
        actualModel: result.actualModel,
      };
    if (result.denied)
      return fail(
        `Command-line tool ${tool.command} stopped without an answer: it tried to run a command, which a run without approvals does not allow.`,
      );
    const why = cause(`${result.failure || ''} ${result.failed ? stderr : ''}`);
    if (why === 'quota')
      return fail(
        `Command-line tool ${tool.command} reached the usage limit of your account. Try again later, or ask another agent.`,
      );
    if (why === 'model')
      return fail(
        `Command-line tool ${tool.command} does not offer model ${model} on your account. Choose another model.`,
      );
    if (why === 'retired')
      return fail(`Command-line tool ${tool.command} no longer serves your account. Ask another agent.`);
    if (why === 'sign-in')
      return fail(`Command-line tool ${tool.command} is not signed in. Run it once in a terminal and sign in.`);
  } catch {
    /* Reported below; the tool's own output can contain account details. */
  }
  return fail(
    `Command-line tool ${tool.command} gave no usable answer. Run it once in a terminal to check that it is up to date and signed in.`,
  );
}
