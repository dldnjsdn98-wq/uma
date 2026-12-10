import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import { IPC, type BridgeFileFilter } from '@uma/platform/bridge';
import { getTheme, DEFAULT_THEME_ID } from '@uma/ui/tokens';
import { registerBackupFolderIpc } from './backup-folder.ts';

/**
 * main 프로세스: 창, 파일 대화상자, 알림. 게임 창 캡처(T04)·오버레이 창(T15)·자동 업데이트(T17)는 여기에 더한다.
 * 보안: contextIsolation·sandbox 켬, nodeIntegration 끔, 외부 링크는 기본 브라우저로, 앱 안 이동 차단.
 */

const isDev = !app.isPackaged && !!process.env['ELECTRON_RENDERER_URL'];

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    show: false,
    title: '인자 공방',
    autoHideMenuBar: true,
    // 페이지가 뜨기 전 창 바탕: 기본 테마의 bg 토큰(테마 파일 한 곳에서 정한다)
    backgroundColor: getTheme(DEFAULT_THEME_ID).light.bg,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev
      ? url.startsWith(process.env['ELECTRON_RENDERER_URL']!)
      : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (isDev) void win.loadURL(process.env['ELECTRON_RENDERER_URL']!);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
  return win;
}

const toDialogFilters = (filters?: BridgeFileFilter[]) =>
  filters?.map((f) => ({ name: f.name, extensions: f.extensions }));

function registerIpc(): void {
  ipcMain.handle(
    IPC.saveFile,
    async (
      event,
      req: { suggestedName: string; data: ArrayBuffer; filters?: BridgeFileFilter[] },
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      const opts = {
        defaultPath: basename(req.suggestedName),
        filters: toDialogFilters(req.filters),
      };
      const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
      if (r.canceled || !r.filePath) return { canceled: true };
      await writeFile(r.filePath, Buffer.from(req.data));
      return { canceled: false, path: r.filePath };
    },
  );

  ipcMain.handle(
    IPC.openFile,
    async (event, req: { filters?: BridgeFileFilter[]; multiple?: boolean }) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      const opts = {
        filters: toDialogFilters(req.filters),
        properties: (req.multiple ? ['openFile', 'multiSelections'] : ['openFile']) as (
          'openFile' | 'multiSelections'
        )[],
      };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      if (r.canceled) return [];
      return Promise.all(
        r.filePaths.map(async (p) => {
          const buf = await readFile(p);
          const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
          return { name: basename(p), type: '', data, lastModified: Date.now() };
        }),
      );
    },
  );

  // 자동 백업 폴더(T02). 폴더 위치는 T17 폴더 설정이 병합되면 그 backup 경로로 연결한다(지금은 미설정).
  registerBackupFolderIpc(ipcMain, () => null);

  ipcMain.handle(IPC.notify, (_e, req: { title: string; body?: string }) => {
    if (!Notification.isSupported()) return false;
    new Notification({ title: req.title, body: req.body ?? '' }).show();
    return true;
  });

  ipcMain.on(IPC.setTitle, (event, title: string) => {
    BrowserWindow.fromWebContents(event.sender)?.setTitle(String(title));
  });
  ipcMain.handle(IPC.setAlwaysOnTop, (event, on: boolean) => {
    BrowserWindow.fromWebContents(event.sender)?.setAlwaysOnTop(!!on);
  });
  ipcMain.handle(IPC.minimize, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(() => {
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
