/** 회차 비교에 쓰는 계산: 추천과 회차마다의 청·적·녹인자, 유효 스킬(FAC-11) */
import { useMemo } from 'preact/hooks';
import type { FactorReroll } from '@uma/schema/factors';
import {
  overviewRounds,
  pickReroll,
  type FactorCatalog,
  type RerollPick,
  type RerollPickInput,
  type RoundOverview,
} from '@uma/domain/factors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { guideFor } from '../state.ts';

export interface Comparison {
  /** 견줄 것이 정해지지 않았으면(목표를 계산하는 중 등) null */
  pick: RerollPick | null;
  views: ReadonlyMap<number, RoundOverview>;
  /** 유효 스킬을 가를 근거(목표나 필수·북마크)가 있는지 */
  judged: boolean;
}

export function useComparison(
  reroll: FactorReroll,
  required: RerollPickInput['required'],
  catalog: FactorCatalog | null,
): Comparison {
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  const guide = guideFor(profile);
  const must = requiredSkills.value;
  const bookmarks = skillBookmarks.value;
  return useMemo(() => {
    if (!catalog) return { pick: null, views: new Map(), judged: false };
    const marks = {
      required: must,
      bookmarks,
      conditional: new Set(guide?.conditionalSkillIds),
    };
    const views = overviewRounds(reroll.rounds, { catalog, profile, marks });
    // 목표를 계산하는 중에 다른 추천을 잠깐 보이지 않는다. 계산하지 못했고 조건도 없으면 견줄 것이 없다
    const wait = !profile && (status === 'loading' || (status === 'error' && !required.length));
    return {
      pick:
        wait || !reroll.rounds.length
          ? null
          : pickReroll(reroll.rounds, {
              required,
              catalog,
              profile,
              guideStats: guide?.stats ?? null,
              marks,
            }),
      views: new Map(views.map((v) => [v.round, v])),
      judged: !!profile || must.size > 0 || bookmarks.size > 0,
    };
  }, [reroll, required, catalog, profile, status, guide, must, bookmarks]);
}
