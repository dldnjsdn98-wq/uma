/**
 * 서버 기준 날짜(DOM-08) — 순수 함수만 둔다.
 * 모든 날짜는 'YYYY-MM-DD' 달력 날짜 문자열이다(시간대 없는 날짜). 한국 날짜는 KST, 일본 날짜는 JST.
 */
import type { KrJpAnchor, KrJpOffsetModel, ServerDates } from '@uma/schema/data';
import { isListed, releaseStatus } from '@uma/domain/kr-release';

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;

/** 'YYYY-MM-DD' → 1970-01-01 기준 일수 */
export function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`날짜 형식 오류: ${date}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms);
  if (back.getUTCMonth() !== Number(m[2]) - 1 || back.getUTCDate() !== Number(m[3])) {
    throw new Error(`없는 날짜: ${date}`);
  }
  return Math.round(ms / DAY_MS);
}

/** 일수 → 'YYYY-MM-DD' */
export function fromDayNumber(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days);
}

export function diffDays(a: string, b: string): number {
  return dayNumber(a) - dayNumber(b);
}

/** 주어진 시각의 KST 날짜(기본: 지금). 한국·일본은 같은 UTC+9라 JST 날짜도 같다. */
export function todayKst(now: Date | number = Date.now()): string {
  const ms = typeof now === 'number' ? now : now.getTime();
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO 시각(예: '2026-10-13T03:00:00.000Z') → KST/JST 달력 날짜 */
export function isoToKstDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`시각 형식 오류: ${iso}`);
  return todayKst(ms);
}

/** 사용자 보정 기준점을 모델 기준점과 합친다(같은 jpDate는 사용자 값 우선). 시간순 정렬. */
export function mergeAnchors(
  base: readonly KrJpAnchor[],
  userAnchors: readonly Pick<KrJpAnchor, 'jpDate' | 'krDate'>[] = [],
): KrJpAnchor[] {
  const byJp = new Map<string, KrJpAnchor>();
  for (const a of base) byJp.set(a.jpDate, a);
  for (const u of userAnchors) {
    byJp.set(u.jpDate, {
      jpDate: u.jpDate,
      krDate: u.krDate,
      offsetDays: diffDays(u.krDate, u.jpDate),
      support: 0,
      label: '사용자 보정',
    });
  }
  return [...byJp.values()].sort((a, b) => dayNumber(a.jpDate) - dayNumber(b.jpDate));
}

export interface EstimateOptions {
  /** 사용자 보정 기준점(미래시 시트의 "일섭 날짜 / 한섭 날짜" 쌍과 같은 방식) */
  userAnchors?: readonly Pick<KrJpAnchor, 'jpDate' | 'krDate'>[];
}

/**
 * 격차 모델(+사용자 보정)을 한 번 정리해 두고 일본 날짜 → 한국 예상일을 계산하는 함수를 돌려준다.
 * 많은 항목을 계산할 때(카탈로그 등) 기준점 병합·정렬을 반복하지 않는다.
 */
export function makeKrEstimator(
  model: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'>,
  options: EstimateOptions = {},
): (jpDate: string) => string {
  const anchors = mergeAnchors(model.anchors, options.userAnchors).map((a) => ({
    jp: dayNumber(a.jpDate),
    kr: dayNumber(a.krDate),
    off: a.offsetDays,
  }));
  if (anchors.length === 0) throw new Error('격차 모델 기준점이 없습니다');
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  const rate = model.extrapolation.krDaysPerJpDay;
  return (jpDate) => {
    const jp = dayNumber(jpDate);
    if (jp <= first.jp) return fromDayNumber(jp + first.off);
    if (jp >= last.jp) return fromDayNumber(last.kr + Math.round((jp - last.jp) * rate));
    const i = anchors.findIndex((a) => a.jp >= jp);
    const a = anchors[i - 1]!;
    const b = anchors[i]!;
    return fromDayNumber(Math.round(a.kr + ((b.kr - a.kr) * (jp - a.jp)) / (b.jp - a.jp)));
  };
}

/** 일본 날짜 → 한국 예상일(격차 모델). 여러 항목이면 makeKrEstimator를 쓴다. */
export function estimateKrDate(
  jpDate: string,
  model: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'>,
  options: EstimateOptions = {},
): string {
  return makeKrEstimator(model, options)(jpDate);
}

export interface ResolvedKrDate {
  /** 화면·판정에 쓸 한국 날짜. 알 수 없으면 null */
  date: string | null;
  /** true면 "예상" 표시 */
  estimated: boolean;
  source: 'kr' | 'model' | 'build-estimate' | 'none';
}

/**
 * 항목의 한국 날짜를 정한다.
 * 1) krDate가 있으면 확정
 * 2) jpDate와 모델이 있으면 모델(+사용자 보정)로 다시 계산
 * 3) 아니면 빌드 때 넣은 krEstimated
 */
export function resolveKrDate(
  dates: ServerDates,
  model?: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'> | ((jpDate: string) => string) | null,
  options: EstimateOptions = {},
): ResolvedKrDate {
  if (dates.krDate) return { date: dates.krDate, estimated: false, source: 'kr' };
  if (dates.jpDate && model) {
    const estimate = typeof model === 'function' ? model : makeKrEstimator(model, options);
    return { date: estimate(dates.jpDate), estimated: true, source: 'model' };
  }
  if (dates.krEstimated)
    return { date: dates.krEstimated, estimated: true, source: 'build-estimate' };
  return { date: null, estimated: false, source: 'none' };
}

/** 한국 서버에 출시됐는가(KST 기준). krDate가 오늘 이전·당일이면 true. 예상일만 있으면 false. */
export function isReleasedKr(dates: ServerDates, today: string = todayKst()): boolean {
  // 'YYYY-MM-DD'는 문자열 비교가 날짜 순서와 같다
  return dates.krDate !== null && dates.krDate <= today;
}

/**
 * "미출시 포함" 토글 기준(DOM-08): includeUpcoming이 false면 출시·출시(추정)만 보인다
 * (`@uma/domain/kr-release`: 예상일이 7일 이상 지나면 출시 추정). true면 미출시도 보인다.
 * 보유한 항목은 항상 보이게 하는 예외는 `@uma/feature-collection/selectors`의 listedCards·listedSupports.
 */
export function isVisible(
  dates: ServerDates,
  includeUpcoming: boolean,
  today: string = todayKst(),
): boolean {
  return isListed(dates, { includeUpcoming, today });
}

export type ReleaseState =
  'released' | 'released-estimated' | 'scheduled' | 'estimated' | 'unknown';

/**
 * 출시 상태: released(출시) / released-estimated(예상일이 7일 이상 지남, 출시 추정) /
 * scheduled(한국 날짜 확정, 미래) / estimated(예상일만) / unknown
 */
export function releaseState(
  dates: ServerDates,
  today: string = todayKst(),
  model?: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'> | null,
): ReleaseState {
  if (dates.krDate) return dayNumber(dates.krDate) <= dayNumber(today) ? 'released' : 'scheduled';
  if (releaseStatus(dates, today) === 'released-estimated') return 'released-estimated';
  return resolveKrDate(dates, model).date ? 'estimated' : 'unknown';
}
