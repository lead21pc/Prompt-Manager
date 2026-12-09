import { app, BrowserWindow, dialog, ipcMain, utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

app.setName('Prompt Manager');
// Explicit test override keeps fixtures away from real user data.
let dataPathFailed = false;
try {
  if (process.env.PROMPT_MANAGER_USER_DATA) app.setPath('userData', path.resolve(process.env.PROMPT_MANAGER_USER_DATA));
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
} catch { dataPathFailed = true; }
let backend: UtilityProcess | undefined;
let window: BrowserWindow | undefined;
let quitting = false;
let stopped = false;
let failed = false;
let logFile: string | undefined;
function log(event: string) {
  try { if (logFile) fs.appendFileSync(logFile, `${new Date().toISOString()} ${event}\n`); } catch { /* fatal dialog remains available */ }
}
function fail(message: string) {
  if (failed || quitting) return;
  failed = true;
  log('fatal: ' + message);
  if (window && !window.isDestroyed()) window.hide();
  dialog.showErrorBox('Prompt Manager — không thể tiếp tục', `${message}\nDữ liệu không bị reset.\nNhật ký: ${logFile || 'không ghi được'}`);
  window?.destroy();
  app.quit();
}
if (!dataPathFailed && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    quitting = true;
    if (backend && !stopped) {
      event.preventDefault();
      backend.postMessage('shutdown');
      const child = backend;
      const deadline = setTimeout(() => { child.kill(); }, 4000);
      child.once('exit', () => { clearTimeout(deadline); stopped = true; app.quit(); });
    }
  });
  app.whenReady().then(async () => {
    if (dataPathFailed) { fail('Không tạo được thư mục dữ liệu. Kiểm tra đường dẫn và quyền ghi.'); return; }
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    logFile = path.join(userData, 'desktop.log');
    log(`version=${app.getVersion()} startup; SQLite=${path.join(userData, 'workspace', 'workspace.sqlite')}`);
    const dev = !app.isPackaged && process.argv.includes('--desktop-dev');
    const origin = `http://127.0.0.1:${43127}`;
    ipcMain.handle('choose-workspace', async event => {
      if (!window || event.sender !== window.webContents || event.senderFrame?.url !== origin + '/') throw new Error('Không cho phép yêu cầu này.');
      const result = await dialog.showOpenDialog(window, { title: 'Mở workspace', properties: ['openDirectory'] });
      return result.canceled ? null : result.filePaths[0] || null;
    });
    backend = utilityProcess.fork(path.join(__dirname, 'backend.cjs'), [], {
      serviceName: 'Prompt Manager Backend', stdio: 'pipe',
      ...(dev ? { cwd: app.getAppPath() } : {}),
      env: { ...process.env, NODE_ENV: dev ? 'development' : 'production',
        PROMPT_MANAGER_NO_LISTEN: '1', PROMPT_MANAGER_PORT: '43127',
        PROMPT_MANAGER_DB_PATH: path.join(userData, 'db.json'),
        PROMPT_MANAGER_WORKSPACE_DATA: path.join(userData, 'workspace'),
        PROMPT_MANAGER_ASSETS: path.join(app.getAppPath(), 'dist') },
    });
    // Drain output without recording content or provider credentials.
    backend.stdout?.on('data', () => {});
    backend.stderr?.on('data', () => {});
    const deadline = setTimeout(() => fail('Backend không sẵn sàng sau 30 giây.'), 30000);
    backend.on('exit', code => {
      clearTimeout(deadline); stopped = true;
      log(`backend exit=${code}`);
      if (!quitting) fail('Backend đã dừng. Hãy đóng và mở lại ứng dụng.');
    });
    backend.on('message', async message => {
      if (message?.type === 'storage-failure') log('storage failure: SQLite/schema/snapshots/workspace IO; xem thông báo trong cửa sổ');
      if (message?.type === 'failure') {
        clearTimeout(deadline);
        fail(message.code === 'EADDRINUSE' ? 'Cổng loopback 43127 đang được sử dụng. Hãy đóng tiến trình đang dùng cổng này rồi mở lại.' : 'Không khởi động được backend. Kiểm tra quyền ghi thư mục dữ liệu.');
      }
      if (message?.type !== 'ready' || window || quitting || failed) return;
      clearTimeout(deadline); log('backend ready');
      window = new BrowserWindow({ title: 'Prompt Manager', width: 1440, height: 960, minWidth: 960, minHeight: 640,
        show: false, autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, devTools: dev } });
      window.removeMenu();
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', (event, url) => { if (url !== origin + '/') event.preventDefault(); });
      window.webContents.on('render-process-gone', () => fail('Cửa sổ ứng dụng gặp lỗi. Hãy mở lại ứng dụng.'));
      window.webContents.on('will-prevent-unload', event => {
        const answer = dialog.showMessageBoxSync(window!, { type: 'question', buttons: ['Ở lại', 'Đóng'], defaultId: 0, cancelId: 0,
          message: 'Có nội dung chưa lưu. Đóng ứng dụng?', detail: 'Draft được giữ cục bộ; file trên đĩa chỉ đổi khi bạn chọn Lưu file.' });
        if (answer === 1) event.preventDefault();
      });
      try { await window.loadURL(origin); window.show(); log('window ready'); }
      catch { fail('Không tải được giao diện ứng dụng.'); }
    });
  }).catch(() => fail('Không tạo được thư mục dữ liệu hoặc không khởi động được ứng dụng.'));
  process.on('uncaughtException', () => fail('Ứng dụng gặp lỗi nội bộ. Hãy mở lại ứng dụng.'));
  process.on('unhandledRejection', () => fail('Ứng dụng gặp lỗi nội bộ. Hãy mở lại ứng dụng.'));
}
