import { describe, expect, it } from 'vitest';
import type { KrJpOffsetModel } from '@uma/schema/data';
import {
  addDays,
  dayNumber,
  estimateKrDate,
  fromDayNumber,
  isReleasedKr,
  isVisible,
  isoToKstDate,
  mergeAnchors,
  releaseState,
  resolveKrDate,
  todayKst,
} from '../src/server-date';

const model: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'> = {
  anchors: [
    { jpDate: '2021-02-24', krDate: '2022-06-20', offsetDays: 481, support: 10 },
    { jpDate: '2021-08-20', krDate: '2022-12-09', offsetDays: 476, support: 4 },
    { jpDate: '2025-06-27', krDate: '2026-10-16', offsetDays: 476, support: 100 },
  ],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2025-10-28', fittedTo: '2026-10-16' },
};

describe('날짜 기본', () => {
  it('일수 변환 왕복', () => {
    expect(fromDayNumber(dayNumber('2024-02-29'))).toBe('2024-02-29');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(() => dayNumber('2023-02-29')).toThrow();
    expect(() => dayNumber('2023/02/01')).toThrow();
  });
  it('KST 날짜 경계: UTC 15:00이 KST 자정', () => {
    expect(todayKst(Date.parse('2026-12-09T14:59:59Z'))).toBe('2026-12-09');
    expect(todayKst(Date.parse('2026-12-09T15:00:00Z'))).toBe('2026-12-10');
    expect(isoToKstDate('2026-10-13T03:00:00.000Z')).toBe('2026-10-13');
  });
});

describe('격차 모델', () => {
  it('첫 기준점 이전은 첫 격차', () => {
    expect(estimateKrDate('2021-01-01', model)).toBe(addDays('2021-01-01', 481));
  });
  it('기준점 위는 그대로, 사이는 선형 보간', () => {
    expect(estimateKrDate('2021-08-20', model)).toBe('2022-12-09');
    // 2023-01-01은 격차가 같은 476 구간 안
    expect(estimateKrDate('2023-01-01', model)).toBe(addDays('2023-01-01', 476));
    // 2021-02-24(481) ~ 2021-08-20(476) 중간쯤은 476~481 사이
    const mid = estimateKrDate('2021-05-24', model);
    const off = dayNumber(mid) - dayNumber('2021-05-24');
    expect(off).toBeGreaterThanOrEqual(476);
    expect(off).toBeLessThanOrEqual(481);
  });
  it('마지막 기준점 이후는 기울기로 외삽', () => {
    expect(estimateKrDate('2026-09-11', model)).toBe('2027-12-31');
    const faster = { ...model, extrapolation: { ...model.extrapolation, krDaysPerJpDay: 0.5 } };
    expect(estimateKrDate('2025-07-07', faster)).toBe(addDays('2026-10-16', 5));
  });
  it('사용자 보정 기준점이 우선한다', () => {
    const user = [{ jpDate: '2026-01-01', krDate: '2027-03-01' }];
    expect(estimateKrDate('2026-01-01', model, { userAnchors: user })).toBe('2027-03-01');
    const merged = mergeAnchors(model.anchors, [{ jpDate: '2025-06-27', krDate: '2026-10-20' }]);
    expect(merged).toHaveLength(3);
    expect(merged[2]).toMatchObject({ krDate: '2026-10-20', offsetDays: 480, support: 0 });
  });
});

describe('resolveKrDate · 출시 판정', () => {
  it('한국 미출시로 확인한 항목은 모델로 예상하지 않는다(D404)', () => {
    const dates = {
      krDate: null,
      krEstimated: null,
      jpDate: '2025-02-14',
      krUnreleased: true as const,
    };
    expect(resolveKrDate(dates, model)).toEqual({ date: null, estimated: false, source: 'none' });
    expect(releaseState(dates, '2026-12-30', model)).toBe('unknown');
    expect(isVisible(dates, false, '2026-12-30')).toBe(false);
  });
  const kr = { krDate: '2026-12-10', krEstimated: null, jpDate: '2025-08-21' };
  const jpOnly = { krDate: null, krEstimated: '2027-12-31', jpDate: '2026-09-11' };
  const none = { krDate: null, krEstimated: null, jpDate: null };
  it('우선순위: 한국 확정 > 모델 > 빌드 예상', () => {
    expect(resolveKrDate(kr, model)).toEqual({
      date: '2026-12-10',
      estimated: false,
      source: 'kr',
    });
    expect(
      resolveKrDate(jpOnly, model, {
        userAnchors: [{ jpDate: '2026-09-11', krDate: '2027-06-01' }],
      }),
    ).toEqual({
      date: '2027-06-01',
      estimated: true,
      source: 'model',
    });
    expect(resolveKrDate(jpOnly)).toEqual({
      date: '2027-12-31',
      estimated: true,
      source: 'build-estimate',
    });
    expect(resolveKrDate(none, model)).toEqual({ date: null, estimated: false, source: 'none' });
  });
  it('출시일 당일 KST부터 출시', () => {
    expect(isReleasedKr(kr, '2026-12-09')).toBe(false);
    expect(isReleasedKr(kr, '2026-12-10')).toBe(true);
    expect(isReleasedKr(jpOnly, '2030-01-01')).toBe(false);
  });
  it('미출시 포함 토글', () => {
    expect(isVisible(jpOnly, false, '2026-12-10')).toBe(false);
    expect(isVisible(jpOnly, true, '2026-12-10')).toBe(true);
  });
  it('출시 상태', () => {
    expect(releaseState(kr, '2026-12-10')).toBe('released');
    expect(releaseState(kr, '2026-12-01')).toBe('scheduled');
    expect(releaseState(jpOnly, '2026-12-10', model)).toBe('estimated');
    expect(releaseState(none, '2026-12-10', model)).toBe('unknown');
    // 예상일이 7일 이상 지났는데 krDate가 없으면 출시(추정)
    expect(releaseState(jpOnly, '2028-01-07')).toBe('released-estimated');
    expect(releaseState(jpOnly, '2028-01-06')).toBe('estimated');
  });
  it('미출시 포함이 꺼져 있어도 출시(추정)는 보인다', () => {
    expect(isVisible(jpOnly, false, '2028-01-07')).toBe(true);
    expect(isVisible(jpOnly, false, '2028-01-06')).toBe(false);
  });
});
