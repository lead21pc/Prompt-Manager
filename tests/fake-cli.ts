import fs from 'node:fs';
import path from 'node:path';

/** Puts a stand-in program on PATH, as npm does: a script on Linux and macOS, a .cmd file on Windows. body sees args, input and cwd files. */
export function fakeCli(folder: string, name: string, body: string) {
  fs.mkdirSync(folder, { recursive: true });
  const code = `const fs = require('node:fs'), args = process.argv.slice(2), files = fs.readdirSync('.'); let input = '';\nprocess.stdin.setEncoding('utf8').on('data', c => input += c).on('end', () => { ${body} });\n`;
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(folder, `${name}.js`), code);
    fs.writeFileSync(path.join(folder, `${name}.cmd`), `@"${process.execPath}" "%~dp0${name}.js" %*\r\n`);
  } else fs.writeFileSync(path.join(folder, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
}
