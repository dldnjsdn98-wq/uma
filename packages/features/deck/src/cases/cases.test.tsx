// @vitest-environment jsdom
/** 챙길 스킬로 카드 찾기(DECK-14) 화면: 담기 → 경우 보기 → 좁히기 → 적용 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { findDeckCases, type CaseInput, type CaseResult } from '@uma/domain/deck';
import type { TrainingEvent } from '@uma/schema/data';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { deckState } from '../actions.ts';
import { ctxOf } from '../fixture.test-util.ts';
import deck from '../index.ts';
import { computeDesign, type DesignContext } from '../model.ts';
import { deckSelection } from '../selectors.ts';
import { DEFAULT_DECK_STATE } from '../store.ts';

const loadSupportEvents = vi.hoisted(() => vi.fn());
vi.mock('../data.ts', async (original) => ({
  ...(await original<object>()),
  loadSupportEvents,
}));
const searchCases = vi.hoisted(() => vi.fn());
vi.mock('./search.ts', () => ({ searchCases }));
import { FactorTab } from '../FactorTab.tsx';
import { CasesPanel } from './CasesPanel.tsx';
import { applyCase, canApply, caseCards } from './model.ts';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());
beforeEach(async () => {
  await deckState.set(structuredClone(DEFAULT_DECK_STATE));
  // 화면 테스트에는 Worker가 없어 같은 계산을 바로 부른다
  searchCases.mockReset().mockImplementation(async (input: CaseInput) => findDeckCases(input));
  loadSupportEvents.mockReset().mockResolvedValue({ byCard: new Map(), attribution: null });
});
afterEach(cleanup);

/** 30001이 이벤트 하나의 두 선택지로 스킬 1·4를 준다(합성) */
const event = {
  id: 's30001-1',
  nameKo: '갈림길',
  step: null,
  condition: null,
  jpRef: null,
  choices: ['1', '4'].map((skillId, index) => ({
    index,
    label: `선택 ${skillId}`,
    kind: 'choice',
    outcomes: [
      { when: null, raw: [], rewards: [{ type: 'skillHint', skillId, nameKo: '', hintLv: 3 }] },
    ],
  })),
} as TrainingEvent;
const ctxNow = (over: Partial<DesignContext> = {}): DesignContext => {
  const base = ctxOf(deckState.value.value);
  const { catalog } = base.data;
  const supports = catalog.supports.map((s) =>
    s.id === '30001' ? { ...s, hintSkills: [], eventSkills: ['1', '4'] } : s,
  );
  const support = (id: string) => supports.find((s) => s.id === id);
  return { ...base, data: { ...base.data, catalog: { ...catalog, supports, support } }, ...over };
};
/** 저장이 바뀔 때마다 다시 그린다. 실제 화면처럼 데이터는 같은 객체를 쓴다 */
function Page({ data }: { data: DesignContext['data'] }) {
  const ctx = ctxNow({ data });
  return <CasesPanel ctx={ctx} design={computeDesign(ctx)} />;
}
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const open = async () => {
  render(<Page data={ctxNow().data} />);
  await settle();
};
const click = async (el: HTMLElement) => {
  await act(() => void fireEvent.click(el));
  await settle();
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const want = (...required: string[]) => deckState.set({ ...DEFAULT_DECK_STATE, required });

describe('챙길 스킬 담기', () => {
  it('목표 핵심을 한 번에 담고, 하나씩 빼고, 모두 뺀다', async () => {
    await open();
    expect(screen.getByText(/챙길 스킬을 담으면/)).toBeTruthy();
    await click(button(/^목표 핵심 담기/));
    const picked = deckState.value.value.required;
    expect(picked.length).toBeGreaterThan(1);
    const first = within(screen.getByRole('group', { name: '챙길 스킬' })).getAllByRole(
      'button',
    )[0]!;
    expect(first.getAttribute('aria-label')).toMatch(/ 빼기$/);
    expect(first.title).toBe('');
    await click(first);
    expect(deckState.value.value.required).toEqual(picked.slice(1));
    await click(button('모두 빼기'));
    expect(deckState.value.value.required).toEqual([]);
  });
  it('이어서 여러 개를 담는다', async () => {
    const pick = async (name: string) => {
      const input = screen.getByRole('combobox', { name: '챙길 스킬' });
      await act(() => void fireEvent.input(input, { target: { value: name } }));
      await click(screen.getByRole('option', { name }));
    };
    const data = ctxNow().data;
    const all = data.index.all.map((s) => ({ ...s, hintSupports: ['30001'] }));
    render(<Page data={{ ...data, index: { ...data.index, all } }} />);
    await act(() => {
      const input = screen.getByRole('combobox', { name: '챙길 스킬' });
      input.focus();
    });
    await pick('스킬2');
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: '챙길 스킬' }));
    await pick('스킬3');
    expect(deckState.value.value.required).toEqual(['2', '3']);
  });
});

