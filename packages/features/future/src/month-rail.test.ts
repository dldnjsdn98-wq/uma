import { describe, expect, it } from 'vitest';
import { addDays } from '@uma/domain/income';
import { monthRail } from './month-rail.ts';

describe('달 눈금(D473)', () => {
  const ticks = (base: string, horizon: string) => {
    const rail = monthRail(base, horizon);
    return Array.from({ length: Math.floor(rail.length) + 1 }, (_, i) => rail.format(i));
  };

  it('어느 달 29·30·31일에서 시작해도 달이 하나씩 이어진다', () => {
    for (const year of [2026, 2027, 2028])
      for (let month = 1; month <= 12; month++)
        for (const day of [1, 28, 29, 30, 31]) {
          const base = `${year}-${String(month).padStart(2, '0')}-${day < 10 ? `0${day}` : day}`;
          if (addDays(base, 0) !== base) continue; // 없는 날짜
          const got = ticks(base, addDays(base, 365));
          const want = got.map((_, i) => `${((month - 1 + i) % 12) + 1}월`);
          expect(got, base).toEqual(want);
          expect(got.length, base).toBeGreaterThanOrEqual(12);
        }
  });

  it('한 달이 안 되는 계획도 레일을 한 달로 그린다', () => {
    // CourseRail은 폭을 1보다 짧게 나누지 않는다. 더 짧으면 오른쪽이 빈다
    const rail = monthRail('2026-12-02', '2026-12-08');
    expect(rail.length).toBe(1);
    expect(rail.at('2026-12-08')).toBeLessThan(1);
  });

  it('눈금은 달의 첫날이고, 날짜는 그 달 안의 제자리에 놓인다', () => {
    const { at, length } = monthRail('2026-12-31', '2027-12-31');
    expect(at('2026-12-01')).toBe(0);
    expect(at('2027-01-01')).toBe(1);
    expect(at('2027-02-15')).toBeCloseTo(2.5, 5);
    expect(at('2027-12-01')).toBe(12);
    expect(length).toBeCloseTo(12 + 30 / 31, 5);
    // 하루가 지나면 언제나 오른쪽으로 간다
    let last = -1;
    for (let d = '2026-12-31'; d <= '2028-03-02'; d = addDays(d, 1)) {
      expect(at(d)).toBeGreaterThan(last);
      last = at(d);
    }
  });
});
