/** 육성 도우미가 화면에 보인 6장을 그대로 불러오는지, 낡은 추천은 내보내지 않는지(D113) */
import { signal } from '@preact/signals';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LimitBreak } from '@uma/schema';
import type { GoalProfile } from '@uma/schema/goal';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage, migrateValue } from '@uma/storage';

const fake = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const of = (name: string) => fake.value[name] as never;
vi.mock('@uma/feature-goal/selectors', () => ({
  activeGoalAdjustments: { value: null },
  get goalList() {
    return of('goals');
  },
  get activeGoalProfile() {
    return of('profile');
  },
  get goalProfileStatus() {
    return of('status');
  },
}));
vi.mock('@uma/feature-collection/selectors', async (original) => ({
  ...(await original<object>()),
  ownership: { all: () => ({ cards: new Set(), ssr: (of('ssr') as typeof ssr).value }) },
}));
const goal = signal<GoalProfile | null>(null);
const status = signal('ready');
const ssr = signal(new Map<string, LimitBreak>());
const goals = signal([{ id: profile.goal.id, name: '목표', active: true }]);
fake.value = { profile: goal, status, ssr, goals };

import { deckState, save } from './actions.ts';
import { ctxOf, profile } from './fixture.test-util.ts';
import deck from './index.ts';
import { computeDesign } from './model.ts';
import { deckSelection, factorDeckChosen } from './selectors.ts';
import { rememberShown, shownDeck } from './shown.ts';
import {
  DEFAULT_DECK_STATE,
  setSlot,
  shownDeckStore,
  type DeckEventChoice,
  type DeckState,
} from './store.ts';

const storage = createStorage(createMemoryBackend());
let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage,
    platform: { kind: 'web', has: () => false } as never,
  });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());

const eventChoices = [{ cardId: '30001', eventId: 'e', choiceIndex: 0, skillIds: ['1'] }];
const locked = ['30001', null, null, null, null, null];
/** 덱 화면을 연 것처럼 지금 상태의 추천을 남긴다. 화면에 보인 카드를 돌려준다 */
const view = (choices?: DeckEventChoice[]) => {
  const ctx = {
    ...ctxOf(deckState.value.value),
    profile: goal.value!,
    includeUpcoming: false,
  };
  const design = computeDesign({ ...ctx, includeUpcoming: true });
  rememberShown(ctx, ssr.value, choices ? { ...design, choices } : design);
  return design.slots.map((s) => s?.cardId ?? null);
};
const factorDeck = () => deckSelection.value!.factorDeck;

beforeEach(async () => {
  goal.value = profile;
  status.value = 'ready';
  ssr.value = new Map([['30001', 1]]);
  await shownDeck.set(shownDeckStore.defaults());
  await deckState.set({ ...DEFAULT_DECK_STATE, locked, eventChoices });
});

