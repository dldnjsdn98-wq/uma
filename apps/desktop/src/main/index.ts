import { mkdirSync, readFile, statSync, writeFile } from 'node:fs';
import { promisify } from 'node:util';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  crashReporter,
  desktopCapturer,
  dialog,
  ipcMain,
  net,
  Notification,
  protocol,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import electronUpdater from 'electron-updater';
import { BRIDGE_ARG, IPC, type BridgeFileFilter } from '@uma/platform/bridge';
import type { AppFolderKind, AppFolders, UpdateStatus } from '@uma/platform';
import { getTheme, DEFAULT_THEME_ID } from '@uma/ui/tokens';
import { registerBackupFolderIpc } from './backup-folder.ts';
import {
  APP_ENTRY,
  APP_ORIGIN,
  APP_SCHEME,
  isInternalTextDocument,
  isSameOrigin,
  resolveBundlePath,
} from './bundle-path.ts';
import { CONFIG_FILE, loadConfig, saveConfig, type DesktopConfig } from './config.ts';
import { checkDataTarget, DATA_MARKER, startupDataDir } from './locations.ts';
import { fileTypeOf } from './file-types.ts';
import { createLogger, describeError } from './log.ts';
import { registerScreenshotWatchIpc } from './screenshot-watch.ts';
import { createUpdateService } from './updates.ts';
import { createCaptureService } from './capture.ts';
import { createOverlayService, OVERLAY_SIZE } from './overlay.ts';

/**
 * main 프로세스: 창, 앱 자원(app://), 파일 대화상자, 알림, 폴더 위치, 자동 업데이트, 로컬 충돌 기록.
 * 게임 창 캡처(T04, 읽기 전용: 창 그림만 받는다)는 capture.ts. 오버레이 창(T15, 표시 전용)은 overlay.ts.
 * 보안: contextIsolation·sandbox 켬, nodeIntegration 끔, 외부 링크는 기본 브라우저로, 앱 밖 이동 차단,
 * IPC는 앱 화면에서 온 요청만 받는다.
 */

const readFileAsync = promisify(readFile);
const writeFileAsync = promisify(writeFile);

const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] || '' : '';
const isDev = !!devUrl;
const appOrigin = isDev ? new URL(devUrl).origin : APP_ORIGIN;
const rendererRoot = join(__dirname, '../renderer');

// ── 폴더: Chromium이 저장소를 열기 전에 정한다 ──────────────────────────────
// 기본 폴더는 ASCII 이름으로 고정(패키지 이름 "@uma/desktop"이 폴더 이름이 되지 않게).
// 개발 실행은 설치본과 데이터를 섞지 않는다. 개발 실행만 UMA_DEV_BASE_DIR로 폴더를 바꿀 수 있다(e2e가 빈 임시 프로필로 돌 때).
const devBaseDir = !app.isPackaged ? process.env['UMA_DEV_BASE_DIR'] || '' : '';
const baseDir =
  devBaseDir || join(app.getPath('appData'), app.isPackaged ? 'uma-gongbang' : 'uma-gongbang-dev');
const configFile = join(baseDir, CONFIG_FILE);

// 단일 인스턴스 잠금을 데이터 폴더를 정하기 **전에**, 늘 기본 폴더 기준으로 얻는다.
// (잠금은 그때의 userData에 생긴다. 데이터 폴더 기준이면 폴더를 옮긴 앱과 옮기기 전 앱이 동시에 뜰 수 있고,
//  두 번째 실행이 열려 있는 프로필을 복사해 버린다.) 잠금을 얻은 첫 인스턴스만 데이터 폴더를 옮긴다.
try {
  mkdirSync(baseDir, { recursive: true });
} catch {
  // 만들 수 없으면 아래 잠금이 실패해 앱이 꺼진다.
}
app.setPath('userData', baseDir);
const primary = app.requestSingleInstanceLock();

let config: DesktopConfig = loadConfig(configFile);
const resolved = startupDataDir(baseDir, config, primary);
config = resolved.config;
const dataDir = resolved.dataDir;
const logsDir = join(dataDir, 'logs');
app.setPath('userData', dataDir);
app.setPath('crashDumps', join(logsDir, 'crashes'));

const log = createLogger(logsDir);
if (primary) {
  if (resolved.changed) saveConfig(configFile, config);
  if (resolved.moved)
    log.write('info', `데이터 폴더 이동: ${resolved.moved.from} → ${resolved.moved.to}`);
  if (resolved.error) log.write('error', resolved.error);
  try {
    mkdirSync(dataDir, { recursive: true });
    writeFile(join(dataDir, DATA_MARKER), '', () => {});
  } catch (e) {
    log.write('error', `데이터 폴더 준비 실패: ${describeError(e)}`);
  }
}

