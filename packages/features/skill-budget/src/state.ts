/**
 * 구입장 상태와 계산 결과(내부). 밖에는 selectors.ts의 읽기 전용 값만 공개한다.
 */
import { computed } from '@preact/signals';
import { planBudget, type BudgetPlan } from '@uma/domain/budget';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { persisted } from '@uma/runtime';
import { budgetData, budgetGuides, requestGuides } from './data.ts';
import { budgetStore } from './store.ts';

export const budgetState = persisted(budgetStore);

/** 현재 목표에 맞는 공략 값(공략이 없거나 아직 불러오지 않았으면 null) */
export const guideTargets = computed<GuideTargets | null>(() => {
  const goal = activeGoalProfile.value?.goal;
  if (!goal) return null;
  const guides = budgetGuides.value;
  if (!guides) {
    requestGuides();
    return null;
  }
  return guideTargetsFor(guides, goal);
});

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
    priority: guideTargets.value?.prioritizedSkillIds ?? [],
  });
});
