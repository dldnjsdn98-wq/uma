import { describe, expect, it } from 'vitest';
import {
  aptitudeKeyOf,
  boostFromStars,
  requiredStars,
  startAptitudes,
  startGrade,
  starTotals,
} from './index.ts';

const apt = {
  turf: 7,
  dirt: 1,
  short: 2,
  mile: 5,
  middle: 7,
  long: 7,
  runner: 1,
  leader: 7,
  betweener: 7,
  chaser: 5,
};

describe('grades', () => {
  it('별 합계 → 상승 단계', () => {
    expect([0, 1, 3, 4, 6, 7, 9, 10, 18].map(boostFromStars)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('필요 별: 1·4·7·10★, 5단계 이상 불가', () => {
    expect(requiredStars(7, 7)).toBe(0);
    expect(requiredStars(8, 7)).toBe(0);
    expect(requiredStars(6, 7)).toBe(1);
    expect(requiredStars(5, 7)).toBe(4);
    expect(requiredStars(4, 7)).toBe(7);
    expect(requiredStars(3, 7)).toBe(10);
    expect(requiredStars(2, 7)).toBeNull();
  });
  it('시작 적성은 A까지, S는 유지', () => {
    expect(startGrade(1, 10)).toBe(5);
    expect(startGrade(5, 10)).toBe(7);
    expect(startGrade(8, 0)).toBe(8);
  });
  it('종류별 합산과 시작 적성', () => {
    const f = [{ type: 'mile' as const, stars: 3 }, { type: 'mile' as const, stars: 2 }, null];
    expect(starTotals(f).mile).toBe(5);
    expect(startAptitudes(apt, f).mile).toBe(7);
    expect(startAptitudes(apt, f).dirt).toBe(1);
  });
  it('이름 → 종류', () => {
    expect(aptitudeKeyOf('중거리')).toBe('middle');
    expect(aptitudeKeyOf('스피드')).toBeNull();
  });
});
