/**
 * 구입장이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-skill-budget/selectors`만 import).
 * 후보를 넣으려면 intent `skillBudget.importCandidates`를 보낸다.
 */
import { computed } from '@preact/signals';
import type { BalanceStatus, OptimizeError, PickReason } from '@uma/domain/budget';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { budgetState, currentPlan } from './state.ts';

export interface BudgetPlanSummary {
  /** 계산한 목표 id(목표가 없으면 null: 필수만 계산) */
  goalId: string | null;
  points: number;
  /** 계산 실패(필수 비용 초과 등)면 error, picks는 빈 배열 */
  error: OptimizeError | null;
  picks: readonly { skillId: string; name: string; cost: number; why: PickReason }[];
  cost: number;
  remaining: number;
  /** 회복량·종반 가속 목표(균형을 끄면 빈 배열) */
  balance: readonly BalanceStatus[];
  balanceMet: boolean;
  /** 계산에서 빠진 후보 수(확인 필요·조건 불일치 등) */
  excluded: number;
}

/**
 * 현재 추천 구입 목록. 스킬 데이터를 아직 불러오지 않았으면 null
 * (intent `skillBudget.importCandidates`를 보내면 불러온다).
 */
export const budgetPlan = computed<BudgetPlanSummary | null>(() => {
  const plan = currentPlan.value;
  if (!plan) return null;
  const s = budgetState.value.value;
  const r = plan.result;
  return {
    goalId: activeGoalProfile.value?.goal.id ?? null,
    points: s.points,
    error: r.ok ? null : r.error,
    picks: r.ok
      ? r.items.map((c) => ({ skillId: c.id, name: c.name, cost: c.cost ?? 0, why: r.why[c.key]! }))
      : [],
    cost: r.ok ? r.cost : 0,
    remaining: r.ok ? r.remaining : s.points,
    balance: r.ok ? r.balance : [],
    balanceMet: r.ok ? r.balanceMet : true,
    excluded: plan.candidates.filter((c) => c.reason != null).length,
  };
});
