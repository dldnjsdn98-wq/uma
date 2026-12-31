// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { initRuntime } from '@uma/runtime';
import type { GoalPace } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { goalState } from './actions.ts';
import { GoalChip } from './GoalChip.tsx';
import { addGoal, createGoal } from './model.ts';
import { goalStore } from './store.ts';

type RuntimePlatform = Parameters<typeof initRuntime>[0]['platform'];

describe('목표 칩 글자(D115)', () => {
  beforeAll(async () => {
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform: { has: () => false } as unknown as RuntimePlatform });
    await storage.register([goalStore]);
  });
  afterEach(cleanup);

  const chipText = async (name: string, pace: GoalPace) => {
    const goal = createGoal(
      { name, pace, target: { kind: 'competition', competitionId: 'cm39' } },
      '2026-12-23T00:00:00.000Z',
    );
    await goalState.update((s) => addGoal(s, goal));
    render(<GoalChip />);
    return screen.getByTestId('goal-chip').textContent;
  };

  it('자동 이름에 든 각질은 한 번만 나온다', async () => {
    expect(await chipText('1월 챔피언스 미팅 CLASSIC (예상) 선행', '2')).toBe(
      '1월 챔피언스 미팅 CLASSIC (예상), 선행',
    );
    cleanup();
    expect(await chipText('마일 챔피언십 대도주', 'escape')).toBe('마일 챔피언십, 대도주');
  });

  it('각질이 없거나 다른 각질로 끝나는 이름은 그대로 둔다', async () => {
    expect(await chipText('우리 팀', '2')).toBe('우리 팀, 선행');
    cleanup();
    expect(await chipText('연습 대도주', '1')).toBe('연습 대도주, 도주');
    cleanup();
    expect(await chipText('선행', '2')).toBe('선행, 선행');
  });
});
