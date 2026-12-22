/**
 * 재획득 비교(FAC-11). 회차마다 필수 인자(판정 기준 FAC-08)를 얼마나 채웠는지 세고, 많이 채운 순으로 놓는다.
 * 별 수로만 센다: 이름·별을 사용자가 확인했는지(reviewed)는 판정하지 않고 `unreviewed`로 알려만 준다.
 */
import type { FactorCriteria, FactorRerollRound } from '@uma/schema/factors';
import { normalizeFactorName, type FactorCatalog } from './catalog.ts';
import { isValidStars } from './parse.ts';

/** met: 채움 / short: 별 부족 / missing: 없음 / unknown: 있지만 별을 모르거나 엇갈림 */
export type RerollGoalStatus = 'met' | 'short' | 'missing' | 'unknown';

export interface RerollGoal {
  name: string;
  /** 필요한 별 */
  stars: number;
  /** 이 회차의 별. 없으면 0, 모르면 null */
  actual: number | null;
  status: RerollGoalStatus;
}

export interface RerollResult {
  round: number;
  /** 목록을 끝까지 읽었는지. 아니면 순위가 없다 */
  complete: boolean;
  /** 1부터. 채운 수와 부족한 별이 같으면 같은 순위. 덜 읽었거나 기준이 없으면 null */
  rank: number | null;
  goals: RerollGoal[];
  met: number;
  /** 채우지 못한 목표의 부족한 별 합(모르는 별은 0으로 본다) */
  lacking: number;
  /** 사용자가 아직 확인하지 않은 인자 수 */
  unreviewed: number;
}

function resultOf(
  round: FactorRerollRound,
  required: FactorCriteria['required'],
  keyOf: (name: string) => string,
): RerollResult {
  const byName = new Map(round.factors.map((f) => [keyOf(f.name), f]));
  const goals = required.map(({ name, stars }): RerollGoal => {
    const f = byName.get(keyOf(name));
    if (!f) return { name, stars, actual: 0, status: 'missing' };
    if (!isValidStars(f.stars) || f.conflict)
      return { name, stars, actual: null, status: 'unknown' };
    return { name, stars, actual: f.stars, status: f.stars >= stars ? 'met' : 'short' };
  });
  return {
    round: round.round,
    complete: round.complete,
    rank: null,
    goals,
    met: goals.filter((g) => g.status === 'met').length,
    lacking: goals.reduce((n, g) => n + Math.max(0, g.stars - (g.actual ?? 0)), 0),
    unreviewed: round.factors.filter((f) => !f.reviewed).length,
  };
}

/** 회차 비교: 순위가 있는 회차(많이 채운 순 → 부족한 별이 적은 순 → 회차 순) 다음에 순위 없는 회차 */
export function compareReroll(
  rounds: readonly FactorRerollRound[],
  required: FactorCriteria['required'],
  catalog: FactorCatalog,
): RerollResult[] {
  const keyOf = (name: string) => normalizeFactorName(catalog.get(name)?.name ?? name);
  const results = rounds.map((r) => resultOf(r, required, keyOf));
  const ranked = results
    .filter((r) => r.complete && required.length > 0)
    .sort((a, b) => b.met - a.met || a.lacking - b.lacking || a.round - b.round);
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    r.rank = prev && prev.met === r.met && prev.lacking === r.lacking ? prev.rank : i + 1;
  });
  return [...ranked, ...results.filter((r) => r.rank === null).sort((a, b) => a.round - b.round)];
}
