// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '@uma/core';
import type { AndroidBridge } from './android-bridge.ts';
import { ANDROID_CAPTURE_DEFAULTS, createAndroidOcr, createAndroidPlatform } from './android.ts';

let panelMsg: ((m: unknown) => void) | null = null;
let stateCb:
  | ((s: { permitted: boolean; shown: boolean; expanded: boolean; clickThrough: boolean }) => void)
  | null = null;

function fakeBridge(over: { started?: boolean; overlayPermitted?: boolean } = {}) {
  let ended: ((r: 'stopped' | 'ended' | 'error') => void) | null = null;
  const bridge = {
    appVersion: '1.2.3',
    os: 'Android 15',
    capture: {
      start: vi.fn(async () => ({ started: over.started ?? true })),
      nextFrame: vi.fn(async ({ afterSeq }: { afterSeq: number }) => {
        if (afterSeq >= 2) {
          ended?.('ended');
          return null;
        }
        return {
          seq: afterSeq + 1,
          at: afterSeq * 500,
          width: 2,
          height: 4,
          mime: 'image/png',
          data: bytesToBase64(new Uint8Array([afterSeq + 1])),
        };
      }),
      stop: vi.fn(async () => {}),
      isRunning: vi.fn(async () => true),
      stats: vi.fn(async () => ({ frames: 0, black: 0, width: 0, height: 0 })),
      onEnded: vi.fn((cb: (r: 'stopped' | 'ended' | 'error') => void) => {
        ended = cb;
        return () => (ended = null);
      }),
    },
    overlay: {
      state: vi.fn(),
      requestPermission: vi.fn(),
      show: vi.fn(async () => over.overlayPermitted ?? true),
      hide: vi.fn(async () => {}),
      setBadge: vi.fn(),
      setExpanded: vi.fn(async () => {}),
      setOpacity: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      post: vi.fn(async (_m: unknown) => {}),
      onMessage: vi.fn((cb: (m: unknown) => void) => {
        panelMsg = cb;
        return () => {};
      }),
      onState: vi.fn(
        (
          cb: (s: {
            permitted: boolean;
            shown: boolean;
            expanded: boolean;
            clickThrough: boolean;
          }) => void,
        ) => {
          stateCb = cb;
          return () => {};
        },
      ),
    },
    ocr: {
      recognize: vi.fn(async () => ({
        lines: [{ text: '스태미나', confidence: 0.8, bbox: { x0: 1, y0: 2, x1: 3, y1: 4 } }],
      })),
    },
    device: {
      permissions: vi.fn(),
      requestNotifications: vi.fn(),
      requestBatteryUnrestricted: vi.fn(),
      openAppSettings: vi.fn(),
      saveFile: vi.fn(async (_req: { name: string; mime: string; data: string }) => ({
        saved: true,
      })),
      notify: vi.fn(async () => true),
    },
  } satisfies AndroidBridge;
  return bridge;
}

describe('createAndroidPlatform', () => {
  it('능력과 정보', () => {
    const p = createAndroidPlatform(fakeBridge());
    expect(p.kind).toBe('android');
    for (const c of ['screenCapture', 'overlayWindow', 'nativeOcr', 'notifications'] as const)
      expect(p.has(c)).toBe(true);
    expect(p.has('backupFolder')).toBe(false);
    expect(p.info).toEqual({ appVersion: '1.2.3', os: 'Android 15' });
    expect(p.capture?.picker).toBe('browser');
  });

  it('capture.start: 기본값으로 서비스를 시작하고 android FrameSource를 돌려준다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b, { capture: { fps: 1 } });
    const src = await p.capture!.start();
    expect(b.capture.start).toHaveBeenCalledWith({ ...ANDROID_CAPTURE_DEFAULTS, fps: 1 });
    expect(src?.kind).toBe('android');
    expect(src?.label).toBe('폰 화면');
    expect(await p.capture!.listSources()).toEqual([]);
    expect(await p.capture!.remembered()).toBeNull();
    src!.stop();
    expect(b.capture.stop).toHaveBeenCalled();
  });

  it('capture.start: 허락 창에서 거절하면 null', async () => {
    const p = createAndroidPlatform(fakeBridge({ started: false }));
    expect(await p.capture!.start()).toBeNull();
  });

  it('files.save: 바이트를 base64로 넘긴다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    const r = await p.files.save({
      suggestedName: 'a.zip',
      data: new Blob([new Uint8Array([1, 2, 3])], { type: 'application/zip' }),
    });
    expect(r).toEqual({ saved: true });
    const req = b.device.saveFile.mock.calls[0]![0];
    expect(req.name).toBe('a.zip');
    expect(req.mime).toBe('application/zip');
    expect([...base64ToBytes(req.data)]).toEqual([1, 2, 3]);
  });

  it('notify는 네이티브로', async () => {
    const b = fakeBridge();
    expect(await createAndroidPlatform(b).notify({ title: 't' })).toBe(true);
    expect(b.device.notify).toHaveBeenCalledWith({ title: 't' });
  });
});

