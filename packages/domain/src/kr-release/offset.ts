/**
 * 한·일 격차 모델과 사용자 보정(DOM-08). 순수 함수, 날짜는 'YYYY-MM-DD'(한국 KST, 일본 JST 달력 날짜).
 *
 * 모델(kr-jp-offset.json): 확정된 (일본, 한국) 날짜 기준점 + 마지막 기준점 이후 기울기.
 * 사용자 보정: 최근 픽업·이벤트 같은 (일본 날짜, 한국 날짜) 쌍 1~3개를 기준점으로 더한다.
 * 같은 일본 날짜면 사용자 값이 이긴다.
 */
import type { KrJpAnchor, KrJpOffsetModel, ServerDates } from '@uma/schema/data';

const DAY = 86_400_000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'YYYY-MM-DD'가 실제 있는 날짜인가 */
export function isIsoDate(s: string): boolean {
  const m = DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const day = (s: string): number => {
  if (!isIsoDate(s)) throw new Error(`날짜 형식 오류: ${s}`);
  return Math.round(Date.parse(`${s}T00:00:00Z`) / DAY);
};
const iso = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);

/** 보정 쌍(사용자 입력) */
export interface KrJpPair {
  jpDate: string;
  krDate: string;
}

export type OffsetModel = Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'>;

/** 사용자 보정 기준점을 모델 기준점과 합친다(같은 jpDate는 사용자 값 우선). 시간순 정렬. */
export function mergeAnchors(
  base: readonly KrJpAnchor[],
  userAnchors: readonly KrJpPair[] = [],
): KrJpAnchor[] {
  const byJp = new Map<string, KrJpAnchor>();
  for (const a of base) byJp.set(a.jpDate, a);
  for (const u of userAnchors) {
    byJp.set(u.jpDate, {
      jpDate: u.jpDate,
      krDate: u.krDate,
      offsetDays: day(u.krDate) - day(u.jpDate),
      support: 0,
      label: '사용자 보정',
    });
  }
  return [...byJp.values()].sort((a, b) => day(a.jpDate) - day(b.jpDate));
}

/**
 * 일본 날짜 → 한국 예상일 함수. 기준점 병합·정렬은 한 번만 한다.
 * 첫 기준점 이전은 첫 격차, 기준점 사이는 선형 보간, 마지막 이후는 기울기로 외삽.
 */
export function makeKrEstimator(
  model: OffsetModel,
  userAnchors: readonly KrJpPair[] = [],
): (jpDate: string) => string {
  const anchors = mergeAnchors(model.anchors, userAnchors).map((a) => ({
    jp: day(a.jpDate),
    kr: day(a.krDate),
    off: a.offsetDays,
  }));
  if (anchors.length === 0) throw new Error('격차 모델 기준점이 없습니다');
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  const rate = model.extrapolation.krDaysPerJpDay;
  return (jpDate) => {
    const jp = day(jpDate);
    if (jp <= first.jp) return iso(jp + first.off);
    if (jp >= last.jp) return iso(last.kr + Math.round((jp - last.jp) * rate));
    const i = anchors.findIndex((a) => a.jp >= jp);
    const a = anchors[i - 1]!;
    const b = anchors[i]!;
    return iso(Math.round(a.kr + ((b.kr - a.kr) * (jp - a.jp)) / (b.jp - a.jp)));
  };
}

/** 보정 쌍 최대 개수 */
export const MAX_CALIBRATION_PAIRS = 3;
/** 한국이 일본보다 이만큼 이상 늦거나 빠르면 입력 오류로 본다(현재 격차 약 476일) */
export const CALIBRATION_OFFSET_RANGE = { min: 0, max: 1000 } as const;

export type PairError = 'date' | 'order' | 'range' | 'duplicate';

