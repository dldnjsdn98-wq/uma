/**
 * 목표 적합 점수(FAC 리빌드 변경, 0~100). 판정(통과/미달)과 별개로 개체를 정렬·비교하는 값이다.
 *
 * 네 분야를 합산한다(만점 = 가중치):
 * - skills 55: 흰 인자(스킬·레이스·각성 힌트)의 목표 스킬 가치(GOAL-03 score = 가치 × 가중치) × 별/3.
 *   분야별 체감(목표 균형 규칙 diminishing)을 먼저 적용한다.
 * - aptitude 20: 목표 마장·거리·각질에 맞는 적인자 별(유전자는 절반).
 * - stats 15: 청인자 별 × 목표 스탯 비중(가장 큰 스탯 = 1). 목표에 맞는 공략이 목표 스탯을 정했으면 그 값,
 *   없으면 코스 추정(statProfile.weights). 공략이 일부 스탯만 정했으면 나머지는 코스 추정 비중으로 채운다(statWeightsFor).
 * - unique 10: 녹인자(고유 계승 스킬 가치 × 별/3) + 시나리오 인자.
 *
 * 분야 점수는 `fill(x) = 1 - e^(-ln10 · x / 기준)`으로 포화한다(기준에서 90%, 두 배여도 99%).
 * 그래서 한 분야만 높은 개체보다 고르게 갖춘 개체가 높게 나온다.
 * 기준값: skills = 얻을 수 있는 적합 스킬 상위 6개 score 합, aptitude 3★, stats 3★(가장 중요한 스탯),
 * unique = 상위 10개 평균 score(3★ 녹인자 하나가 기준).
 * 별이 없거나(미확인) 충돌인 인자는 넣지 않는다. 확인 여부는 판정이 따로 보여 준다.
 */
import type { FactorCategory, FactorEntry } from '@uma/schema/factors';
import type { GoalProfile, SkillCategory, SkillValuation, StatKeyName } from '@uma/schema/goal';
import { normalizeFactorName, type FactorCatalog, type FactorCatalogEntry } from './catalog.ts';
import { APTITUDE_GROUPS, type AptitudeGroup } from './evaluate.ts';
import { isValidStars } from './parse.ts';

export type ScorePart = 'skills' | 'aptitude' | 'stats' | 'unique';

export const SCORE_WEIGHTS: Record<ScorePart, number> = {
  skills: 55,
  aptitude: 20,
  stats: 15,
  unique: 10,
};

/**
 * 점수 조정값(사용자 확인 대기, docs/tasks/T12-score-report.md). 바꿀 때는 이 상수와 SCORE_WEIGHTS만 고친다.
 */
export const SCORE_TUNING = {
  /** 목표 스킬 기준 = 얻을 수 있는 적합 스킬 상위 N개 score 합 */
  skillTopN: 6,
  /** 고유 기준 = 상위 N개 평균 score */
  uniqueTopN: 10,
  /** 적성·능력치 기준 별 수 */
  aptitudeTarget: 3,
  statTarget: 3,
  /** 각질 적성 비중(마장·거리 = 1) */
  styleWeight: 0.8,
  /** 유전자 = 적인자의 몇 배 */
  geneRatio: 0.5,
  /** 각성(능력치) = 청인자의 몇 배 */
  awakeningStatRatio: 0.5,
  /** 시나리오 3★ = 고유 기준의 몇 배 */
  scenarioRatio: 0.3,
};
export type ScoreTuning = { readonly [K in keyof typeof SCORE_TUNING]: number };

export interface ScorePartResult {
  /** 체감 적용 원값 */
  raw: number;
  /** 90%가 되는 기준값 */
  target: number;
  /** 0~1 */
  fill: number;
  points: number;
  max: number;
}

export interface ScoreContribution {
  factor: string;
  category: FactorCategory;
  stars: number;
  /** 가치를 준 스킬(흰·녹 인자) */
  skillId?: string;
  /** 분야 안 원값(체감 전) */
  value: number;
  part: ScorePart;
}

