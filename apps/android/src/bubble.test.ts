import { describe, expect, it, vi } from 'vitest';
import { signal } from '@preact/signals';
import type { AndroidBridge, Platform } from '@uma/platform';

const found = vi.hoisted(() => ({ value: { running: false, count: 0 } }));
const sent = vi.hoisted(() => [] as unknown[]);
const answer = vi.hoisted(() => ({ next: async (): Promise<unknown> => ({ saved: 0 }) }));
vi.mock('@uma/feature-import/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const s = signal(found.value);
  const st = signal<unknown>({ running: false });
  const kind = signal<string | null>(null);
  const epoch = signal(0);
  return {
    liveScreen: kind,
    __screen: (v: string | null) => (kind.value = v),
    liveFound: s,
    liveStatus: st,
    liveEpoch: epoch,
    __clear: () => void epoch.value++,
    __set: (v: { running: boolean; count: number }) => (s.value = v),
    __status: (v: unknown) => (st.value = v),
  };
});
vi.mock('@uma/runtime', () => ({
  intents: {
    send: async (name: string, payload: unknown) => {
      sent.push([name, payload]);
      return answer.next();
    },
  },
}));

const { ownOutcome, badgeText, panelIntent, syncColorMode, wireBubble } =
  await import('./bubble.ts');
const { AWAY_MS } = await import('./training-now.ts');
const { eventOnScreen } = await import('./event-on-screen.ts');
const sel = (await import('@uma/feature-import/selectors')) as unknown as {
  __set: (v: { running: boolean; count: number }) => void;
  __status: (v: unknown) => void;
  __screen: (v: string | null) => void;
  __clear: () => void;
};

