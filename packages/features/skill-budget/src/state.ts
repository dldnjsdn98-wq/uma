/**
 * 구입장 상태와 계산 결과(내부). 밖에는 selectors.ts의 읽기 전용 값만 공개한다.
 */
import { computed } from '@preact/signals';
import { planBudget, type BudgetPlan } from '@uma/domain/budget';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { persisted } from '@uma/runtime';
import { budgetData } from './data.ts';
import { budgetStore } from './store.ts';

export const budgetState = persisted(budgetStore);

/** 현재 행·보유 Pt·목표로 계산한 추천(데이터가 없으면 null). 입력이 바뀌면 다시 계산된다 */
export const currentPlan = computed<BudgetPlan | null>(() => {
  const d = budgetData.value;
  if (!d || !budgetState.loaded.value) return null;
  const s = budgetState.value.value;
  return planBudget(s.rows, s.points, {
    skills: d.index,
    profile: activeGoalProfile.value,
    discount: s.discount,
    balance: s.balance,
  });
});
