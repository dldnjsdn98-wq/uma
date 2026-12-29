/**
 * 재획득 회차 추천(FAC-11). 끝까지 읽은 회차만 견준다.
 * ① 조건 인자를 많이 채운 회차(`compareReroll`의 순서) ② 같으면 목표 적합 점수(`goalScore`)가 높은 회차.
 * 점수와 순위의 계산은 바꾸지 않고 읽기만 한다. 이름·별을 확인했는지(reviewed)는 `goalScore`처럼 보지 않는다.
 */
import type { FactorCriteria, FactorEntry, FactorRerollRound } from '@uma/schema/factors';
import type { GoalProfile, StatKeyName } from '@uma/schema/goal';
import { normalizeFactorName, type FactorCatalog } from './catalog.ts';
import { factorContextFromProfile } from './context.ts';
import { evaluateIndividual, type ClassifiedFactor } from './evaluate.ts';
import { isValidStars } from './parse.ts';
import { compareReroll } from './reroll.ts';
import { onlyIn, overviewRounds, type EffectiveMarks, type EffectiveSkill } from './reroll-view.ts';
import { goalScore, type GoalScore, type ScorePart } from './score.ts';

/**
 * 목표 점수 차이가 이만큼 이하면 비슷하다고 본다. 실제 목표(2026-12 cm39, 각질 넷)로 회차 6000묶음을 만들어 재니 흰 인자의
 * 별 하나는 가운뎃값 0.9점, 열에 아홉이 1.7점 이하를 움직이고, 청·적인자의 별 하나는 열에 아홉이 2.2점 이상을 움직였다.
 */
export const REROLL_CLOSE_POINTS = 2;

/** 유효 스킬이 이만큼(종) 이상 많으면 뚜렷하게 많다고 본다. 하나 차이는 회차마다 흔하다 */
const MORE_TYPES = 2;

/** 그 회차가 앞선 까닭 */
export type RerollPickReason =
  | { kind: 'met'; met: number; total: number }
  | { kind: 'lacking'; stars: number }
  /** 유효 스킬: 종류가 더 많음 / 별이 더 많음 / 더 가치 있음(count 0). names = 견준 회차에 없는 것(앞이 좋은 것) */
  | { kind: 'skills'; by: 'types' | 'stars' | 'value'; count: number; names: string[] }
  /** 가장 크게 보탠 인자 */
  | { kind: Exclude<ScorePart, 'skills'>; factor: string; stars: number };

/** 유효 스킬이 추천보다 뚜렷하게 많은데 추천이 아닌 회차 */
export interface RerollPassed {
  round: number;
  /** 그 회차의 유효 스킬 종류 수 */
  types: number;
  /** 추천한 회차가 그 회차보다 앞선 까닭 하나 */
  behind: RerollPickReason;
}

export type RerollPick = {
  /** 덜 읽어 뺀 회차 */
  skipped: number[];
} & (
  | { kind: 'none'; why: 'one-round' | 'incomplete' | 'no-basis' }
  | {
      kind: 'pick';
      round: number;
      reasons: RerollPickReason[];
      /** reasons가 견준 회차. 모든 회차보다 앞서면 null */
      versus: number | null;
      alternative: { round: number; reasons: RerollPickReason[] } | null;
      /** 유효 스킬이 가장 많은 회차가 추천이 아닌 까닭. 대안과 같은 회차일 수 있다 */
      passed: RerollPassed | null;
    }
  /** 앞선 회차들이 비슷하다. by: 점수가 비슷함 / 조건을 똑같이 채웠고 목표가 없어 더 견줄 것이 없음 */
  | { kind: 'close'; rounds: number[]; by: 'score' | 'required' }
  /** rounds가 앞서지만, checks의 별을 알면 결과가 달라질 수 있다 */
  | { kind: 'unsure'; rounds: number[]; checks: { round: number; name: string }[] }
);

export interface RerollPickInput {
  required: FactorCriteria['required'];
  catalog: FactorCatalog;
  /** 지금 목표. 없으면 조건 인자로만 견준다 */
  profile: GoalProfile | null;
  /** 목표에 맞는 공략의 목표 스탯(개체 점수와 같은 값을 쓰게) */
  guideStats?: Partial<Record<StatKeyName, number | null>> | null;
  /** 유효 스킬의 근거. 이유의 수와 이름에만 쓰고 순서에는 쓰지 않는다 */
  marks?: EffectiveMarks;
}