// ── 충돌 기록(로컬만, 업로드하지 않음) ────────────────────────────────────
crashReporter.start({ uploadToServer: false });
process.on('uncaughtException', (e) => log.write('error', `main 예외: ${describeError(e)}`));
process.on('unhandledRejection', (e) => log.write('error', `main 거부: ${describeError(e)}`));
app.on('render-process-gone', (_e, _wc, d) =>
  log.write('error', `화면 프로세스 종료: ${d.reason} (code ${d.exitCode})`),
);
app.on('child-process-gone', (_e, d) =>
  log.write('error', `보조 프로세스 종료: ${d.type} ${d.reason} (code ${d.exitCode})`),
);

// ── 앱 자원 프로토콜 ────────────────────────────────────────────────────────
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
]);

function handleAppProtocol(): void {
  protocol.handle(APP_SCHEME, async (req) => {
    const file = resolveBundlePath(rendererRoot, req.url);
    try {
      if (!file || !statSync(file).isFile()) return new Response('Not Found', { status: 404 });
      return await net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

// ── 업데이트 ────────────────────────────────────────────────────────────────
const updates = createUpdateService({
  updater: app.isPackaged ? electronUpdater.autoUpdater : null,
  channel: config.updateChannel,
  log,
  onStatus: (s: UpdateStatus) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(IPC.updateChanged, s);
    }
  },
});

// ── 게임 창 캡처(T04) ───────────────────────────────────────────────────────
const capture = createCaptureService({
  getSources: () =>
    desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 320, height: 200 },
      fetchWindowIcons: false,
    }),
  remembered: () => config.captureWindow,
  remember: (name) =>
    updateConfig((c) => {
      if (name) c.captureWindow = name.slice(0, 200);
      else delete c.captureWindow;
      return c;
    }),
});

// ── 오버레이 창(T15) ────────────────────────────────────────────────────────
/** 오버레이 창(표시 전용)이 부를 수 있는 채널. 파일·폴더·캡처 등은 막는다 */
const OVERLAY_CHANNELS: ReadonlySet<string> = new Set([
  IPC.overlayClose,
  IPC.overlayClickThrough,
  IPC.overlayState,
]);
const overlayContents = new Set<number>();

const overlayEntry = (page: string) =>
  `${isDev ? new URL('/overlay.html', devUrl).toString() : `${APP_ORIGIN}/overlay.html`}#${page}`;

const overlay = createOverlayService({
  create: (page, bounds) => {
    const w = new BrowserWindow({
      ...(bounds ?? { width: OVERLAY_SIZE.width, height: OVERLAY_SIZE.height }),
      minWidth: OVERLAY_SIZE.minWidth,
      minHeight: OVERLAY_SIZE.minHeight,
      frame: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false,
      minimizable: false,
      maximizable: false,
      title: '육성 도우미',
      backgroundColor: getTheme(DEFAULT_THEME_ID).light.surface,
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        additionalArguments: [
          `${BRIDGE_ARG.version}${app.getVersion()}`,
          `${BRIDGE_ARG.packaged}${app.isPackaged ? '1' : '0'}`,
        ],
      },
    });
    const contentsId = w.webContents.id;
    overlayContents.add(contentsId);
    w.on('closed', () => overlayContents.delete(contentsId));
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    void w.loadURL(overlayEntry(page));
    return w;
  },
  bounds: () => config.overlayBounds,
  saveBounds: (b) => updateConfig((c) => ({ ...c, overlayBounds: b })),
  onState: (s) => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.isDestroyed()) w.webContents.send(IPC.overlayChanged, s);
  },
});

/** 렌더러의 getDisplayMedia 요청: 앱 화면이 select로 미리 고른 창만 넘긴다(오디오 없음) */
function handleDisplayMedia(): void {
  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      const frame = request.frame;
      if (!frame || frame.parent || !isAppUrl(frame.url)) {
        callback({});
        return;
      }
      void capture.take().then(
        (source) => callback(source ? { video: source as Electron.DesktopCapturerSource } : {}),
        () => callback({}),
      );
    },
    { useSystemPicker: false },
  );
}

// ── 창 ──────────────────────────────────────────────────────────────────────
const isAppUrl = (url: string) => isSameOrigin(url, appOrigin);

/** 메인 창. 오버레이·라이선스 창과 구분한다(창 목록의 첫 창이 오버레이일 수 있다). */
let mainWindow: BrowserWindow | null = null;

