import { describe, expect, it } from 'vitest';
import { baseAffinity, buildAffinityIndex, termIndices, treeAffinity } from './index.ts';

const index = buildAffinityIndex({
  items: [
    { id: '1', point: 2, members: ['1', '2', '3'] },
    { id: '2', point: 1, members: ['1', '2'] },
    { id: '3', point: 7, members: ['2', '3', '4', '5', '6', '7'] },
  ],
});

describe('affinity', () => {
  it('2인·3인·같은 캐릭터·데이터 없음', () => {
    expect(index.pair('1', '2')).toBe(3);
    expect(index.pair('2', '3')).toBe(9);
    expect(index.triple('1', '2', '3')).toBe(2);
    expect(index.triple('2', '3', '4')).toBe(7);
    expect(index.pair('1', '1')).toBe(0);
    expect(index.pair('1', '99')).toBeNull();
  });
  it('7항: 빈칸은 미확정', () => {
    const full = baseAffinity(['1', '2', '3', '4', '5', '6', '7'], index);
    expect(full.complete).toBe(true);
    // 1-2:3, 1-3:2, 2-3:9, (1,2,4):0, (1,2,5):0, (1,3,6):0, (1,3,7):0
    expect(full.base).toBe(14);
    const part = treeAffinity((i) => (i < 3 ? String(i + 1) : null), index);
    expect(part.knownTerms).toBe(3);
    expect(part.complete).toBe(false);
  });
  it('중간 루트 인덱스', () => {
    expect(termIndices(1)).toEqual([1, 3, 4, 7, 8, 9, 10]);
  });
});
