import { mkdirSync, writeFile } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  crashReporter,
  desktopCapturer,
  dialog,
  Notification,
  screen,
  session,
} from 'electron';
import electronUpdater from 'electron-updater';
import { IPC } from '@uma/platform/bridge';
import { registerAiIpc } from './ai/ipc.ts';
import { AI_KEYS_FILE } from './ai/keys.ts';
import { handleAppProtocol, registerAppScheme } from './app-protocol.ts';
import { registerBackupFolderIpc } from './backup-folder.ts';
import { createCaptureService } from './capture.ts';
import { CONFIG_FILE, createConfigStore, loadConfig, saveConfig } from './config.ts';
import { registerFileIpc } from './file-ipc.ts';
import { createFolders, moveFailedMessage } from './folders.ts';
import { createIpcGuard } from './ipc-guard.ts';
import { DATA_MARKER, startupDataDir } from './locations.ts';
import { createLogger, describeError } from './log.ts';
import { createOverlayService, fitBounds } from './overlay.ts';
import { registerScreenshotWatchIpc } from './screenshot-watch.ts';
import { createUpdateService } from './updates.ts';
import { broadcast, createAppWindows } from './windows.ts';

/**
 * main 프로세스 진입점: 시작 순서(폴더 → 잠금 → 충돌 기록 → 창)와 부분을 잇는 일만 한다.
 * 창 windows.ts, app:// app-protocol.ts, IPC 검사 ipc-guard.ts, 파일 대화상자 file-ipc.ts, 폴더 설정 folders.ts,
 * 업데이트 updates.ts, 게임 창 캡처(T04, 읽기 전용: 창 그림만 받는다) capture.ts, 오버레이(T15, 표시 전용) overlay.ts.
 */

const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] || '' : '';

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

const resolved = startupDataDir(baseDir, loadConfig(configFile), primary);
const config = createConfigStore(configFile, resolved.config);
const dataDir = resolved.dataDir;
const logsDir = join(dataDir, 'logs');
app.setPath('userData', dataDir);
app.setPath('crashDumps', join(logsDir, 'crashes'));

const log = createLogger(logsDir);
if (primary) {
  if (resolved.changed) saveConfig(configFile, resolved.config);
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

registerAppScheme();

// Chromium은 세션이 생기자마자 Google(redirector.gvt1.com)에서 맞춤법 사전을 받는다. 창의 spellcheck: false로는
// 막히지 않는다. 맞춤법 검사를 쓰지 않으므로 언어를 비워 받을 사전이 없게 한다(첫 세션보다 먼저 걸어야 한다).
app.on('session-created', (s) => s.setSpellCheckerLanguages([]));

// ── 부분 잇기 ───────────────────────────────────────────────────────────────
/** 데이터 폴더를 옮기지 못했으면 메인 창이 처음 보일 때 한 번 알린다(예약은 지워져 다음 실행에는 없다) */
let moveFailure = resolved.failed;

const windows = createAppWindows({
  devUrl,
  packaged: app.isPackaged,
  preload: join(__dirname, '../preload/index.cjs'),
  onMainShown: (win) => {
    if (!moveFailure) return;
    void dialog.showMessageBox(win, moveFailedMessage(moveFailure));
    moveFailure = undefined;
  },
  // 메인 창을 닫으면 오버레이도 닫는다. 클릭 통과 오버레이만 남으면 닫을 방법도, 앱으로 돌아갈 방법도 없다.
  onMainClosed: () => overlay.close(),
});

const overlay = createOverlayService({
  create: windows.createOverlay,
  bounds: () => {
    const saved = config.get().overlayBounds;
    if (!saved) return undefined;
    const main = screen.getPrimaryDisplay();
    const others = screen.getAllDisplays().filter((s) => s.id !== main.id);
    return fitBounds(
      saved,
      [main, ...others].map((s) => s.workArea),
    );
  },
  saveBounds: (b) => config.update((c) => ({ ...c, overlayBounds: b })),
  onState: (s) => broadcast(IPC.overlayChanged, s),
});

const updates = createUpdateService({
  updater: app.isPackaged ? electronUpdater.autoUpdater : null,
  channel: config.get().updateChannel,
  log,
  onStatus: (s) => broadcast(IPC.updateChanged, s),
});

const capture = createCaptureService({
  getSources: () =>
    desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 320, height: 200 },
      fetchWindowIcons: false,
    }),
  remembered: () => config.get().captureWindow,
  remember: (name) =>
    config.update((c) => {
      if (name) c.captureWindow = name.slice(0, 200);
      else delete c.captureWindow;
      return c;
    }),
});

const folders = createFolders({ dataDir, logsDir, config, log });

/** 렌더러의 getDisplayMedia 요청: 앱 화면이 select로 미리 고른 창만 넘긴다(오디오 없음) */
function handleDisplayMedia(): void {
  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      if (!windows.isAppFrame(request.frame)) {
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

// ── IPC ─────────────────────────────────────────────────────────────────────
function registerIpc(): void {
  const { handle, listen } = createIpcGuard(windows);

  registerFileIpc(handle);
  folders.register(handle);
  // 자동 백업 폴더(T02): 폴더 설정의 backup 경로
  registerBackupFolderIpc(handle, () => folders.getFolder('backup'));
  // 스크린샷 폴더 자동 가져오기(T10b): 폴더는 위 설정에서만 정한다(렌더러에서 경로를 받지 않음)
  registerScreenshotWatchIpc(handle, {
    getDir: () => folders.getFolder('screenshots'),
    getSince: () => config.get().screenshotsSince,
    setSince: (t) => config.update((c) => ({ ...c, screenshotsSince: t })),
    log: (level, msg) => log.write(level, msg),
  });

  // AI에게 물어보기(T23): 키 파일은 데이터 폴더를 옮겨도 늘 기본 폴더에 있다
  registerAiIpc(handle, join(baseDir, AI_KEYS_FILE));

  // 알림·창
  handle(IPC.notify, (_e, req: { title: string; body?: string }) => {
    if (!Notification.isSupported()) return false;
    new Notification({ title: String(req.title), body: String(req.body ?? '') }).show();
    return true;
  });
  listen(IPC.setTitle, (event, title) => {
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
    config.update((c) => ({ ...c, updateChannel: channel }));
    updates.setChannel(channel);
  });
  handle(IPC.updateInstall, () => updates.install());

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
}

// ── 시작 ────────────────────────────────────────────────────────────────────
// 잠금은 위(데이터 폴더를 정하기 전)에서 얻었다. 두 번째 실행은 첫 창을 앞으로 가져오게 하고 끈다.
if (!primary) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (app.isReady()) windows.showMain();
  });

  // 앱 안 새 창(라이선스)이 열려 있어도 다른 웹 내용은 막는다.
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });

  void app.whenReady().then(() => {
    handleAppProtocol(join(__dirname, '../renderer'));
    handleDisplayMedia();
    registerIpc();
    windows.ensureMain();
    updates.start();
    app.on('activate', () => windows.ensureMain());
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
