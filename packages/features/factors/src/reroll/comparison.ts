/** 회차 추천에 쓰는 계산(FAC-11). 비교 화면(use-comparison.ts)과 버블(bubble-pick.ts)이 함께 쓴다 */
import {
  pickReroll,
  type EffectiveMarks,
  type FactorCatalog,
  type RerollPick,
  type RerollPickInput,
} from '@uma/domain/factors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import type { FactorRerollRound } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import { guideFor } from '../state.ts';

/** 지금 목표와 사용자가 정한 것. 시그널을 읽는다 */
export const comparisonBasis = () => {
  const profile = activeGoalProfile.value;
  return {
    profile,
    status: goalProfileStatus.value,
    guide: guideFor(profile),
    must: requiredSkills.value,
    bookmarks: skillBookmarks.value,
  };
};
export type ComparisonBasis = ReturnType<typeof comparisonBasis>;

export const marksOf = ({ must, bookmarks, guide }: ComparisonBasis): EffectiveMarks => ({
  required: must,
  bookmarks,
  conditional: new Set(guide?.conditionalSkillIds),
});

/**
 * 목표를 계산하는 중에 다른 추천을 잠깐 보이지 않는다. 계산하지 못했고 조건도 없으면 견줄 것이 없다. 둘 다 null
 */
export function pickFor(
  rounds: readonly FactorRerollRound[],
  required: RerollPickInput['required'],
  catalog: FactorCatalog,
  basis: ComparisonBasis,
): RerollPick | null {
  const profile: GoalProfile | null = basis.profile;
  const { status, guide } = basis;
  if (!profile && (status === 'loading' || (status === 'error' && !required.length))) return null;
  if (!rounds.length) return null;
  return pickReroll(rounds, {
    required,
    catalog,
    profile,
    guideStats: guide?.stats ?? null,
    marks: marksOf(basis),
  });
}