interface Standing {
  round: number;
  met: number;
  lacking: number;
  score: GoalScore | null;
  /** 반올림하지 않은 총점 */
  points: number;
  /** 유효 스킬(이유에만 쓴다) */
  effective: readonly EffectiveSkill[];
}

const isUnknown = (f: Pick<FactorEntry, 'stars' | 'conflict'>) =>
  !isValidStars(f.stars) || !!f.conflict;

/** 별을 모르는 인자가 가질 수 있는 가장 많은 별 */
function mostStars(f: Pick<FactorEntry, 'variants'>): 1 | 2 | 3 {
  const known = (f.variants ?? []).filter(isValidStars);
  return known.length && known.length === f.variants!.length
    ? (Math.max(...known) as 1 | 2 | 3)
    : 3;
}

const raised = <T extends FactorEntry>(rows: readonly T[]): T[] =>
  rows.map((f) => (isUnknown(f) ? { ...f, stars: mostStars(f), conflict: false } : f));

const pointsOf = (s: GoalScore) => Object.values(s.parts).reduce((n, p) => n + p.points, 0);

/** 조건 인자가 앞선 정도(0이면 같다) */
const byRequired = (a: Standing, b: Standing) => b.met - a.met || a.lacking - b.lacking;

function decide(list: readonly Standing[]): {
  kind: 'pick' | 'close';
  rounds: number[];
  tied: Standing[];
} {
  const sorted = [...list].sort((a, b) => byRequired(a, b) || b.points - a.points);
  const top = sorted[0]!;
  const tied = sorted.filter((s) => byRequired(top, s) === 0);
  const near = tied.filter((s) => top.points - s.points <= REROLL_CLOSE_POINTS);
  return {
    kind: near.length > 1 ? 'close' : 'pick',
    rounds: near.map((s) => s.round),
    tied,
  };
}

/** a가 b보다 점수가 높은 분야(차이가 큰 순) */
function leads(a: Standing, b: Standing): { part: ScorePart; by: number }[] {
  if (!a.score || !b.score) return [];
  const [x, y] = [a.score.parts, b.score.parts];
  return (Object.keys(x) as ScorePart[])
    .map((part) => ({ part, by: x[part].points - y[part].points }))
    .filter((d) => d.by > 0)
    .sort((p, q) => q.by - p.by);
}

function reasonFor(part: ScorePart, a: Standing, b: Standing): RerollPickReason {
  if (part !== 'skills') {
    const best = a
      .score!.contributions.filter((c) => c.part === part)
      .reduce((x, y) => (y.value > x.value ? y : x));
    return { kind: part, factor: best.factor, stars: best.stars };
  }
  const names = onlyIn(a, b).map((e) => e.name);
  const stars = (s: Standing) => s.effective.reduce((n, e) => n + (e.stars ?? 0), 0);
  const types = a.effective.length - b.effective.length;
  if (types > 0) return { kind: 'skills', by: 'types', count: types, names };
  const more = stars(a) - stars(b);
  if (more > 0) return { kind: 'skills', by: 'stars', count: more, names };
  return { kind: 'skills', by: 'value', count: 0, names };
}

/** 가장 크게 앞선 분야와, 뚜렷하게(1점 이상) 앞선 다음 분야 */
const scoreReasons = (a: Standing, b: Standing): RerollPickReason[] =>
  leads(a, b)
    .filter((d, i) => i === 0 || (i === 1 && d.by >= 1))
    .map((d) => reasonFor(d.part, a, b));

/** 유효 스킬이 가장 많은 회차(추천보다 뚜렷하게 많을 때만). 수가 같으면 점수가 높은 회차 */
function mostSkills(top: Standing, others: readonly Standing[]): Standing | null {
  const [most] = [...others].sort(
    (a, b) => b.effective.length - a.effective.length || b.points - a.points,
  );
  return most && most.effective.length - top.effective.length >= MORE_TYPES ? most : null;
}

/** 유효 스킬이 더 많은 회차를 추천이 앞선 까닭. 고르는 순서와 같이 조건 인자를 먼저 본다 */
function whyBehind(top: Standing, o: Standing, total: number): RerollPickReason {
  if (top.met > o.met) return { kind: 'met', met: o.met, total };
  if (top.lacking < o.lacking) return { kind: 'lacking', stars: o.lacking };
  return scoreReasons(top, o)[0]!;
}

/**
 * 추천과 다른 까닭으로 볼 만한 회차 하나: 목표 점수가 더 높은 회차, 유효 스킬이 뚜렷하게 많은 회차, 한 분야에서 뚜렷하게
 * 앞선 회차 순. 스킬을 먼저 보는 것은 다른 분야 하나(고유 10점 등)만 앞선 회차보다 쓸모가 크기 때문이다(D390)
 */
