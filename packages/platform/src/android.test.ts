// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '@uma/core';
import type { AndroidBridge } from './android-bridge.ts';
import {
  ANDROID_CAPTURE_DEFAULTS,
  SAVE_CHUNK,
  createAndroidOcr,
  createAndroidPlatform,
} from './android.ts';

let panelMsg: ((m: unknown) => void) | null = null;
let stateCb:
  | ((s: { permitted: boolean; shown: boolean; expanded: boolean; clickThrough: boolean }) => void)
  | null = null;

function fakeBridge(
  over: { started?: boolean; overlayPermitted?: boolean; bubbleShown?: boolean } = {},
) {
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
      state: vi.fn(async () => ({
        permitted: true,
        shown: over.bubbleShown ?? false,
        expanded: false,
        clickThrough: false,
      })),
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
      vibrate: vi.fn(async () => {}),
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

  it('files.save: 큰 파일은 조각으로(위치 고르기 → 조각 순서대로 → 끝), 작은 파일은 한 번에', async () => {
    const b = fakeBridge();
    const chunks: Uint8Array[] = [];
    const device = Object.assign(b.device, {
      beginSave: vi.fn(async () => ({ token: 't1' })),
      writeChunk: vi.fn(async (r: { token: string; data: string }) => {
        chunks.push(base64ToBytes(r.data));
      }),
      endSave: vi.fn(async (r: { token: string; ok: boolean }) => ({ saved: r.ok })),
    });
    const p = createAndroidPlatform(b);
    const big = new Uint8Array(SAVE_CHUNK * 2 + 3).map((_, i) => i % 251);
    const r = await p.files.save({ suggestedName: 'b.zip', data: new Blob([big]) });
    expect(r).toEqual({ saved: true });
    expect(device.beginSave).toHaveBeenCalledWith({
      name: 'b.zip',
      mime: 'application/octet-stream',
    });
    expect(chunks.map((c) => c.length)).toEqual([SAVE_CHUNK, SAVE_CHUNK, 3]);
    // 100만 바이트가 넘어 toEqual로 통째로 비교하면 느리다: 어긋난 첫 자리만 찾는다
    const wrongAt = chunks.map((c, i) => c.findIndex((v, j) => v !== big[i * SAVE_CHUNK + j]));
    expect(wrongAt).toEqual([-1, -1, -1]);
    expect(device.endSave).toHaveBeenLastCalledWith({ token: 't1', ok: true });
    expect(device.saveFile).not.toHaveBeenCalled();
    // 작은 파일은 예전처럼 한 번에
    await p.files.save({ suggestedName: 's.zip', data: new Blob([new Uint8Array([1])]) });
    expect(device.saveFile).toHaveBeenCalledTimes(1);
  });

  it('files.save(조각): 마지막 닫기가 실패하면 취소가 아니라 오류로 알린다(D414)', async () => {
    const b = fakeBridge();
    const endSave = vi.fn(() => Promise.reject(new Error('저장하지 못했어요')));
    Object.assign(b.device, {
      beginSave: vi.fn(async () => ({ token: 't3' })),
      writeChunk: vi.fn(async () => {}),
      endSave,
    });
    const data = new Blob([new Uint8Array(SAVE_CHUNK + 1)]);
    await expect(createAndroidPlatform(b).files.save({ suggestedName: 'x', data })).rejects.toThrow(
      '저장하지 못했어요',
    );
    expect(endSave).toHaveBeenCalledTimes(1);
  });

  it('files.save(조각): 취소면 saved=false, 중간 실패면 ok=false로 닫고(반쯤 쓴 파일 지움) 오류', async () => {
    const big = new Blob([new Uint8Array(SAVE_CHUNK + 1)]);
    const cancelled = fakeBridge();
    Object.assign(cancelled.device, {
      beginSave: vi.fn(async () => ({})),
      writeChunk: vi.fn(),
      endSave: vi.fn(),
    });
    expect(
      await createAndroidPlatform(cancelled).files.save({ suggestedName: 'x', data: big }),
    ).toEqual({ saved: false });
    const failing = fakeBridge();
    const d = Object.assign(failing.device, {
      beginSave: vi.fn(async () => ({ token: 't2' })),
      writeChunk: vi.fn(async () => {
        throw new Error('disk full');
      }),
      endSave: vi.fn(async () => ({ saved: false })),
    });
    await expect(
      createAndroidPlatform(failing).files.save({ suggestedName: 'x', data: big }),
    ).rejects.toThrow('disk full');
    expect(d.endSave).toHaveBeenCalledWith({ token: 't2', ok: false });
  });

  it('notify는 네이티브로', async () => {
    const b = fakeBridge();
    expect(await createAndroidPlatform(b).notify({ title: 't' })).toBe(true);
    expect(b.device.notify).toHaveBeenCalledWith({ title: 't' });
  });
});

