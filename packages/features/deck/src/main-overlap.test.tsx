// @vitest-environment jsdom
/** 본육성에서 얻을 수 있는 스킬을 인자작 덱의 대상에서 뺀다 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { deckState } from './actions.ts';
import { SkillBasket } from './cases/SkillBasket.tsx';
import { FactorTab } from './FactorTab.tsx';
import { ctxOf, data, profile } from './fixture.test-util.ts';
import deck from './index.ts';
import { computeDesign, mainOverlap, type Design, type DesignContext } from './model.ts';
import { DEFAULT_DECK_STATE, setSlot, type DeckState } from './store.ts';
import { deckTab } from './view.ts';

vi.mock('./data.ts', async (original) => ({
  ...(await original<object>()),
  loadSupportEvents: async () => ({ byCard: new Map(), attribution: null }),
}));

let stop = () => {};
beforeAll(async () => {
  const platform = { kind: 'web', has: () => false } as never;
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());
beforeEach(() => deckState.set(structuredClone(DEFAULT_DECK_STATE)));
afterEach(cleanup);

/**
 * 30011과 30012는 같은 캐릭터라 한 장만 쓴다. 30011은 핵심 두 개(1·4)를 주지만
 * 본육성 덱의 30020도 그 둘을 준다. 30012는 본육성에 없는 3을 준다
 */
const card = (id: string, characterId: string, hintSkills: string[]) => ({
  ...data.catalog.support('30001')!,
  id,
  characterId,
  hintSkills,
});
const supports = [
  card('30011', '9001', ['1', '4']),
  card('30012', '9001', ['3']),
  card('30020', '9002', ['1', '4']),
];
const support = (id: string) => supports.find((s) => s.id === id);
const MAIN = setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30020');
const context = (
  state: Partial<DeckState> = {},
  over: Partial<DesignContext> = {},
): DesignContext => {
  const owned = new Set(['30011', '30012']);
  const ctx = ctxOf({ ...DEFAULT_DECK_STATE, mainDeck: MAIN, ...state });
  return {
    ...ctx,
    data: { ...data, catalog: { ...data.catalog, supports: supports.slice(0, 2), support } },
    ownership: {
      hasSupport: (id) => owned.has(id),
      supportLB: (id) => (owned.has(id) ? 1 : undefined),
    },
    ...over,
  };
};
const cards = (d: Design) => d.slots.flatMap((s) => (s ? [s.cardId] : []));
const targets = (d: Design) => d.coverage.targets.map((t) => t.skillId).sort();
const dropped = (ctx: DesignContext) => mainOverlap(ctx).map((x) => x.skillId);

describe('본육성에서 얻는 스킬 빼기', () => {
  it('겹치는 스킬이 핵심이어도 대상에서 빼고, 본육성에 없는 핵심을 주는 카드를 고른다', () => {
    const off = computeDesign(context({ skipMain: false }));
    expect(cards(off)).toEqual(['30011']);
    expect(targets(off)).toEqual(['1', '2', '3', '4']);
    const on = computeDesign(context());
    expect(cards(on)).toEqual(['30012']);
    expect(targets(on)).toEqual(['2', '3']);
    expect(on.coverage.covered).toBe(1);
    expect(mainOverlap(context())).toEqual([
      { skillId: '1', routes: [{ kind: 'hint', source: '30020' }] },
      { skillId: '4', routes: [{ kind: 'hint', source: '30020' }] },
    ]);
  });

  it('도감·목표의 필수는 빼고, 덱에서 직접 넣은 필수와 가계도 계획의 스킬은 남긴다', () => {
    const skills = profile.skills.map((v) =>
      v.skillId === '4' ? { ...v, grade: 'required' as const } : v,
    );
    const needed = {
      profile: { ...profile, skills } as GoalProfile,
      skillRequired: new Set(['1']),
    };
    const d = computeDesign(context({}, needed));
    expect(targets(d)).toEqual(['2', '3']);
    expect(d.requiredStatus).toEqual([]);
    expect(dropped(context({}, needed)).sort()).toEqual(['1', '4']);

    const direct = context({ required: ['1'] }, needed);
    expect(computeDesign(direct).requiredStatus.map((r) => r.skillId)).toEqual(['1']);
    expect(cards(computeDesign(direct))).toEqual(['30011']);
    expect(dropped(direct)).toEqual(['4']);

    const planned = context({ plan: { cardId: '100101', targetSkills: ['4'] } });
    expect(targets(computeDesign(planned))).toContain('4');
    expect(dropped(planned)).toEqual(['1']);
  });

  it('직접 뺀 스킬이 가장 앞서고, 뺀 스킬로만 보인다', () => {
    const ctx = context({ required: ['1'], factorExcluded: { g: ['1', '4'] } });
    expect(targets(computeDesign(ctx))).toEqual(['2', '3']);
    expect(dropped(ctx)).toEqual([]);
  });

  it('최종 주자의 기본·각성 스킬도 빼되 고유는 보지 않는다', () => {
    const runner = {
      ...data.catalog.card('100101')!,
      skills: { unique: ['2'], innate: ['3'], awakening: ['4'], event: [], evolution: [] },
    };
    const goal = { ...profile.goal, runnerCardId: '100101' };
    const ctx = context({}, { profile: { ...profile, goal } as GoalProfile });
    ctx.data = { ...ctx.data, catalog: { ...ctx.data.catalog, card: () => runner } };
    expect(targets(computeDesign(ctx))).toEqual(['2']);
    // 본육성 덱을 정하지 않았으면 본체 스킬도 빼지 않는다
    ctx.state = { ...ctx.state, mainDeck: DEFAULT_DECK_STATE.mainDeck };
    expect(targets(computeDesign(ctx))).toEqual(['1', '2', '3', '4']);
  });

  it('본육성 덱이 비었거나 고정 가중치면 켜든 끄든 같다', () => {
    for (const state of [
      { mainDeck: DEFAULT_DECK_STATE.mainDeck },
      { weighting: 'fixed' as const },
    ]) {
      const [on, off] = [true, false].map((skipMain) =>
        computeDesign(context({ ...state, skipMain })),
      );
      expect(on!.slots).toEqual(off!.slots);
      expect(on!.targets).toEqual(off!.targets);
      expect(dropped(context(state))).toEqual([]);
    }
  });
});

