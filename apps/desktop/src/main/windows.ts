import { BrowserWindow, shell, type WebFrameMain } from 'electron';
import { BRIDGE_ARG } from '@uma/platform/bridge';
import type { OverlayPage } from '@uma/platform';
import { getTheme, DEFAULT_THEME_ID } from '@uma/ui/tokens';
import { APP_ENTRY, APP_ORIGIN, isInternalTextDocument, isSameOrigin } from './bundle-path.ts';
import { OVERLAY_SIZE, type Bounds } from './overlay.ts';

/**
 * 창 만들기: 메인 창과 오버레이 창(T15).
 * 보안: contextIsolation·sandbox 켬, nodeIntegration 끔, 외부 링크는 기본 브라우저로, 앱 밖 이동 차단.
 */
export interface AppWindowsOptions {
  /** 개발 서버 주소. 배포본이면 '' */
  devUrl: string;
  packaged: boolean;
  /** preload 스크립트 경로 */
  preload: string;
  /** 메인 창이 화면에 보인 뒤 */
  onMainShown(win: BrowserWindow): void;
  onMainClosed(): void;
}

export type AppWindows = ReturnType<typeof createAppWindows>;

/** 모든 창에 보낸다 */
export function broadcast(channel: string, value: unknown): void {
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) w.webContents.send(channel, value);
}

export function createAppWindows({
  devUrl,
  packaged,
  preload,
  onMainShown,
  onMainClosed,
}: AppWindowsOptions) {
  const appOrigin = devUrl ? new URL(devUrl).origin : APP_ORIGIN;
  const overlayUrl = devUrl
    ? new URL('/overlay.html', devUrl).toString()
    : `${APP_ORIGIN}/overlay.html`;
  /** 메인 창. 오버레이·라이선스 창과 구분한다(창 목록의 첫 창이 오버레이일 수 있다). */
  let mainWindow: BrowserWindow | null = null;
  const overlayContents = new Set<number>();

  const isAppUrl = (url: string) => isSameOrigin(url, appOrigin);
  const liveMain = () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null);

  /** 앱 화면(다리를 쓰는 창)의 공통 설정 */
  const appWebPreferences = () => ({
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
    additionalArguments: [
      `${BRIDGE_ARG.version}${__APP_VERSION__}`,
      `${BRIDGE_ARG.packaged}${packaged ? '1' : '0'}`,
    ],
  });

  /** 메인 창에서 여는 새 창과 이동을 제한한다 */
  function guardNavigation(win: BrowserWindow): void {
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
  }

  function createMain(): BrowserWindow {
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
      webPreferences: appWebPreferences(),
    });

    win.once('ready-to-show', () => {
      win.show();
      onMainShown(win);
    });
    mainWindow = win;
    win.on('closed', () => {
      if (mainWindow === win) mainWindow = null;
      onMainClosed();
    });
    guardNavigation(win);
    void win.loadURL(devUrl || APP_ENTRY);
    return win;
  }

  return {
    /** 앱 화면의 메인 프레임인지(다른 출처·하위 프레임·사라진 프레임은 아니다) */
    isAppFrame: (frame: WebFrameMain | null): boolean =>
      !!frame && !frame.parent && isAppUrl(frame.url),
    /** 오버레이 창의 webContents인지 */
    isOverlay: (contentsId: number) => overlayContents.has(contentsId),

    /** 메인 창이 없으면 만든다(시작, macOS 독 클릭) */
    ensureMain(): void {
      if (!liveMain()) createMain();
    },

    /** 메인 창을 앞으로(없으면 새로). 두 번째 실행 */
    showMain(): void {
      const win = liveMain() ?? createMain();
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    },

    /** 오버레이 창(표시 전용). 언제 띄우고 닫을지는 overlay.ts가 정한다. */
    createOverlay(page: OverlayPage, bounds: Bounds | undefined): BrowserWindow {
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
        webPreferences: appWebPreferences(),
      });
      const contentsId = w.webContents.id;
      overlayContents.add(contentsId);
      w.on('closed', () => overlayContents.delete(contentsId));
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (e) => e.preventDefault());
      void w.loadURL(`${overlayUrl}#${page}`);
      return w;
    },
  };
}
