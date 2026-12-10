// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { BridgeWatchedFile, DesktopBridge } from './bridge.ts';
import { createElectronPlatform } from './electron.ts';
import { createWebPlatform, pickFiles } from './web.ts';

describe('웹 파일 열기', () => {
  it('매번 새 input을 만들어 같은 파일도 다시 고를 수 있다', async () => {
    const created: HTMLInputElement[] = [];
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
      this: HTMLInputElement,
    ) {
      created.push(this);
      const file = new File(['x'], 'backup.zip');
      Object.defineProperty(this, 'files', { value: [file] });
      this.dispatchEvent(new Event('change'));
    });
    const a = await pickFiles({ accept: '.zip' });
    const b = await pickFiles({ accept: '.zip' });
    expect(a[0]!.name).toBe('backup.zip');
    expect(b[0]!.name).toBe('backup.zip');
    expect(created[0]).not.toBe(created[1]);
    expect(document.querySelectorAll('input[type=file]')).toHaveLength(0);
    click.mockRestore();
  });

  it('취소하면 빈 배열', async () => {
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
      this: HTMLInputElement,
    ) {
      this.dispatchEvent(new Event('cancel'));
    });
    expect(await createWebPlatform().files.open()).toEqual([]);
  });

  it('화면 공유 API가 없는 브라우저(모바일)는 화면 캡처 능력이 없다', () => {
    const p = createWebPlatform();
    expect(p.has('screenCapture')).toBe(false);
    expect(p.capture).toBeUndefined();
  });

  it('화면 공유 API가 있으면 screenCapture, 취소하면 null', async () => {
    const getDisplayMedia = vi.fn(async () => {
      throw new DOMException('no', 'NotAllowedError');
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getDisplayMedia },
      configurable: true,
    });
    const p = createWebPlatform();
    expect(p.has('screenCapture')).toBe(true);
    expect(p.capture!.picker).toBe('browser');
    expect(await p.capture!.listSources()).toEqual([]);
    expect(await p.capture!.start()).toBeNull();
    expect(getDisplayMedia).toHaveBeenCalledWith({
      video: { frameRate: { ideal: 5, max: 10 } },
      audio: false,
    });
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });
});

