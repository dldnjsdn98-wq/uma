// @vitest-environment jsdom
/** 덱 화면이 무엇을 기다리는지, 실패하면 무엇을 다시 시도하는지 */
import { signal, type Signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type * as DeckDomain from '@uma/domain/deck';
import { bestDeck, otherDecks, type DeckSearch, type DeckSearchResult } from '@uma/domain/deck';
import type { TrainingEvent } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { Design } from './model.ts';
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
  get includeUnreleased() {
    return of('upcoming');
  },
  /** 보정하면 예상일을 그날로 당긴다 */
  krDates: (d: { krEstimated: string | null }) => {
    const to = (of('calibration') as { value: string | null }).value;
    return to && d.krEstimated ? { ...d, krEstimated: to } : d;
  },
}));
vi.mock('./data.ts', async (original) => ({
  ...(await original<object>()),
  loadDeckData: () => (of('load') as () => Promise<unknown>)(),
  knownSupportEvents: (ids: string[]) =>
    ids.length ? null : { byCard: new Map(), attribution: null },
  loadSupportEvents: (ids: string[]) => (of('events') as (ids: string[]) => Promise<unknown>)(ids),
}));
const rememberShown = vi.hoisted(() => vi.fn());
vi.mock('./shown.ts', () => ({ rememberShown }));
vi.mock('@uma/workers', () => ({
  createWorkerClient: () => ({
    call: (name: string, input: unknown) =>
      (of(name) as (input: unknown) => Promise<unknown>)(input),
    terminate: () => {},
  }),
}));
/** 화면에서 찾을 때만 살펴볼 양을 넘긴 것으로 한다 */
const giveUp = vi.hoisted(() => ({ value: false }));
vi.mock('@uma/domain/deck', async (original) => {
  const real = await original<typeof DeckDomain>();
  return {
    ...real,
    designFactorDeck: (...args: Parameters<typeof real.designFactorDeck>) => {
      const d = real.designFactorDeck(...args);
      return giveUp.value && !args[2] ? { ...d, proven: false, slots: d.slots.map(() => null) } : d;
    },
  };
});
const saveSpy = vi.hoisted(() => vi.fn((_: unknown) => Promise.resolve(true)));
vi.mock('./actions.ts', () => ({
  save: saveSpy,
  withChosen: (all: DeckState['chosen'], id: string, deck: DeckState['chosen'][string] | null) =>
    deck ? { ...all, [id]: deck } : {},
  get deckState() {
    return of('deckState');
  },
}));

import DeckPage from './DeckPage.tsx';
import { data, profile } from './fixture.test-util.ts';
import { DEFAULT_DECK_STATE } from './store.ts';
import { deckTab } from './view.ts';

const load = vi.fn<() => Promise<unknown>>();
const loadEvents = vi.fn<(ids: string[]) => Promise<unknown>>();
const others = vi.fn<(s: { search: DeckSearch; first: DeckSearchResult }) => Promise<unknown>>();
const best = vi.fn<(s: DeckSearch) => Promise<unknown>>();
let state: Signal<DeckState>;
const retryOwnership = vi.fn();
let goal: ReturnType<typeof signal<GoalProfile | null>>;
let status: ReturnType<typeof signal<string>>;
let ready: ReturnType<typeof signal<boolean>>;
let ownershipError: ReturnType<typeof signal<unknown>>;
let loaded: ReturnType<typeof signal<boolean>>;
let ssr: Signal<Map<string, number>>;
let calibration: Signal<string | null>;
let upcoming: Signal<boolean>;