function alternativeTo(
  top: Standing,
  others: readonly Standing[],
  most: Standing | null,
): { round: number; reasons: RerollPickReason[] } | null {
  const byPoints = [...others].sort((a, b) => b.points - a.points);
  const higher = byPoints[0];
  if (higher && higher.points - top.points > REROLL_CLOSE_POINTS)
    return { round: higher.round, reasons: scoreReasons(higher, top).slice(0, 1) };
  if (most) return { round: most.round, reasons: [reasonFor('skills', most, top)] };
  for (const o of byPoints) {
    const [lead] = leads(o, top);
    if (lead && lead.by > REROLL_CLOSE_POINTS)
      return { round: o.round, reasons: [reasonFor(lead.part, o, top)] };
  }
  return null;
}

/** 남길 회차 추천. 확률과 한 번 더 재획득할지는 말하지 않는다 */
export function pickReroll(
  rounds: readonly FactorRerollRound[],
  { required, catalog, profile, guideStats = null, marks }: RerollPickInput,
): RerollPick {
  const complete = rounds.filter((r) => r.complete);
  const skipped = rounds.filter((r) => !r.complete).map((r) => r.round);
  if (rounds.length < 2) return { kind: 'none', why: 'one-round', skipped };
  if (complete.length < 2) return { kind: 'none', why: 'incomplete', skipped };
  if (!required.length && !profile) return { kind: 'none', why: 'no-basis', skipped };

  const ctx = factorContextFromProfile(profile);
  const criteria = { minSkills: 0, minHidden: 0, required: [] };
  const views = overviewRounds(complete, { catalog, profile, ...(marks ? { marks } : {}) });
  const effectiveOf = new Map(views.map((v) => [v.round, v.effective]));
  const standing = (r: FactorRerollRound, rows: readonly ClassifiedFactor[]): Standing => {
    const { met, lacking } = compareReroll([r], required, catalog)[0]!;
    const score = profile ? goalScore(rows, profile, catalog, { guideStats }) : null;
    return {
      round: r.round,
      met,
      lacking,
      score,
      points: score ? pointsOf(score) : 0,
      effective: effectiveOf.get(r.round)!,
    };
  };
  const reads = complete.map((r) => {
    const { rows } = evaluateIndividual(
      { id: String(r.round), name: '', complete: true, factors: r.factors },
      { catalog, ctx, criteria },
    );
    return { r, rows, now: standing(r, rows) };
  });
  const now = reads.map((x) => x.now);
  const result = decide(now);

  // 별을 모르는 인자가 가장 좋은 별일 때 결과가 달라지면 확정하지 않는다
  const keyOf = (name: string) => normalizeFactorName(catalog.get(name)?.name ?? name);
  const wanted = new Set(required.map((q) => keyOf(q.name)));
  const checks = reads.flatMap(({ r, rows }, i) => {
    const unknown = rows.filter(isUnknown);
    if (!unknown.length) return [];
    const best = standing({ ...r, factors: raised(r.factors) }, raised(rows));
    const other = decide(now.map((s, k) => (k === i ? best : s)));
    if (other.kind === result.kind && String(other.rounds) === String(result.rounds)) return [];
    const useful = new Set(best.score?.contributions.map((c) => c.factor));
    return unknown
      .filter((f) => useful.has(f.name) || wanted.has(keyOf(f.name)))
      .map((f) => ({ round: r.round, name: f.name }));
  });
  if (checks.length) return { kind: 'unsure', rounds: result.rounds, checks, skipped };

  if (result.kind === 'close')
    return {
      kind: 'close',
      rounds: result.rounds,
      by: profile ? 'score' : 'required',
      skipped,
    };
  const top = now.find((s) => s.round === result.rounds[0])!;
  const others = now.filter((s) => s !== top);
  const rival = result.tied[1];
  const next = [...others].sort(byRequired)[0]!;
  const reasons: RerollPickReason[] = rival
    ? scoreReasons(top, rival)
    : top.met > next.met
      ? [{ kind: 'met', met: top.met, total: required.length }]
      : [{ kind: 'lacking', stars: top.lacking }];
  const most = mostSkills(top, others);
  return {
    kind: 'pick',
    round: top.round,
    reasons,
    versus: rival?.round ?? null,
    alternative: alternativeTo(top, others, most),
    passed: most && {
      round: most.round,
      types: most.effective.length,
      behind: whyBehind(top, most, required.length),
    },
    skipped,
  };
}
