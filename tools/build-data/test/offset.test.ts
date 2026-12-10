import { describe, expect, it } from 'vitest';
import { addDays } from '@uma/data/server-date';
import { fitKrJpOffset } from '../src/steps/offset';

describe('fitKrJpOffset', () => {
  it('같은 격차 연속 구간은 끝점만 남긴다', () => {
    const pairs = ['2022-01-01', '2022-02-01', '2022-03-01', '2022-04-01'].map((jp) => ({
      jp,
      kr: addDays(jp, 476),
    }));
    const m = fitKrJpOffset(pairs);
    expect(m.anchors.map((a) => a.jpDate)).toEqual(['2022-01-01', '2022-04-01']);
    expect(m.anchors.every((a) => a.offsetDays === 476)).toBe(true);
    expect(m.anchors.reduce((s, a) => s + a.support, 0)).toBe(4);
    expect(m.extrapolation.krDaysPerJpDay).toBe(1);
  });
  it('같은 일본 날짜는 중앙값, 거꾸로 가는 한국 날짜는 버린다', () => {
    const m = fitKrJpOffset([
      { jp: '2022-01-01', kr: '2023-04-22' }, // 476
      { jp: '2022-01-01', kr: '2023-04-23' }, // 477
      { jp: '2022-01-01', kr: '2023-09-01' }, // 이상치
      { jp: '2022-02-01', kr: '2023-04-01' }, // 거꾸로 → 제외
      { jp: '2022-03-01', kr: '2023-06-20' },
    ]);
    expect(m.anchors[0]).toMatchObject({ jpDate: '2022-01-01', offsetDays: 477, support: 3 });
    expect(m.anchors.map((a) => a.jpDate)).toEqual(['2022-01-01', '2022-03-01']);
  });
  it('따라잡는 중이면 기울기가 1보다 작다', () => {
    const pairs = Array.from({ length: 12 }, (_, i) => {
      const jp = addDays('2022-01-01', i * 30);
      return { jp, kr: addDays('2023-04-22', i * 20) };
    });
    const m = fitKrJpOffset(pairs);
    expect(m.extrapolation.krDaysPerJpDay).toBeCloseTo(0.667, 2);
  });
  it('빈 입력은 오류', () => {
    expect(() => fitKrJpOffset([])).toThrow();
  });
});
