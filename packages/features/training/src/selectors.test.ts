import { describe, expect, it } from 'vitest';
import { currentRunOf } from './selectors.ts';

const rec = (over: { lastTurn?: number | null; ended?: boolean; updatedAt?: string }) => ({
  updatedAt: over.updatedAt ?? '2026-12-30T03:00:00.000Z',
  summary: {
    trainee: null,
    supports: [],
    lastTurn: over.lastTurn === undefined ? 40 : over.lastTurn,
    stats: [],
    hints: 0,
    ended: over.ended ?? false,
  },
});

describe('currentRun(홈이 읽는 하던 육성)', () => {
  it('끝나지 않았고 턴을 아는 기록만 준다', () => {
    expect(currentRunOf(rec({}))).toEqual({
      turn: 40,
      updatedAt: Date.parse('2026-12-30T03:00:00.000Z'),
    });
    expect(currentRunOf(rec({ ended: true }))).toBeNull();
    expect(currentRunOf(rec({ lastTurn: null }))).toBeNull();
    expect(currentRunOf(rec({ lastTurn: 0 }))).toBeNull();
    expect(currentRunOf(rec({ updatedAt: '모름' }))).toBeNull();
    expect(currentRunOf(undefined)).toBeNull();
  });
});