/** 보정 쌍 검사. 반환: 쌍마다 오류(없으면 null) */
export function validateCalibrationPairs(pairs: readonly KrJpPair[]): (PairError | null)[] {
  const seen = new Set<string>();
  return pairs.map((p) => {
    if (!isIsoDate(p.jpDate) || !isIsoDate(p.krDate)) return 'date';
    const off = day(p.krDate) - day(p.jpDate);
    if (off < 0) return 'order';
    if (off < CALIBRATION_OFFSET_RANGE.min || off > CALIBRATION_OFFSET_RANGE.max) return 'range';
    if (seen.has(p.jpDate)) return 'duplicate';
    seen.add(p.jpDate);
    return null;
  });
}

/** 기본 모델 + 사용자 보정을 함께 쓰는 계산기 */
export interface KrCalibration {
  /** 쓰인 보정 쌍(검사를 통과한 것만, 0개면 보정 없음) */
  pairs: readonly KrJpPair[];
  /** 기본 모델 추정 */
  base: (jpDate: string) => string;
  /** 보정 반영 추정 */
  estimate: (jpDate: string) => string;
  /** 보정이 이 일본 날짜의 추정일을 며칠 옮기는가(보정 - 기본) */
  shift: (jpDate: string) => number;
}

/** 검사를 통과한 쌍만 써서 계산기를 만든다(잘못된 쌍은 무시) */
export function makeKrCalibration(model: OffsetModel, pairs: readonly KrJpPair[]): KrCalibration {
  const errors = validateCalibrationPairs(pairs);
  const ok = pairs.filter((_, i) => errors[i] === null).slice(0, MAX_CALIBRATION_PAIRS);
  const base = makeKrEstimator(model);
  const estimate = ok.length ? makeKrEstimator(model, ok) : base;
  return {
    pairs: ok,
    base,
    estimate,
    shift: (jp) => (ok.length ? day(estimate(jp)) - day(base(jp)) : 0),
  };
}

/** 쌍마다 "기본 모델이 이 일본 날짜에 낸 한국 추정일과 실제 한국 날짜의 차이(일)" — 화면 표시용 */
export function calibrationDeltas(
  model: OffsetModel,
  pairs: readonly KrJpPair[],
): (number | null)[] {
  const base = makeKrEstimator(model);
  const errors = validateCalibrationPairs(pairs);
  return pairs.map((p, i) => (errors[i] ? null : day(p.krDate) - day(base(p.jpDate))));
}

/** 추정일의 근거 */
export type EstimateBasis = 'confirmed' | 'model' | 'user' | 'none';

/**
 * 보정을 항목 날짜에 반영한다.
 * - krDate가 있으면 그대로(확정). 한국 미출시로 확인한 항목(krUnreleased)도 그대로: 예상이 틀린 것을 이미 안다
 * - jpDate와 빌드 때 예상일(krEstimated)이 있으면 예상일을 보정만큼 옮긴다
 *   (시트·수집 단계의 종류별 격차를 살리고, 사용자 보정은 차이만 더한다)
 * - jpDate만 있으면 보정 모델로 새로 추정
 * - 일본 날짜가 없으면 보정할 수 없어 그대로
 */
export function calibrateDates<T extends ServerDates>(dates: T, cal: KrCalibration | null): T {
  if (!cal || cal.pairs.length === 0 || dates.krDate || dates.krUnreleased || !dates.jpDate)
    return dates;
  const krEstimated = dates.krEstimated
    ? iso(day(dates.krEstimated) + cal.shift(dates.jpDate))
    : cal.estimate(dates.jpDate);
  return krEstimated === dates.krEstimated ? dates : { ...dates, krEstimated };
}

/** 이 항목의 한국 날짜가 무엇에서 왔는가(툴팁용) */
export function estimateBasis(dates: ServerDates, cal: KrCalibration | null): EstimateBasis {
  if (dates.krDate) return 'confirmed';
  if (dates.krUnreleased || (!dates.krEstimated && !dates.jpDate)) return 'none';
  return cal && cal.pairs.length > 0 && dates.jpDate ? 'user' : 'model';
}
