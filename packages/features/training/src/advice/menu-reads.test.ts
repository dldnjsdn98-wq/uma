/** 섬 특훈 단추의 우정 수를 읽는 중인지(D387) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingMenuRead } from '@uma/domain/training-advice';
import { clearTrainingMenu, noteTrainingMenu, specialReading } from './menu-reads.ts';

const read = (friends: number | null, x: Partial<TrainingMenuRead> = {}) =>
  noteTrainingMenu(
    {
      selected: 'wit',
      gains: [0, 0, 0, 0, 9],
      skillPt: 5,
      failRate: 0,
      islandSpecial: { state: 'ready', friends, hint: true },
      ...x,
    },
    13,
  );

describe('섬 특훈의 우정 수', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    clearTrainingMenu();
    vi.useRealTimers();
  });
  it('못 읽은 동안은 읽는 중이고, 읽으면 바로 끝난다', () => {
    expect(specialReading.value).toBe(false);
    read(null);
    expect(specialReading.value).toBe(true);
    read(0);
    expect(specialReading.value).toBe(false);
  });
  it('끝내 못 읽으면 4초 뒤에 끝난다. 같은 턴에 다른 훈련을 눌러도 다시 기다리지 않고, 다음에 다시 열면 기다린다', () => {
    read(null);
    vi.advanceTimersByTime(3900);
    expect(specialReading.value).toBe(true);
    vi.advanceTimersByTime(200);
    expect(specialReading.value).toBe(false);
    read(null, { selected: 'guts' });
    expect(specialReading.value).toBe(false);
    clearTrainingMenu();
    read(null);
    expect(specialReading.value).toBe(true);
  });
  it('특훈권이 없으면 기다릴 것이 없다', () => {
    read(null, { islandSpecial: { state: 'none', friends: null, hint: null } });
    expect(specialReading.value).toBe(false);
  });
});
