import { describe, expect, it } from 'vitest';
import { pairColumns } from './factor-lines.ts';

/** 세로 자리로 묶는다. 75 이상 떨어지면 짝이 아니다 */
const pairs = (left: number[], right: number[], worth: number) =>
  pairColumns(left, right, (l, r) => (Math.abs(l - r) < 75 ? Math.abs(l - r) : null), worth);

describe('두 열의 칸을 줄로 묶기', () => {
  it('더 가까운 대각선보다 짝이 많은 쪽을 고른다', () => {
    expect(pairs([30, 120], [-16, 71], 1e6)).toEqual([
      [30, -16],
      [120, 71],
    ]);
  });

  it('짝의 수가 같으면 차이의 합이 작은 쪽이다', () => {
    expect(pairs([0, 100], [60], 1e6)).toEqual([[100, 60]]);
    expect(pairs([100], [60, 130], 1e6)).toEqual([[100, 130]]);
  });

  it('한쪽에 칸이 없는 줄은 짝 없이 둔다', () => {
    expect(pairs([0, 100, 200], [0, 200], 1e6)).toEqual([
      [0, 0],
      [200, 200],
    ]);
    expect(pairs([0], [100], 1e6)).toEqual([]);
    expect(pairs([], [1], 1e6)).toEqual([]);
  });

  it('worth가 작으면, 많이 떨어진 두 짝보다 꼭 맞는 한 짝을 고른다', () => {
    expect(pairs([100, 200], [30, 130], 1e6)).toHaveLength(2);
    expect(pairs([100, 170], [30, 100], 75)).toEqual([[100, 100]]);
  });

  it('짝 없이 두면 안 되는 왼쪽 칸이 있으면, 조금 더 멀어도 그 칸과 묶는다', () => {
    const near = (l: number, r: number) => (Math.abs(l - r) < 75 ? Math.abs(l - r) : null);
    const pick = (lone: number, worth = 1e6) =>
      pairColumns([0, 100], [55], near, worth, (i) => (i ? 0 : lone));
    expect(pick(0)).toEqual([[100, 55]]);
    expect(pick(1000)).toEqual([[0, 55]]);
    // 빼는 값이 작으면 그보다 많이 가까운 쪽을 이기지 못한다
    expect(pick(5, 75)).toEqual([[100, 55]]);
    expect(pick(20, 75)).toEqual([[0, 55]]);
    // 짝이 될 칸이 없으면 그대로 비운다
    expect(pairColumns([0, 100], [], near, 1e6, () => 1000)).toEqual([]);
  });
});
