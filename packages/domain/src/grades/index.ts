/**
 * 적성 등급과 적인자 보정(DOM-01·02). 등급 1~8 = G~S, 인자로는 A(7)까지만 올린다.
 * 가계도(PLN)·목표 균형 규칙(GOAL-04)이 같은 공식을 쓴다.
 */
import type { CardAptitudes } from '@uma/schema/data';

/** 적성 A */
export const GRADE_A = 7;
export const GRADE_LABELS = ['', 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'] as const;

/** 적성 10종(카드 aptitudes 키 = 적인자 종류) */
export type AptitudeKey = keyof CardAptitudes;
export const APTITUDE_KEYS: readonly AptitudeKey[] = [
  'turf',
  'dirt',
  'short',
  'mile',
  'middle',
  'long',
  'runner',
  'leader',
  'betweener',
  'chaser',
];
export const isAptitudeKey = (v: unknown): v is AptitudeKey =>
  typeof v === 'string' && (APTITUDE_KEYS as readonly string[]).includes(v);

/** 한국어 적인자 이름(인자 개체의 이름과 같다) */
export const APTITUDE_NAMES: Readonly<Record<AptitudeKey, string>> = {
  turf: '잔디',
  dirt: '더트',
  short: '단거리',
  mile: '마일',
  middle: '중거리',
  long: '장거리',
  runner: '도주',
  leader: '선행',
  betweener: '선입',
  chaser: '추입',
};
const BY_NAME = new Map(Object.entries(APTITUDE_NAMES).map(([k, v]) => [v, k as AptitudeKey]));
/** 적인자 이름 → 종류(모르는 이름이면 null) */
export const aptitudeKeyOf = (name: string): AptitudeKey | null => BY_NAME.get(name.trim()) ?? null;

/** DOM-02: 같은 종류 별 합계 → 시작 적성 상승 단계(1★ +1, 4★ +2, 7★ +3, 10★ +4) */
export function boostFromStars(stars: number): number {
  if (stars >= 10) return 4;
  if (stars >= 7) return 3;
  if (stars >= 4) return 2;
  if (stars >= 1) return 1;
  return 0;
}

/**
 * from → to 단계로 올리는 데 필요한 별 합계. 0단계 0, 1단계 1★, 2단계 4★, 3단계 7★, 4단계 10★.
 * 4단계를 넘으면 시작 보정으로 도달할 수 없어 null.
 */
export function requiredStars(from: number, to: number): number | null {
  const steps = Math.max(0, to - from);
  if (steps > 4) return null;
  return steps === 0 ? 0 : 1 + (steps - 1) * 3;
}

/** 인자로 보정한 시작 적성. 이미 A 이상이면 그대로, 아니면 A까지 */
export function startGrade(base: number, stars: number): number {
  if (base >= GRADE_A) return base;
  return Math.min(GRADE_A, base + boostFromStars(stars));
}

/** 적인자(별 합계를 계산할 단위) */
export interface RedFactor {
  type: AptitudeKey;
  stars: number;
}

/** 종류별 별 합계 */
export function starTotals(factors: readonly (RedFactor | null | undefined)[]) {
  const out = {} as Record<AptitudeKey, number>;
  for (const k of APTITUDE_KEYS) out[k] = 0;
  for (const f of factors) if (f) out[f.type] += f.stars;
  return out;
}

/** 카드 적성 10종에 적인자들을 반영한 시작 적성 */
export function startAptitudes(
  aptitudes: CardAptitudes,
  factors: readonly (RedFactor | null | undefined)[],
): Record<AptitudeKey, number> {
  const totals = starTotals(factors);
  const out = {} as Record<AptitudeKey, number>;
  for (const k of APTITUDE_KEYS) out[k] = startGrade(aptitudes[k], totals[k]);
  return out;
}