export interface GoalScore {
  /** 0~100 정수 */
  score: number;
  parts: Record<ScorePart, ScorePartResult>;
  contributions: ScoreContribution[];
  /** 목표 적성 중 맞는 적인자·유전자가 없는 것 */
  missingAptitudes: AptitudeGroup[];
  /** 능력치 비중을 정한 곳: 공략 목표 스탯 / 코스 추정 */
  statSource: 'guide' | 'course';
  /** 쓴 능력치 비중(가장 큰 스탯 = 1) */
  statWeights: Record<StatKeyName, number>;
}

const STAT_NAMES: readonly StatKeyName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];

/**
 * 능력치 비중(가장 큰 스탯 = 1). 공략 목표 스탯(`guideStats`, 값이 없으면 null)이 하나라도 있으면
 * 그 값 ÷ 가장 큰 목표 스탯, 공략이 정하지 않은 스탯은 코스 추정 비중(÷ 가장 큰 비중). 없으면 코스 추정.
 */
export function statWeightsFor(
  profile: Pick<GoalProfile, 'statProfile'>,
  guideStats?: Partial<Record<StatKeyName, number | null>> | null,
): { weights: Record<StatKeyName, number>; source: 'guide' | 'course' } {
  const course = profile.statProfile.weights;
  const courseMax = Math.max(...STAT_NAMES.map((k) => course[k]), 1e-9);
  const given = STAT_NAMES.filter((k) => {
    const v = guideStats?.[k];
    return v != null && Number.isFinite(v) && v > 0;
  });
  const fromCourse = (k: StatKeyName) => course[k] / courseMax;
  if (!given.length)
    return {
      weights: Object.fromEntries(STAT_NAMES.map((k) => [k, fromCourse(k)])) as Record<
        StatKeyName,
        number
      >,
      source: 'course',
    };
  const guideMax = Math.max(...given.map((k) => guideStats![k]!));
  return {
    weights: Object.fromEntries(
      STAT_NAMES.map((k) => [k, given.includes(k) ? guideStats![k]! / guideMax : fromCourse(k)]),
    ) as Record<StatKeyName, number>,
    source: 'guide',
  };
}

type ProfileLike = Pick<
  GoalProfile,
  'skills' | 'index' | 'balance' | 'statProfile' | 'race' | 'course' | 'goal'
>;

type ScoreRow = Pick<FactorEntry, 'name' | 'stars' | 'conflict'> & { category: FactorCategory };

const LN10 = Math.log(10);
export const fillOf = (raw: number, target: number) =>
  target > 0 && raw > 0 ? 1 - Math.exp((-LN10 * raw) / target) : 0;

const STAT_KEYS: Record<string, StatKeyName> = {
  스피드: 'speed',
  스태미나: 'stamina',
  파워: 'power',
  근성: 'guts',
  지능: 'wit',
};

const DISTANCE: Record<GoalProfile['course']['distanceType'], number> = {
  short: 0,
  mile: 1,
  middle: 2,
  long: 3,
};

/** 목표가 요구하는 적성 이름 */
export function goalAptitudes(profile: ProfileLike): Record<AptitudeGroup, string | null> {
  const pace = profile.goal.pace === 'escape' ? 1 : Number(profile.goal.pace);
  return {
    ground: APTITUDE_GROUPS.ground[profile.race.ground - 1] ?? null,
    distance: APTITUDE_GROUPS.distance[DISTANCE[profile.course.distanceType]] ?? null,
    style: APTITUDE_GROUPS.style[pace - 1] ?? null,
  };
}

const usable = (v: SkillValuation | undefined): v is SkillValuation =>
  v != null && v.suitable && v.obtainable && v.score > 0;

