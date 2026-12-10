import { describe, expect, it } from 'vitest';
import type { OverlayState } from '@uma/platform';
import {
  createOverlayService,
  parseBounds,
  type Bounds,
  type OverlayWindowLike,
} from './overlay.ts';

function fakeWindow(bounds: Bounds) {
  const handlers: Record<string, (() => void)[]> = {};
  const w = {
    destroyed: false,
    ignore: null as boolean | null,
    top: false,
    shown: 0,
    bounds,
    isDestroyed: () => w.destroyed,
    show: () => void w.shown++,
    focus: () => {},
    close: () => {
      w.destroyed = true;
      for (const cb of handlers['closed'] ?? []) cb();
    },
    getBounds: () => w.bounds,
    setIgnoreMouseEvents: (on: boolean) => void (w.ignore = on),
    setAlwaysOnTop: (on: boolean) => void (w.top = on),
    on: (ev: string, cb: () => void) => void (handlers[ev] ??= []).push(cb),
    fire: (ev: string) => handlers[ev]?.forEach((cb) => cb()),
  };
  return w;
}

function setup(saved?: Bounds) {
  const states: OverlayState[] = [];
  const created: ReturnType<typeof fakeWindow>[] = [];
  let stored = saved;
  const svc = createOverlayService({
    create: (_page, b) => {
      const w = fakeWindow(b ?? { x: 0, y: 0, width: 340, height: 560 });
      created.push(w);
      return w as unknown as OverlayWindowLike;
    },
    bounds: () => stored,
    saveBounds: (b) => (stored = b),
    onState: (s) => states.push(s),
  });
  return { svc, states, created, stored: () => stored };
}

describe('오버레이 창 서비스', () => {
  it('알 수 없는 화면 이름은 열지 않는다', () => {
    const { svc, created } = setup();
    expect(svc.open('settings', false)).toBe(false);
    expect(svc.open(42, false)).toBe(false);
    expect(created).toHaveLength(0);
  });

  it('항상 위로 열고, 다시 열면 같은 창을 앞으로', () => {
    const { svc, created, states } = setup({ x: 10, y: 20, width: 300, height: 400 });
    expect(svc.open('training', false)).toBe(true);
    expect(svc.open('training', true)).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]!.top).toBe(true);
    expect(created[0]!.bounds).toEqual({ x: 10, y: 20, width: 300, height: 400 });
    expect(created[0]!.ignore).toBe(true);
    expect(states.at(-1)).toEqual({ open: true, clickThrough: true });
  });

  it('클릭 통과 전환, 닫히면 상태를 알리고 클릭 통과를 끈다', () => {
    const { svc, created, states } = setup();
    svc.open('training', false);
    svc.setClickThrough(true);
    expect(created[0]!.ignore).toBe(true);
    svc.setClickThrough('yes');
    expect(created[0]!.ignore).toBe(false);
    svc.close();
    expect(states.at(-1)).toEqual({ open: false, clickThrough: false });
    expect(svc.state()).toEqual({ open: false, clickThrough: false });
  });

  it('옮기거나 크기를 바꾸면 위치를 기억한다', () => {
    const { svc, created, stored } = setup();
    svc.open('training', false);
    created[0]!.bounds = { x: 5, y: 6, width: 320, height: 500 };
    created[0]!.fire('moved');
    expect(stored()).toEqual({ x: 5, y: 6, width: 320, height: 500 });
  });

  it('저장된 위치 검사', () => {
    expect(parseBounds({ x: 1.4, y: 2, width: 300, height: 400 })).toEqual({
      x: 1,
      y: 2,
      width: 300,
      height: 400,
    });
    expect(parseBounds({ x: 1, y: 2, width: 10, height: 400 })).toBeUndefined();
    expect(parseBounds({ x: 'a', y: 2, width: 300, height: 400 })).toBeUndefined();
    expect(parseBounds(null)).toBeUndefined();
  });
});
