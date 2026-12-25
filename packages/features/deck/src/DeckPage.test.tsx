// @vitest-environment jsdom
/** 덱 화면이 무엇을 기다리는지, 실패하면 무엇을 다시 시도하는지 */
import { signal, type Signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { GoalProfile } from '@uma/schema/goal';
import type { DeckState } from './store.ts';

const fake = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const of = (name: string) => fake.value[name] as never;
vi.mock('@uma/feature-goal/selectors', () => ({
  activeGoalAdjustments: { value: null },
  get activeGoalProfile() {
    return of('profile');
  },
  get goalProfileStatus() {
    return of('status');
  },
}));
vi.mock('@uma/feature-collection/selectors', async (original) => ({
  ...(await original<object>()),
  get ownership() {
    return of('ownership');
  },
}));
vi.mock('@uma/feature-shell/selectors', async (original) => ({
  ...(await original<object>()),
  get krCalibration() {
    return of('calibration');
  },
  /** 보정하면 예상일을 그날로 당긴다 */
  krDates: (d: { krEstimated: string | null }) => {
    const to = (of('calibration') as { value: string | null }).value;
    return to && d.krEstimated ? { ...d, krEstimated: to } : d;
  },
}));
vi.mock('./data.ts', () => ({ loadDeckData: () => (of('load') as () => Promise<unknown>)() }));
vi.mock('./actions.ts', () => ({
  save: () => {},
  get deckState() {
    return of('deckState');
  },
}));

import DeckPage from './DeckPage.tsx';
import { data, profile } from './fixture.test-util.ts';
import { DEFAULT_DECK_STATE } from './store.ts';

const load = vi.fn<() => Promise<unknown>>();
const retryOwnership = vi.fn();
let goal: ReturnType<typeof signal<GoalProfile | null>>;
let status: ReturnType<typeof signal<string>>;
let ready: ReturnType<typeof signal<boolean>>;
let ownershipError: ReturnType<typeof signal<unknown>>;
let loaded: ReturnType<typeof signal<boolean>>;
let ssr: Signal<Map<string, number>>;
let calibration: Signal<string | null>;

beforeEach(() => {
  load.mockReset().mockResolvedValue(data);
  retryOwnership.mockReset();
  goal = signal(profile);
  status = signal('ready');
  ready = signal(true);
  ownershipError = signal<unknown>(null);
  loaded = signal(true);
  const cards = new Set<string>();
  ssr = signal(new Map());
  calibration = signal<string | null>(null);
  fake.value = {
    profile: goal,
    status,
    calibration,
    load,
    deckState: { value: signal<DeckState>(DEFAULT_DECK_STATE), loaded },
    ownership: {
      ready,
      error: ownershipError,
      retry: retryOwnership,
      all: () => ({ cards, ssr: ssr.value }),
      hasSupport: (id: string) => ssr.value.has(id),
      supportLB: () => undefined,
    },
  };
});
afterEach(cleanup);

/** 화면을 바꾸고, 그 뒤 읽기 결과가 반영될 때까지 기다린다(effect는 act가 끝날 때 돈다) */
const step = async (change: () => void) => {
  await act(change);
  await act(() => new Promise<void>((r) => setTimeout(r, 0)));
};
const open = () =>
  step(() => void render(<DeckPage {...({} as Parameters<typeof DeckPage>[0])} />));
const click = (name: string, role = 'button') =>
  step(() => void fireEvent.click(screen.getByRole(role, { name })));
const waiting = () => screen.getByRole('status').textContent;

describe('덱 화면 상태', () => {
  it('데이터 → 목표 → 보유 → 설계 순으로 기다리는 것을 알리고, 다 되면 탭을 보여 준다', async () => {
    let finish = (_: unknown) => {};
    load.mockReturnValue(new Promise((r) => (finish = r)));
    goal.value = null;
    ready.value = false;
    loaded.value = false;
    await open();
    expect(waiting()).toBe('서포트·스킬 데이터를 불러오는 중');
    await step(() => finish(data));
    expect(waiting()).toBe('목표를 계산하는 중');
    await step(() => void (goal.value = profile));
    expect(waiting()).toBe('보유 목록을 불러오는 중');
    await step(() => void (ready.value = true));
    expect(waiting()).toBe('덱을 설계하는 중');
    await step(() => void (loaded.value = true));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('덱');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      '인자작 덱',
      '본육성 덱',
      '인자 비교',
      '성능 비교',
    ]);
  });

  it('데이터를 못 읽으면 다시 시도로 다시 읽는다', async () => {
    load.mockRejectedValueOnce(new Error('끊김'));
    await open();
    expect(screen.getByText('데이터를 불러오지 못했어요')).toBeTruthy();
    await click('다시 시도');
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('보유 데이터가 실패하면 보유 쪽을 다시 시도한다', async () => {
    ready.value = false;
    ownershipError.value = new Error('끊김');
    await open();
    expect(screen.getByText('보유 데이터를 불러오지 못했어요')).toBeTruthy();
    await click('다시 시도');
    expect(retryOwnership).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('목표가 없거나 계산에 실패하면 목표 화면으로 보낸다', async () => {
    status.value = 'none';
    await open();
    expect(screen.getByText('목표를 정하면 덱을 설계해요')).toBeTruthy();
    await step(() => void (status.value = 'error'));
    expect(screen.getByText('목표를 계산하지 못했어요')).toBeTruthy();
    await click('목표 정하기');
    expect(location.hash).toBe('#/goal');
  });

  describe('본육성 덱을 연 채로 바뀌면 칸 선택기에 바로 나온다(D234)', () => {
    /** 칸 선택기를 열어 나온 카드 이름 */
    const options = async (slot: number) => {
      const input = screen.getAllByRole('combobox')[slot]!;
      await step(() => input.focus());
      const names = screen.queryAllByRole('option').map((o) => o.textContent);
      await step(() => input.blur());
      return names.join();
    };
    const openMain = async (dates?: object) => {
      const { catalog } = data;
      const supports = catalog.supports.map((s) =>
        s.id === '30001' && dates ? { ...s, dates: { ...s.dates, ...dates } } : s,
      );
      load.mockResolvedValue({ ...data, catalog: { ...catalog, supports } });
      await open();
      await click('본육성 덱', 'tab');
    };

    it('보유를 바꿈', async () => {
      await openMain();
      expect(await options(0)).not.toContain('서포트30001');
      await step(() => void (ssr.value = new Map([['30001', 4]])));
      expect(await options(0)).toContain('서포트30001');
    });

    it('일정 보정을 늦게 읽음', async () => {
      await openMain({ krDate: null, krEstimated: '2999-01-01' });
      expect(await options(5)).not.toContain('서포트30001');
      await step(() => void (calibration.value = '2026-01-01'));
      expect(await options(5)).toContain('서포트30001');
    });
  });

  it('고른 탭은 화면을 나갔다 와도 남는다', async () => {
    await open();
    await click('인자 비교', 'tab');
    cleanup();
    await open();
    expect(screen.getByRole('tab', { name: '인자 비교' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });
});
