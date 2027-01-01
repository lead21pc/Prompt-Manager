// Tells whether GitHub has a newer version, and takes it only when nothing of the person's would be overwritten.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type UpdateCheck =
  /** A git checkout: what its upstream branch has that this copy does not, and what this copy has of its own. */
  | {
      source: 'git';
      version: string;
      commit: string;
      branch: string;
      upstream: string | null;
      behind: number;
      ahead: number;
      edited: string[];
      incoming: string[];
      reached: boolean;
      checkedAt: string;
    }
  /** A copy downloaded without git: the newest published release. */
  | {
      source: 'release';
      version: string;
      latest: { version: string; url: string } | null;
      reached: boolean;
      checkedAt: string;
    }
  | { source: 'none'; version: string };
/** One spelling for a folder: Windows can name it by its short 8.3 name (PROGRA~1) where git prints the long one. */
const same = (folder: string) => {
  let real = path.resolve(folder);
  try {
    real = fs.realpathSync.native(real);
  } catch {
    /* keep the resolved path */
  }
  return real.toLowerCase();
};
export type UpdateResult =
  | { updated: true; check: UpdateCheck }
  | {
      updated: false;
      reason: 'edited' | 'ahead' | 'current' | 'not-git' | 'no-upstream' | 'git';
      detail?: string;
      check: UpdateCheck;
    };

function git(cwd: string, args: string[], timeout = 20000) {
  return new Promise<string>((resolve, reject) =>
    execFile(
      'git',
      args,
      {
        cwd,
        timeout,
        windowsHide: true,
        maxBuffer: 1 << 20,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C' },
      },
      (error, stdout, stderr) =>
        error ? reject(Object.assign(error, { stderr: String(stderr) })) : resolve(String(stdout).trim()),
    ),
  );
}
const version = (source: string) => {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version || '');
  } catch {
    return '';
  }
};
/** owner/name from the repository field of package.json. */
function repository(source: string) {
  try {
    const field = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).repository,
      url = typeof field === 'string' ? field : field?.url;
    return /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(url || '')?.[1] || null;
  } catch {
    return null;
  }
}
const newer = (a: string, b: string) => {
  const x = a.replace(/^v/, '').split('.').map(Number),
    y = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** fetch: ask the remote first. Without it, the answer is what git already knows. */
export async function checkUpdates(source: string | undefined, fetch = true): Promise<UpdateCheck> {
  const checkedAt = new Date().toISOString();
  if (!source) return { source: 'none', version: '' };
  const own = version(source);
  // The remake has no published update channel yet; legacy releases must never replace it.
  try {
    if (JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).name === 'promptmanager')
      return { source: 'none', version: own };
  } catch {
    /* Existing handling below reports missing metadata. */
  }
  let top = '';
  try {
    top = await git(source, ['rev-parse', '--show-toplevel']);
  } catch {
    /* not a checkout */
  }
  if (!top || same(top) !== same(source)) {
    const name = repository(source);
    if (!name || !fetch) return { source: 'release', version: own, latest: null, reached: false, checkedAt };
    try {
      const response = await globalThis.fetch(`https://api.github.com/repos/${name}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Prompt-Manager' },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) return { source: 'release', version: own, latest: null, reached: true, checkedAt };
      const body: any = await response.json();
      return {
        source: 'release',
        version: own,
        latest:
          response.ok && typeof body.tag_name === 'string' && newer(body.tag_name, own)
            ? { version: body.tag_name.replace(/^v/, ''), url: String(body.html_url) }
            : null,
        reached: response.ok,
        checkedAt,
      };
    } catch {
      return { source: 'release', version: own, latest: null, reached: false, checkedAt };
    }
  }
  const commit = await git(source, ['rev-parse', '--short', 'HEAD']),
    branch = await git(source, ['rev-parse', '--abbrev-ref', 'HEAD']);
  // Tracked files changed or staged since the last commit; files git does not track are not the app's code.
  const edited = (await git(source, ['-c', 'core.quotePath=false', 'diff', '--name-only', 'HEAD']))
    .split('\n')
    .filter(Boolean);
  let upstream: string | null = null;
  try {
    upstream = await git(source, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  } catch {
    /* none */
  }
  if (!upstream)
    return {
      source: 'git',
      version: own,
      commit,
      branch,
      upstream,
      behind: 0,
      ahead: 0,
      edited,
      incoming: [],
      reached: false,
      checkedAt,
    };
  let reached = false;
  if (fetch)
    try {
      await git(source, ['fetch', '--quiet', '--no-tags', upstream.split('/')[0]], 30000);
      reached = true;
    } catch {
      /* offline: what is known */
    }
  const counts = (await git(source, ['rev-list', '--left-right', '--count', `HEAD...${upstream}`]))
    .split(/\s+/)
    .map(Number);
  const incoming = counts[1]
    ? (await git(source, ['log', '--format=%s', '-n', '20', `HEAD..${upstream}`])).split('\n').filter(Boolean)
    : [];
  return {
    source: 'git',
    version: own,
    commit,
    branch,
    upstream,
    ahead: counts[0] || 0,
    behind: counts[1] || 0,
    edited,
    incoming,
    reached,
    checkedAt,
  };
}

/** Moves this copy forward to its upstream, and only forward: never with edits of its own, never over commits of its own. */
export async function applyUpdate(source: string | undefined): Promise<UpdateResult> {
  const check = await checkUpdates(source, true);
  if (check.source !== 'git') return { updated: false, reason: 'not-git', check };
  if (!check.upstream) return { updated: false, reason: 'no-upstream', check };
  if (check.edited.length) return { updated: false, reason: 'edited', check };
  if (check.ahead) return { updated: false, reason: 'ahead', check };
  if (!check.behind) return { updated: false, reason: 'current', check };
  try {
    await git(source!, ['merge', '--ff-only', '--quiet', check.upstream], 60000);
  } catch (e: any) {
    return {
      updated: false,
      reason: 'git',
      detail: String(e.stderr || e.message)
        .trim()
        .split('\n')[0]
        .slice(0, 300),
      check: await checkUpdates(source, false),
    };
  }
  return { updated: true, check: await checkUpdates(source, false) };
}
