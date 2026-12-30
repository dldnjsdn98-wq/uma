import type * as NodeFs from 'node:fs';
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '@uma/platform/bridge';
import { DATA_MARKER } from './locations.ts';

/**
 * main 프로세스 조립 확인: 가짜 Electron 위에서 index.ts를 통째로 불러
 * 시작 순서, 창 옵션, 등록된 IPC와 그 결과를 본다. 진짜 Electron 동작은 e2e/desktop이 본다.
 */

type Listener = (...args: unknown[]) => unknown;
interface Dialog {
  canceled: boolean;
  filePath?: string;
  filePaths?: string[];
}

const fake = vi.hoisted(() => ({
  electron: {} as Record<string, unknown>,
  updater: {} as unknown,
}));
vi.mock('electron', () => ({
  get app() {
    return fake.electron['app'];
  },
  get BrowserWindow() {
    return fake.electron['BrowserWindow'];
  },
  get crashReporter() {
    return fake.electron['crashReporter'];
  },
  get desktopCapturer() {
    return fake.electron['desktopCapturer'];
  },
  get dialog() {
    return fake.electron['dialog'];
  },
  get ipcMain() {
    return fake.electron['ipcMain'];
  },
  get net() {
    return fake.electron['net'];
  },
  get Notification() {
    return fake.electron['Notification'];
  },
  get protocol() {
    return fake.electron['protocol'];
  },
  get safeStorage() {
    return fake.electron['safeStorage'];
  },
  get screen() {
    return fake.electron['screen'];
  },
  get session() {
    return fake.electron['session'];
  },
  get shell() {
    return fake.electron['shell'];
  },
}));
/** 앱이 기다리지 않고 쓰는 파일(데이터 폴더 표식). 끝나야 테스트 폴더를 지울 수 있다. */
const pendingWrites = vi.hoisted(() => new Set<Promise<void>>());
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  const writeFile = (path: string, data: string, done: (e: Error | null) => void) => {
    const write = new Promise<void>((settled) =>
      fs.writeFile(path, data, (e) => {
        done(e);
        settled();
      }),
    ).finally(() => pendingWrites.delete(write));
    pendingWrites.add(write);
  };
  return { ...fs, writeFile };
});
vi.mock('electron-updater', () => ({
  default: {
    get autoUpdater() {
      return fake.updater;
    },
  },
}));

/** 모니터 하나(작업 표시줄 40px) */
const DISPLAY = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const DEV_URL = 'http://localhost:5174/';

class FakeContents extends EventEmitter {
  sent: unknown[][] = [];
  openHandler: ((d: { url: string }) => Record<string, unknown>) | null = null;
  constructor(readonly id: number) {
    super();
  }
  send(...args: unknown[]) {
    this.sent.push(args);
  }
  isDestroyed() {
    return false;
  }
  setWindowOpenHandler(fn: (d: { url: string }) => Record<string, unknown>) {
    this.openHandler = fn;
  }
}

class FakeWindow extends EventEmitter {
  destroyed = false;
  minimized = false;
  url = '';
  calls: unknown[][] = [];
  webContents: FakeContents;
  constructor(readonly options: Record<string, unknown>) {
    super();
    this.webContents = new FakeContents(windows.length + 1);
    windows.push(this);
  }
  private note(name: string, ...args: unknown[]) {
    this.calls.push([name, ...args]);
  }
  loadURL(url: string) {
    this.url = url;
    return Promise.resolve();
  }
  isDestroyed() {
    return this.destroyed;
  }
  isMinimized() {
    return this.minimized;
  }
  restore() {
    this.note('restore');
  }
  show() {
    this.note('show');
  }
  focus() {
    this.note('focus');
  }
  minimize() {
    this.note('minimize');
  }
  setTitle(title: string) {
    this.note('setTitle', title);
  }
  setAlwaysOnTop(...args: unknown[]) {
    this.note('setAlwaysOnTop', ...args);
  }
  setIgnoreMouseEvents(...args: unknown[]) {
    this.note('setIgnoreMouseEvents', ...args);
  }
  getBounds() {
    return { x: 5, y: 6, width: 400, height: 500 };
  }
  close() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit('closed');
  }
  static getAllWindows() {
    return windows;
  }
  static fromWebContents(c: FakeContents) {
    return windows.find((w) => w.webContents === c) ?? null;
  }
}

let windows: FakeWindow[] = [];
let root: string;
const FATAL = ['uncaughtException', 'unhandledRejection'];
const processEvents: EventEmitter = process;
let processListeners: unknown[][];

interface Harness {
  order: string[];
  app: EventEmitter & Record<string, unknown>;
  handlers: Map<string, Listener>;
  ipc: EventEmitter;
  base: string;
  dialogs: { kind: string; win: unknown; opts: Record<string, unknown> }[];
  answers: { save: Dialog; open: Dialog; box: number };
  notifications: unknown[];
  /** 리눅스 열쇠고리: 데스크톱 환경으로 짐작한 종류와, 실제로 켜져 있는지 */
  keyring: { backend: string; running: boolean };
  opened: string[];
  external: string[];
  protocolHandler: ((req: { url: string }) => Promise<Response>) | null;
  displayMedia: ((req: unknown, cb: (r: unknown) => void) => void) | null;
  displayMediaOptions: unknown;
  schemes: unknown;
  updater: EventEmitter & Record<string, unknown>;
  main: FakeWindow;
  /** 메인 창에서 부른 것처럼 IPC를 부른다 */
  call(channel: string, ...args: unknown[]): Promise<unknown>;
  config(): Record<string, unknown>;
  log(): string;
}

