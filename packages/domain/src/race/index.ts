/**
 * 레이스(대회·직접 입력) 조건을 판정용 값으로 정리한다(DOM-03, DOM-06).
 * 순수 함수만 둔다.
 */
import { eventRules, NO_RULES, type EventRules, type RuleSource } from '../event-rules/index.ts';

export type DistanceType = 'short' | 'mile' | 'middle' | 'long';
export const DISTANCE_TYPES: readonly DistanceType[] = ['short', 'mile', 'middle', 'long'];

/**
 * 거리 구분(DOM-03): 1400 이하 단거리, 1800 이하 마일, 2400 이하 중거리, 그 외 장거리.
 * 게임 기준이다(사용자 결정 2026-12-16). 현행(legacy)은 1600 미만을 단거리로 봐서 1500m가 달랐다.
 */
export function distanceType(meters: number): DistanceType {
  if (meters <= 1400) return 'short';
  if (meters <= 1800) return 'mile';
  if (meters <= 2400) return 'middle';
  return 'long';
}

/** 조건식의 distance_type 값(1=단거리 … 4=장거리) */
export function distanceTypeId(meters: number): 1 | 2 | 3 | 4 {
  return (DISTANCE_TYPES.indexOf(distanceType(meters)) + 1) as 1 | 2 | 3 | 4;
}

/** 근간 거리(400m 배수) 여부 */
export function isBasisDistance(meters: number): boolean {
  return meters % 400 === 0;
}

/** 각질: 1=도주 2=선행 3=선입 4=추입 */
export type RunningStyle = 1 | 2 | 3 | 4;
/** 화면에서 고르는 각질. 대도주(escape)는 조건 판정에서 도주로 처리한다(DECK-01) */
export type Pace = 'escape' | RunningStyle;
export const PACES: readonly Pace[] = ['escape', 1, 2, 3, 4];

export function conditionStyle(pace: Pace): RunningStyle {
  return pace === 'escape' ? 1 : pace;
}

/** raceContext 입력: 대회 데이터(Competition)나 직접 입력 값이 이 모양을 따른다. */
export interface RaceInput extends RuleSource {
  /** 1=잔디, 2=더트 */
  ground: number;
  distance: number;
  /** 경기장 id(숫자 문자열 또는 숫자). 미확인 null */
  trackId: string | number | null;
  /** 1=우, 2=좌, 3=직선. 미확인 null(0도 미확인으로 본다) */
  turn: number | null;
  season: number | null;
  weather: number | null;
  /** 마장 상태 1=양호 … 4=불량 */
  condition: number | null;
}

/** 조건 판정에 쓰는 레이스 값. 미확인은 null. */
export interface RaceContext {
  ground: number;
  distance: number;
  trackId: number | null;
  turn: number | null;
  season: number | null;
  weather: number | null;
  condition: number | null;
  /** 금지 스킬·금지 정책 */
  rules: EventRules;
}

const known = (v: number | null | undefined): number | null =>
  v == null || !Number.isFinite(v) || v === 0 ? null : v;

/** 대회 또는 직접 입력 값을 판정용 RaceContext로 바꾼다. 0과 빈 값은 미확인(null). */
export function raceContext(race: RaceInput, overrides: Partial<RaceInput> = {}): RaceContext {
  const r = { ...race, ...overrides };
  const track = r.trackId == null || r.trackId === '' ? null : Number(r.trackId);
  const hasRules = (r.banned?.length ?? 0) > 0 || r.banPolicy != null;
  return {
    ground: r.ground,
    distance: r.distance,
    trackId: known(track),
    turn: known(r.turn),
    season: known(r.season),
    weather: known(r.weather),
    condition: known(r.condition),
    rules: hasRules ? eventRules(r) : NO_RULES,
  };
}

/**
 * 직접 입력 대회(DECK-04). 금지 정책은 이전 대회에서 물려받지 않는다(현행 버그 수정):
 * 금지 목록만 받고 정책은 항상 없음.
 */
export function customRace(fields: Omit<RaceInput, 'banPolicy'>): RaceContext {
  return raceContext({ ...fields, banPolicy: null });
}