beforeEach(() => {
  load.mockReset().mockResolvedValue(data);
  retryOwnership.mockReset();
  rememberShown.mockReset();
  loadEvents.mockReset().mockResolvedValue({ byCard: new Map(), attribution: null });
  others.mockReset().mockReturnValue(new Promise(() => {}));
  best.mockReset().mockReturnValue(new Promise(() => {}));
  giveUp.value = false;
  state = signal<DeckState>(DEFAULT_DECK_STATE);
  goal = signal(profile);
  status = signal('ready');
  ready = signal(true);
  ownershipError = signal<unknown>(null);
  loaded = signal(true);
  const cards = new Set<string>();
  ssr = signal(new Map());
  calibration = signal<string | null>(null);
  upcoming = signal(false);
  fake.value = {
    profile: goal,
    status,
    calibration,
    upcoming,
    load,
    deckState: { value: state, loaded },
    events: loadEvents,
    best,
    others,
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

describe('주소로 탭 고르기', () => {
  const at = (subpath: string) => <DeckPage {...({ subpath } as Parameters<typeof DeckPage>[0])} />;
  const tab = () => screen.getByRole('tab', { selected: true }).textContent;
  afterEach(() => void (deckTab.value = 'factor'));

  it('`/deck/main`은 본육성 덱, `/deck/factor`는 인자작 덱을 열고, `/deck`은 보던 탭 그대로다', async () => {
    deckTab.value = 'factor';
    let view!: ReturnType<typeof render>;
    await step(() => void (view = render(at('main'))));
    expect(tab()).toBe('본육성 덱');
    await step(() => view.rerender(at('')));
    expect(tab()).toBe('본육성 덱');
    await step(() => view.rerender(at('factor')));
    expect(tab()).toBe('인자작 덱');
    await step(() => view.rerender(at('toString')));
    expect(tab()).toBe('인자작 덱');
  });

  it('탭을 연 뒤 주소는 `/deck`이 되어, 옮긴 탭이 화면을 다시 열어도 남는다', async () => {
    location.hash = '#/deck/main';
    const steps = history.length;
    await step(() => void render(at('main')));
    expect(location.hash).toBe('#/deck');
    expect(history.length).toBe(steps);
    await click('인자작 덱', 'tab');
    expect(tab()).toBe('인자작 덱');
    cleanup();
    await step(() => void render(at('')));
    expect(tab()).toBe('인자작 덱');
  });
});

describe('덱 화면 상태', () => {
  it('데이터 → 목표 → 보유 → 설계 순으로 기다리는 것을 알리고, 다 되면 탭을 보여 준다', async () => {
    let finish = (_: unknown) => {};
    load.mockReturnValue(new Promise((r) => (finish = r)));
    goal.value = null;
    ready.value = false;
    loaded.value = false;
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('덱');
    expect(waiting()).toBe('카드와 스킬 자료를 불러오고 있어요');
    await step(() => finish(data));
    expect(waiting()).toBe('목표에 맞는 스킬을 고르고 있어요');
    await step(() => void (goal.value = profile));
    expect(waiting()).toBe('보유한 카드를 불러오고 있어요');
    await step(() => void (ready.value = true));
    expect(waiting()).toBe('덱을 짜고 있어요');
    await step(() => void (loaded.value = true));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('챙길 수 있어요');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      '인자작 덱',
      '본육성 덱',
      '비교',
    ]);
  });

  it('데이터를 못 읽으면 다시 시도로 다시 읽는다', async () => {
    load.mockRejectedValueOnce(new Error('끊김'));
    await open();
    expect(screen.getByText('카드와 스킬 자료를 불러오지 못했어요')).toBeTruthy();
    await click('다시 시도');
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('보유 데이터가 실패하면 보유 쪽을 다시 시도한다', async () => {
    ready.value = false;
    ownershipError.value = new Error('끊김');
    await open();
    expect(screen.getByText('보유한 카드를 불러오지 못했어요')).toBeTruthy();
    await click('다시 시도');
    expect(retryOwnership).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('목표가 없거나 계산에 실패하면 목표 화면으로 보낸다', async () => {
    status.value = 'none';
    await open();
    expect(screen.getByText('목표를 정하면 덱을 골라 드려요')).toBeTruthy();
    await step(() => void (status.value = 'error'));
    expect(screen.getByText('목표를 계산하지 못했어요')).toBeTruthy();
    await click('목표 정하기');
    expect(location.hash).toBe('#/goal');
  });

  describe('본육성 덱을 연 채로 바뀌면 칸 선택기에 바로 나온다(D234)', () => {
    /** 칸 선택기를 열어 나온 카드 이름 */
    const options = async (slot: number) => {
      await step(() => {
        const tray = within(screen.getByRole('list', { name: '본육성 덱' }));
        fireEvent.click(tray.getAllByRole('button')[slot]!);
      });
      const input = screen.getByRole('combobox');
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

  describe('이벤트 선택지(함께 고를 수 없는 스킬)', () => {
    /** 30001이 한 이벤트의 두 선택지로 스킬 1·4를 준다. 30002는 이벤트로 스킬 2만 준다 */
    const events = ({ id, skills }: { id: string; skills: string[] }) =>
      [
        {
          id: `s${id}-1`,
          nameKo: `갈림길 ${id}`,
          step: null,
          condition: null,
          jpRef: null,
          choices: skills.map((skillId, index) => ({
            index,
            label: `선택 ${skillId}`,
            kind: 'choice',
            outcomes: [
              {
                when: null,
                raw: [],
                rewards: [{ type: 'skillHint', skillId, nameKo: '', hintLv: 3 }],
              },
            ],
          })),
        },
      ] as unknown as TrainingEvent[];
    const all = new Map([
      ['30001', events({ id: '30001', skills: ['1', '4'] })],
      ['30002', events({ id: '30002', skills: ['2'] })],
    ]);
    const answer = async (ids: string[]) => ({
      byCard: new Map(ids.flatMap((id) => (all.has(id) ? [[id, all.get(id)!]] : []))),
      attribution: '출처',
    });
    beforeEach(() => {
      deckTab.value = 'factor';
      loadEvents.mockImplementation(answer);
      const { catalog } = data;
      const own: Record<string, string[]> = { '30001': ['1', '4'], '30002': ['2'] };
      const supports = catalog.supports.map((s) =>
        own[s.id] ? { ...s, hintSkills: [], eventSkills: own[s.id]! } : s,
      );
      const support = (id: string) => supports.find((s) => s.id === id);
      const skillOptions = new Map([['30001', [['1'], ['4']]]]);
      load.mockResolvedValue({ ...data, skillOptions, catalog: { ...catalog, supports, support } });
      ssr.value = new Map([
        ['30001', 4],
        ['30002', 4],
      ]);
    });
    const remembered = () => rememberShown.mock.lastCall![2] as Design;
    const coverage = () => screen.getByRole('heading', { level: 1 }).textContent;

    /** 덱을 찾고, 덱 카드의 선택지가 `n`개 정해질 때까지 */
    const openWith = async (n: number) => {
      await open();
      await vi.waitFor(async () => {
        await step(() => {});
        expect(remembered().choices).toHaveLength(n);
      });
    };

    it('함께 얻는 스킬만 세고, 고를 선택지는 덱에 든 카드의 이벤트만 읽어 정한다', async () => {
      await openWith(2);
      expect(loadEvents.mock.calls.map(([ids]) => ids)).toEqual([['30001', '30002']]);
      // 스킬 1과 4는 함께 얻지 못한다: 1·2·3
      expect(coverage()).toContain('핵심 스킬 4개 중\n3개를');
      await click('고를 이벤트 선택지 1개');
      expect(screen.getAllByRole('button', { name: '선택지 1' })).toHaveLength(1);
      // 1과 4 중 목표 점수가 높은 1을 고른다
      expect(remembered().choices).toEqual([
        { cardId: '30001', eventId: 's30001-1', choiceIndex: 0, skillIds: ['1'] },
        // 선택지가 하나뿐이라 고를 것이 없다
        { cardId: '30002', eventId: 's30002-1', choiceIndex: 0, skillIds: ['2'], auto: true },
      ]);
      await click('따로 챙길 스킬 1개');
      expect(screen.getAllByText('다른 선택지').length).toBeGreaterThan(0);
    });

    it('고정한 카드에서 이미 정한 선택지를 따른다', async () => {
      const saved = { cardId: '30001', eventId: 's30001-1', choiceIndex: 1, skillIds: ['4'] };
      state.value = {
        ...DEFAULT_DECK_STATE,
        locked: ['30001', null, null, null, null, null],
        eventChoices: [saved],
      };
      await openWith(2);
      expect(remembered().choices[0]).toEqual(saved);
      expect(remembered().slots[0]!.cardId).toBe('30001');
    });

    it('이벤트를 못 읽어도 덱은 그대로고, 다시 시도하면 선택지가 붙는다', async () => {
      loadEvents.mockRejectedValueOnce(new Error('끊김'));
      await openWith(0);
      expect(coverage()).toContain('핵심 스킬 4개 중\n3개를');
      expect(remembered().choices).toEqual([]);
      expect(screen.getByRole('alert').textContent).toContain('이벤트 선택지를 불러오지 못했어요');
      await click('다시 시도');
      expect(screen.queryByRole('alert')).toBeNull();
      await vi.waitFor(async () => {
        await step(() => {});
        expect(remembered().choices).toHaveLength(2);
      });
    });
  });

  it('화면에서 다 찾지 못하면 Worker가 끝까지 찾은 덱으로 바꾼다', async () => {
    deckTab.value = 'factor';
    giveUp.value = true;
    ssr.value = new Map([['30001', 4]]);
    let finish = () => {};
    best.mockImplementation(
      (s) => new Promise((r) => (finish = () => r(bestDeck(s.candidates, s.skills, s.options)))),
    );
    await open();
    expect(screen.getByRole('list', { name: /^추천 덱 0장/ })).toBeTruthy();
    expect(best).toHaveBeenCalledTimes(1);
    expect(best.mock.calls[0]![0].options.budget).toBeUndefined();
    await step(() => finish());
    expect(screen.getByRole('list', { name: /^추천 덱 [1-9]장/ })).toBeTruthy();
  });

  describe('추천 덱 고르기', () => {
    /** 대여 한 칸으로 스킬 3이나 4를 고르게 한다 */
    beforeEach(() => {
      deckTab.value = 'factor';
      const { catalog } = data;
      const base = catalog.support('30003')!;
      const supports = [
        ...catalog.supports,
        {
          ...base,
          id: '30004',
          characterId: '2004',
          hintSkills: ['4'],
          display: { ...base.display, name: '서포트30004', label: '서포트30004 [테스트]' },
        },
      ];
      const support = (id: string) => supports.find((s) => s.id === id);
      load.mockResolvedValue({ ...data, catalog: { ...catalog, supports, support } });
      ssr.value = new Map([
        ['30001', 4],
        ['30002', 4],
      ]);
      others.mockImplementation(({ search, first }) => Promise.resolve(otherDecks(search, first)));
    });
    const openAll = async () => {
      await open();
      await vi.waitFor(async () => {
        await step(() => {});
        screen.getByRole('radiogroup', { name: '덱 고르기' });
      });
    };
    const main = () =>
      within(screen.getByRole('list', { name: /^추천 덱/ }))
        .getAllByRole('button', { name: /서포트/ })
        .map((el) => /서포트\d+/.exec(el.getAttribute('aria-label')!)![0]);
    const view = (name: RegExp) =>
      step(() => void fireEvent.click(screen.getByRole('radio', { name })));

    it('차이와 스킬 목록을 보이고, 고르면 덱에 관한 것이 모두 그 덱 기준이 된다', async () => {
      await openAll();
      const rented = main().at(-1);
      expect(screen.queryByText(/^추천 1보다/)).toBeNull();
      await view(/^추천 2 \d개$/);
      expect(main().at(-1)).not.toBe(rented);
      expect(screen.getByText(/^추천 1보다 스킬[34]/)).toBeTruthy();
      await click(screen.getByRole('button', { name: /^추천 1과 다른 스킬/ }).textContent!);
      expect(screen.getByText('더 얻어요').parentElement!.textContent).toMatch(/스킬[34]/);
      await click(screen.getByRole('button', { name: /^챙기는 스킬/ }).textContent!);
      expect(screen.getAllByText('훈련 힌트').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /^따로 챙길 스킬/ })).toBeTruthy();
      // 보기만 해서는 저장하지 않는다
      saveSpy.mockClear();
      await view(/^추천 1 /);
      expect(main().at(-1)).toBe(rented);
      await view(/^추천 2 /);
      expect(saveSpy).not.toHaveBeenCalled();
      // 저장하지 못하면 보던 덱에 머문다
      saveSpy.mockResolvedValueOnce(false);
      await click('이 덱 쓰기');
      expect(main().at(-1)).not.toBe(rented);
      await click('이 덱 쓰기');
      const saved = saveSpy.mock.lastCall![0] as (s: DeckState) => Partial<DeckState>;
      await step(() => void (state.value = { ...state.value, ...saved(state.value) }));
      expect(state.value.chosen.g!.slots.filter(Boolean)).toHaveLength(3);
      expect(main().at(-1)).not.toBe(rented);
      expect(screen.getByText('직접 고른 덱을 쓰고 있어요')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '이 덱 쓰기' })).toBeNull();
      expect(screen.getByRole('radio', { checked: true }).textContent).toMatch(/^추천 2/);
      expect(screen.getByText(/^추천 1보다/)).toBeTruthy();
      // 첫 추천도 다시 볼 수 있다. 육성 도우미에 남기는 추천은 그대로다
      expect(screen.getByRole('radio', { name: /^추천 1 \d+개$/ })).toBeTruthy();
      const best = rememberShown.mock.lastCall![2] as Design;
      expect(best.slots.at(-1)!.cardId).not.toBe(state.value.chosen.g!.slots.at(-1));
      await click('추천 덱으로 되돌리기');
      const back = saveSpy.mock.lastCall![0] as (s: DeckState) => Partial<DeckState>;
      expect(back(state.value).chosen).toEqual({});
    });

    it('쓸 수 없게 된 카드를 알리고, 나머지 카드는 그대로 둔다', async () => {
      const slots = ['30001', '30002', null, null, null, '30004'];
      state.value = { ...DEFAULT_DECK_STATE, chosen: { g: { slots, eventChoices: [] } } };
      await openAll();
      expect(screen.queryByText(/쓸 수 없는 카드/)).toBeNull();
      await step(() => void (ssr.value = new Map([['30001', 4]])));
      expect(screen.getByText(/쓸 수 없는 카드가 있어요: 서포트30002/)).toBeTruthy();
      expect(main()).toHaveLength(2);
      expect(state.value.chosen.g!.slots).toEqual(slots);
    });

    it('미출시 카드가 든 덱을 골랐다가 미출시를 끄면, 덱을 바꾸지 않고 그 카드를 알린다', async () => {
      const real = (await load()) as typeof data;
      const later = { krDate: null, krEstimated: '2999-01-01', jpDate: '2026-01-01' };
      const supports = real.catalog.supports.map((s) =>
        s.id === '30004' ? { ...s, dates: { ...s.dates, ...later } } : s,
      );
      const support = (id: string) => supports.find((s) => s.id === id);
      load.mockResolvedValue({ ...real, catalog: { ...real.catalog, supports, support } });
      const slots = ['30001', '30002', null, null, null, '30004'];
      state.value = { ...DEFAULT_DECK_STATE, chosen: { g: { slots, eventChoices: [] } } };
      upcoming.value = true;
      await open();
      expect(screen.queryByText(/쓸 수 없는 카드/)).toBeNull();
      expect(main()).toHaveLength(3);
      await step(() => void (upcoming.value = false));
      expect(screen.getByText(/쓸 수 없는 카드가 있어요: 서포트30004/)).toBeTruthy();
      expect(state.value.chosen.g!.slots).toEqual(slots);
    });

    it('고정 가중치이거나 여섯 칸을 모두 고정했으면 덱 하나만 보인다', async () => {
      state.value = { ...DEFAULT_DECK_STATE, weighting: 'fixed' };
      await open();
      await step(() => {});
      expect(others).not.toHaveBeenCalled();
      await step(
        () => void (state.value = { ...DEFAULT_DECK_STATE, locked: Array(6).fill('30001') }),
      );
      expect(others).not.toHaveBeenCalled();
      expect(screen.queryByRole('radiogroup', { name: '덱 고르기' })).toBeNull();
    });
  });

  it('고른 탭은 화면을 나갔다 와도 남는다', async () => {
    await open();
    await click('비교', 'tab');
    await step(() => void fireEvent.click(screen.getByRole('radio', { name: '카드 성능' })));
    cleanup();
    await open();
    expect(screen.getByRole('tab', { name: '비교' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('radio', { checked: true }).textContent).toBe('카드 성능');
  });
});
