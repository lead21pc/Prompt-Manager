import { app, BrowserWindow, dialog, ipcMain, session, utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

app.setName('PromptManager');
// Explicit test override keeps fixtures away from real user data.
let dataPathFailed = false;
try {
  app.setPath(
    'userData',
    process.env.PROMPT_MANAGER_USER_DATA
      ? path.resolve(process.env.PROMPT_MANAGER_USER_DATA)
      : path.join(app.getPath('appData'), 'PromptManager'),
  );
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
} catch {
  dataPathFailed = true;
}
let backend: UtilityProcess | undefined;
let window: BrowserWindow | undefined;
let quitting = false;
let stopped = false;
let failed = false;
let logFile: string | undefined;
// The window owns the language choice and mirrors it here, so native dialogs match it even before the window opens.
const languageFile = () => path.join(app.getPath('userData'), 'language');
let english = false;
try {
  english = fs.readFileSync(languageFile(), 'utf8').trim() === 'en';
} catch {
  /* Vietnamese until a choice is made. */
}
const L = (vi: string, en: string) => (english ? en : vi);
function log(event: string) {
  try {
    if (logFile) fs.appendFileSync(logFile, `${new Date().toISOString()} ${event}\n`);
  } catch {
    /* fatal dialog remains available */
  }
}
function fail(message: string) {
  if (failed || quitting) return;
  failed = true;
  log('fatal: ' + message);
  if (window && !window.isDestroyed()) window.hide();
  dialog.showErrorBox(
    L('Capability-PromptManager — không thể tiếp tục', 'Capability-PromptManager — cannot continue'),
    `${message}\n${L('Dữ liệu không bị reset.', 'Your data was not reset.')}\n${L('Nhật ký', 'Log')}: ${logFile || L('không ghi được', 'could not be written')}`,
  );
  window?.destroy();
  app.quit();
}
if (!dataPathFailed && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    quitting = true;
    if (backend && !stopped) {
      event.preventDefault();
      backend.postMessage('shutdown');
      const child = backend;
      const deadline = setTimeout(() => {
        child.kill();
      }, 4000);
      child.once('exit', () => {
        clearTimeout(deadline);
        stopped = true;
        app.quit();
      });
    }
  });
  app
    .whenReady()
    .then(async () => {
      if (dataPathFailed) {
        fail(
          L(
            'Không tạo được thư mục dữ liệu. Kiểm tra đường dẫn và quyền ghi.',
            'Could not create the data folder. Check its path and write permission.',
          ),
        );
        return;
      }
      const userData = app.getPath('userData');
      fs.mkdirSync(userData, { recursive: true });
      logFile = path.join(userData, 'desktop.log');
      log(`version=${app.getVersion()} startup; SQLite=${path.join(userData, 'workspace', 'workspace.sqlite')}`);
      const dev = !app.isPackaged && process.argv.includes('--desktop-dev');
      const origin = `http://127.0.0.1:${43128}`;
      // The window loads nothing but this app's own server. A plugin frame that tries to reach elsewhere, by any means, is stopped here.
      session.defaultSession.webRequest.onBeforeRequest((details, callback) =>
        callback({ cancel: !/^(devtools|data|blob):/.test(details.url) && !details.url.startsWith(origin + '/') }),
      );
      ipcMain.handle('choose-workspace', async event => {
        if (!window || event.sender !== window.webContents || event.senderFrame?.url !== origin + '/')
          throw new Error('Không cho phép yêu cầu này.');
        const result = await dialog.showOpenDialog(window, {
          title: L('Mở workspace', 'Open folder'),
          properties: ['openDirectory'],
        });
        return result.canceled ? null : result.filePaths[0] || null;
      });
      ipcMain.handle('set-language', (event, lang: unknown) => {
        if (
          !window ||
          event.sender !== window.webContents ||
          event.senderFrame?.url !== origin + '/' ||
          (lang !== 'vi' && lang !== 'en')
        )
          return;
        if (english === (lang === 'en')) return;
        english = lang === 'en';
        try {
          fs.writeFileSync(languageFile(), lang);
        } catch {
          log('language choice not saved');
        }
      });
      backend = utilityProcess.fork(path.join(__dirname, 'backend.cjs'), [], {
        serviceName: 'PromptManager Backend',
        stdio: 'pipe',
        ...(dev ? { cwd: app.getAppPath() } : {}),
        env: {
          ...process.env,
          NODE_ENV: dev ? 'development' : 'production',
          PROMPT_MANAGER_NO_LISTEN: '1',
          PROMPT_MANAGER_PORT: '43128',
          PROMPT_MANAGER_DB_PATH: path.join(userData, 'db.json'),
          PROMPT_MANAGER_WORKSPACE_DATA: path.join(userData, 'workspace'),
          PROMPT_MANAGER_ASSETS: path.join(app.getAppPath(), 'dist'),
        },
      });
      // Drain output without recording content or provider credentials.
      backend.stdout?.on('data', () => {});
      backend.stderr?.on('data', () => {});
      const deadline = setTimeout(
        () => fail(L('Backend không sẵn sàng sau 30 giây.', 'The local service was not ready after 30 seconds.')),
        30000,
      );
      backend.on('exit', code => {
        clearTimeout(deadline);
        stopped = true;
        log(`backend exit=${code}`);
        if (!quitting)
          fail(
            L(
              'Backend đã dừng. Hãy đóng và mở lại ứng dụng.',
              'The local service stopped. Close the app and open it again.',
            ),
          );
      });
      backend.on('message', async message => {
        if (message?.type === 'storage-failure')
          log('storage failure: SQLite/schema/snapshots/workspace IO; xem thông báo trong cửa sổ');
        if (message?.type === 'failure') {
          clearTimeout(deadline);
          fail(
            message.code === 'EADDRINUSE'
              ? L(
                  'Cổng loopback 43128 đang được sử dụng. Hãy đóng tiến trình đang dùng cổng này rồi mở lại.',
                  'Loopback port 43128 is in use. Close the program that uses it, then open the app again.',
                )
              : L(
                  'Không khởi động được backend. Kiểm tra quyền ghi thư mục dữ liệu.',
                  'The local service could not start. Check write permission for the data folder.',
                ),
          );
        }
        if (message?.type !== 'ready' || window || quitting || failed) return;
        clearTimeout(deadline);
        log('backend ready');
        window = new BrowserWindow({
          title: 'Capability-PromptManager',
          width: 1440,
          height: 960,
          minWidth: 960,
          minHeight: 640,
          show: false,
          autoHideMenuBar: true,
          webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            devTools: dev,
          },
        });
        window.removeMenu();
        // WebRTC could otherwise reach a host without a request this app sees.
        window.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        window.webContents.on('will-navigate', (event, url) => {
          if (url !== origin + '/') event.preventDefault();
        });
        window.webContents.on('render-process-gone', () =>
          fail(L('Cửa sổ ứng dụng gặp lỗi. Hãy mở lại ứng dụng.', 'The app window failed. Open the app again.')),
        );
        window.webContents.on('will-prevent-unload', event => {
          const answer = dialog.showMessageBoxSync(window!, {
            type: 'question',
            buttons: [L('Ở lại', 'Stay'), L('Đóng', 'Close')],
            defaultId: 0,
            cancelId: 0,
            message: L('Có nội dung chưa lưu. Đóng ứng dụng?', 'There is unsaved text. Close the app?'),
            detail: L(
              'Draft tài liệu được giữ cục bộ; file trên đĩa chỉ đổi khi bạn chọn Lưu file. Hãy lưu cấu hình, tình huống và canvas cần giữ trước khi đóng.',
              'Document drafts are kept in the app; files on disk change only when you choose Save file. Save any configurations, scenarios and canvas changes you want to keep before closing.',
            ),
          });
          if (answer === 1) event.preventDefault();
        });
        try {
          await window.loadURL(origin);
          window.show();
          log('window ready');
        } catch {
          fail(L('Không tải được giao diện ứng dụng.', 'The app window could not be loaded.'));
        }
      });
    })
    .catch(() =>
      fail(
        L(
          'Không tạo được thư mục dữ liệu hoặc không khởi động được ứng dụng.',
          'Could not create the data folder or start the app.',
        ),
      ),
    );
  process.on('uncaughtException', () =>
    fail(L('Ứng dụng gặp lỗi nội bộ. Hãy mở lại ứng dụng.', 'The app hit an internal error. Open it again.')),
  );
  process.on('unhandledRejection', () =>
    fail(L('Ứng dụng gặp lỗi nội bộ. Hãy mở lại ứng dụng.', 'The app hit an internal error. Open it again.')),
  );
}
