import { describe, expect, it } from 'vitest';
import type { OverlayState } from '@uma/platform';
import {
  createOverlayService,
  fitBounds,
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

describe('화면 밖에 저장된 위치(D289)', () => {
  const main = { x: 0, y: 0, width: 1920, height: 1040 };
  const right = { x: 1920, y: 0, width: 1920, height: 1080 };
  const at = (x: number, y: number) => ({ x, y, width: 340, height: 560 });

  it('보이는 위치는 그대로 둔다(보조 모니터, 가장자리에 걸친 창 포함)', () => {
    expect(fitBounds(at(2100, 120), [main, right])).toEqual(at(2100, 120));
    expect(fitBounds(at(1800, 700), [main])).toEqual(at(1800, 700));
    expect(fitBounds(at(-200, 0), [main])).toEqual(at(-200, 0));
  });

  it('보조 모니터를 떼면 주 화면 안으로 옮긴다', () => {
    expect(fitBounds(at(2100, 120), [main])).toEqual(at(1580, 120));
    expect(fitBounds(at(-1500, 300), [main])).toEqual(at(0, 300));
    expect(fitBounds(at(100, 1500), [main])).toEqual(at(100, 480));
  });

  it('머리 줄을 잡을 수 없으면 옮긴다', () => {
    expect(fitBounds(at(100, -300), [main])).toEqual(at(100, 0));
    expect(fitBounds(at(1900, 100), [main])).toEqual(at(1580, 100));
  });

  it('작은 화면에서는 크기도 줄인다', () => {
    const small = { x: 0, y: 25, width: 800, height: 600 };
    expect(fitBounds({ x: 3000, y: 0, width: 900, height: 1200 }, [small])).toEqual(small);
  });
});