/** 메인 창을 앞으로(없으면 새로). 두 번째 실행·macOS 독 클릭 */
function showMainWindow(): void {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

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
      additionalArguments: [
        `${BRIDGE_ARG.version}${app.getVersion()}`,
        `${BRIDGE_ARG.packaged}${app.isPackaged ? '1' : '0'}`,
      ],
    },
  });

  win.once('ready-to-show', () => win.show());
  mainWindow = win;
  // 메인 창을 닫으면 오버레이도 닫는다. 클릭 통과 오버레이만 남으면 닫을 방법도, 앱으로 돌아갈 방법도 없다.
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    overlay.close();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    // 앱에 들어 있는 텍스트 문서(글꼴 라이선스 등)는 앱 안 새 창으로 보여 준다(preload 없음).
    if (isInternalTextDocument(url, appOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          parent: win,
          width: 720,
          height: 760,
          autoHideMenuBar: true,
          backgroundColor: getTheme(DEFAULT_THEME_ID).light.surface,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        },
      };
    }
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (child, { url: opened }) => {
    // 연 문서 말고 다른 곳으로는 이동하지 않는다.
    child.webContents.on('will-navigate', (e, url) => {
      if (url !== opened) e.preventDefault();
    });
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });

  if (isDev) void win.loadURL(devUrl);
  else void win.loadURL(APP_ENTRY);
  return win;
}

// ── IPC ─────────────────────────────────────────────────────────────────────
/** 앱 화면(메인 프레임)에서 온 요청인지 */
function trusted(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const frame = event.senderFrame;
  return !!frame && !frame.parent && isAppUrl(frame.url);
}

function handle<A extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: A) => R,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error('untrusted sender');
    if (overlayContents.has(event.sender.id) && !OVERLAY_CHANNELS.has(channel))
      throw new Error('not allowed from overlay');
    return fn(event, ...(args as A));
  });
}

const toDialogFilters = (filters?: BridgeFileFilter[]) =>
  filters?.map((f) => ({ name: f.name, extensions: f.extensions }));

const folders = (): AppFolders => ({
  data: dataDir,
  ...(config.pendingDataDir ? { pendingData: config.pendingDataDir } : {}),
  backup: config.backupDir ?? null,
  logs: logsDir,
  screenshots: config.screenshotsDir ?? null,
});

/**
 * 폴더 경로(main 안에서만). T02 backupFolder 핸들러가 `resolveBackupDir`로 주입받는다.
 * 백업 폴더는 사용자가 대화상자로 고른 것만 들어 있다.
 */
export function getFolder(kind: AppFolderKind): string | null {
  const f = folders();
  if (kind === 'screenshots') return f.screenshots;
  return kind === 'data' ? f.data : kind === 'logs' ? f.logs : f.backup;
}

const FOLDER_DIALOG_TITLE = {
  data: '데이터 폴더 고르기',
  backup: '백업 폴더 고르기',
  screenshots: '스크린샷 폴더 고르기',
} as const;

const DATA_TARGET_ERROR: Record<string, string> = {
  nested: '지금 데이터 폴더의 안이나 바깥 폴더는 고를 수 없어요.',
  'not-empty': '비어 있는 폴더를 골라 주세요.',
  'not-absolute': '폴더 경로가 올바르지 않아요.',
};

function updateConfig(patch: (c: DesktopConfig) => DesktopConfig): void {
  config = patch({ ...config });
  saveConfig(configFile, config);
}

