import { describe, expect, it } from 'vitest';
import {
  calibrateDates,
  calibrationDeltas,
  estimateBasis,
  isIsoDate,
  makeKrCalibration,
  makeKrEstimator,
  mergeAnchors,
  validateCalibrationPairs,
  type OffsetModel,
} from './offset.ts';

// 실제 모델 모양: 2021년 말 이후 격차 476일, 마지막 기준점 2025-06-27, 기울기 1
const model: OffsetModel = {
  anchors: [
    { jpDate: '2021-02-24', krDate: '2022-06-20', offsetDays: 481, support: 10 },
    { jpDate: '2021-08-20', krDate: '2022-12-09', offsetDays: 476, support: 4 },
    { jpDate: '2025-06-27', krDate: '2026-10-16', offsetDays: 476, support: 100 },
  ],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2025-10-28', fittedTo: '2026-10-16' },
};

describe('날짜 검사', () => {
  it('없는 날짜·형식 오류를 거른다', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2023-02-29')).toBe(false);
    expect(isIsoDate('2026/12/01')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });
});

describe('격차 모델 추정', () => {
  it('기준점 이후는 기울기로 외삽, 사이는 보간', () => {
    const est = makeKrEstimator(model);
    expect(est('2025-07-22')).toBe('2026-11-10'); // 라인 크라프트 110902: 476일
    expect(est('2023-01-01')).toBe('2024-04-21');
    expect(est('2020-01-01')).toBe('2021-04-26'); // 첫 기준점 이전: 481일
  });
  it('사용자 기준점은 같은 일본 날짜의 모델 기준점을 이긴다', () => {
    const merged = mergeAnchors(model.anchors, [{ jpDate: '2025-06-27', krDate: '2026-10-20' }]);
    expect(merged).toHaveLength(3);
    expect(merged[2]).toMatchObject({
      krDate: '2026-10-20',
      offsetDays: 480,
      label: '사용자 보정',
    });
  });
});

describe('보정 쌍 검사', () => {
  it('형식·순서·범위·중복을 쌍마다 알려 준다', () => {
    expect(
      validateCalibrationPairs([
        { jpDate: '2025-08-01', krDate: '2026-11-20' },
        { jpDate: '2025-08-01', krDate: '2026-11-21' }, // 같은 일본 날짜
        { jpDate: '2025-09-01', krDate: '2025-08-01' }, // 한국이 더 빠름
        { jpDate: '2020-01-01', krDate: '2026-01-01' }, // 2192일: 범위 밖
        { jpDate: '2025-13-01', krDate: '2026-11-20' }, // 없는 날짜
      ]),
    ).toEqual([null, 'duplicate', 'order', 'range', 'date']);
  });
});

describe('사용자 보정', () => {
  // 사용자: 일본 2025-08-01 픽업이 한국 2026-11-10에 왔다(격차 466일, 기본 모델보다 10일 빠름)
  const pairs = [{ jpDate: '2025-08-01', krDate: '2026-11-10' }];

  it('보정 쌍이 없으면 기본 모델 그대로(이동 0)', () => {
    const cal = makeKrCalibration(model, []);
    expect(cal.pairs).toEqual([]);
    expect(cal.shift('2025-09-01')).toBe(0);
    expect(cal.estimate('2025-09-01')).toBe(cal.base('2025-09-01'));
  });

  it('보정 쌍 이후는 보정 격차로, 사이는 보간으로 옮긴다', () => {
    const cal = makeKrCalibration(model, pairs);
    expect(cal.estimate('2025-08-01')).toBe('2026-11-10');
    expect(cal.shift('2025-08-01')).toBe(-10);
    expect(cal.shift('2025-10-01')).toBe(-10); // 마지막 기준점 이후: 같은 격차 유지
    // 모델의 마지막 기준점(2025-06-27)과 사용자 기준점 사이는 0 → -10으로 보간
    const mid = cal.shift('2025-07-14');
    expect(mid).toBeLessThan(0);
    expect(mid).toBeGreaterThan(-10);
    // 오래된 날짜는 영향 없음
    expect(cal.shift('2023-01-01')).toBe(0);
  });

  it('잘못된 쌍은 무시하고 최대 3개만 쓴다', () => {
    const cal = makeKrCalibration(model, [
      { jpDate: 'x', krDate: '2026-01-01' },
      { jpDate: '2025-08-01', krDate: '2026-11-10' },
      { jpDate: '2025-08-15', krDate: '2026-11-24' },
      { jpDate: '2025-09-01', krDate: '2026-12-11' },
      { jpDate: '2025-09-15', krDate: '2026-12-25' },
    ]);
    expect(cal.pairs.map((p) => p.jpDate)).toEqual(['2025-08-01', '2025-08-15', '2025-09-01']);
  });

  it('기본 모델과의 차이(화면 표시)', () => {
    expect(calibrationDeltas(model, [...pairs, { jpDate: 'x', krDate: 'y' }])).toEqual([-10, null]);
  });

  it('항목 날짜에 반영: 확정은 그대로, 예상일은 이동, 일본 날짜만 있으면 새로 추정', () => {
    const cal = makeKrCalibration(model, pairs);
    const confirmed = { krDate: '2026-11-10', krEstimated: null, jpDate: '2025-07-22' };
    expect(calibrateDates(confirmed, cal)).toBe(confirmed);
    // 빌드 때 예상일(시트의 종류별 격차가 들어 있을 수 있음)에 보정 차이만 더한다
    expect(
      calibrateDates({ krDate: null, krEstimated: '2026-12-20', jpDate: '2025-09-01' }, cal)
        .krEstimated,
    ).toBe('2026-12-10'); // 2026-12-20 - 10
    expect(
      calibrateDates({ krDate: null, krEstimated: null, jpDate: '2025-09-01' }, cal).krEstimated,
    ).toBe('2026-12-11'); // 기본 2026-12-21 - 10
    // 일본 날짜가 없으면 보정할 수 없다
    const noJp = { krDate: null, krEstimated: '2026-12-04', jpDate: null };
    expect(calibrateDates(noJp, cal)).toBe(noJp);
    // 한국 미출시로 확인한 항목은 일본 날짜가 있어도 다시 예상하지 않는다(D404)
    const unreleased = {
      krDate: null,
      krEstimated: null,
      jpDate: '2025-02-14',
      krUnreleased: true as const,
    };
    expect(calibrateDates(unreleased, cal)).toBe(unreleased);
    expect(estimateBasis(unreleased, cal)).toBe('none');
    // 보정 없음
    const est = { krDate: null, krEstimated: '2026-12-20', jpDate: '2025-09-01' };
    expect(calibrateDates(est, null)).toBe(est);
  });

  it('근거 표시: 확정·기본 모델·사용자 보정', () => {
    const cal = makeKrCalibration(model, pairs);
    expect(estimateBasis({ krDate: '2026-01-01', krEstimated: null, jpDate: null }, cal)).toBe(
      'confirmed',
    );
    expect(
      estimateBasis({ krDate: null, krEstimated: '2026-12-20', jpDate: '2025-09-01' }, cal),
    ).toBe('user');
    expect(
      estimateBasis({ krDate: null, krEstimated: '2026-12-20', jpDate: '2025-09-01' }, null),
    ).toBe('model');
    expect(estimateBasis({ krDate: null, krEstimated: '2026-12-04', jpDate: null }, cal)).toBe(
      'model',
    );
    expect(estimateBasis({ krDate: null, krEstimated: null, jpDate: null }, cal)).toBe('none');
  });
});