describe('경우 보기', () => {
  it('선택지가 갈리면 포기하는 스킬별로 보여 주고, 고를 선택지와 힌트 Lv을 적는다', async () => {
    loadSupportEvents.mockResolvedValue({
      byCard: new Map([['30001', [event]]]),
      attribution: '이벤트 데이터 출처',
    });
    await want('1', '4');
    await open();
    expect(loadSupportEvents).toHaveBeenCalledWith(['30001']);
    expect(screen.getByText('경우 2')).toBeTruthy();
    expect(button('포기: 스킬4').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('1. 선택 1')).toBeTruthy();
    expect(screen.getByText('스킬1 힌트 Lv3')).toBeTruthy();
    expect(screen.getByText('이벤트 데이터 출처')).toBeTruthy();

    // 스킬 4를 꼭 챙기면 1을 포기하는 경우만 남는다
    await click(button('스킬로 좁히기 2'));
    const row = screen.getByRole('group', { name: '스킬4' });
    await click(within(row).getByRole('button', { name: '꼭 챙기기' }));
    expect(screen.getByText('경우 1/2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '포기: 스킬4' })).toBeNull();
    expect(button('포기: 스킬1')).toBeTruthy();
  });

  it('연속 이벤트는 단계를 붙이되, 이름에 ①②③이 있으면 붙이지 않는다', async () => {
    const names = async (nameKo: string) => {
      const byCard = new Map([['30001', [{ ...event, nameKo, step: 2 }]]]);
      loadSupportEvents.mockResolvedValue({ byCard, attribution: null });
      await want('1');
      await open();
      const text = screen.getByText(new RegExp(`^${nameKo}`)).textContent;
      cleanup();
      return text;
    };
    expect(await names('갈림길')).toBe('갈림길 (2)');
    expect(await names('취재② : 관찰')).toBe('취재② : 관찰');
  });

  it('적용하면 카드를 고정하고 선택지를 공개하며, 되돌릴 수 있다', async () => {
    loadSupportEvents.mockResolvedValue({
      byCard: new Map([['30001', [event]]]),
      attribution: null,
    });
    const success = vi.spyOn(toast, 'success');
    await want('1', '2');
    await open();
    expect(button('모두 얻을 수 있어요')).toBeTruthy();
    await click(button('덱에 적용'));
    expect(deckSelection.value!.factorDeck.filter(Boolean).sort()).toEqual(['30001', '30002']);
    expect(deckSelection.value!.eventChoices).toEqual([
      { cardId: '30001', eventId: 's30001-1', choiceIndex: 0, skillIds: ['1'] },
    ]);
    expect(deckState.value.value.required).toEqual(['1', '2']);
    await act(async () => success.mock.calls.at(-1)![1]!.action!.onClick());
    await settle();
    expect(deckSelection.value!.factorDeck.every((x) => x === null)).toBe(true);
    expect(deckSelection.value!.eventChoices).toEqual([]);
  });

  it('적용하면 이 목표에서 고른 덱을 비우고, 되돌리면 함께 돌아온다', async () => {
    const slots = ['30002', '30001', null, null, null, null];
    const chosen = { [ctxNow().profile.goal.id]: { slots, eventChoices: [] } };
    const success = vi.spyOn(toast, 'success');
    await deckState.set({ ...DEFAULT_DECK_STATE, required: ['2'], chosen });
    await open();
    await click(button('덱에 적용'));
    expect(deckState.value.value.chosen).toEqual({});
    expect(deckState.value.value.locked).toContain('30002');
    await act(async () => success.mock.calls.at(-1)![1]!.action!.onClick());
    await settle();
    expect(deckState.value.value.chosen).toEqual(chosen);
  });

  it('고정한 카드가 없는 덱을 골라 두었어도, 되돌리면 그 덱과 고정이 함께 돌아온다(D451)', async () => {
    const goalId = ctxNow().profile.goal.id;
    const before = {
      ...DEFAULT_DECK_STATE,
      required: ['2'],
      locked: ['30001', null, null, null, null, null],
      chosen: { [goalId]: { slots: ['30002', null, null, null, null, null], eventChoices: [] } },
    };
    const success = vi.spyOn(toast, 'success');
    await deckState.set(before);
    await open();
    await click(button('덱에 적용'));
    expect(deckState.value.value.chosen).toEqual({});
    await act(async () => success.mock.calls.at(-1)![1]!.action!.onClick());
    await settle();
    expect(deckState.value.value).toEqual(before);
  });

  it('선택지 자료가 없으면 미확인으로, 주는 카드가 없으면 필수 스킬과 같은 말(경로 미확인)로 보여 준다', async () => {
    await want('4', '9');
    await open();
    // 카드 줄의 표시와, 위에 한 번 두는 뜻(D63)
    expect(screen.getAllByText('선택지 미확인')).toHaveLength(2);
    const none = screen.getByRole('region', { name: '덱에 넣을 카드가 없는 스킬' });
    expect(within(none).getAllByText('경로 미확인').length).toBeGreaterThan(0);
    expect(button('얻을 수 있는 스킬은 모두 덮어요')).toBeTruthy();
  });

  it('금색 스킬은 찾되, 인자로 남지 않는다고 알린다', async () => {
    await want('1', '2');
    const { data } = ctxNow();
    const byId = (id: string) => {
      const s = data.index.byId(id);
      return s && id === '1' ? { ...s, kind: 'rare' as const, factorEligible: false } : s;
    };
    render(<Page data={{ ...data, index: { ...data.index, byId } }} />);
    await settle();
    // 못 얻는 스킬이 아니다
    expect(await screen.findByRole('button', { name: '모두 얻을 수 있어요' })).toBeTruthy();
    const basket = within(screen.getByRole('group', { name: '챙길 스킬' }));
    expect(basket.getAllByText('인자로 남지 않음')).toHaveLength(1);
    await click(basket.getByRole('button', { name: '인자로 남지 않음' }));
    const help = screen.getAllByRole('tooltip').map((t) => t.textContent);
    expect(help.join()).toContain('육성 중에는 얻을 수 있어요');
  });

  it('인자작에서 뺀 스킬도 직접 담았으면 찾고, 한 번에 담기에서는 뺀다(FAC-12)', async () => {
    await want('1');
    await deckState.set({
      ...deckState.value.value,
      factorExcluded: { [ctxNow().profile.goal.id]: ['1', '4'] },
    });
    await open();
    expect(screen.getByText('경우 1')).toBeTruthy();
    await click(button(/^목표 핵심 담기/));
    expect(deckState.value.value.required).not.toContain('4');
    expect(deckState.value.value.required).toContain('1');
  });

  it('다른 화면에서 필수를 늘려 한도를 넘으면 기다리게 하지 않고 알린다', async () => {
    await want(...Array.from({ length: 61 }, (_, i) => String(i + 1)));
    await open();
    expect(screen.getByRole('alert').textContent).toBe('스킬은 60개까지 담을 수 있어요');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('이벤트를 못 읽으면 다시 시도한다', async () => {
    loadSupportEvents.mockRejectedValueOnce(new Error('끊김'));
    await want('4');
    await open();
    expect(screen.getByText('이벤트 선택지를 불러오지 못했어요')).toBeTruthy();
    await click(button('다시 시도'));
    expect(screen.getByText('경우 1')).toBeTruthy();
  });
});

describe('찾는 동안(D74)', () => {
  /** 답을 직접 돌려줄 때까지 끝나지 않는 찾기 */
  const hold = () => {
    const calls: { input: CaseInput; signal: AbortSignal; finish: () => Promise<void> }[] = [];
    searchCases.mockImplementation(
      (input: CaseInput, signal: AbortSignal) =>
        new Promise<CaseResult>((resolve) =>
          calls.push({
            input,
            signal,
            finish: async () => {
              await act(() => resolve(findDeckCases(input)));
              await settle();
            },
          }),
        ),
    );
    return calls;
  };

  it('찾는 중임을 알리고, 스킬을 바꾸면 앞의 찾기를 버린다', async () => {
    const calls = hold();
    await want('1');
    await open();
    expect(screen.getByRole('status').textContent).toBe('카드 조합을 찾고 있어요');
    await act(() => want('1', '2'));
    await settle();
    expect(calls.map((c) => [c.input.wanted, c.signal.aborted])).toEqual([
      [['1'], true],
      [['1', '2'], false],
    ]);
    // 버린 찾기가 늦게 끝나도 보여 주지 않는다
    await calls[0]!.finish();
    expect(screen.getByRole('status')).toBeTruthy();
    await calls[1]!.finish();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('경우 1')).toBeTruthy();
  });

  it('덱에 적용해도 다시 찾지 않는다', async () => {
    await want('1', '2');
    await open();
    await click(button('덱에 적용'));
    expect(deckState.value.value.locked.filter(Boolean)).toHaveLength(2);
    expect(searchCases).toHaveBeenCalledTimes(1);
  });

  it('다 찾지 못했으면 정한 스킬로 다시 찾고, 그동안 찾은 것을 보여 준다', async () => {
    loadSupportEvents.mockResolvedValue({
      byCard: new Map([['30001', [event]]]),
      attribution: null,
    });
    searchCases.mockImplementation(async (input: CaseInput) => ({
      ...findDeckCases(input),
      complete: false,
    }));
    await want('1', '4');
    await open();
    const calls = hold();
    await click(button('스킬로 좁히기 2'));
    const row = screen.getByRole('group', { name: '스킬4' });
    await click(within(row).getByRole('button', { name: '꼭 챙기기' }));
    expect([...calls[0]!.input.keep!]).toEqual(['4']);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('경우 1/2')).toBeTruthy();
    await calls[0]!.finish();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('다 찾았어도 포기할 스킬을 정하면, 더 챙기는 경우에 가려 빠진 것을 다시 찾아 보여 준다', async () => {
    // 30001은 스킬 1과 4를 모두, 30002는 스킬 1만 힌트로 준다. 처음에는 모두 챙기는 경우 하나뿐이다
    const base = ctxNow().data;
    const hints: Record<string, string[]> = { '30001': ['1', '4'], '30002': ['1'] };
    const supports = base.catalog.supports.map((s) =>
      hints[s.id] ? { ...s, hintSkills: hints[s.id]!, eventSkills: [] } : s,
    );
    const support = (id: string) => supports.find((s) => s.id === id);
    // 갈리는 스킬이 있어야 좁히기가 나온다: 30003은 스킬 3, 같은 캐릭터인 30001과 함께 못 쓴다
    const same = supports.map((s) => (s.id === '30003' ? { ...s, characterId: '2001' } : s));
    await want('1', '3', '4');
    render(<Page data={{ ...base, catalog: { ...base.catalog, supports: same, support } }} />);
    await settle();
    await click(button(/^스킬로 좁히기/));
    const before = searchCases.mock.calls.length;
    const row = screen.getByRole('group', { name: '스킬3' });
    await click(within(row).getByRole('button', { name: '포기' }));
    expect(searchCases.mock.calls.length).toBe(before + 1);
    expect([...(searchCases.mock.lastCall![0] as CaseInput).drop!]).toEqual(['3']);
    expect(screen.getByText(/^경우 1/)).toBeTruthy();
  });

  it('찾다가 실패하면 다시 시도한다', async () => {
    searchCases.mockRejectedValueOnce(new Error('crashed'));
    await want('1');
    await open();
    expect(screen.getByText('경우를 찾지 못했어요')).toBeTruthy();
    await click(button('다시 시도'));
    expect(screen.getByText('경우 1')).toBeTruthy();
  });
});

describe('정한 선택지를 덱에서 보기(D93)', () => {
  const auto = {
    ...event,
    id: 's30001-2',
    nameKo: '저절로',
    choices: [{ ...event.choices[1]!, index: 0, label: null, kind: 'none' }],
  } as TrainingEvent;
  const choice = (eventId: string, skillIds: string[], over = {}) => ({
    cardId: '30001',
    eventId,
    choiceIndex: 0,
    skillIds,
    ...over,
  });
  const show = async (eventChoices: ReturnType<typeof choice>[]) => {
    loadSupportEvents.mockResolvedValue({
      byCard: new Map([['30001', [event, auto]]]),
      attribution: null,
    });
    const locked = ['30001', null, null, null, null, null];
    await deckState.set({ ...DEFAULT_DECK_STATE, locked, eventChoices });
    const ctx = ctxNow();
    render(<FactorTab ctx={ctx} design={computeDesign(ctx)} />);
    await settle();
  };

  it('카드에 고를 선택지 수를 보이고, 누르면 이벤트와 문구를 보여 준다. 자동 단계는 세지 않는다', async () => {
    await show([choice(event.id, ['1']), choice(auto.id, ['4'], { auto: true })]);
    await click(button('고를 이벤트 선택지 1개'));
    await click(button('선택지 1'));
    const chosen = within(screen.getByRole('region', { name: '고를 이벤트 선택지' }));
    expect(chosen.getByText('갈림길')).toBeTruthy();
    expect(chosen.getByText('1. 선택 1')).toBeTruthy();
    expect(chosen.getByText('자동 발생')).toBeTruthy();
  });
  it('자동 단계만 있거나 정한 것이 없으면 카드에 표시하지 않는다', async () => {
    await show([choice(auto.id, ['4'], { auto: true })]);
    expect(screen.queryByRole('button', { name: /선택지/ })).toBeNull();
  });
  it('자료가 바뀌어 맞지 않으면 다시 적용하라고 알린다', async () => {
    await show([choice('없어진 이벤트', ['1'])]);
    await click(button('고를 이벤트 선택지 1개'));
    await click(button('선택지 1'));
    expect(screen.getByText(/이벤트 자료가 바뀌었어요/)).toBeTruthy();
  });
});

describe('계산(model)', () => {
  const slot = (cardId: string, owned: boolean, rental = false) => ({
    cardId,
    owned,
    rental,
    alternatives: [],
    option: { skills: [], picks: [], unconfirmed: [] },
  });
  it('보유 카드는 앞 칸부터, 대여는 6번 칸. 미보유가 두 장이면 적용할 수 없다', () => {
    const one = { skills: [], givenUp: [], slots: [slot('1', true), slot('2', false, true)] };
    expect(applyCase(one).locked).toEqual(['1', null, null, null, null, '2']);
    expect(canApply(one)).toBe(true);
    expect(canApply({ ...one, slots: [slot('1', false), slot('2', false, true)] })).toBe(false);
  });
  it('자동·조건 단계에서 얻는 스킬도 auto로 저장하고, 스킬이 없는 단계는 저장하지 않는다', () => {
    const pick = (eventId: string, kind: 'choice' | 'none' | 'condition', ids: string[]) => ({
      eventId,
      eventName: eventId,
      step: null,
      choiceIndex: 0,
      label: null,
      kind,
      mayEndChain: false,
      skills: ids.map((skillId) => ({ skillId, hintLv: 1, conditional: false, when: null })),
    });
    const picks = [
      pick('a', 'choice', []),
      pick('b', 'none', ['1']),
      pick('c', 'none', []),
      pick('d', 'condition', ['4']),
    ];
    const s = { ...slot('30007', true), option: { skills: ['1', '4'], picks, unconfirmed: [] } };
    expect(applyCase({ skills: [], givenUp: [], slots: [s] }).eventChoices).toEqual([
      { cardId: '30007', eventId: 'a', choiceIndex: 0, skillIds: [] },
      { cardId: '30007', eventId: 'b', choiceIndex: 0, skillIds: ['1'], auto: true },
      { cardId: '30007', eventId: 'd', choiceIndex: 0, skillIds: ['4'], auto: true },
    ]);
  });
  it('쓸 수 없는 카드에 이유를 붙인다', () => {
    const ctx = ctxNow();
    const trainee = { characterId: '2002', skills: { innate: [] } } as never;
    const blocked = (c: DesignContext, id: string) =>
      caseCards(c, { trainee }).find((x) => x.id === id)!.blocked;
    expect(blocked(ctx, '30001')).toBeUndefined();
    expect(blocked(ctx, '30002')).toBe('trainee');
    const supports = ctx.data.catalog.supports.map((s) => ({ ...s, rarity: 2 as const }));
    const low = { ...ctx, data: { ...ctx.data, catalog: { ...ctx.data.catalog, supports } } };
    expect(blocked(low, '30001')).toBe('rarity');
  });
});