describe('overlay(임시 계약)', () => {
  it('open: 버블을 띄우고 패널을 펼쳐 페이지를 보낸다. 권한이 없으면 false', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    expect(await p.overlay.open('/training/overlay', { opacity: 0.8 })).toBe(true);
    expect(b.overlay.setOpacity).toHaveBeenCalledWith(0.8);
    expect(b.overlay.setExpanded).toHaveBeenCalledWith(true);
    expect(b.overlay.post).toHaveBeenCalledWith({ type: 'route', route: '/training/overlay' });
    const denied = createAndroidPlatform(fakeBridge({ overlayPermitted: false }));
    expect(await denied.overlay.open('/x')).toBe(false);
  });

  it('publish: 지금 페이지에만 보내고, 패널이 ready를 보내면 페이지와 마지막 데이터를 다시 보낸다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    await p.overlay.publish('/a', { n: 1 }); // 아직 열지 않음 → 보내지 않고 기억
    expect(b.overlay.post).not.toHaveBeenCalled();
    await p.overlay.open('/a');
    expect(b.overlay.post).toHaveBeenLastCalledWith({ type: 'data', page: '/a', data: { n: 1 } });
    await p.overlay.publish('/b', 2);
    expect(b.overlay.post).not.toHaveBeenCalledWith({ type: 'data', page: '/b', data: 2 });
    b.overlay.post.mockClear();
    panelMsg!({ type: 'ready' });
    await new Promise((r) => setTimeout(r, 0));
    expect(b.overlay.post.mock.calls.map((c) => c[0])).toEqual([
      { type: 'route', route: '/a' },
      { type: 'data', page: '/a', data: { n: 1 } },
    ]);
  });

  it('onState는 페이지를 붙여 알리고, close는 버블을 내린다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    const seen: unknown[] = [];
    p.overlay.onState((s) => seen.push(s));
    await p.overlay.open('/a');
    stateCb!({ permitted: true, shown: true, expanded: true, clickThrough: false });
    await p.overlay.setClickThrough(true);
    expect(b.overlay.setClickThrough).toHaveBeenCalledWith(true);
    await p.overlay.close();
    expect(b.overlay.hide).toHaveBeenCalled();
    expect(seen).toEqual([{ open: true, expanded: true, clickThrough: false, page: '/a' }]);
  });
});

describe('createAndroidOcr', () => {
  it('바이트를 base64로 넘기고 결과를 OcrResult로 바꾼다', async () => {
    const b = fakeBridge();
    const r = await createAndroidOcr(b).recognize(new Uint8Array([9, 8]), {
      rect: { x: 1, y: 1, width: 5, height: 5 },
    });
    expect(b.ocr.recognize).toHaveBeenCalledWith({
      data: bytesToBase64(new Uint8Array([9, 8])),
      rect: { x: 1, y: 1, width: 5, height: 5 },
    });
    expect(r.lines[0]).toMatchObject({ text: '스태미나', confidence: 80 });
  });
});
