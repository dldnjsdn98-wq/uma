/** 목표에서 고른 공략(Goal.guideKey)을 공개 selector(육성 도우미가 읽는다)가 따르는지 */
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
    guidesLoaded: signal([guide('cm1/a', 1200), guide('cm1/b', 1300)]),
    requestGuides: vi.fn(),
    gimmicksLoaded: signal([]),
    requestGimmicks: vi.fn(),
  };
});
const { activeGoalProfile } = (await import('@uma/feature-goal/selectors')) as unknown as {
  activeGoalProfile: Signal<GoalProfile | null>;
};
const { activeGuideTargets } = await import('./selectors.ts');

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
  it('바꾸면 공개하는 공략 값도 바뀌고, 없는 공략이면 기본으로 돌아간다', () => {
    const at = (key?: string) => {
      activeGoalProfile.value = profile(key);
      return activeGuideTargets.value?.guideKey;
    };
    expect(at()).toBe('cm1/a');
    expect(at('cm1/b')).toBe('cm1/b');
    expect(at('cm1/지워짐')).toBe('cm1/a');
  });
});