async function boot(
  opts: { packaged?: boolean; primary?: boolean; config?: Record<string, unknown> } = {},
): Promise<Harness> {
  const { packaged = false, primary = true } = opts;
  const base = join(root, packaged ? 'uma-gongbang' : 'uma-gongbang-dev');
  if (opts.config) {
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, 'desktop-config.json'), JSON.stringify(opts.config));
  }
  if (!packaged) vi.stubEnv('ELECTRON_RENDERER_URL', DEV_URL);
  else vi.stubEnv('ELECTRON_RENDERER_URL', undefined);

  const h = {
    order: [] as string[],
    handlers: new Map<string, Listener>(),
    ipc: new EventEmitter(),
    base,
    dialogs: [] as Harness['dialogs'],
    answers: { save: { canceled: true }, open: { canceled: true, filePaths: [] }, box: 1 },
    notifications: [] as unknown[],
    keyring: { backend: 'gnome_libsecret', running: true },
    opened: [] as string[],
    external: [] as string[],
    protocolHandler: null,
    displayMedia: null,
    displayMediaOptions: null,
    schemes: null,
  } as unknown as Harness;
  const { order } = h;

  h.app = Object.assign(new EventEmitter(), {
    isPackaged: packaged,
    getPath: (name: string) => (name === 'appData' ? root : join(root, name)),
    setPath: (name: string, path: string) => order.push(`setPath ${name} ${path}`),
    requestSingleInstanceLock: () => {
      order.push('lock');
      return primary;
    },
    whenReady: () => {
      order.push('whenReady');
      return Promise.resolve();
    },
    isReady: () => true,
    relaunch: () => order.push('relaunch'),
    quit: () => order.push('quit'),
  }) as unknown as Harness['app'];
  h.updater = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(() => Promise.resolve()),
    quitAndInstall: vi.fn(),
  }) as unknown as Harness['updater'];
  fake.updater = h.updater;

  /** Electron 대화상자는 창을 첫 인자로 주거나 뺄 수 있다 */
  const dialogCall = (kind: string, args: unknown[]) => {
    const win = args.length > 1 ? args[0] : null;
    h.dialogs.push({ kind, win, opts: args.at(-1) as Record<string, unknown> });
  };
  class FakeNotification {
    static isSupported = () => true;
    constructor(readonly opts: unknown) {}
    show() {
      h.notifications.push(this.opts);
    }
  }
  fake.electron = {
    app: h.app,
    BrowserWindow: FakeWindow,
    crashReporter: { start: (o: unknown) => order.push(`crash ${JSON.stringify(o)}`) },
    desktopCapturer: {
      getSources: () =>
        Promise.resolve([
          {
            id: 'window:1:0',
            name: 'Umamusume',
            thumbnail: { isEmpty: () => true, toDataURL: () => '' },
          },
        ]),
    },
    dialog: {
      showSaveDialog: (...a: unknown[]) => (dialogCall('save', a), Promise.resolve(h.answers.save)),
      showOpenDialog: (...a: unknown[]) => (dialogCall('open', a), Promise.resolve(h.answers.open)),
      showMessageBox: (...a: unknown[]) => (
        dialogCall('box', a),
        Promise.resolve({ response: h.answers.box })
      ),
    },
    ipcMain: Object.assign(h.ipc, {
      handle: (channel: string, fn: Listener) => {
        if (h.handlers.has(channel)) throw new Error(`두 번 등록: ${channel}`);
        h.handlers.set(channel, fn);
      },
    }),
    net: { fetch: (url: string) => Promise.resolve(new Response(url)) },
    Notification: FakeNotification,
    protocol: {
      registerSchemesAsPrivileged: (s: unknown) => {
        order.push('schemes');
        h.schemes = s;
      },
      handle: (scheme: string, fn: Harness['protocolHandler']) => {
        order.push(`protocol ${scheme}`);
        h.protocolHandler = fn;
      },
    },
    // base64로 감싸는 가짜 암호화
    safeStorage: {
      getSelectedStorageBackend: () => h.keyring.backend,
      isEncryptionAvailable: () => h.keyring.running,
      isAsyncEncryptionAvailable: () => Promise.resolve(true),
      encryptStringAsync: (t: string) => Promise.resolve(Buffer.from(btoa(t))),
      decryptStringAsync: (b: Buffer) =>
        Promise.resolve({ result: atob(b.toString()), shouldReEncrypt: false }),
    },
    screen: {
      getPrimaryDisplay: () => DISPLAY,
      getAllDisplays: () => [DISPLAY],
    },
    session: {
      defaultSession: {
        setDisplayMediaRequestHandler: (fn: Harness['displayMedia'], o: unknown) => {
          h.displayMedia = fn;
          h.displayMediaOptions = o;
        },
      },
    },
    shell: {
      openExternal: (url: string) => (h.external.push(url), Promise.resolve()),
      openPath: (path: string) => (h.opened.push(path), Promise.resolve('')),
    },
  };

  await import('./index.ts');
  await Promise.resolve();
  // 파일이 있는지로는 알 수 없다: 옮긴 폴더에는 표식이 이미 있고, 앱이 그 위에 다시 쓴다.
  await Promise.all(pendingWrites);
  h.main = windows[0]!;
  h.call = async (channel, ...args) => h.handlers.get(channel)!(eventFrom(h.main), ...args);
  h.config = () => JSON.parse(readFileSync(join(base, 'desktop-config.json'), 'utf8'));
  h.log = () => {
    const file = join(base, 'logs', 'main.log');
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  return h;
}

