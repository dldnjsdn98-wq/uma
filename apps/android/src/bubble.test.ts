import { describe, expect, it, vi } from 'vitest';
import { signal } from '@preact/signals';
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

const {
  badgeText,
  eventOnScreen,
  isImportsPause,
  isTrainingResume,
  isTrainingSaveEvent,
  syncColorMode,
  wireBubble,
} = await import('./bubble.ts');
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

describe('syncColorMode', () => {
  it('지금 색 모드를 넘기고 설정이 바뀌면 다시 넘긴다', () => {
    const mode = signal<'system' | 'light' | 'dark'>('dark');
    const setColorMode = vi.fn(async () => {});
    syncColorMode({ overlay: { setColorMode } } as unknown as AndroidBridge, () => mode.value);
    mode.value = 'light';
    expect(setColorMode.mock.calls).toEqual([['dark'], ['light']]);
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

  it('패널의 [이 이벤트 저장]을 training.saveUnknownEvent intent로 넘긴다(TRN-10)', () => {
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
    wireBubble(
      { overlay } as unknown as AndroidBridge,
      { overlay: { publish: vi.fn() } } as unknown as Platform,
    );
    sent.length = 0;
    panel({ type: 'training-save-event' });
    expect(sent).toEqual([['training.saveUnknownEvent', {}]]);
    expect(isTrainingSaveEvent({ type: 'imports-pause', paused: true })).toBe(false);
    expect(isTrainingSaveEvent(null)).toBe(false);
  });

  it('패널의 [다시 시작]을 training.setPaused({ paused: false })로 넘긴다(UI/UX #10)', () => {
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
    wireBubble(
      { overlay } as unknown as AndroidBridge,
      { overlay: { publish: vi.fn() } } as unknown as Platform,
    );
    sent.length = 0;
    panel({ type: 'training-resume' });
    expect(sent).toEqual([['training.setPaused', { paused: false }]]);
    expect(isTrainingResume({ type: 'training-save-event' })).toBe(false);
  });

  it('패널의 [AI에게 물어보기]를 누를 때만 training.askAi로 넘긴다(TRN-17)', () => {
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
    wireBubble(
      { overlay } as unknown as AndroidBridge,
      { overlay: { publish: vi.fn() } } as unknown as Platform,
    );
    sent.length = 0;
    panel({ type: 'ready' });
    expect(sent).toEqual([]);
    panel({ type: 'training-ask-ai' });
    expect(sent).toEqual([['training.askAi', {}]]);
  });
});

describe('이벤트 알림 방식(TRN-07)', () => {
  const ev = { v: 1, event: { title: '이벤트' } };
  const none = { v: 1, event: null };
  const setup = (prefs: { alert: 'expand' | 'badge' | 'vibrate'; collapseSec: number }) => {
    const overlay = {
      show: vi.fn(async () => true),
      setBadge: vi.fn(async () => {}),
      setExpanded: vi.fn(async () => {}),
      onMessage: vi.fn(() => () => {}),
    };
    const device = { vibrate: vi.fn(async () => {}) };
    const platform = wireBubble(
      { overlay, device } as unknown as AndroidBridge,
      { overlay: { publish: vi.fn() } } as unknown as Platform,
      () => prefs,
    );
    return { overlay, device, publish: platform.overlay!.publish };
  };

  it('기본(자동 펼침·접지 않음): 이벤트가 뜰 때 한 번 펼치고 배지 "!"', () => {
    vi.useFakeTimers();
    const { overlay, device, publish } = setup({ alert: 'expand', collapseSec: 0 });
    publish('training', ev);
    publish('training', ev);
    expect(overlay.setExpanded).toHaveBeenCalledTimes(1);
    expect(overlay.setExpanded).toHaveBeenLastCalledWith(true);
    expect(overlay.setBadge).toHaveBeenLastCalledWith('!');
    vi.advanceTimersByTime(60_000);
    expect(overlay.setExpanded).toHaveBeenCalledTimes(1);
    expect(device.vibrate).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('자동 접힘: 정한 시간이 지나면 접고, 새 이벤트면 다시 센다', () => {
    vi.useFakeTimers();
    const { overlay, publish } = setup({ alert: 'expand', collapseSec: 5 });
    publish('training', ev);
    vi.advanceTimersByTime(4000);
    publish('training', none);
    publish('training', ev);
    vi.advanceTimersByTime(4000);
    expect(overlay.setExpanded).not.toHaveBeenCalledWith(false);
    vi.advanceTimersByTime(1000);
    expect(overlay.setExpanded).toHaveBeenLastCalledWith(false);
    vi.useRealTimers();
  });

  it('배지만: 펼치지 않고 배지만, 진동: 펼치지 않고 짧게 진동', () => {
    const badge = setup({ alert: 'badge', collapseSec: 5 });
    badge.publish('training', ev);
    expect(badge.overlay.setExpanded).not.toHaveBeenCalled();
    expect(badge.overlay.setBadge).toHaveBeenLastCalledWith('!');
    expect(badge.device.vibrate).not.toHaveBeenCalled();
    const vib = setup({ alert: 'vibrate', collapseSec: 0 });
    vib.publish('training', ev);
    expect(vib.overlay.setExpanded).not.toHaveBeenCalled();
    expect(vib.device.vibrate).toHaveBeenCalledTimes(1);
    expect(vib.overlay.setBadge).toHaveBeenLastCalledWith('!');
  });

  it('데이터에 없는 이벤트(unknownEvent)도 이벤트로 알린다(설정한 방식 그대로)', () => {
    const unknown = { v: 1, event: null, unknownEvent: { title: '처음 보는 이벤트' } };
    const exp = setup({ alert: 'expand', collapseSec: 0 });
    exp.publish('training', unknown);
    expect(exp.overlay.setExpanded).toHaveBeenLastCalledWith(true);
    expect(exp.overlay.setBadge).toHaveBeenLastCalledWith('!');
    const vib = setup({ alert: 'vibrate', collapseSec: 0 });
    vib.publish('training', unknown);
    expect(vib.device.vibrate).toHaveBeenCalledTimes(1);
    expect(vib.overlay.setExpanded).not.toHaveBeenCalled();
    // 이벤트가 사라지면 배지도 지운다
    vib.publish('training', { v: 1, event: null });
    expect(vib.overlay.setBadge).toHaveBeenLastCalledWith(null);
    expect(eventOnScreen({ v: 1, event: null, unknownEvent: null })).toBe(false);
    expect(eventOnScreen({ v: 2, unknownEvent: { title: 'x' } })).toBeNull();
  });

  it('저장을 마친 이벤트는 배지를 지우고 다시 알리지 않는다. 다음 이벤트는 그대로 알린다', () => {
    const unknown = { v: 1, event: null, unknownEvent: { title: '처음 보는 이벤트' } };
    const saved = { v: 1, event: { title: '처음 보는 이벤트', mine: true, saved: true } };
    const { overlay, publish } = setup({ alert: 'expand', collapseSec: 0 });
    publish('training', unknown);
    publish('training', saved);
    expect(overlay.setBadge).toHaveBeenLastCalledWith(null);
    // 앱에서 저장하고 게임으로 돌아와 같은 화면을 다시 읽음
    publish('training', none);
    publish('training', saved);
    expect(overlay.setBadge).toHaveBeenLastCalledWith(null);
    expect(overlay.setExpanded).toHaveBeenCalledTimes(1);
    publish('training', none);
    publish('training', ev);
    expect(overlay.setBadge).toHaveBeenLastCalledWith('!');
    expect(overlay.setExpanded).toHaveBeenCalledTimes(2);
    // 나중에 다시 만난 내 기록(saved 없음)은 지금 규칙대로
    publish('training', none);
    publish('training', { v: 1, event: { title: '처음 보는 이벤트', mine: true } });
    expect(overlay.setBadge).toHaveBeenLastCalledWith('!');
    expect(overlay.setExpanded).toHaveBeenCalledTimes(3);
  });
});
