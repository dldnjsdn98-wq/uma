import { describe, expect, it } from 'vitest';
import { shownRanks, type SkillRow } from './view.ts';

const row = (id: string, rank: number | null, localized: boolean, grade = 'core'): SkillRow =>
  ({
    v: { skillId: id, rank, grade },
    entry: { localized },
    name: id,
    searchKey: id,
  }) as unknown as SkillRow;

describe('shownRanks(화면 순위)', () => {
  it('한국 미출시 스킬을 빼고 1부터 이어 매긴다(3위가 빠지지 않음)', () => {
    const rows = [row('a', 1, true), row('b', 2, true), row('c', 3, false), row('d', 4, true)];
    const r = shownRanks(rows);
    expect([r.get('a'), r.get('b'), r.get('d')]).toEqual([1, 2, 3]);
    expect(r.has('c')).toBe(false);
  });

  it('필수는 미출시여도 번호를 받고, 순위 없는 스킬은 번호가 없다', () => {
    const rows = [row('x', 2, false, 'required'), row('y', 1, true), row('z', null, true)];
    const r = shownRanks(rows);
    expect(r.get('y')).toBe(1);
    expect(r.get('x')).toBe(2);
    expect(r.has('z')).toBe(false);
  });
});