/** 창에서 온 IPC 이벤트. 기본은 앱 주소의 메인 프레임 */
function eventFrom(w: FakeWindow, frame: Record<string, unknown> = {}) {
  return { sender: w.webContents, senderFrame: { url: w.url, parent: null, ...frame } };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'uma-main-'));
  windows = [];
  processListeners = FATAL.map((name) => processEvents.listeners(name));
  vi.resetModules();
  vi.stubGlobal('__APP_VERSION__', '9.9.9');
  vi.stubEnv('UMA_DEV_BASE_DIR', undefined);
});

afterEach(async () => {
  await Promise.all(pendingWrites); // boot가 중간에 실패했을 때
  for (const w of [...windows]) w.webContents.emit('destroyed');
  // index.ts가 붙인 처리기만 뗀다(Vitest 것은 둔다).
  FATAL.forEach((name, i) => {
    for (const fn of processEvents.listeners(name))
      if (!processListeners[i]!.includes(fn)) processEvents.off(name, fn as Listener);
  });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
});

describe('시작', () => {
  it('기본 폴더로 잠금을 얻고 데이터 폴더를 정한 뒤에 준비를 기다린다', async () => {
    const h = await boot({ config: { updateChannel: 'stable', dataDir: join(root, 'moved') } });
    const moved = join(root, 'moved');
    expect(h.order).toEqual([
      `setPath userData ${h.base}`,
      'lock',
      `setPath userData ${moved}`,
      `setPath crashDumps ${join(moved, 'logs', 'crashes')}`,
      'crash {"uploadToServer":false}',
      'schemes',
      'whenReady',
      'protocol app',
    ]);
    expect(existsSync(join(moved, DATA_MARKER))).toBe(true);
    expect(h.schemes).toEqual([
      {
        scheme: 'app',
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
  });

  it('예약된 데이터 폴더로 옮기고 설정과 로그에 남긴다', async () => {
    const to = join(root, 'next');
    const h = await boot({ config: { updateChannel: 'beta', pendingDataDir: to } });
    expect(h.config()).toEqual({ updateChannel: 'beta', dataDir: to });
    expect(readFileSync(join(to, 'logs', 'main.log'), 'utf8')).toContain(
      `[info] 데이터 폴더 이동: ${h.base} → ${to}`,
    );
  });

  it('데이터 폴더를 옮기지 못했으면 창이 보인 뒤 한 번만 알린다(D322)', async () => {
    const to = join(root, 'half');
    mkdirSync(to);
    writeFileSync(join(to, '.uma-gongbang-moving'), '');
    const h = await boot({ config: { updateChannel: 'stable', pendingDataDir: to } });
    expect(h.dialogs).toEqual([]);
    h.main.emit('ready-to-show');
    expect(h.dialogs).toEqual([
      {
        kind: 'box',
        win: h.main,
        opts: {
          type: 'warning',
          message: '데이터 폴더를 옮기지 못해 원래 폴더를 계속 써요.',
          detail: `고른 폴더에 복사하다 만 파일이 남아 있어요: ${to}`,
        },
      },
    ]);
    // 창을 다시 열어도 또 알리지 않고, 예약도 지워져 다음 실행에도 나오지 않는다
    h.main.close();
    h.app.emit('activate');
    windows[1]!.emit('ready-to-show');
    expect(h.dialogs).toHaveLength(1);
    expect(h.config()).toEqual({ updateChannel: 'stable' });
  });

  it('예약한 데이터 폴더를 읽을 수 없어도 원래 폴더로 켜고 알린다(D415)', async () => {
    const to = join(root, 'a-file');
    writeFileSync(to, 'x');
    const h = await boot({ config: { updateChannel: 'stable', pendingDataDir: to } });
    h.main.emit('ready-to-show');
    expect(h.dialogs.map((d) => d.opts['message'])).toEqual([
      '데이터 폴더를 옮기지 못해 원래 폴더를 계속 써요.',
    ]);
    expect(h.config()).toEqual({ updateChannel: 'stable' });
  });

  it('남은 파일이 없으면 그 줄은 넣지 않고, 잘 옮겼으면 알리지 않는다(D322)', async () => {
    const full = join(root, 'full');
    mkdirSync(full);
    writeFileSync(join(full, 'x'), '');
    const h = await boot({ config: { updateChannel: 'stable', pendingDataDir: full } });
    h.main.emit('ready-to-show');
    expect(h.dialogs.map((d) => d.opts)).toEqual([
      { type: 'warning', message: '데이터 폴더를 옮기지 못해 원래 폴더를 계속 써요.' },
    ]);

    windows = [];
    vi.resetModules();
    const ok = await boot({
      config: { updateChannel: 'stable', pendingDataDir: join(root, 'next') },
    });
    ok.main.emit('ready-to-show');
    expect(ok.dialogs).toEqual([]);
  });

  it('두 번째 실행은 아무것도 등록하지 않고 끝난다', async () => {
    const pending = join(root, 'next');
    const h = await boot({
      primary: false,
      config: { updateChannel: 'stable', pendingDataDir: pending },
    });
    expect(h.order.at(-1)).toBe('quit');
    expect(h.order).not.toContain('whenReady');
    expect(windows).toHaveLength(0);
    expect(h.handlers.size).toBe(0);
    expect(existsSync(pending)).toBe(false);
    expect(readdirSync(h.base)).toEqual(['desktop-config.json']);
  });

  it('세션이 생기면 맞춤법 언어를 비워 사전을 내려받지 않게 한다', async () => {
    const h = await boot();
    const session = { setSpellCheckerLanguages: vi.fn() };
    h.app.emit('session-created', session);
    expect(session.setSpellCheckerLanguages).toHaveBeenCalledWith([]);
  });

  it('화면·보조 프로세스 종료를 로그에 남긴다', async () => {
    const h = await boot();
    h.app.emit('render-process-gone', {}, {}, { reason: 'crashed', exitCode: 5 });
    h.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'killed', exitCode: 9 });
    expect(h.log()).toContain('[error] 화면 프로세스 종료: crashed (code 5)');
    expect(h.log()).toContain('[error] 보조 프로세스 종료: GPU killed (code 9)');
  });

  it('두 번째 실행 알림은 메인 창을 앞으로, 닫혔으면 새로 연다', async () => {
    const h = await boot();
    h.main.minimized = true;
    h.app.emit('second-instance');
    expect(h.main.calls).toEqual([['restore'], ['show'], ['focus']]);
    h.app.emit('activate');
    expect(windows).toHaveLength(1);
    h.main.close();
    h.app.emit('activate');
    expect(windows).toHaveLength(2);
    windows[1]!.close();
    h.app.emit('second-instance');
    expect(windows).toHaveLength(3);
    expect(windows[2]!.calls).toEqual([['show'], ['focus']]);
  });

  it('webview를 막고, 창이 모두 닫히면 끝낸다', async () => {
    const h = await boot();
    const contents = new EventEmitter();
    h.app.emit('web-contents-created', {}, contents);
    const e = { preventDefault: vi.fn() };
    contents.emit('will-attach-webview', e);
    expect(e.preventDefault).toHaveBeenCalled();
    h.app.emit('window-all-closed');
    expect(h.order.includes('quit')).toBe(process.platform !== 'darwin');
  });
});

describe('메인 창', () => {
  it('안전한 옵션으로 만들고 준비되면 보인다', async () => {
    const h = await boot();
    expect(h.main.options).toMatchObject({
      width: 1280,
      height: 860,
      minWidth: 360,
      minHeight: 560,
      show: false,
      title: '인자 공방',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        additionalArguments: ['--uma-version=9.9.9', '--uma-packaged=0'],
      },
    });
    const prefs = h.main.options['webPreferences'] as { preload: string };
    expect(prefs.preload).toMatch(/preload[\\/]index\.cjs$/);
    expect(h.main.options['backgroundColor']).toMatch(/^#/);
    expect(h.main.url).toBe(DEV_URL);
    h.main.emit('ready-to-show');
    expect(h.main.calls).toEqual([['show']]);
  });

  it('설치본은 app:// 주소를 연다', async () => {
    const h = await boot({ packaged: true });
    expect(h.main.url).toBe('app://bundle/index.html');
    expect(h.main.options['webPreferences']).toMatchObject({
      additionalArguments: ['--uma-version=9.9.9', '--uma-packaged=1'],
    });
  });

  it('새 창: 앱 안 텍스트 문서만 허용, http는 기본 브라우저, 나머지는 거절', async () => {
    const h = await boot();
    const open = (url: string) => h.main.webContents.openHandler!({ url });
    const doc = open(`${DEV_URL}assets/OFL.txt`);
    expect(doc).toMatchObject({
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent: h.main,
        width: 720,
        height: 760,
        autoHideMenuBar: true,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      },
    });
    expect(
      JSON.stringify(Object.keys(doc['overrideBrowserWindowOptions'] as object)),
    ).not.toContain('preload');
    expect(open('https://example.com/a')).toEqual({ action: 'deny' });
    expect(open('file:///etc/passwd')).toEqual({ action: 'deny' });
    expect(h.external).toEqual(['https://example.com/a']);

    const child = { webContents: new FakeContents(99) };
    h.main.webContents.emit('did-create-window', child, { url: 'doc' });
    const e = { preventDefault: vi.fn() };
    child.webContents.emit('will-navigate', e, 'doc');
    expect(e.preventDefault).not.toHaveBeenCalled();
    child.webContents.emit('will-navigate', e, 'other');
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
    expect(child.webContents.openHandler!({ url: 'x' })).toEqual({ action: 'deny' });
  });

  it('앱 밖으로 이동하지 않는다', async () => {
    const h = await boot();
    const e = { preventDefault: vi.fn() };
    h.main.webContents.emit('will-navigate', e, `${DEV_URL}#/deck`);
    expect(e.preventDefault).not.toHaveBeenCalled();
    h.main.webContents.emit('will-navigate', e, 'https://example.com/');
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe('오버레이 창', () => {
  it('저장된 위치로 하나만 띄우고, 상태를 모든 창에 알리고, 위치를 기억한다', async () => {
    const saved = { x: 1, y: 2, width: 300, height: 400 };
    const h = await boot({ config: { updateChannel: 'stable', overlayBounds: saved } });
    expect(await h.call(IPC.overlayOpen, 'nope', true)).toBe(false);
    expect(await h.call(IPC.overlayOpen, 'training', true)).toBe(true);
    const w = windows[1]!;
    expect(w.url).toBe(`${DEV_URL}overlay.html#training`);
    expect(w.options).toMatchObject({
      ...saved,
      minWidth: 260,
      minHeight: 200,
      frame: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false,
      minimizable: false,
      maximizable: false,
      title: '육성 도우미',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        additionalArguments: ['--uma-version=9.9.9', '--uma-packaged=0'],
      },
    });
    expect(w.webContents.openHandler!({ url: 'https://example.com' })).toEqual({ action: 'deny' });
    const e = { preventDefault: vi.fn() };
    w.webContents.emit('will-navigate', e, DEV_URL);
    expect(e.preventDefault).toHaveBeenCalled();
    const state = [IPC.overlayChanged, { open: true, clickThrough: true }];
    expect(h.main.webContents.sent).toEqual([state]);
    expect(w.webContents.sent).toEqual([state]);
    expect(await h.call(IPC.overlayState)).toEqual(state[1]);
    w.emit('moved');
    expect(h.config()['overlayBounds']).toEqual(w.getBounds());
  });

  it('저장된 위치가 지금 화면 밖이면 화면 안으로 옮겨 띄운다(D289)', async () => {
    const h = await boot({
      config: {
        updateChannel: 'stable',
        overlayBounds: { x: 2100, y: 120, width: 340, height: 560 },
      },
    });
    await h.call(IPC.overlayOpen, 'training', false);
    expect(windows[1]!.options).toMatchObject({ x: 1580, y: 120, width: 340, height: 560 });
  });

  it('위치가 없으면 기본 크기로, 설치본은 app:// 주소로 띄운다', async () => {
    const h = await boot({ packaged: true });
    await h.call(IPC.overlayOpen, 'training', false);
    expect(windows[1]!.options).toMatchObject({ width: 340, height: 560 });
    expect(windows[1]!.url).toBe('app://bundle/overlay.html#training');
  });

  it('오버레이에서는 오버레이 채널만 부를 수 있다', async () => {
    const h = await boot();
    await h.call(IPC.overlayOpen, 'training', false);
    const allowed: string[] = [];
    for (const [channel, fn] of h.handlers) {
      // 앞에서 닫기를 불렀으면 다시 띄운다.
      if (windows.at(-1)!.destroyed) await h.call(IPC.overlayOpen, 'training', false);
      try {
        await fn(eventFrom(windows.at(-1)!));
        allowed.push(channel);
      } catch (e) {
        expect((e as Error).message).toBe('not allowed from overlay');
      }
    }
    expect(allowed.sort()).toEqual(
      [IPC.overlayClose, IPC.overlayClickThrough, IPC.overlayState].sort(),
    );
    const w = windows.at(-1)!;
    h.ipc.emit(IPC.setTitle, eventFrom(w), '바꾸기');
    expect(w.calls.some(([name]) => name === 'setTitle')).toBe(false);
  });

  it('메인 창을 닫으면 오버레이도 닫는다', async () => {
    const h = await boot();
    await h.call(IPC.overlayOpen, 'training', true);
    h.main.close();
    expect(windows[1]!.destroyed).toBe(true);
  });
});

describe('IPC 보낸 쪽 검사', () => {
  it('preload가 부르는 채널을 모두 등록한다', async () => {
    const h = await boot();
    const events: string[] = [
      IPC.setTitle, // ipcMain.on
      IPC.updateChanged,
      IPC.folderWatchFiles,
      IPC.overlayChanged,
    ];
    expect([...h.handlers.keys()].sort()).toEqual(
      Object.values(IPC)
        .filter((c) => !events.includes(c))
        .sort(),
    );
    expect(h.ipc.eventNames()).toEqual([IPC.setTitle]);
  });

  it('다른 출처·하위 프레임·사라진 프레임은 모든 채널에서 거절한다', async () => {
    const h = await boot();
    const bad = [
      eventFrom(h.main, { url: 'https://example.com/' }),
      eventFrom(h.main, { parent: {} }),
      { sender: h.main.webContents, senderFrame: null },
    ];
    for (const e of bad) {
      for (const fn of h.handlers.values()) expect(() => fn(e)).toThrow('untrusted sender');
      h.ipc.emit(IPC.setTitle, e, '바꾸기');
    }
    expect(h.main.calls).toEqual([]);
  });
});

describe('파일·알림·창 IPC', () => {
  it('저장: 이름만 기본값으로 쓰고, 고른 경로에 쓴다. 취소는 canceled만', async () => {
    const h = await boot();
    const data = new TextEncoder().encode('abc').buffer;
    const filters = [{ name: 'ZIP', extensions: ['zip'], extra: 1 }];
    expect(await h.call(IPC.saveFile, { suggestedName: '../a.zip', data, filters })).toEqual({
      canceled: true,
    });
    expect(h.dialogs).toEqual([
      {
        kind: 'save',
        win: h.main,
        opts: { defaultPath: 'a.zip', filters: [{ name: 'ZIP', extensions: ['zip'] }] },
      },
    ]);
    const path = join(root, 'out.zip');
    h.answers.save = { canceled: false, filePath: path };
    expect(await h.call(IPC.saveFile, { suggestedName: 'a.zip', data })).toEqual({
      canceled: false,
      path,
    });
    expect(readFileSync(path, 'utf8')).toBe('abc');
  });

  it('열기: 고른 파일의 이름·형식·바이트를 준다', async () => {
    const h = await boot();
    expect(await h.call(IPC.openFile, {})).toEqual([]);
    expect(h.dialogs[0]!.opts).toEqual({ filters: undefined, properties: ['openFile'] });
    const path = join(root, 'a.png');
    writeFileSync(path, 'png!');
    h.answers.open = { canceled: false, filePaths: [path] };
    const [file] = (await h.call(IPC.openFile, { multiple: true })) as [
      { name: string; type: string; data: ArrayBuffer; lastModified: number },
    ];
    expect(h.dialogs[1]!.opts['properties']).toEqual(['openFile', 'multiSelections']);
    expect(file).toMatchObject({ name: 'a.png', type: 'image/png' });
    expect(Buffer.from(file.data).toString()).toBe('png!');
    expect(Math.abs(file.lastModified - Date.now())).toBeLessThan(5000);
  });

  it('창을 찾지 못하면 창 없이 대화상자를 띄운다', async () => {
    const h = await boot();
    const e = { sender: new FakeContents(50), senderFrame: { url: DEV_URL, parent: null } };
    await h.handlers.get(IPC.saveFile)!(e, { suggestedName: 'a', data: new ArrayBuffer(0) });
    await h.handlers.get(IPC.openFile)!(e, {});
    await h.handlers.get(IPC.foldersChoose)!(e, 'backup');
    expect(h.dialogs.map((d) => [d.kind, d.win])).toEqual([
      ['save', null],
      ['open', null],
      ['open', null],
    ]);
  });

  it('알림·제목·항상 위·최소화', async () => {
    const h = await boot();
    expect(await h.call(IPC.notify, { title: '제목' })).toBe(true);
    expect(h.notifications).toEqual([{ title: '제목', body: '' }]);
    h.ipc.emit(IPC.setTitle, eventFrom(h.main), '새 제목');
    await h.call(IPC.setAlwaysOnTop, 1);
    await h.call(IPC.minimize);
    expect(h.main.calls).toEqual([['setTitle', '새 제목'], ['setAlwaysOnTop', true], ['minimize']]);
  });
});

describe('업데이트 IPC', () => {
  it('개발 실행은 지원하지 않고, 채널은 설정에 저장한다', async () => {
    const h = await boot();
    expect(await h.call(IPC.updateStatus)).toEqual({ state: 'unsupported' });
    expect(await h.call(IPC.updateGetChannel)).toBe('stable');
    await expect(h.call(IPC.updateSetChannel, 'nightly')).rejects.toThrow('bad channel');
    await h.call(IPC.updateSetChannel, 'beta');
    expect(await h.call(IPC.updateGetChannel)).toBe('beta');
    expect(h.config()).toEqual({ updateChannel: 'beta' });
  });

  it('설치본은 상태 변경을 창에 알리고, 확인·설치를 넘긴다', async () => {
    const h = await boot({ packaged: true });
    await h.call(IPC.updateCheck);
    expect(h.updater['checkForUpdates']).toHaveBeenCalledTimes(1);
    h.updater.emit('update-downloaded', { version: '1.2.3' });
    const ready = { state: 'ready', version: '1.2.3' };
    expect(h.main.webContents.sent).toEqual([[IPC.updateChanged, ready]]);
    expect(await h.call(IPC.updateStatus)).toEqual(ready);
    await h.call(IPC.updateInstall);
    expect(h.updater['quitAndInstall']).toHaveBeenCalledWith(false, true);
  });
});

describe('폴더 IPC', () => {
  const pick = (h: Harness, dir: string) =>
    (h.answers.open = { canceled: false, filePaths: [dir] });

  it('지금 폴더를 준다. 종류가 틀리면 거절, 취소는 null', async () => {
    const h = await boot();
    expect(await h.call(IPC.foldersGet)).toEqual({
      data: h.base,
      backup: null,
      logs: join(h.base, 'logs'),
      screenshots: null,
    });
    for (const kind of ['logs', 'etc', undefined])
      await expect(h.call(IPC.foldersChoose, kind)).rejects.toThrow('bad folder kind');
    await expect(h.call(IPC.foldersOpen, 'etc')).rejects.toThrow('bad folder kind');
    expect(await h.call(IPC.foldersChoose, 'data')).toBeNull();
    expect(existsSync(join(h.base, 'desktop-config.json'))).toBe(false);
  });

  it('대화상자 제목과 시작 위치', async () => {
    const h = await boot();
    for (const kind of ['data', 'backup', 'screenshots']) await h.call(IPC.foldersChoose, kind);
    const properties = ['openDirectory', 'createDirectory'];
    expect(h.dialogs.map((d) => d.opts)).toEqual([
      { title: '데이터 폴더 고르기', defaultPath: h.base, properties },
      { title: '백업 폴더 고르기', defaultPath: join(root, 'documents'), properties },
      { title: '스크린샷 폴더 고르기', defaultPath: join(root, 'pictures'), properties },
    ]);
    expect(h.dialogs.every((d) => d.win === h.main)).toBe(true);
    const dir = join(root, 'picked');
    pick(h, dir);
    await h.call(IPC.foldersChoose, 'backup');
    await h.call(IPC.foldersChoose, 'backup');
    expect(h.dialogs.at(-1)!.opts['defaultPath']).toBe(dir);
  });

  it('백업 폴더를 저장하고, 백업 IPC가 그 폴더를 쓴다', async () => {
    const h = await boot();
    const dir = join(root, 'backup');
    mkdirSync(dir);
    pick(h, dir);
    expect(await h.call(IPC.foldersChoose, 'backup')).toMatchObject({ backup: dir });
    expect(h.config()).toEqual({ updateChannel: 'stable', backupDir: dir });
    expect(h.log()).toContain(`[info] 백업 폴더: ${dir}`);
    await h.call(IPC.backupFolderWrite, { name: 'a.zip', data: new ArrayBuffer(1) });
    expect(await h.call(IPC.backupFolderList)).toMatchObject([{ name: 'a.zip' }]);
  });

  it('스크린샷 폴더는 새로 고를 때만 기준 시각을 지금으로 바꾼다', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const h = await boot();
    const dir = join(root, 'shots');
    pick(h, dir);
    expect(await h.call(IPC.foldersChoose, 'screenshots')).toMatchObject({ screenshots: dir });
    now.mockReturnValue(2000);
    await h.call(IPC.foldersChoose, 'screenshots');
    expect(h.config()).toEqual({
      updateChannel: 'stable',
      screenshotsDir: dir,
      screenshotsSince: 1000,
    });
    await h.call(IPC.folderWatchStart);
    now.mockReturnValue(3000);
    await h.call(IPC.folderWatchStop);
    expect(h.config()['screenshotsSince']).toBe(3000);
  });

  it('데이터 폴더: 읽을 수 없는 것을 고르면 까닭을 알리고 예약하지 않는다(D415)', async () => {
    const h = await boot();
    const file = join(root, 'a-file');
    writeFileSync(file, 'x');
    pick(h, file);
    expect(await h.call(IPC.foldersChoose, 'data')).toBeNull();
    expect(h.dialogs.at(-1)!.opts).toEqual({
      type: 'warning',
      message: '이 폴더를 읽을 수 없어요. 다른 폴더를 골라 주세요.',
    });
    expect(await h.call(IPC.foldersGet)).not.toHaveProperty('pendingData');
  });

  it('데이터 폴더: 예약하고 물어본 뒤, 다시 시작을 고르면 껐다 켠다', async () => {
    const h = await boot();
    const dir = join(root, 'new-data');
    pick(h, dir);
    expect(await h.call(IPC.foldersChoose, 'data')).toMatchObject({
      data: h.base,
      pendingData: dir,
    });
    expect(h.dialogs[1]).toEqual({
      kind: 'box',
      win: h.main,
      opts: {
        type: 'question',
        buttons: ['지금 다시 시작', '나중에'],
        defaultId: 0,
        cancelId: 1,
        message: '다시 시작하면 데이터를 새 폴더로 옮겨요.',
        detail: '원래 폴더의 데이터는 지우지 않아요.',
      },
    });
    expect(h.log()).toContain(`[info] 데이터 폴더 이동 예약: ${dir}`);
    expect(h.order).not.toContain('relaunch');
    h.answers.box = 0;
    await h.call(IPC.foldersChoose, 'data');
    expect(h.order.slice(-2)).toEqual(['relaunch', 'quit']);

    // 지금 폴더를 다시 고르면 예약을 지운다(묻지 않는다).
    const asked = h.dialogs.length;
    pick(h, h.base);
    const f = await h.call(IPC.foldersChoose, 'data');
    expect(f).not.toHaveProperty('pendingData');
    expect(h.config()).toEqual({ updateChannel: 'stable' });
    expect(h.dialogs).toHaveLength(asked + 1);
  });

  it('쓸 수 없는 데이터 폴더는 이유를 알리고 바꾸지 않는다', async () => {
    const h = await boot();
    const full = join(root, 'full');
    mkdirSync(full);
    writeFileSync(join(full, 'x'), '');
    const halfMoved = join(root, 'half');
    mkdirSync(halfMoved);
    writeFileSync(join(halfMoved, '.uma-gongbang-moving'), '');
    for (const [dir, message] of [
      [join(h.base, 'in'), '지금 데이터 폴더의 안이나 바깥 폴더는 고를 수 없어요.'],
      [
        halfMoved,
        '데이터를 옮기다 멈춘 폴더예요. 안의 파일을 지우고 다시 고르거나 다른 폴더를 골라 주세요.',
      ],
      [full, '비어 있는 폴더를 골라 주세요.'],
      ['rel', '폴더 경로가 올바르지 않아요.'],
    ] as const) {
      pick(h, dir);
      expect(await h.call(IPC.foldersChoose, 'data')).toBeNull();
      expect(h.dialogs.at(-1)).toEqual({
        kind: 'box',
        win: h.main,
        opts: { type: 'warning', message },
      });
    }
    expect(existsSync(join(h.base, 'desktop-config.json'))).toBe(false);
  });

  it('폴더 열기: 없으면 만들어 연다. 정하지 않은 폴더는 아무것도 안 한다', async () => {
    const h = await boot();
    await h.call(IPC.foldersOpen, 'backup');
    expect(h.opened).toEqual([]);
    await h.call(IPC.foldersOpen, 'logs');
    expect(h.opened).toEqual([join(h.base, 'logs')]);
    expect(existsSync(join(h.base, 'logs'))).toBe(true);
    (fake.electron['shell'] as { openPath: unknown }).openPath = () => Promise.resolve('실패');
    await h.call(IPC.foldersOpen, 'data');
    expect(h.log()).toContain('[warn] 폴더 열기 실패(data): 실패');
  });
});

describe('AI IPC(T23)', () => {
  const KEY = 'sk-test-0123456789';
  const ask = { provider: 'claude', model: 'claude-x', system: 's', input: 'i', schema: {} };

  it('키는 기본 폴더에 암호화해 두고, 어떤 채널도 키를 돌려주지 않는다', async () => {
    const moved = join(root, 'moved');
    const h = await boot({ config: { updateChannel: 'stable', dataDir: moved } });
    expect(await h.call(IPC.aiHasKey, 'claude')).toBe(false);
    expect(await h.call(IPC.aiSetKey, 'claude', KEY)).toEqual({ ok: true });
    expect(await h.call(IPC.aiHasKey, 'claude')).toBe(true);
    expect(await h.call(IPC.aiHasKey, 'gemini')).toBe(false);
    expect(readFileSync(join(h.base, 'ai-keys.json'), 'utf8')).not.toContain(KEY);
    expect(existsSync(join(moved, 'ai-keys.json'))).toBe(false);
    const ai = Object.values(IPC).filter((c) => c.startsWith('uma:ai:'));
    expect(ai.filter((c) => /get|read|export/.test(c))).toEqual([]);
    await h.call(IPC.aiClearKey, 'claude');
    expect(await h.call(IPC.aiHasKey, 'claude')).toBe(false);
    expect(JSON.stringify(h.config())).not.toContain(KEY);
  });

  it('키가 없으면 인터넷에 요청하지 않는다', async () => {
    const net = vi.spyOn(globalThis, 'fetch');
    const h = await boot();
    expect(await h.call(IPC.aiModels, 'claude')).toEqual({ ok: false, error: 'no-key' });
    expect(await h.call(IPC.aiAsk, ask)).toEqual({ ok: false, error: 'no-key' });
    await h.call(IPC.aiCancel);
    expect(net).not.toHaveBeenCalled();
  });

  it('잘못된 요청은 보낸 내용을 담지 않은 오류로 거절한다', async () => {
    const h = await boot();
    for (const p of ['openai', '__proto__', null])
      for (const c of [IPC.aiHasKey, IPC.aiSetKey, IPC.aiClearKey, IPC.aiModels])
        await expect(h.call(c, p, KEY)).rejects.toThrow(/^bad ai provider$/);
    for (const bad of [
      undefined,
      { ...ask, model: '../x' },
      { ...ask, model: 'a?key=1' },
      { ...ask, input: 1 },
      { ...ask, schema: [] },
      { ...ask, input: 'x'.repeat(100_001) },
    ])
      await expect(h.call(IPC.aiAsk, bad)).rejects.toThrow(/^bad ai request$/);
  });

  it.runIf(process.platform === 'linux')(
    '열쇠고리가 없는 리눅스에서는 저장하지 않는다',
    async () => {
      const h = await boot();
      for (const keyring of [
        { backend: 'basic_text', running: true },
        // XFCE·GNOME인데 열쇠고리 서비스가 꺼져 있다: 종류는 맞게 나오고 비동기 쪽은 쓸 수 있다고 답한다
        { backend: 'gnome_libsecret', running: false },
      ]) {
        h.keyring = keyring;
        expect(await h.call(IPC.aiSetKey, 'claude', KEY)).toEqual({
          ok: false,
          error: 'no-secure-storage',
        });
      }
      expect(existsSync(join(h.base, 'ai-keys.json'))).toBe(false);
    },
  );
});

describe('앱 자원·화면 캡처', () => {
  it('app:// 요청은 렌더러 폴더의 파일만 준다', async () => {
    const h = await boot();
    const status = async (url: string) => (await h.protocolHandler!({ url })).status;
    expect(await status('app://bundle/no-such-file.js')).toBe(404);
    expect(await status('app://other/index.html')).toBe(404);
    // 테스트에서 렌더러 폴더는 src/renderer다.
    const ok = await h.protocolHandler!({ url: 'app://bundle/index.html' });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toMatch(/^file:.*renderer\/index\.html$/);
  });

  it('미리 고른 창만, 앱 메인 프레임에만 넘긴다. 고른 이름은 기억한다', async () => {
    const h = await boot();
    expect(h.displayMediaOptions).toEqual({ useSystemPicker: false });
    const ask = (frame: unknown) =>
      new Promise((done) => h.displayMedia!({ frame }, (r) => done(r)));
    const main = { url: DEV_URL, parent: null };
    expect(await ask(main)).toEqual({});
    const [source] = (await h.call(IPC.captureList)) as { id: string }[];
    expect(await h.call(IPC.captureSelect, source!.id)).toBe(true);
    expect(h.config()['captureWindow']).toBe('Umamusume');
    expect(await h.call(IPC.captureRemembered)).toBe('Umamusume');
    for (const bad of [null, { ...main, parent: {} }, { ...main, url: 'https://example.com' }])
      expect(await ask(bad)).toEqual({});
    expect(await ask(main)).toMatchObject({ video: { id: 'window:1:0' } });
    await h.call(IPC.captureForget);
    expect(h.config()).not.toHaveProperty('captureWindow');
  });
});
