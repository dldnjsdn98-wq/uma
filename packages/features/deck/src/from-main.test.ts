/** 공개 selector `skillsFromMain`: 덱 화면 없이도 값이 나오고, 덱 화면이 뺀 스킬과 같다 */
import { effect, signal } from '@preact/signals';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Data from '@uma/data';
import type { GoalProfile } from '@uma/schema/goal';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

const fake = vi.hoisted(() => ({ profile: {} as { value: unknown }, broken: false, reads: 0 }));
vi.mock('@uma/feature-goal/selectors', () => ({
  activeGoalAdjustments: { value: null },
  goalList: { value: [] },
  goalProfileStatus: { value: 'ready' },
  get activeGoalProfile() {
    return fake.profile;
  },
}));
vi.mock('@uma/data', async (original) => {
  const real = await original<typeof Data>();
  const { readFromDirectory } = await import('@uma/data/node');
  const read = readFromDirectory();
  return {
    ...real,
    fetchFromBaseUrl: () => (path: string) => {
      fake.reads++;
      return fake.broken ? Promise.reject(new Error('끊김')) : read(path);
    },
  };
});

import { deckState, save } from './actions.ts';
import { loadDeckData } from './data.ts';
import { profile as base } from './fixture.test-util.ts';
import deck from './index.ts';
import { computeDesign, mainOverlap, type DesignContext } from './model.ts';
import { skillsFromMain } from './selectors.ts';
import { DEFAULT_DECK_STATE, setSlot } from './store.ts';

const goal = signal<GoalProfile | null>(null);
fake.profile = goal;
let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as never,
  });
  ({ stop } = await startFeatures([deck]));
  await deckState.reload();
});
afterAll(() => stop());

/** 야에노 무테키(SSR) */
const MAIN = setSlot(DEFAULT_DECK_STATE.mainDeck, 0, '30032');
const profileOf = (skillIds: readonly string[], runnerCardId: string | null = null) =>
  ({
    ...base,
    goal: { ...base.goal, runnerCardId },
    skills: skillIds.map((skillId, i) => ({ ...base.skills[0]!, skillId, score: 1000 - i })),
    index: Object.fromEntries(skillIds.map((id, i) => [id, i])),
  }) as GoalProfile;

beforeEach(async () => {
  goal.value = profileOf([]);
  await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN });
});

describe('skillsFromMain', () => {
  // 자료를 한 번 읽으면 남으므로 이 시험이 맨 앞이어야 한다
  it('빼지 않는 설정이면 자료를 읽지 않고, 덱 화면 없이도 스스로 읽어 값을 준다. 실패하면 null이고 다시 읽는다', async () => {
    await save({ skipMain: false });
    const seen: (ReadonlySet<string> | null)[] = [];
    const off = effect(() => void seen.push(skillsFromMain.value));
    expect(fake.reads).toBe(0);
    fake.broken = true;
    await save({ skipMain: true });
    await vi.waitFor(() => expect(fake.reads).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(skillsFromMain.value).toBeNull();
    fake.broken = false;
    goal.value = profileOf([]);
    await vi.waitFor(() => expect(skillsFromMain.value?.size).toBeGreaterThan(0));
    expect(seen.at(-1)).toBe(skillsFromMain.value);
    off();
  });

  it('덱 화면이 뺀 스킬과 같고, 직접 넣은 필수와 계획의 스킬은 없다', async () => {
    const data = await loadDeckData();
    const all = data.index.all.filter((s) => s.factorEligible && s.localized).map((s) => s.id);
    const runner = data.catalog.cards.find((c) => c.skills.awakening.length)!.id;
    const context = (): DesignContext => ({
      data,
      profile: goal.value!,
      state: deckState.value.value,
      ownership: { hasSupport: () => true, supportLB: () => 4 },
      includeUpcoming: false,
      today: '2026-12-29',
      skillRequired: new Set(all),
      skillBookmarks: new Set(),
    });
    for (const card of [null, runner]) {
      // 모든 흰 스킬을 필수로 두면 덱 화면은 뺀 스킬을 하나도 빠짐없이 목록에 보인다
      goal.value = profileOf(all, card);
      await save({ required: [], plan: null });
      const white = () => [...skillsFromMain.value!].filter((id) => all.includes(id)).sort();
      const shown = () =>
        mainOverlap(context())
          .map((x) => x.skillId)
          .sort();
      expect(shown().length).toBeGreaterThan(5);
      expect(white()).toEqual(shown());
      expect([...computeDesign(context()).excludedSkills].sort()).toEqual(
        [...skillsFromMain.value!].sort(),
      );
      // 직접 넣은 필수와 가계도 계획의 스킬은 양쪽에서 함께 빠진다
      const [direct, planned] = shown() as [string, string];
      const plan = { cardId: runner, targetSkills: [planned] };
      await save({ required: [direct], plan });
      expect(skillsFromMain.value!.has(direct)).toBe(false);
      expect(skillsFromMain.value!.has(planned)).toBe(false);
      expect(white()).toEqual(shown());
    }
  });

  it('스위치를 끄거나, 본육성 덱이 비었거나, 고정 가중치거나, 목표가 없으면 null', async () => {
    await loadDeckData();
    expect(skillsFromMain.value).not.toBeNull();
    for (const patch of [
      { skipMain: false },
      { mainDeck: DEFAULT_DECK_STATE.mainDeck },
      { weighting: 'fixed' as const },
    ]) {
      await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN, ...patch });
      expect(skillsFromMain.value).toBeNull();
    }
    await deckState.set({ ...DEFAULT_DECK_STATE, mainDeck: MAIN });
    goal.value = null;
    expect(skillsFromMain.value).toBeNull();
  });
});
