// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { DesktopBridge } from './bridge.ts';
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

  it('웹판에는 화면 캡처 능력이 없다', () => {
    expect(createWebPlatform().has('screenCapture')).toBe(false);
  });
});

describe('데스크톱 구현', () => {
  const bridge: DesktopBridge = {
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
    notify: vi.fn(async () => true),
    setTitle: vi.fn(),
    setAlwaysOnTop: vi.fn(async () => {}),
    minimize: vi.fn(async () => {}),
  };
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
  it('열기는 File로 바꿔 준다', async () => {
    const [f] = await p.files.open();
    expect(f).toBeInstanceOf(File);
    expect(await f!.text()).toBe('hi');
  });
  it('정보', () => {
    expect(p.kind).toBe('desktop');
    expect(p.info).toEqual({ appVersion: '1.2.3', os: 'win32' });
  });
});