/** 상위 n개 적합 스킬 score */
function topScores(profile: ProfileLike, n: number, filter?: (v: SkillValuation) => boolean) {
  return profile.skills
    .filter((v) => usable(v) && (!filter || filter(v)))
    .map((v) => v.score)
    .sort((a, b) => b - a)
    .slice(0, n);
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** 분야별 큰 값 순, softCap 넘는 k번째부터 decay^k(균형 규칙 diminishing과 같은 방식) */
function diminished(
  items: readonly { category: SkillCategory; value: number }[],
  profile: ProfileLike,
) {
  const caps = new Map<SkillCategory, { softCap: number; decay: number }>();
  for (const r of profile.balance)
    if (r.kind === 'diminishing' && r.enabled) caps.set(r.category, r);
  const byCat = new Map<SkillCategory, number[]>();
  for (const it of items) byCat.set(it.category, [...(byCat.get(it.category) ?? []), it.value]);
  let total = 0;
  for (const [cat, values] of byCat) {
    const cap = caps.get(cat);
    values.sort((a, b) => b - a);
    values.forEach((v, i) => {
      const over = cap ? i - cap.softCap + 1 : 0;
      total += over > 0 ? v * cap!.decay ** over : v;
    });
  }
  return total;
}

/** 인자 한 줄씩 쌓는 분야별 원값 */
interface Tally {
  contributions: ScoreContribution[];
  /** 흰 인자가 준 목표 스킬 가치(체감 전) */
  skillItems: { category: SkillCategory; value: number }[];
  uniqueRaw: number;
  statRaw: number;
  aptitudeStars: Record<AptitudeGroup, number>;
}

/** 줄마다 같은 계산 재료 */
interface TallyContext {
  profile: ProfileLike;
  tuning: ScoreTuning;
  want: Record<AptitudeGroup, string | null>;
  statWeights: Record<StatKeyName, number>;
  uniqueTarget: number;
}

const GROUPS = ['ground', 'distance', 'style'] as const;

/** 인자가 주는 스킬 중 목표 가치가 가장 큰 것 */
function bestSkill(ids: readonly string[], profile: ProfileLike) {
  let best: SkillValuation | undefined;
  for (const id of ids) {
    const v = profile.skills[profile.index[id] ?? -1];
    if (usable(v) && (!best || v.score > best.score)) best = v;
  }
  return best;
}

/** 별이 유효한 인자 한 줄을 분야별 원값에 더한다 */
function tallyRow(
  t: Tally,
  row: ScoreRow,
  stars: number,
  known: FactorCatalogEntry | undefined,
  { profile, tuning: T, want, statWeights, uniqueTarget }: TallyContext,
): void {
  const add = (part: ScorePart, value: number, skillId?: string) => {
    if (value > 0)
      t.contributions.push({
        factor: row.name,
        category: row.category,
        stars,
        value: round(value, 4),
        part,
        skillId,
      });
  };
  switch (row.category) {
    case 'skill':
    case 'race':
    case 'awakening': {
      const v = bestSkill(known?.hintSkillIds ?? [], profile);
      if (v) {
        const value = (v.score * stars) / 3;
        t.skillItems.push({ category: v.category, value });
        add('skills', value, v.skillId);
      }
      if (row.category === 'awakening' && known?.stat && STAT_KEYS[known.stat]) {
        // 각성(능력치): 청인자의 절반으로 본다
        const value = stars * statWeights[STAT_KEYS[known.stat]!] * T.awakeningStatRatio;
        t.statRaw += value;
        add('stats', value);
      }
      break;
    }
    case 'unique': {
      const v = bestSkill(known?.hintSkillIds ?? [], profile);
      if (v) {
        const value = (v.score * stars) / 3;
        t.uniqueRaw += value;
        add('unique', value, v.skillId);
      }
      break;
    }
    case 'scenario': {
      // 시나리오 인자: 능력치 소폭(3★ = 고유 기준의 30%)
      const value = (uniqueTarget * T.scenarioRatio * stars) / 3;
      t.uniqueRaw += value;
      add('unique', value);
      break;
    }
    case 'stat': {
      const key = STAT_KEYS[known?.name ?? row.name];
      if (!key) break;
      const value = stars * statWeights[key];
      t.statRaw += value;
      add('stats', value);
      break;
    }
    case 'aptitude':
    case 'gene': {
      const name = row.category === 'aptitude' ? (known?.name ?? row.name) : known?.aptitude;
      if (!name) break;
      const key = normalizeFactorName(name);
      for (const g of GROUPS) {
        if (want[g] && normalizeFactorName(want[g]!) === key) {
          const value = row.category === 'aptitude' ? stars : stars * T.geneRatio;
          t.aptitudeStars[g] += value;
          add('aptitude', value);
        }
      }
      break;
    }
    default:
      break;
  }
}

function partResult(raw: number, target: number, max: number): ScorePartResult {
  const fill = fillOf(raw, target);
  return {
    raw: round(raw, 4),
    target: round(target, 4),
    fill: round(fill, 4),
    points: round(max * fill, 2),
    max,
  };
}

/**
 * 개체 인자 목록의 목표 적합 점수. rows는 분류가 붙은 행(evaluateIndividual의 rows 또는 직접 분류한 값).
 */
export function goalScore(
  rows: readonly ScoreRow[],
  profile: ProfileLike,
  catalog: FactorCatalog,
  /** 측정·비교용으로 가중치·조정값 일부를 바꿔 계산한다(기본은 상수) */
  options: {
    weights?: Partial<Record<ScorePart, number>>;
    tuning?: Partial<ScoreTuning>;
    /** 목표에 맞는 공략의 목표 스탯(`domain/guides`의 GuideTargets.stats). 없으면 코스 추정 */
    guideStats?: Partial<Record<StatKeyName, number | null>> | null;
  } = {},
): GoalScore {
  const T: ScoreTuning = { ...SCORE_TUNING, ...options.tuning };
  const W: Record<ScorePart, number> = { ...SCORE_WEIGHTS, ...options.weights };
  const want = goalAptitudes(profile);
  const stat = statWeightsFor(profile, options.guideStats);
  const topUnique = topScores(profile, T.uniqueTopN);
  const uniqueTarget = topUnique.length ? sum(topUnique) / topUnique.length : 0;

  const t: Tally = {
    contributions: [],
    skillItems: [],
    uniqueRaw: 0,
    statRaw: 0,
    aptitudeStars: { ground: 0, distance: 0, style: 0 },
  };
  const ctx: TallyContext = { profile, tuning: T, want, statWeights: stat.weights, uniqueTarget };
  for (const row of rows) {
    if (!isValidStars(row.stars) || row.conflict) continue;
    tallyRow(t, row, row.stars, catalog.get(row.name), ctx);
  }

  // 적성: 마장·거리 1, 각질 0.8. 한 적성은 3★(=적인자 하나 최대)까지 센다
  const aptitudeRaw =
    Math.min(3, t.aptitudeStars.ground) +
    Math.min(3, t.aptitudeStars.distance) +
    T.styleWeight * Math.min(3, t.aptitudeStars.style);
  const raws: Record<ScorePart, { raw: number; target: number }> = {
    skills: {
      raw: diminished(t.skillItems, profile),
      target: sum(topScores(profile, T.skillTopN)),
    },
    aptitude: { raw: aptitudeRaw, target: T.aptitudeTarget },
    stats: { raw: t.statRaw, target: T.statTarget },
    unique: { raw: t.uniqueRaw, target: uniqueTarget },
  };
  const parts = Object.fromEntries(
    (Object.keys(W) as ScorePart[]).map((p) => [p, partResult(raws[p].raw, raws[p].target, W[p])]),
  ) as Record<ScorePart, ScorePartResult>;
  const score = Math.round(sum(Object.values(parts).map((p) => max0(p.points))));
  return {
    score: Math.min(100, score),
    parts,
    contributions: t.contributions,
    missingAptitudes: GROUPS.filter((g) => want[g] && t.aptitudeStars[g] === 0),
    statSource: stat.source,
    statWeights: stat.weights,
  };
}

const max0 = (n: number) => (n > 0 ? n : 0);
