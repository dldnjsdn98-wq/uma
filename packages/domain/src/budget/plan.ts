/**
 * 구입장 계산 한 번에: 행 → 후보 준비 → 균형 목표 → 배분 → 균형 평가.
 */
import type { BalanceRule, GoalProfile } from '@uma/schema/goal';
import { evaluateBalance, type BalanceResult } from '../goal/balance.ts';
import { optimizeBudget, type BalanceTargets, type OptimizeResult } from './optimize.ts';
import {
  countedRecovery,
  prepareCandidates,
  type BudgetRow,
  type BudgetSkills,
  type Candidate,
  type ProfileLike,
} from './prepare.ts';

type BalanceProfile = ProfileLike & Pick<GoalProfile, 'balance'>;

/** 습득한 스킬 id(확인한 행만) */
export const ownedSkillIds = (rows: readonly BudgetRow[]): string[] =>
  rows.filter((r) => r.owned && r.reviewed && r.skillId).map((r) => r.skillId!);

/**
 * 같은 계열의 상·하위를 함께 습득했으면 상위만 남긴다. 게임에서 상위가 하위를 대신하므로
 * 하위의 회복량·가속까지 세면 균형이 채워진 것처럼 보인다(D250)
 */
export function topTiers(ids: readonly string[], skills: Pick<BudgetSkills, 'lower'>): string[] {
  const replaced = new Set(ids.flatMap((id) => skills.lower(id)));
  return ids.filter((id) => !replaced.has(id));
}

/**
 * 프로필의 균형 규칙 중 구입으로 채울 수 있는 것(회복량·종반 가속)과 습득 스킬로 이미 채운 양.
 * 온존 판정 구간 뒤에 발동하는 회복('after')은 회복량에 셈하지 않는다.
 * 체감(diminishing)은 제약이 아니라 점수 규칙이고, 적성은 구입으로 바꿀 수 없어 빠진다.
 */
export function balanceTargets(
  profile: BalanceProfile,
  ownedIds: readonly string[],
  rules: readonly BalanceRule[] = profile.balance,
): BalanceTargets {
  const owned = [...new Set(ownedIds)]
    .map((id) => profile.skills[profile.index[id] ?? -1])
    .filter((s) => s != null && s.suitable);
  const out: BalanceTargets = {};
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.kind === 'recovery' && rule.minPct > 0)
      out.recovery = {
        minPct: rule.minPct,
        ownedPct: owned.reduce((n, s) => n + (s ? countedRecovery(s) : 0), 0),
      };
    if (rule.kind === 'acceleration' && rule.minCount > 0)
      out.acceleration = {
        minCount: rule.minCount,
        ownedCount: owned.filter((s) => s?.lateAccel).length,
      };
  }
  return out;
}

/**
 * 습득 + 추천 스킬 중 실제로 남는 것. 같은 계열 상위를 사면 습득한 하위를 대신하므로
 * 하위는 빼고 센다(회복량·가속이 이중으로 세어지지 않게).
 */
export function effectiveSkillIds(
  owned: readonly string[],
  picked: readonly { id: string }[],
  skills: Pick<BudgetSkills, 'family'>,
): string[] {
  const replaced = new Set(picked.flatMap((p) => skills.family(p.id)));
  return [...owned.filter((id) => !replaced.has(id)), ...picked.map((p) => p.id)];
}

export interface PlanOptions {
  skills: BudgetSkills;
  profile: BalanceProfile | null;
  discount?: number;
  /** 균형 규칙 적용(기본 true). false면 ① 필수 → ③ 가치 최대만 */
  balance?: boolean;
  /** 공략 우선순위(스킬 id, 앞이 높음. domain/guides의 prioritizedSkillIds). 없으면 가치만 */
  priority?: readonly string[];
  /**
   * 자동으로 우선 구매가 된 행의 key(레어·계승, 목표가 요구하는 스킬). 아직 계산할 수 없으면(확인 전 등)
   * 오류로 전체 추천을 막지 않고 그 행만 뺀다. 직접 정한 우선 구매는 전처럼 오류로 알린다
   */
  autoRequired?: ReadonlySet<string>;
}

export interface BudgetPlan {
  candidates: Candidate[];
  result: OptimizeResult<Candidate>;
  /** 습득 + 추천 스킬의 균형 평가(목표가 없거나 실패면 null) */
  report: BalanceResult | null;
  /** 자동 우선 구매지만 아직 계산할 수 없어 뺀 후보 */
  held: Candidate[];
}

export function planBudget(
  rows: readonly BudgetRow[],
  points: number,
  { skills, profile, discount = 0, balance = true, priority = [], autoRequired }: PlanOptions,
): BudgetPlan {
  const prepared = prepareCandidates(rows, { skills, profile, discount });
  const isHeld = (c: Candidate) => c.required && c.reason != null && !!autoRequired?.has(c.key);
  const held = prepared.filter(isHeld);
  const candidates = held.length
    ? prepared.map((c) => (isHeld(c) ? { ...c, required: false, unvaluedRequired: false } : c))
    : prepared;
  const owned = topTiers(ownedSkillIds(rows), skills);
  const targets = balance && profile ? balanceTargets(profile, owned) : null;
  const result = optimizeBudget(candidates, points, targets, priority);
  const report =
    profile && result.ok
      ? evaluateBalance({ skillIds: effectiveSkillIds(owned, result.items, skills) }, profile)
      : null;
  return { candidates, result, report, held };
}
