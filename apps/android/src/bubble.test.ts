import { describe, expect, it, vi } from 'vitest';
import type { AndroidBridge, Platform } from '@uma/platform';

const found = vi.hoisted(() => ({ value: { running: false, count: 0 } }));
vi.mock('@uma/feature-import/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const s = signal(found.value);
  return {
    liveFound: s,
    __set: (v: { running: boolean; count: number }) => (s.value = v),
  };
});

const { badgeText, wireBubble } = await import('./bubble.ts');
const sel = (await import('@uma/feature-import/selectors')) as unknown as {
  __set: (v: { running: boolean; count: number }) => void;
};

describe('badgeText', () => {
  it('보유 발견 수가 먼저, 없으면 이벤트 표시, 둘 다 없으면 지운다', () => {
    expect(badgeText({ found: 12, event: true })).toBe('12');
    expect(badgeText({ found: 0, event: true })).toBe('!');
    expect(badgeText({ found: 0, event: false })).toBeNull();
  });
});

describe('wireBubble', () => {
  it('화면을 읽기 시작하면 발견 0건이어도 버블을 띄우고, 발견 수는 배지로', () => {
    const overlay = {
      show: vi.fn(async () => true),
      setBadge: vi.fn(async () => {}),
      setExpanded: vi.fn(async () => {}),
    };
    wireBubble({ overlay } as unknown as AndroidBridge, {} as Platform);
    expect(overlay.show).not.toHaveBeenCalled();
    sel.__set({ running: true, count: 0 });
    expect(overlay.show).toHaveBeenCalledTimes(1);
    expect(overlay.setBadge).toHaveBeenLastCalledWith(null);
    sel.__set({ running: true, count: 3 });
    expect(overlay.show).toHaveBeenCalledTimes(1);
    expect(overlay.setBadge).toHaveBeenLastCalledWith('3');
    sel.__set({ running: false, count: 3 });
    expect(overlay.setBadge).toHaveBeenLastCalledWith(null);
  });
});
