// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initRuntime, startTodayClock } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { goalState } from './actions.ts';
import { addGoal, createGoal, raceEnded } from './model.ts';
import { activeGoalEnded } from './selectors.ts';
import { profileState } from './state.ts';
import { goalStore } from './store.ts';

type RuntimePlatform = Parameters<typeof initRuntime>[0]['platform'];

describe('raceEnded', () => {
  it('종료일 당일은 진행 중, 다음 날부터 끝', () => {
    const race = { startKr: '2026-11-13', endKr: '2026-11-19' };
    expect(raceEnded(race, '2026-11-12')).toBe(false);
    expect(raceEnded(race, '2026-11-19')).toBe(false);
    expect(raceEnded(race, '2026-11-20')).toBe(true);
  });

  it('종료일이 없으면 시작일로 보고, 날짜가 없으면 끝나지 않는다', () => {
    expect(raceEnded({ startKr: '2026-11-13', endKr: null }, '2026-11-14')).toBe(true);
    expect(raceEnded({ startKr: null, endKr: null }, '2026-11-14')).toBe(false);
  });
});

describe('activeGoalEnded', () => {
  afterEach(() => vi.useRealTimers());

  it('목표 없음·계산 중은 null, 자정이 지나면 true', async () => {
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform: { has: () => false } as unknown as RuntimePlatform });
    await storage.register([goalStore]);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-11-19T23:59:58+09:00'));
    const stop = startTodayClock();
    expect(activeGoalEnded.value).toBeNull();

    const goal = createGoal(
      { name: '챔미', target: { kind: 'competition', competitionId: 'cm39' }, pace: '2' },
      '2026-11-01T00:00:00.000Z',
    );
    await goalState.update((s) => addGoal(s, goal));
    expect(activeGoalEnded.value).toBeNull();

    profileState.value = {
      status: 'ready',
      profile: {
        goal: { id: goal.id },
        race: { startKr: '2026-11-13', endKr: '2026-11-19' },
      } as GoalProfile,
    };
    expect(activeGoalEnded.value).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(activeGoalEnded.value).toBe(true);
    stop();
  });
});
