/** 회차 비교에 쓰는 계산: 추천과 회차마다의 청·적·녹인자, 유효 스킬(FAC-11) */
import { useMemo } from 'preact/hooks';
import type { FactorReroll } from '@uma/schema/factors';
import {
  overviewRounds,
  type FactorCatalog,
  type RerollPick,
  type RerollPickInput,
  type RoundOverview,
} from '@uma/domain/factors';
import { comparisonBasis, marksOf, pickFor } from './comparison.ts';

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
  const basis = comparisonBasis();
  const { profile, status, guide, must, bookmarks } = basis;
  return useMemo(() => {
    if (!catalog) return { pick: null, views: new Map(), judged: false };
    const views = overviewRounds(reroll.rounds, { catalog, profile, marks: marksOf(basis) });
    return {
      pick: pickFor(reroll.rounds, required, catalog, basis),
      views: new Map(views.map((v) => [v.round, v])),
      judged: !!profile || must.size > 0 || bookmarks.size > 0,
    };
  }, [reroll, required, catalog, profile, status, guide, must, bookmarks]);
}
