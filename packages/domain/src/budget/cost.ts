/**
 * 구입 비용(SPB-04): 힌트 Lv 할인 + 상태 할인, 상위 단계의 하위 비용 합산.
 */

/** 힌트 Lv 0~5 할인율(%) */
export const HINT_DISCOUNT = [0, 10, 20, 30, 35, 40] as const;
/** 상태 할인: 없음 / 추가 할인 4% / 수완가 10% */
export const STATUS_DISCOUNTS = [0, 4, 10] as const;
export type StatusDiscount = (typeof STATUS_DISCOUNTS)[number];

export const MAX_POINTS = 20000;

export const isStatusDiscount = (n: unknown): n is StatusDiscount =>
  (STATUS_DISCOUNTS as readonly unknown[]).includes(n);

/** 기본 비용 × (100 − 힌트 할인 − 상태 할인)% 내림. 값이 올바르지 않으면 null */
export function hintCost(
  base: number | null | undefined,
  hintLv: number | null | undefined,
  discount: number = 0,
): number | null {
  if (!Number.isInteger(base) || base! < 0) return null;
  if (!Number.isInteger(hintLv) || hintLv! < 0 || hintLv! > 5) return null;
  if (!isStatusDiscount(discount)) return null;
  return Math.floor((base! * (100 - HINT_DISCOUNT[hintLv!]! - discount)) / 100);
}

export interface TierCost {
  /** 그 단계의 단독 기본 비용 */
  base: number | null;
  /** 힌트 Lv(모르면 null → 하위 단계는 0으로 본다) */
  hintLv: number | null;
  /** 이미 습득한 단계(비용 0) */
  owned?: boolean;
}

/**
 * 상위 단계(◎·금색) 하나를 사는 총비용: 자기 비용 + 아직 사지 않은 하위 단계 비용.
 * 게임 화면의 상위 스킬 비용도 이렇게 합산되어 보인다.
 * 자기 힌트를 모르거나 기본 비용이 없으면 null. 하위 단계 힌트를 모르면 Lv0으로 계산한다(많게 잡음).
 */
export function purchaseCost(
  self: TierCost,
  lower: readonly TierCost[],
  discount: number = 0,
): number | null {
  const own = hintCost(self.base, self.hintLv, discount);
  if (own == null) return null;
  let total = own;
  for (const t of lower) {
    if (t.owned) continue;
    const c = hintCost(t.base, t.hintLv ?? 0, discount);
    if (c == null) return null;
    total += c;
  }
  return total;
}

/** screen-only = 자료에 기본 비용이 없어 화면 비용을 그대로 씀 */
export type CostStatus = 'unknown' | 'hint-only' | 'match' | 'mismatch' | 'screen-only';

/** 화면 비용과 힌트 계산 비용 대조 */
export function costCheck(
  expected: number | null,
  screenCost: number | null,
): { expected: number | null; status: CostStatus; conflict: boolean } {
  if (expected == null) return { expected, status: 'unknown', conflict: false };
  if (!Number.isInteger(screenCost)) return { expected, status: 'hint-only', conflict: false };
  const conflict = expected !== screenCost;
  return { expected, status: conflict ? 'mismatch' : 'match', conflict };
}
