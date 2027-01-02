/**
 * 구입장 상태와 계산 결과(내부). 밖에는 selectors.ts의 읽기 전용 값만 공개한다.
 */
import { computed } from '@preact/signals';
import { planBudget, runnerEvolutionBases, type BudgetPlan } from '@uma/domain/budget';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { persistedPair } from '@uma/runtime';
import { budgetData, budgetGuides, requestGuides } from './data.ts';
import { liveRun, opening } from './live-run.ts';
import { runnerTriggers, withRunnerTriggers } from './model.ts';
import { budgetStore, budgetSyncStore, joinState, splitState } from './store.ts';
import { effectiveDiscount, pointsInfo } from './sync-model.ts';

export const budgetState = persistedPair(budgetStore, budgetSyncStore, {
  join: joinState,
  split: splitState,
});

let loadingState: Promise<void> | null = null;
/**
 * 저장된 계획을 아직 읽지 못했으면 읽는다. 실패하면 예외이고, 다음에 부르면 다시 읽는다.
 * 진행 중이면 그 읽기를 함께 기다린다: reload는 나중에 시작한 것만 값을 넣어, 저마다 부르면 서로의 답을 버리며 끝나지 않는다(B19)
 */
export function loadState(): Promise<void> {
  loadingState ??= (async () => {
    // 저장 등이 사이에 끼면 reload는 값을 넣지 않고 끝난다
    while (!budgetState.loaded.value) await budgetState.reload();
  })().finally(() => (loadingState = null));
  return loadingState;
}

/** 현재 목표에 맞는 공략 값(공략이 없거나 아직 불러오지 않았으면 null) */
export const guideTargets = computed<GuideTargets | null>(() => {
  const profile = activeGoalProfile.value;
  if (!profile) return null;
  const guides = budgetGuides.value;
  if (!guides) {
    requestGuides();
    return null;
  }
  // 프로필을 넘겨 공략의 분류 참조(초반 가속·힐 등)를 실제 스킬 id로 펼친다
  return guideTargetsFor(guides, profile.goal, { profile });
});

/** 목표 주자의 고유·진화가 발동하려면 필요한 스킬 */
export const goalTriggers = computed(() => runnerTriggers(activeGoalProfile.value));

/** 목표 주자가 쓸 진화의 진화 전 스킬 → 진화 스킬 */
export const goalEvolutions = computed<ReadonlyMap<string, string>>(() => {
  const d = budgetData.value;
  return d ? runnerEvolutionBases(activeGoalProfile.value, d.index) : new Map();
});

/** 목표가 요구하는 스킬(목표의 필수, 발동 조건, 진화 전 스킬) */
const goalNeeds = computed(
  () =>
    new Set([
      ...(activeGoalProfile.value?.skills ?? [])
        .filter((s) => s.grade === 'required')
        .map((s) => s.skillId),
      ...goalTriggers.value.keys(),
      ...goalEvolutions.value.keys(),
    ]),
);

/** 화면과 계산이 쓰는 행: 저장된 행에 목표가 요구하는 우선 구매를 더한 것 */
export const budgetRows = computed(() =>
  withRunnerTriggers(budgetState.value.value.rows, goalNeeds.value),
);

/** 보유 Pt와, 그 값을 어디까지 믿을 수 있는지 */
export const budgetPoints = computed(() =>
  pointsInfo(budgetState.value.value, liveRun.value, opening.value),
);

/** 현재 행·보유 Pt·목표로 계산한 추천(데이터가 없으면 null). 입력이 바뀌면 다시 계산된다 */
export const currentPlan = computed<BudgetPlan | null>(() => {
  const d = budgetData.value;
  if (!d || !budgetState.loaded.value) return null;
  const s = budgetState.value.value;
  const auto = budgetRows.value.filter((r) => r.required && !r.requiredByUser);
  return planBudget(budgetRows.value, budgetPoints.value.points, {
    skills: d.index,
    profile: activeGoalProfile.value,
    discount: effectiveDiscount(s),
    balance: s.balance,
    priority: guideTargets.value?.prioritizedSkillIds ?? [],
    autoRequired: new Set(auto.map((r) => r.key)),
    // 금색·계승이라서 켜진 것은 예산이 모자라면 먼저 양보한다
    softRequired: new Set(
      auto.filter((r) => !r.skillId || !goalNeeds.value.has(r.skillId)).map((r) => r.key),
    ),
  });
});
