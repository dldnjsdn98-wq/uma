import { describe, expect, it, vi } from 'vitest';
import type { DesktopBridge } from './bridge.ts';
import type { OverlayState } from './types.ts';
import { createElectronPlatform } from './electron.ts';
import { createWebPlatform } from './web.ts';
import { subscribeOverlay, type ChannelFactory } from './overlay-channel.ts';

/** 같은 이름끼리 메시지를 나누는 가짜 BroadcastChannel(보낸 채널 자신은 받지 않음) */
function fakeChannels(): ChannelFactory {
  const all = new Map<string, Set<{ cbs: Set<(e: { data: unknown }) => void> }>>();
  return (name) => {
    const self = { cbs: new Set<(e: { data: unknown }) => void>() };
    const peers = all.get(name) ?? new Set();
    all.set(name, peers);
    peers.add(self);
    return {
      postMessage: (data) => {
        for (const p of peers) if (p !== self) for (const cb of p.cbs) cb({ data });
      },
      addEventListener: (_t, cb) => self.cbs.add(cb),
      removeEventListener: (_t, cb) => self.cbs.delete(cb),
      close: () => peers.delete(self),
    };
  };
}

const bridgeWith = (overlay?: DesktopBridge['overlay']) =>
  ({
    appVersion: '1',
    os: 'win32',
    packaged: false,
    capture: undefined,
    ...(overlay ? { overlay } : {}),
  }) as unknown as DesktopBridge;

describe('오버레이 창', () => {
  it('다리에 overlay가 있으면 overlayWindow 능력, 열기·클릭 통과를 main에 넘긴다', async () => {
    const overlay = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      state: vi.fn(async () => ({ open: true, clickThrough: false })),
      onState: vi.fn(() => () => {}),
    };
    const p = createElectronPlatform(bridgeWith(overlay), { overlayChannel: fakeChannels() });
    expect(p.has('overlayWindow')).toBe(true);
    expect(await p.overlay!.open('training', { clickThrough: true })).toBe(true);
    expect(overlay.open).toHaveBeenCalledWith('training', true, {});
    await p.overlay!.setClickThrough(false);
    expect(overlay.setClickThrough).toHaveBeenCalledWith(false);
    const seen: unknown[] = [];
    p.overlay!.onState((s) => seen.push(s));
    await Promise.resolve();
    expect(seen).toEqual([{ open: true, clickThrough: false }]);
  });

  it('접기·끌기·앱 창은 다리에 있을 때만 있고, 열 때의 접힘·포커스를 넘긴다(T15b)', async () => {
    const base = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      state: vi.fn(async () => ({ open: false, clickThrough: false })),
      onState: vi.fn(() => () => {}),
    };
    const old = createElectronPlatform(bridgeWith(base), { overlayChannel: fakeChannels() });
    expect(old.overlay!.setCollapsed).toBeUndefined();
    expect(old.overlay!.drag).toBeUndefined();
    expect(old.overlay!.showApp).toBeUndefined();
    const more = {
      ...base,
      setCollapsed: vi.fn(async () => {}),
      drag: vi.fn(async () => true),
      showApp: vi.fn(async () => {}),
    };
    const o = createElectronPlatform(bridgeWith(more), { overlayChannel: fakeChannels() }).overlay!;
    await o.open('training', { collapsed: true, inactive: true });
    expect(base.open).toHaveBeenCalledWith('training', false, { collapsed: true, inactive: true });
    await o.setCollapsed!(true);
    expect(more.setCollapsed).toHaveBeenCalledWith(true);
    expect(await o.drag!(false)).toBe(true);
    await o.showApp!(false);
    expect(more.showApp).toHaveBeenCalledWith(false);
  });

  it('늦게 온 첫 상태는 먼저 온 변화를 덮지 않고, 구독을 끊으면 알리지 않는다(D290)', async () => {
    let change: (s: OverlayState) => void = () => {};
    let answer: (s: OverlayState) => void = () => {};
    const overlay = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      state: vi.fn(() => new Promise<OverlayState>((done) => (answer = done))),
      onState: vi.fn((cb: (s: OverlayState) => void) => {
        change = cb;
        return () => {};
      }),
    };
    const p = createElectronPlatform(bridgeWith(overlay), { overlayChannel: fakeChannels() });
    const seen: unknown[] = [];
    p.overlay!.onState((s) => seen.push(s));
    await vi.waitFor(() => expect(overlay.state).toHaveBeenCalledTimes(1));
    change({ open: true, clickThrough: false });
    answer({ open: false, clickThrough: false });
    await new Promise((r) => setTimeout(r));
    expect(seen).toEqual([{ open: true, clickThrough: false }]);

    const late: unknown[] = [];
    const off = p.overlay!.onState((s) => late.push(s));
    await vi.waitFor(() => expect(overlay.state).toHaveBeenCalledTimes(2));
    off();
    answer({ open: true, clickThrough: false });
    await new Promise((r) => setTimeout(r));
    expect(late).toEqual([]);
  });

  it('이전 preload(다리에 overlay 없음)와 웹판에는 오버레이가 없다', () => {
    expect(createElectronPlatform(bridgeWith()).overlay).toBeUndefined();
    expect(createWebPlatform().has('overlayWindow')).toBe(false);
  });

  it('내용: 나중에 열린 오버레이도 hello로 마지막 값을 받는다', () => {
    const factory = fakeChannels();
    const overlay = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => {}),
      setClickThrough: vi.fn(async () => {}),
      state: vi.fn(async () => ({ open: false, clickThrough: false })),
      onState: vi.fn(() => () => {}),
    };
    const p = createElectronPlatform(bridgeWith(overlay), { overlayChannel: factory });
    p.overlay!.publish('training', { n: 1 });
    p.overlay!.publish('training', { n: 2 });
    const got: unknown[] = [];
    const off = subscribeOverlay('training', (d) => got.push(d), factory);
    expect(got).toEqual([{ n: 2 }]);
    p.overlay!.publish('training', { n: 3 });
    expect(got).toEqual([{ n: 2 }, { n: 3 }]);
    off();
    p.overlay!.publish('training', { n: 4 });
    expect(got).toHaveLength(2);
  });
});
