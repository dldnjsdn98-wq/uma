/** 목표를 지웠다가 되돌려도 목표별 북마크와 제외가 남는지(D261) */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initRuntime, intents, persisted, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import skills from './index.ts';
import { startSeeding } from './seed.ts';
import { prefsStore } from './store.ts';

interface TestGoal {
  id: string;
  required: string[];
  excluded: string[];
}
const goals = vi.hoisted(() => ({
  state: undefined as unknown as { value: { activeId: string | null; goals: TestGoal[] } },
}));
vi.mock('@uma/feature-goal/selectors', async () => {
  const { computed, signal: make } = await import('@preact/signals');
  const state = make<{ activeId: string | null; goals: TestGoal[] }>({ activeId: null, goals: [] });
  goals.state = state;
  return {
    goalList: computed(() =>
      state.value.goals.map((g) => ({
        id: g.id,
        name: g.id,
        active: g.id === state.value.activeId,
      })),
    ),
    activeGoalAdjustments: computed(() => {
      const g = state.value.goals.find((x) => x.id === state.value.activeId);
      return g
        ? { goalId: g.id, adjustments: { required: g.required, excluded: g.excluded, weights: {} } }
        : null;
    }),
  };
});

const prefs = persisted(prefsStore);
const g1: TestGoal = { id: 'g1', required: [], excluded: ['1'] };
const g2: TestGoal = { id: 'g2', required: [], excluded: [] };
let stop = () => {};
/** goal.setSkillRequired로 보낸 [목표, 스킬] */
let sent: [string, string][] = [];
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(async () => {
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as unknown as Parameters<
      typeof initRuntime
    >[0]['platform'],
  });
  // 저장소만 등록한다. 시드는 시험이 때를 맞춰 켠다
  await startFeatures([{ ...skills, setup: () => {} }]);
  await prefs.reload();
  sent = [];
  vi.spyOn(intents, 'send').mockImplementation(async (_type, payload) => {
    const p = payload as { goalId: string; skillId: string };
    sent.push([p.goalId, p.skillId]);
  });
});
afterEach(() => stop());

it('지우고 새 목표를 만든 뒤 되돌려도 북마크와 제외가 남는다', async () => {
  await prefs.set({
    ...prefsStore.defaults(),
    base: { bookmarks: [], required: ['1'] },
    byGoal: { g1: { bookmarks: ['7'] } },
  });
  goals.state.value = { activeId: 'g1', goals: [g1] };
  stop = startSeeding();
  await settle();
  goals.state.value = { activeId: null, goals: [] };
  await settle();
  goals.state.value = { activeId: 'g2', goals: [g2] };
  await settle();
  expect(sent).toEqual([['g2', '1']]);

  goals.state.value = { activeId: 'g1', goals: [g1, g2] };
  await settle();
  expect(prefs.value.value.byGoal.g1).toEqual({ bookmarks: ['7'] });
  expect(sent).toEqual([['g2', '1']]);
});

it('앱을 켤 때 이미 없던 목표의 값은 새 목표를 볼 때 정리한다', async () => {
  await prefs.set({
    ...prefsStore.defaults(),
    byGoal: { gone: { bookmarks: ['7'] }, g1: { bookmarks: null } },
  });
  goals.state.value = { activeId: 'g2', goals: [g1, g2] };
  stop = startSeeding();
  await settle();
  expect(Object.keys(prefs.value.value.byGoal).sort()).toEqual(['g1', 'g2']);
});

it('처음 보는 목표라도 제외한 스킬은 필수로 넣지 않는다', async () => {
  await prefs.set({ ...prefsStore.defaults(), base: { bookmarks: [], required: ['1', '2'] } });
  goals.state.value = { activeId: 'g1', goals: [g1] };
  stop = startSeeding();
  await settle();
  expect(sent).toEqual([['g1', '2']]);
});