describe('badgeText', () => {
  it('보유 발견 수가 먼저, 없으면 이벤트 표시, 둘 다 없으면 지운다', () => {
    expect(badgeText({ found: 12, event: true, training: false })).toBe('12');
    expect(badgeText({ found: 0, event: true, training: false })).toBe('!');
    expect(badgeText({ found: 0, event: false, training: false })).toBeNull();
  });

  it('육성 화면을 읽는 동안에는 숫자를 보이지 않는다(T28 G3)', () => {
    expect(badgeText({ found: 12, event: true, training: true })).toBe('!');
    expect(badgeText({ found: 12, event: false, training: true })).toBeNull();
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

  it('인식을 준비하는 사이 알림의 [중지]로 끝난 공유는 버블을 다시 띄우지 않는다(D493)', async () => {
    // 네이티브(OverlayPlugin.show)처럼: whileCapturing이면 지금 공유가 이어질 때만 띄운다
    const phone = { sharing: true, bubble: true };
    const overlay = {
      show: vi.fn(async (o?: { whileCapturing?: boolean }) => {
        if (o?.whileCapturing && !phone.sharing) return false;
        return (phone.bubble = true);
      }),
      setBadge: vi.fn(async () => {}),
    };
    wireBubble({ overlay } as unknown as AndroidBridge, {} as Platform);
    Object.assign(phone, { sharing: false, bubble: false }); // 이름 사전을 읽는 사이 [중지]
    sel.__set({ running: true, count: 0 }); // 늦게 인식이 켜졌다가
    sel.__set({ running: false, count: 0 }); // 끝난 것을 안다
    await Promise.resolve();
    expect(overlay.show).toHaveBeenCalledTimes(1);
    expect(phone.bubble).toBe(false);
    // 공유가 이어지면 전처럼 띄운다
    phone.sharing = true;
    sel.__set({ running: true, count: 0 });
    await Promise.resolve();
    expect(phone.bubble).toBe(true);
    sel.__set({ running: false, count: 0 });
  });
});

describe('육성 화면을 읽는 동안(T28 G3·G4)', () => {
  it('배지는 `!`만, 가져오기 카드에는 같은 판단을 넘긴다. 육성을 나가 목록을 읽으면 숫자로 돌아온다', () => {
    vi.useFakeTimers();
    const overlay = {
      show: async () => true,
      setBadge: vi.fn(async () => {}),
      setExpanded: async () => {},
      onMessage: () => () => {},
    };
    const publish = vi.fn();
    const platform = wireBubble(
      { overlay } as unknown as AndroidBridge,
      { overlay: { publish } } as unknown as Platform,
    );
    const training = (event: unknown = null, live = 'on') =>
      platform.overlay!.publish('training', { v: 1, live, event });
    const badge = () => (overlay.setBadge.mock.calls as unknown[][]).at(-1)![0];
    const card = () => publish.mock.calls.findLast(([page]) => page === 'imports')![1].training;
    sel.__status({ running: true });
    sel.__set({ running: true, count: 31 });
    sel.__screen('training-hud');
    expect([badge(), card()]).toEqual(['31', undefined]); // 육성 도우미가 꺼져 있다
    training();
    expect([badge(), card()]).toEqual([null, true]);
    training({ title: '이벤트' });
    expect(badge()).toBe('!');
    // 잠깐 못 알아보거나 육성 중에도 여는 화면이어도 오가지 않는다
    const before = overlay.setBadge.mock.calls.length;
    for (const kind of ['other', 'training-event', 'support-detail', 'other', 'training-hud']) {
      sel.__screen(kind);
      vi.advanceTimersByTime(20_000);
    }
    expect(overlay.setBadge.mock.calls.length).toBe(before);
    training();
    sel.__screen('owned-cards');
    expect([badge(), card()]).toEqual(['31', undefined]);
    // 모르는 화면이 길게 이어져도 육성으로 둔다(D470). 나가서 인자 화면을 보면 숫자로 돌아온다
    sel.__screen('training-hud');
    sel.__screen('other');
    sel.__screen(null);
    vi.advanceTimersByTime(10 * 60_000);
    expect([badge(), card()]).toEqual([null, true]);
    sel.__screen('other');
    vi.advanceTimersByTime(AWAY_MS);
    expect(badge()).toBeNull();
    sel.__screen('factor-detail');
    expect([badge(), card()]).toEqual(['31', undefined]);
    // 이벤트의 창이 인자 화면으로 읽혀도 그대로다(D469)
    sel.__screen('training-event');
    sel.__screen('factor-detail');
    expect([badge(), card()]).toEqual([null, true]);
    sel.__screen('training-hud');
    training(null, 'off');
    expect(badge()).toBe('31');
    // 끊었다가 다시 연결하면 앞의 육성을 잊는다
    training();
    expect(badge()).toBeNull();
    sel.__screen(null);
    sel.__set({ running: false, count: 0 });
    sel.__set({ running: true, count: 31 });
    expect(badge()).toBe('31');
    sel.__screen(null);
    sel.__set({ running: false, count: 0 });
    sel.__status({ running: false });
    vi.useRealTimers();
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
    expect(publish).toHaveBeenLastCalledWith('imports', { running: false, outcome: null });
    sel.__status({ running: true, screen: '보유 우마무스메 목록' });
    expect(publish).toHaveBeenLastCalledWith('imports', {
      running: true,
      screen: '보유 우마무스메 목록',
      outcome: null,
    });
    panel({ type: 'imports-pause', paused: true });
    expect(sent).toEqual([['imports.setPaused', { paused: true }]]);
  });
});

describe('패널의 단추 → intent', () => {
  it.each([
    [{ type: 'imports-pause', paused: false }, 'imports.setPaused', { paused: false }],
    [{ type: 'imports-apply' }, 'imports.applyFactors', {}],
    [{ type: 'imports-undo' }, 'imports.undoApplyFactors', {}],
    [{ type: 'training-save-event' }, 'training.saveUnknownEvent', {}],
    [{ type: 'training-resume' }, 'training.setPaused', { paused: false }],
    [{ type: 'training-ask-ai' }, 'training.askAi', {}],
    [
      { type: 'training-action', action: 'result-send:abc' },
      'training.overlayAction',
      { type: 'result-send:abc' },
    ],
  ])('%o', async (message, name, payload) => {
    sent.length = 0;
    await panelIntent(message)!();
    expect(sent).toEqual([[name, payload]]);
  });

  it.each([
    [null],
    ['imports-apply'],
    [{}],
    [{ type: 'ready' }],
    [{ type: 'delete-all' }],
    [{ type: 'imports-pause', paused: 'yes' }],
    [{ type: 'training-action' }],
    [{ type: 'training-action', action: '' }],
    [{ type: 'training-action', action: { type: 'x' } }],
    [{ type: 'training-action', action: 'x'.repeat(201) }],
  ])('모르는 것은 버린다: %o', (message) => {
    expect(panelIntent(message)).toBeNull();
  });
});

describe('버블에서 본인 인자 저장·되돌리기(T19b)', () => {
  const press = (type: string) => panelIntent({ type })!();
  const own = (ready: number, check = 0) =>
    sel.__status({ running: true, own: { name: null, ready, check } });

  it('결과와 뺀 줄 수를 남기고, 하는 동안 또 누르거나 되돌려도 한 번만 보낸다', async () => {
    sent.length = 0;
    own(7, 2);
    let done: (v: unknown) => void = () => {};
    answer.next = () => new Promise((r) => (done = r));
    const first = press('imports-apply');
    await press('imports-apply');
    await press('imports-undo');
    expect(sent).toHaveLength(1);
    own(0);
    done({ saved: 7, individualIds: ['a'] });
    await first;
    const { id, ...rest } = ownOutcome.value!;
    expect(rest).toEqual({
      did: 'apply',
      ok: true,
      count: 7,
      skipped: 2,
      partial: false,
      edited: false,
      kept: 0,
      left: 0,
    });
    own(3);
    answer.next = async () => ({ saved: 0, individualIds: [], edited: true });
    await press('imports-apply');
    expect(ownOutcome.value).toMatchObject({ id: id + 1, count: 0, edited: true, left: 3 });
    answer.next = async () => ({ saved: 3, individualIds: ['b'], failed: true });
    await press('imports-apply');
    expect(ownOutcome.value).toMatchObject({ count: 3, partial: true });
    answer.next = async () => ({ removed: 1, kept: 1 });
    await press('imports-undo');
    expect(ownOutcome.value).toMatchObject({ did: 'undo', count: 1, kept: 1, skipped: 0 });
  });

  it('하지 못하면 그렇게 남기고, 인식을 끝내면 결과를 지운다', async () => {
    answer.next = () => Promise.reject(new Error('x'));
    await press('imports-apply');
    expect(ownOutcome.value).toMatchObject({ did: 'apply', ok: false });
    await press('imports-undo');
    expect(ownOutcome.value).toMatchObject({ did: 'undo', ok: false });
    const overlay = { show: async () => true, setBadge: async () => {} };
    wireBubble({ overlay } as unknown as AndroidBridge, {} as Platform);
    sel.__set({ running: true, count: 0 });
    sel.__set({ running: false, count: 0 });
    expect(ownOutcome.value).toBeNull();
  });

  it('목록을 비우면 앞의 결과를 거두고, 비우기 전에 누른 저장의 결과도 남기지 않는다(D480)', async () => {
    const overlay = { show: async () => true, setBadge: async () => {} };
    wireBubble({ overlay } as unknown as AndroidBridge, {} as Platform);
    own(3);
    answer.next = async () => ({ saved: 0, individualIds: [], edited: true });
    await press('imports-apply');
    const { id } = ownOutcome.value!;
    sel.__clear();
    expect(ownOutcome.value).toBeNull();
    let done: (v: unknown) => void = () => {};
    answer.next = () => new Promise((r) => (done = r));
    const late = press('imports-apply');
    sel.__clear();
    done({ saved: 3, individualIds: ['a'] });
    await late;
    expect(ownOutcome.value).toBeNull();
    // 번호는 이어진다: 카드가 앞서 닫은 결과와 헷갈리지 않게
    answer.next = async () => ({ saved: 3, individualIds: ['b'] });
    await press('imports-apply');
    expect(ownOutcome.value!.id).toBeGreaterThan(id);
  });

  it('기다리는 사이 인식을 끝내면 늦은 결과를 남기지 않고, 다음에는 다시 누를 수 있다(D457)', async () => {
    own(7);
    ownOutcome.value = null;
    let done: (v: unknown) => void = () => {};
    answer.next = () => new Promise((r) => (done = r));
    const late = press('imports-apply');
    sel.__status({ running: false });
    done({ saved: 7, individualIds: ['a'] });
    await late;
    expect(ownOutcome.value).toBeNull();
    own(3);
    answer.next = async () => ({ saved: 3, individualIds: ['b'] });
    await press('imports-apply');
    expect(ownOutcome.value).toMatchObject({ did: 'apply', count: 3 });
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
