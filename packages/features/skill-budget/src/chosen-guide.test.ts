/** 목표에서 고른 공략(Goal.guideKey)을 스킬 구입이 따르는지 */
import { describe, expect, it, vi } from 'vitest';
import type { Signal } from '@preact/signals';
import type { GoalProfile } from '@uma/schema/goal';

vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const guide = (key: string, stamina: number) => ({
    schemaVersion: 3,
    key,
    eventId: 'cm1',
    groups: [
      {
        id: 'g',
        pace: '3',
        required: [],
        recommended: [],
        conditional: [],
        priority: [{ id: '1', name: '스킬' }],
        stats: { speed: null, stamina, power: null, guts: null, wit: null },
        staminaCut: null,
        accelMin: null,
        presets: [],
      },
    ],
    runners: [],
  });
  return {
    budgetData: signal(null),
    budgetGuides: signal([guide('cm1/a', 1200), guide('cm1/b', 1300)]),
    requestGuides: vi.fn(),
  };
});
const { activeGoalProfile } = (await import('@uma/feature-goal/selectors')) as unknown as {
  activeGoalProfile: Signal<GoalProfile | null>;
};
const { guideTargets } = await import('./state.ts');

const profile = (guideKey?: string) =>
  ({
    goal: {
      id: 'g',
      name: 'g',
      target: { kind: 'competition', competitionId: 'cm1' },
      pace: '3',
      runnerCardId: null,
      ...(guideKey ? { guideKey } : {}),
    },
    course: { distance: 2000 },
    skills: [],
  }) as unknown as GoalProfile;

describe('목표에서 고른 공략', () => {
  it('스킬 구입의 공략 값도 그 공략이다', () => {
    activeGoalProfile.value = profile();
    expect(guideTargets.value?.guideKey).toBe('cm1/a');
    activeGoalProfile.value = profile('cm1/b');
    expect(guideTargets.value?.guideKey).toBe('cm1/b');
  });
});
