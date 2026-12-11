import { describe, expect, it, vi } from 'vitest';
import type { AndroidBridge, Platform } from '@uma/platform';

const found = vi.hoisted(() => ({ value: { running: false, count: 0 } }));
const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('@uma/feature-import/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const s = signal(found.value);
  const st = signal<unknown>({ running: false });
  return {
    liveFound: s,
    liveStatus: st,
    __set: (v: { running: boolean; count: number }) => (s.value = v),
    __status: (v: unknown) => (st.value = v),
  };
});
vi.mock('@uma/runtime', () => ({
  intents: { send: async (name: string, payload: unknown) => void sent.push([name, payload]) },
}));

const { badgeText, isImportsPause, wireBubble } = await import('./bubble.ts');
const sel = (await import('@uma/feature-import/selectors')) as unknown as {
  __set: (v: { running: boolean; count: number }) => void;
  __status: (v: unknown) => void;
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

describe('가져오기 카드 연결', () => {
  it('인식 상태를 패널(imports)로 보내고, 카드의 일시정지를 intent로 넘긴다', () => {
    let panel: (m: unknown) => void = () => {};
    const overlay = {
      show: vi.fn(async () => true),
      setBadge: vi.fn(async () => {}),
      setExpanded: vi.fn(async () => {}),
      onMessage: vi.fn((cb: (m: unknown) => void) => {
        panel = cb;
        return () => {};
      }),
    };
    const publish = vi.fn();
    wireBubble(
      { overlay } as unknown as AndroidBridge,
      {
        overlay: { publish },
      } as unknown as Platform,
    );
    expect(publish).toHaveBeenLastCalledWith('imports', { running: false });
    sel.__status({ running: true, screen: '보유 우마무스메 목록' });
    expect(publish).toHaveBeenLastCalledWith('imports', {
      running: true,
      screen: '보유 우마무스메 목록',
    });
    panel({ type: 'imports-pause', paused: true });
    panel({ type: 'imports-pause', paused: 'yes' });
    expect(sent).toEqual([['imports.setPaused', { paused: true }]]);
    expect(isImportsPause({ type: 'ready' })).toBe(false);
  });
});