describe('덱에서 불러올 인자작 덱(D113)', () => {
  it('덱 화면을 연 적이 없으면 고정한 칸만, 열었으면 화면에 보인 카드를 모두 준다', () => {
    expect(factorDeck()).toEqual(locked);
    const shown = view();
    expect(shown.filter(Boolean).length).toBeGreaterThan(1);
    expect(shown).toContain('30001');
    expect(factorDeck()).toEqual(shown);
    expect(deckSelection.value!.eventChoices).toEqual(eventChoices);
  });

  it('추천한 카드에서 고를 선택지도 함께 주고, v1에서 남긴 덱이면 정해 둔 것만 준다', async () => {
    const extra = { cardId: '30002', eventId: 'e2', choiceIndex: 1, skillIds: ['2'] };
    view([...eventChoices, extra]);
    expect(deckSelection.value!.eventChoices).toEqual([...eventChoices, extra]);
    const { eventChoices: _, ...v1 } = shownDeck.value.value;
    await shownDeck.set(shownDeckStore.schema.parse(migrateValue(shownDeckStore, v1, 1)));
    expect(factorDeck()).toEqual(v1.slots);
    expect(deckSelection.value!.eventChoices).toEqual(eventChoices);
  });

  it('앱을 다시 켜도 저장한 덱을 쓴다', async () => {
    const shown = view();
    await vi.waitFor(async () =>
      expect((await storage.single(shownDeckStore).get()).slots).toEqual(shown),
    );
    await shownDeck.reload();
    expect(factorDeck()).toEqual(shown);
  });

  it.each<[string, () => unknown]>([
    ['고정', () => save((s) => ({ locked: setSlot(s.locked, 0, null) }))],
    ['필수 스킬', () => save({ required: ['4'] })],
    ['보유', () => (ssr.value = new Map([...ssr.value, ['30009', 0]]))],
    ['돌파', () => (ssr.value = new Map([['30001', 4]]))],
    ['목표', () => (goal.value = { ...profile, goal: { ...profile.goal, pace: '4' } })],
    [
      '목표 조정',
      () =>
        (goal.value = {
          ...profile,
          adjustments: { ...profile.adjustments, excluded: ['1'] },
        } as never),
    ],
  ])('%s이(가) 바뀌면 낡은 추천을 내보내지 않는다', async (_, change) => {
    view();
    await change();
    expect(factorDeck()).toEqual(deckState.value.value.locked);
  });

  it('본육성 덱이 있을 때만 [본육성에서 얻는 스킬 빼기]가 추천을 낡게 한다', async () => {
    const shown = view();
    await save({ skipMain: false });
    expect(factorDeck()).toEqual(shown);
    await save({ mainDeck: setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30002') });
    const next = view();
    expect(factorDeck()).toEqual(next);
    await save({ skipMain: true });
    expect(factorDeck()).toEqual(locked);
  });

  it('목표를 계산하는 중에는 고정한 칸만 주고, 같은 목표로 끝나면 다시 준다', () => {
    const shown = view();
    status.value = 'loading';
    expect(factorDeck()).toEqual(locked);
    status.value = 'ready';
    expect(factorDeck()).toEqual(shown);
  });

  it('이 목표에서 스킬을 빼면 낡은 추천이 되고, 다른 목표의 목록은 상관없다(FAC-12)', async () => {
    const shown = view();
    await save({ factorExcluded: { 다른목표: ['1'] } });
    expect(factorDeck()).toEqual(shown);
    await save({ factorExcluded: { [profile.goal.id]: ['1'] } });
    expect(factorDeck()).toEqual(locked);
  });

  it('이벤트 선택지나 목표 이름만 바뀌면 그대로 쓴다', async () => {
    const shown = view();
    await save({ eventChoices: [] });
    goal.value = { ...profile, goal: { ...profile.goal, name: '새 이름' } };
    expect(factorDeck()).toEqual(shown);
  });

  describe('[이 덱 쓰기]로 고른 덱', () => {
    const slots = ['30002', '30001', null, null, null, '30003'];
    const picked = [{ cardId: '30002', eventId: 'e2', choiceIndex: 1, skillIds: ['2'] }];
    const g = profile.goal.id;
    beforeEach(async () => {
      goals.value = [{ id: g, name: '목표', active: true }];
      await deckState.set({ ...DEFAULT_DECK_STATE });
      await save({ chosen: { [g]: { slots, eventChoices: picked } } });
    });

    it('추천보다 앞서고, 앱을 다시 켜도 남는다', async () => {
      view();
      expect(deckSelection.value).toMatchObject({ factorDeck: slots, eventChoices: picked });
      await deckState.reload();
      expect(factorDeck()).toEqual(slots);
    });

    it('추천으로 바꾸면 화면에 보인 추천을 준다(고르는 동안에도 낡지 않는다)', async () => {
      const shown = view();
      await save({ chosen: {} });
      expect(factorDeck()).toEqual(shown);
    });

    it('골랐는지는 화면에 보인 추천과 가려서 알리고, 지금 목표만 본다(홈, T30)', async () => {
      expect(factorDeckChosen.value).toBe(true);
      goals.value = [{ id: 'g2', name: '다른 목표', active: true }];
      expect(factorDeckChosen.value).toBe(false);
      goals.value = [{ id: g, name: '목표', active: true }];
      await save({ chosen: {} });
      const shown = view();
      expect(factorDeck()).toEqual(shown);
      expect(factorDeckChosen.value).toBe(false);
    });

    it('다른 목표에서는 쓰지 않고, 돌아오면 그대로다', () => {
      goals.value = [
        { id: g, name: '목표', active: false },
        { id: 'g2', name: '다른 목표', active: true },
      ];
      expect(factorDeck()).not.toEqual(slots);
      goals.value = [{ id: g, name: '목표', active: true }];
      expect(factorDeck()).toEqual(slots);
    });

    it('보유·돌파·목표 조정·덱 설정이 바뀌어도 고른 덱을 그대로 준다', async () => {
      ssr.value = new Map();
      goal.value = { ...profile, goal: { ...profile.goal, pace: '4' } };
      for (const patch of [
        { basis: 'max' },
        { includeLowerRarity: true },
        { shrewd: true },
        { weighting: 'fixed' },
        { weights: { skill: 1, hint: 1, pt: 1, training: 1 } },
        { required: ['4'] },
        { bookmarked: ['4'] },
        { factorExcluded: { [g]: ['1'] } },
        { plan: null },
      ] as const) {
        await save(patch as Partial<DeckState>);
        expect(factorDeck(), JSON.stringify(patch)).toEqual(slots);
      }
    });

    it('대상을 바꾸거나 고정이 맞지 않으면 비우고, 맞는 고정이면 둔다', async () => {
      await save({ locked: ['30002', null, null, null, null, null] });
      expect(factorDeck()).toEqual(slots);
      await save({ locked: ['30001', null, null, null, null, null] });
      expect(deckState.value.value.chosen).toEqual({});
      await save({ locked: Array(6).fill(null), chosen: { [g]: { slots, eventChoices: picked } } });
      await save({ trainee: '100101' });
      expect(deckState.value.value.chosen).toEqual({});
    });

    it('고정한 카드가 못 들어간 덱도 고를 수 있고, 다른 설정을 저장해도 지워지지 않는다', async () => {
      const locked = ['30009', null, null, null, null, null];
      await save({ locked });
      await save({ chosen: { [g]: { slots, eventChoices: picked } } });
      expect(factorDeck()).toEqual(slots);
      await save({ shrewd: true });
      await save({ locked: [...locked] });
      expect(factorDeck()).toEqual(slots);
      // 이번에 바꾼 칸이 맞으면 둔다
      await save({ locked: ['30009', '30001', null, null, null, null] });
      expect(factorDeck()).toEqual(slots);
      await save({ locked: ['30001', null, null, null, null, null] });
      expect(deckState.value.value.chosen).toEqual({});
    });

    it('가계도·공략에서 계획을 받으면 비운다', async () => {
      await intents.send('deck.designFor', { cardId: '100101' });
      expect(deckState.value.value.chosen).toEqual({});
    });
  });
});