function registerIpc(): void {
  handle(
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
      await writeFileAsync(r.filePath, Buffer.from(req.data));
      return { canceled: false, path: r.filePath };
    },
  );

  handle(IPC.openFile, async (event, req: { filters?: BridgeFileFilter[]; multiple?: boolean }) => {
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
        const buf = await readFileAsync(p);
        const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return { name: basename(p), type: fileTypeOf(p), data, lastModified: Date.now() };
      }),
    );
  });

  // 자동 백업 폴더(T02): T17 폴더 설정의 backup 경로
  registerBackupFolderIpc(handle, () => getFolder('backup'));

  handle(IPC.notify, (_e, req: { title: string; body?: string }) => {
    if (!Notification.isSupported()) return false;
    new Notification({ title: String(req.title), body: String(req.body ?? '') }).show();
    return true;
  });

  ipcMain.on(IPC.setTitle, (event, title: string) => {
    if (!trusted(event) || overlayContents.has(event.sender.id)) return;
    BrowserWindow.fromWebContents(event.sender)?.setTitle(String(title));
  });
  handle(IPC.setAlwaysOnTop, (event, on: boolean) => {
    BrowserWindow.fromWebContents(event.sender)?.setAlwaysOnTop(!!on);
  });
  handle(IPC.minimize, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });

  // 업데이트
  handle(IPC.updateStatus, () => updates.status());
  handle(IPC.updateCheck, () => updates.check());
  handle(IPC.updateGetChannel, () => updates.channel());
  handle(IPC.updateSetChannel, (_e, channel: unknown) => {
    if (channel !== 'stable' && channel !== 'beta') throw new Error('bad channel');
    updateConfig((c) => ({ ...c, updateChannel: channel }));
    updates.setChannel(channel);
  });
  handle(IPC.updateInstall, () => updates.install());

  // 폴더
  handle(IPC.foldersGet, () => folders());
  handle(IPC.foldersChoose, async (event, kind: unknown): Promise<AppFolders | null> => {
    if (kind !== 'data' && kind !== 'backup' && kind !== 'screenshots')
      throw new Error('bad folder kind');
    const win = BrowserWindow.fromWebContents(event.sender);
    const opts = {
      title: FOLDER_DIALOG_TITLE[kind],
      defaultPath:
        kind === 'data'
          ? dataDir
          : ((kind === 'backup' ? config.backupDir : config.screenshotsDir) ??
            app.getPath(kind === 'backup' ? 'documents' : 'pictures')),
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const dir = r.filePaths[0];
    if (r.canceled || !dir) return null;

    if (kind === 'screenshots') {
      // 새 폴더는 지금부터 생기는 파일만 가져온다.
      if (dir !== config.screenshotsDir)
        updateConfig((c) => ({ ...c, screenshotsDir: dir, screenshotsSince: Date.now() }));
      log.write('info', `스크린샷 폴더: ${dir}`);
      return folders();
    }

    if (kind === 'backup') {
      updateConfig((c) => ({ ...c, backupDir: dir }));
      log.write('info', `백업 폴더: ${dir}`);
      return folders();
    }

    const check = checkDataTarget(dir, dataDir);
    if (check === 'same') {
      updateConfig((c) => {
        delete c.pendingDataDir;
        return c;
      });
      return folders();
    }
    if (check !== 'ok') {
      const msg = { type: 'warning' as const, message: DATA_TARGET_ERROR[check] ?? check };
      if (win) await dialog.showMessageBox(win, msg);
      else await dialog.showMessageBox(msg);
      return null;
    }
    updateConfig((c) => ({ ...c, pendingDataDir: dir }));
    log.write('info', `데이터 폴더 이동 예약: ${dir}`);
    const ask = {
      type: 'question' as const,
      buttons: ['지금 다시 시작', '나중에'],
      defaultId: 0,
      cancelId: 1,
      message: '다시 시작하면 데이터를 새 폴더로 옮겨요.',
      detail: '원래 폴더의 데이터는 지우지 않아요.',
    };
    const answer = win ? await dialog.showMessageBox(win, ask) : await dialog.showMessageBox(ask);
    if (answer.response === 0) {
      app.relaunch();
      app.quit();
    }
    return folders();
  });
  // 게임 창 캡처
  handle(IPC.captureList, () => capture.list());
  handle(IPC.captureSelect, (_e, id: unknown) => capture.select(id));
  handle(IPC.captureRemembered, () => capture.remembered());
  handle(IPC.captureForget, () => capture.forget());
  // 오버레이 창(T15): 화면 이름만 받는다(주소·경로는 main이 정한다)
  handle(IPC.overlayOpen, (_e, page: unknown, clickThrough: unknown) =>
    overlay.open(page, clickThrough),
  );
  handle(IPC.overlayClose, () => overlay.close());
  handle(IPC.overlayClickThrough, (_e, on: unknown) => overlay.setClickThrough(on));
  handle(IPC.overlayState, () => overlay.state());
  // 스크린샷 폴더 자동 가져오기(T10b): 폴더는 위 설정에서만 정한다(렌더러에서 경로를 받지 않음)
  registerScreenshotWatchIpc(handle, {
    getDir: () => getFolder('screenshots'),
    getSince: () => config.screenshotsSince,
    setSince: (t) => updateConfig((c) => ({ ...c, screenshotsSince: t })),
    log: (level, msg) => log.write(level, msg),
  });

  handle(IPC.foldersOpen, async (_e, kind: unknown) => {
    if (kind !== 'data' && kind !== 'backup' && kind !== 'logs' && kind !== 'screenshots')
      throw new Error('bad folder kind');
    const target = getFolder(kind);
    if (!target) return;
    mkdirSync(target, { recursive: true });
    const err = await shell.openPath(target);
    if (err) log.write('warn', `폴더 열기 실패(${kind}): ${err}`);
  });
}

// ── 시작 ────────────────────────────────────────────────────────────────────
// 잠금은 위(데이터 폴더를 정하기 전)에서 얻었다. 두 번째 실행은 첫 창을 앞으로 가져오게 하고 끈다.
if (!primary) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMainWindow();
  });

  // 앱 안 새 창(라이선스)이 열려 있어도 다른 웹 내용은 막는다.
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });

  void app.whenReady().then(() => {
    handleAppProtocol();
    handleDisplayMedia();
    registerIpc();
    createWindow();
    updates.start();
    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
