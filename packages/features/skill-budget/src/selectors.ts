/**
 * 구입장이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-skill-budget/selectors`만 import).
 * 후보를 넣으려면 intent `skillBudget.importCandidates`를 보낸다.
 */
import { computed } from '@preact/signals';
import type { BalanceStatus, PickReason, PlanError } from '@uma/domain/budget';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { budgetPoints, budgetState, currentPlan } from './state.ts';
import type { PointsState } from './sync-model.ts';

export interface BudgetPlanSummary {
  /** 어느 육성 기록의 계획인지(B19). 육성과 잇지 않았으면 null. 다른 육성의 화면에 보이지 않는다 */
  runId: string | null;
  /** 계산한 목표 id(목표가 없으면 null: 필수만 계산) */
  goalId: string | null;
  /** null = 보유 Pt를 모름(0 Pt와 다르다) */
  points: number | null;
  /** 보유 Pt를 어디까지 믿을 수 있는지(B19) */
  pointsState: PointsState;
  /** 우선 구매를 다 사지 못하거나 계산할 수 없으면 error. 살 수 있는 만큼은 `relaxed`에 있다 */
  error: PlanError | null;
  /** 고른 스킬. error가 있으면 relaxed의 것(없으면 빈 배열) */
  picks: readonly { skillId: string; name: string; cost: number; why: PickReason }[];
  cost: number;
  /** error면 평가하지 않아 null */
  remaining: number | null;
  /** 우선 구매가 넘쳐 대안을 냈음: soft = 금색·계승 기본 우선을 풀었음, partial = 꼭 필요한 것도 일부만 */
  relaxed: 'soft' | 'partial' | null;
  /** 회복량·종반 가속 목표(균형을 끄면 빈 배열) */
  balance: readonly BalanceStatus[];
  /** error면 평가하지 않아 null */
  balanceMet: boolean | null;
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
  const { points, state } = budgetPoints.value;
  const r = plan.result;
  const shown = r.ok ? r : (plan.relaxed?.result ?? null);
  return {
    runId: budgetState.value.value.link?.activeId ?? null,
    goalId: activeGoalProfile.value?.goal.id ?? null,
    points,
    pointsState: state,
    error: r.ok ? null : r.error,
    relaxed: plan.relaxed?.kind ?? null,
    picks: (shown?.items ?? []).map((c) => ({
      skillId: c.id,
      name: c.name,
      cost: c.cost ?? 0,
      why: shown!.why[c.key]!,
    })),
    cost: shown?.cost ?? 0,
    remaining: r.ok ? r.remaining : null,
    balance: r.ok ? r.balance : [],
    balanceMet: r.ok ? r.balanceMet : null,
    excluded: plan.candidates.filter((c) => c.reason != null).length,
  };
});