describe('화면', () => {
  const Page = ({ over }: { over?: Partial<DesignContext> }) => {
    const ctx = context(deckState.value.value, over);
    return <FactorTab ctx={ctx} design={computeDesign(ctx)} />;
  };
  const click = async (el: HTMLElement) =>
    act(async () => {
      fireEvent.click(el);
      await new Promise((r) => setTimeout(r, 0));
    });
  const button = (name: RegExp | string) => screen.getByRole('button', { name });

  it('뺀 스킬과 주는 카드를 접어 두고, [다시 넣기]는 직접 필수로 넣는다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN });
    render(<Page />);
    await click(button('본육성에서 얻는 스킬 2개'));
    const line = screen.getByText('스킬1').closest('li')!;
    expect(within(line).getByText('서포트30001 힌트')).toBeTruthy();
    await click(button('스킬1 다시 넣기'));
    expect(deckState.value.value.required).toEqual(['1']);
    expect(button('본육성에서 얻는 스킬 1개')).toBeTruthy();
  });

  it('스위치를 끄면 목록이 사라지고 저장한다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN });
    render(<Page />);
    await click(screen.getByLabelText('본육성에서 얻는 스킬 빼기'));
    expect(deckState.value.value.skipMain).toBe(false);
    expect(screen.queryByRole('button', { name: /^본육성에서 얻는 스킬/ })).toBeNull();
  });

  it('본육성 덱이 비었으면 한 줄로 알리고 본육성 덱 탭을 연다', async () => {
    render(<Page />);
    expect(screen.queryByLabelText('본육성에서 얻는 스킬 빼기')).toBeNull();
    await click(button('본육성 덱 정하기'));
    expect(deckTab.value).toBe('main');
    deckTab.value = 'factor';
  });

  it('남는 대상이 없으면 빈 덱 대신 까닭을 알린다', async () => {
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN });
    const skills = profile.skills.map((v) => ({ ...v, suitable: ['1', '4'].includes(v.skillId) }));
    render(<Page over={{ profile: { ...profile, skills } as GoalProfile }} />);
    expect(screen.getByRole('status').textContent).toMatch(/모두 본육성에서 얻을 수 있어/);
    expect(screen.queryByRole('group', { name: /^추천 덱/ })).toBeNull();
    expect(screen.queryByText('100%')).toBeNull();
  });

  it('챙길 스킬: 목표 핵심은 겹치는 것을 빼고 담고, 이미 담은 것은 표시만 한다', async () => {
    const state = { ...DEFAULT_DECK_STATE, mainDeck: MAIN, required: ['1'] };
    await deckState.set(state);
    const ctx = context(state);
    render(<SkillBasket ctx={ctx} design={computeDesign(ctx)} />);
    expect(screen.getAllByText('본육성에서 얻음')).toHaveLength(1);
    await click(button('목표 핵심 담기 2'));
    expect(deckState.value.value.required.toSorted()).toEqual(['1', '2', '3']);
  });
});