describe('데스크톱 구현', () => {
  const folders = { data: '/d', backup: null, logs: '/d/logs', screenshots: null };
  let watched: ((files: BridgeWatchedFile[]) => void) | null = null;
  const stopWatch = vi.fn();
  const makeBridge = (packaged: boolean): DesktopBridge => ({
    appVersion: '1.2.3',
    os: 'win32',
    saveFile: vi.fn(async () => ({ canceled: false, path: 'C:/a.zip' })),
    openFile: vi.fn(async () => [
      {
        name: 'a.txt',
        type: 'text/plain',
        data: new TextEncoder().encode('hi').buffer,
        lastModified: 1,
      },
    ]),
    backupFolderWrite: vi.fn(async () => {}),
    backupFolderList: vi.fn(async () => [{ name: 'a.zip', modifiedAt: 1 }]),
    backupFolderRemove: vi.fn(async () => {}),
    notify: vi.fn(async () => true),
    setTitle: vi.fn(),
    setAlwaysOnTop: vi.fn(async () => {}),
    minimize: vi.fn(async () => {}),
    packaged,
    update: {
      status: vi.fn(async () => ({ state: 'idle' as const })),
      onStatus: vi.fn(() => () => {}),
      check: vi.fn(async () => {}),
      getChannel: vi.fn(async () => 'beta' as const),
      setChannel: vi.fn(async () => {}),
      install: vi.fn(),
    },
    folders: {
      get: vi.fn(async () => folders),
      choose: vi.fn(async () => null),
      open: vi.fn(async () => {}),
    },
    capture: {
      listSources: vi.fn(async () => [
        { id: 'window:1', name: 'umamusume', kind: 'window' as const, remembered: true },
        { id: 'screen:0', name: '화면 1', kind: 'screen' as const },
      ]),
      select: vi.fn(async (id: string) => id !== 'gone'),
      remembered: vi.fn(async () => 'umamusume'),
      forget: vi.fn(async () => {}),
    },
    folderWatch: {
      start: vi.fn((cb: (files: BridgeWatchedFile[]) => void) => {
        watched = cb;
        return stopWatch;
      }),
    },
  });
  const bridge = makeBridge(true);
  const p = createElectronPlatform(bridge);

  it('저장은 ArrayBuffer로 넘기고 경로를 돌려준다', async () => {
    expect(await p.files.save({ suggestedName: 'a.zip', data: new Blob(['x']) })).toEqual({
      saved: true,
      path: 'C:/a.zip',
    });
    expect((bridge.saveFile as ReturnType<typeof vi.fn>).mock.calls[0]![0].data).toBeInstanceOf(
      ArrayBuffer,
    );
  });
  it('폴더 감시: folderWatch 능력, 받은 바이트를 File로', async () => {
    expect(p.has('folderWatch')).toBe(true);
    const got: File[] = [];
    const off = p.folderWatch!.start((files) => got.push(...files));
    watched!([
      {
        name: 'shot.png',
        type: 'image/png',
        data: new TextEncoder().encode('png').buffer,
        lastModified: 42,
      },
    ]);
    expect(got[0]).toBeInstanceOf(File);
    expect(got[0]!.name).toBe('shot.png');
    expect(got[0]!.type).toBe('image/png');
    expect(got[0]!.lastModified).toBe(42);
    expect(await got[0]!.text()).toBe('png');
    off();
    expect(stopWatch).toHaveBeenCalled();
  });
  it('웹판에는 폴더 감시가 없다', () => {
    const web = createWebPlatform();
    expect(web.has('folderWatch')).toBe(false);
    expect(web.folderWatch).toBeUndefined();
  });
  it('열기는 File로 바꿔 준다', async () => {
    const [f] = await p.files.open();
    expect(f).toBeInstanceOf(File);
    expect(await f!.text()).toBe('hi');
  });
  it('백업 폴더: backupFolder 능력, 데이터는 ArrayBuffer로', async () => {
    expect(p.has('backupFolder')).toBe(true);
    await p.backupFolder!.write('b.zip', new Blob(['x']));
    const req = (bridge.backupFolderWrite as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(req.name).toBe('b.zip');
    expect(req.data).toBeInstanceOf(ArrayBuffer);
    expect(await p.backupFolder!.list()).toEqual([{ name: 'a.zip', modifiedAt: 1 }]);
  });
  it('웹판에는 백업 폴더가 없다', () => {
    const web = createWebPlatform();
    expect(web.has('backupFolder')).toBe(false);
    expect(web.backupFolder).toBeUndefined();
  });
  it('정보', () => {
    expect(p.kind).toBe('desktop');
    expect(p.info).toEqual({ appVersion: '1.2.3', os: 'win32' });
  });
  it('설치본이면 autoUpdate와 updater가 있다', async () => {
    expect(p.has('autoUpdate')).toBe(true);
    expect(await p.updater!.getChannel()).toBe('beta');
    p.updater!.installAndRestart();
    expect(bridge.update.install).toHaveBeenCalled();
  });
  it('개발 실행이면 autoUpdate가 없다', () => {
    const dev = createElectronPlatform(makeBridge(false));
    expect(dev.has('autoUpdate')).toBe(false);
    expect(dev.updater).toBeUndefined();
  });
  it('창 캡처: 기억한 창을 고르고, 목록에 없는 창이나 취소는 null', async () => {
    expect(p.has('screenCapture')).toBe(true);
    expect(p.capture!.picker).toBe('app');
    expect(await p.capture!.remembered()).toBe('umamusume');
    const getDisplayMedia = vi.fn(async () => {
      throw new DOMException('no', 'NotAllowedError');
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getDisplayMedia },
      configurable: true,
    });
    expect(await p.capture!.start()).toBeNull();
    expect(bridge.capture.select).toHaveBeenCalledWith('window:1');
    expect(await p.capture!.start('gone')).toBeNull();
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });
  it('폴더 위치를 다리로 묻는다', async () => {
    expect(await p.folders!.get()).toEqual(folders);
    expect(await p.folders!.choose('backup')).toBeNull();
  });
});
