// What "Capability-PromptManager.bat" runs: make sure the libraries and the build match this checkout, then open the window.
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(repo);
const say = (vi, en) => console.log(`\n${vi}\n${en}`);
function stop(vi, en) {
  say(vi, en);
  process.exit(1);
}

const [major, minor] = process.versions.node.split('.').map(Number),
  wanted = JSON.parse(fs.readFileSync('package.json', 'utf8')).engines.node.match(/\d+/g).map(Number);
if (major < wanted[0] || (major === wanted[0] && minor < wanted[1]))
  stop(
    `Cần Node.js ${wanted.join('.')} trở lên; máy này đang có ${process.versions.node}. Tải bản mới ở https://nodejs.org`,
    `Node.js ${wanted.join('.')} or later is needed; this computer has ${process.versions.node}. Get it from https://nodejs.org`,
  );

/** Every file the build reads, by name and content. Dates are ignored: a git checkout changes them without changing the code. */
function fingerprint(...names) {
  const hash = createHash('sha256');
  const add = name => {
    if (fs.statSync(name).isDirectory()) for (const child of fs.readdirSync(name).sort()) add(path.join(name, child));
    else
      hash
        .update(name + '\0')
        .update(fs.readFileSync(name))
        .update('\0');
  };
  names.forEach(add);
  return hash.digest('hex');
}
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
// Fixed command text only: nothing from the user or from a file goes into the shell.
const npm = command => spawnSync(`npm ${command}`, { shell: true, stdio: 'inherit' }).status === 0;
const running = () =>
  new Promise(resolve => {
    const socket = net.connect(43128, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

const installed = path.join('node_modules', '.prompt-manager'),
  built = path.join('desktop-dist', '.source');
const libraries = fingerprint('package-lock.json'),
  source = fingerprint(
    'src',
    'backend',
    'desktop',
    'server.ts',
    'index.html',
    'vite.config.ts',
    'tsconfig.json',
    'package.json',
    'package-lock.json',
  );
const install = read(installed) !== libraries,
  build = install || read(built) !== source || !fs.existsSync(path.join('dist', 'index.html'));
if (build && (await running()))
  stop(
    'Code đã đổi nhưng app đang mở. Hãy đóng Capability-PromptManager rồi chạy lại file này.',
    'The code has changed but the app is open. Close Capability-PromptManager, then run this file again.',
  );
if (install) {
  say(
    'Đang tải thư viện. Lần đầu cần mạng và có thể mất vài phút.',
    'Downloading libraries. The first run needs a connection and can take a few minutes.',
  );
  fs.rmSync(installed, { force: true });
  if (!npm('ci --include=dev --no-audit --no-fund'))
    stop(
      'Không tải được thư viện. Kiểm tra mạng rồi chạy lại.',
      'The libraries could not be downloaded. Check the connection and run this again.',
    );
  fs.writeFileSync(installed, libraries);
}
if (build) {
  say('Code đã đổi, đang build lại.', 'The code has changed; building it again.');
  fs.rmSync(built, { force: true });
  if (!npm('run build') || !npm('run desktop:compile'))
    stop(
      'Build lỗi. Lỗi nằm ở dòng phía trên; sửa xong chạy lại file này.',
      'The build failed. The error is above; fix it and run this file again.',
    );
  fs.writeFileSync(built, source);
}
let electron;
try {
  electron = createRequire(import.meta.url)('electron');
} catch {
  stop(
    'Không tải được cửa sổ ứng dụng (Electron). Kiểm tra mạng rồi chạy lại.',
    'The app window (Electron) could not be downloaded. Check the connection and run this again.',
  );
}
if (process.argv.includes('--check')) {
  say('Sẵn sàng.', 'Ready.');
  process.exit(0);
}
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, [repo], { detached: true, stdio: 'ignore', env });
child.once('error', error =>
  stop(`Không mở được ứng dụng: ${error.message}`, `The app could not be opened: ${error.message}`),
);
child.once('spawn', () => {
  child.unref();
  process.exit(0);
});