describe('overlay(Platform.overlay, 버블 + 패널)', () => {
  it('open: 버블을 띄우고 클릭 통과를 맞춘 뒤 패널을 펼친다. 권한이 없으면 false', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    expect(p.has('overlayWindow')).toBe(true);
    expect(await p.overlay!.open('training', { clickThrough: true })).toBe(true);
    expect(b.overlay.setClickThrough).toHaveBeenCalledWith(true);
    expect(b.overlay.setExpanded).toHaveBeenCalledWith(true);
    const denied = createAndroidPlatform(fakeBridge({ overlayPermitted: false }));
    expect(await denied.overlay!.open('training')).toBe(false);
  });

  it('publish는 바로 보내고, 패널이 ready를 보내면 마지막 값을 다시 보낸다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    p.overlay!.publish('training', { n: 1 });
    p.overlay!.publish('training', { n: 2 });
    expect(b.overlay.post).toHaveBeenLastCalledWith({
      type: 'data',
      page: 'training',
      data: { n: 2 },
    });
    b.overlay.post.mockClear();
    panelMsg!({ type: 'ready' });
    panelMsg!({ type: 'other' });
    expect(b.overlay.post.mock.calls.map((c) => c[0])).toEqual([
      { type: 'data', page: 'training', data: { n: 2 } },
    ]);
  });

  it('onState는 open = 버블 표시로 알리고, close는 버블을 내린다', async () => {
    const b = fakeBridge();
    const p = createAndroidPlatform(b);
    const seen: unknown[] = [];
    p.overlay!.onState((s) => seen.push(s));
    stateCb!({ permitted: true, shown: true, expanded: false, clickThrough: true });
    await p.overlay!.close();
    expect(b.overlay.hide).toHaveBeenCalled();
    // 패널의 닫기·버블 닫기로 네이티브가 버블을 내리면 open:false로 알린다(육성 화면 버튼이 [오버레이 열기]로 돌아간다)
    stateCb!({ permitted: true, shown: false, expanded: false, clickThrough: true });
    expect(seen).toEqual([
      { open: true, clickThrough: true },
      { open: false, clickThrough: true },
    ]);
  });
});

describe('overlay.onState 첫 상태', () => {
  it('구독하자마자 지금 상태를 한 번 알린다(폰 준비에서 먼저 띄운 버블)', async () => {
    const p = createAndroidPlatform(fakeBridge({ bubbleShown: true }));
    const seen: unknown[] = [];
    p.overlay!.onState((s) => seen.push(s));
    await vi.waitFor(() => expect(seen).toEqual([{ open: true, clickThrough: false }]));
  });

  it('첫 상태가 오기 전에 구독을 끊으면 알리지 않는다(D290)', async () => {
    const p = createAndroidPlatform(fakeBridge({ bubbleShown: true }));
    const seen: unknown[] = [];
    p.overlay!.onState((s) => seen.push(s))();
    await new Promise((r) => setTimeout(r));
    expect(seen).toEqual([]);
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
