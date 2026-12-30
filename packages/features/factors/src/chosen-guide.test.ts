/** 목표에서 고른 공략(Goal.guideKey)을 인자 평가가 따르는지 */
import { describe, expect, it, vi } from 'vitest';
import type { GoalProfile } from '@uma/schema/goal';

vi.mock('./data.ts', async (original) => {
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
    ...(await original<object>()),
    loadGuides: async () => [guide('cm1/a', 1200), guide('cm1/b', 1300)],
  };
});
const { guideStatsFor } = await import('./state.ts');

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
  it('인자 평가의 목표 스탯도 그 공략 값이다', async () => {
    guideStatsFor(profile());
    await vi.waitFor(() => expect(guideStatsFor(profile())?.stamina).toBe(1200));
    expect(guideStatsFor(profile('cm1/b'))?.stamina).toBe(1300);
  });
});
