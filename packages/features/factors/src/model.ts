/** 순수 뷰모델: 개체 판정·점수·정렬·필터 */
import {
  evaluateIndividual,
  factorContextFromProfile,
  goalScore,
  type CategorySummary,
  type FactorCatalog,
  type FactorEvaluation,
  type GoalScore,
} from '@uma/domain/factors';
import type { FactorCriteria, FactorIndividual } from '@uma/schema/factors';
import type { GoalProfile, StatKeyName } from '@uma/schema/goal';
import type { FactorSort } from './store.ts';

export interface ScoredIndividual {
  individual: FactorIndividual;
  evaluation: FactorEvaluation;
  /** 목표가 없으면 null */
  score: GoalScore | null;
}

/** 공략 목표 스탯(GuideTargets.stats). null = 공략 없음(코스 추정) */
type GuideStats = Partial<Record<StatKeyName, number | null>> | null;

export function scoreIndividual(
  individual: FactorIndividual,
  catalog: FactorCatalog,
  profile: GoalProfile | null,
  criteria: FactorCriteria,
  guideStats: GuideStats = null,
): ScoredIndividual {
  const evaluation = evaluateIndividual(individual, {
    catalog,
    ctx: factorContextFromProfile(profile),
    criteria,
  });
  return {
    individual,
    evaluation,
    score: profile ? goalScore(evaluation.rows, profile, catalog, { guideStats }) : null,
  };
}

/** guideStats: 목표에 맞는 공략의 목표 스탯(없으면 코스 추정) */
export function scoreAll(
  list: readonly FactorIndividual[],
  catalog: FactorCatalog,
  profile: GoalProfile | null,
  criteria: FactorCriteria,
  guideStats: GuideStats = null,
): ScoredIndividual[] {
  const ctx = factorContextFromProfile(profile);
  return list.map((individual) => {
    const evaluation = evaluateIndividual(individual, { catalog, ctx, criteria });
    return {
      individual,
      evaluation,
      score: profile ? goalScore(evaluation.rows, profile, catalog, { guideStats }) : null,
    };
  });
}

const STATUS_ORDER = { pass: 0, pending: 1, fail: 2 } as const;

export function sortScored(
  list: readonly ScoredIndividual[],
  sort: FactorSort,
): ScoredIndividual[] {
  const byUpdated = (a: ScoredIndividual, b: ScoredIndividual) =>
    b.individual.updatedAt.localeCompare(a.individual.updatedAt);
  const cmp: Record<FactorSort, (a: ScoredIndividual, b: ScoredIndividual) => number> = {
    score: (a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1) || byUpdated(a, b),
    status: (a, b) =>
      STATUS_ORDER[a.evaluation.status] - STATUS_ORDER[b.evaluation.status] ||
      (b.score?.score ?? -1) - (a.score?.score ?? -1),
    updated: byUpdated,
    name: (a, b) => a.individual.name.localeCompare(b.individual.name, 'ko'),
  };
  return [...list].sort(cmp[sort]);
}

/** 개체의 별 합계(목록 한 줄 요약) */
export const totalStars = (e: FactorEvaluation) =>
  Object.values(e.summary).reduce((n, s) => n + s.stars, 0);

/** 분류 칸 문구(FAC-09): "N종 S★", 별 미확인 수는 따로. 없으면 null */
export function categoryCell(s: CategorySummary): { text: string; unknown: number } | null {
  if (!s.types) return null;
  return { text: `${s.types}종 ${s.stars}★`, unknown: s.unknownStars };
}

/** 마장 판정 집계(FAC-09): 유효 / 제외(대회·각질 조건 불일치) / 확인 필요 */
export function courseCounts(e: Pick<FactorEvaluation, 'counts'>) {
  return { valid: e.counts.valid, excluded: e.counts.mismatch, check: e.counts.pending };
}
