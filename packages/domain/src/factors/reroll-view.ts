/**
 * 재획득 회차 한눈에 보기(FAC-11): 회차마다 청·적·녹인자와 유효 스킬. 표시만 하고 점수와 추천 순서에는 쓰지 않는다.
 *
 * 유효 스킬 = 지금 목표에서 쓸모가 있다고 볼 근거가 하나라도 있는 흰 인자:
 * 필수·북마크로 정한 스킬 → 공략의 우선순위 → 공략의 조건부 후보 → 목표 등급이 '있으면 좋음' 이상.
 * 인자가 주는 스킬과 같은 계열(윗단계·아랫단계)이 근거에 있으면 그 인자도 유효로 본다.
 */
import type { FactorCategory, FactorEntry, FactorRerollRound } from '@uma/schema/factors';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import type { FactorCatalog } from './catalog.ts';
import { factorContextFromProfile } from './context.ts';
import { evaluateIndividual, type ClassifiedFactor } from './evaluate.ts';
import { isValidStars } from './parse.ts';

export type EffectiveBasis = 'required' | 'bookmark' | 'guide' | 'conditional' | 'good';
const BASIS_ORDER: readonly EffectiveBasis[] = [
  'required',
  'bookmark',
  'guide',
  'conditional',
  'good',
];

export interface RoundFactor {
  name: string;
  /** 모르거나 엇갈리면 null */
  stars: FactorEntry['stars'];
}

export interface EffectiveSkill extends RoundFactor {
  skillId: string;
  /** 같은 계열을 하나로 보는 열쇠(○와 ◎ 등). 회차끼리 견줄 때 쓴다 */
  family: string;
  basis: EffectiveBasis;
  /** 인자 점수가 보는 값(스킬 가치 × 별/3). 같은 근거 안의 순서 */
  value: number;
}

export interface RoundOverview {
  round: number;
  stats: RoundFactor[];
  aptitudes: RoundFactor[];
  uniques: RoundFactor[];
  /** 근거가 강한 순, 같으면 값이 큰 순 */
  effective: EffectiveSkill[];
  /** 공략이 권한 것(우선순위·조건부)의 수 */
  guided: number;
  /** 전체 인자 수(이름이 같으면 하나) */
  total: number;
}

export interface EffectiveMarks {
  /** 사용자가 필수로 정한 스킬 */
  required?: ReadonlySet<string>;
  /** 도감에서 북마크한 스킬 */
  bookmarks?: ReadonlySet<string>;
  /** 목표 공략의 조건부 후보 */
  conditional?: ReadonlySet<string>;
}

const WHITE: ReadonlySet<FactorCategory> = new Set(['skill', 'race', 'awakening']);

/** 사용자가 목표에서 뺐거나 대회에서 금지한 스킬 */
const isOut = (v: SkillValuation | undefined) =>
  !!v?.reasons.some((r) => r.code === 'excluded' || r.code === 'banned');

function effectiveOf(
  row: ClassifiedFactor,
  catalog: FactorCatalog,
  profile: GoalProfile | null,
  marks: EffectiveMarks,
): EffectiveSkill | null {
  if (!WHITE.has(row.category)) return null;
  let best: EffectiveSkill | null = null;
  for (const id of catalog.get(row.name)?.hintSkillIds ?? []) {
    const kin = [id, ...(catalog.skill(id)?.versions ?? [])];
    const valueOf = (k: string) => profile?.skills[profile.index[k] ?? -1];
    const self = valueOf(id);
    if (isOut(self)) continue;
    const has = (set: ReadonlySet<string> | undefined) => kin.some((k) => set?.has(k));
    const basis: EffectiveBasis | null = has(marks.required)
      ? 'required'
      : has(marks.bookmarks)
        ? 'bookmark'
        : has(marks.conditional)
          ? 'conditional'
          : kin.some((k) => valueOf(k)?.guideRank != null)
            ? 'guide'
            : self && self.grade !== 'none'
              ? 'good'
              : null;
    if (!basis) continue;
    const value = ((self?.suitable ? self.score : 0) * (row.stars ?? 1)) / 3;
    const rank = BASIS_ORDER.indexOf(basis);
    const old = best ? BASIS_ORDER.indexOf(best.basis) : Infinity;
    if (rank < old || (rank === old && value > best!.value))
      best = {
        name: row.name,
        stars: starsOf(row),
        skillId: id,
        family: [...kin].sort()[0]!,
        basis,
        value,
      };
  }
  return best;
}

const starsOf = (f: Pick<FactorEntry, 'stars' | 'conflict'>) =>
  isValidStars(f.stars) && !f.conflict ? f.stars : null;

export function overviewRounds(
  rounds: readonly FactorRerollRound[],
  {
    catalog,
    profile,
    marks = {},
  }: { catalog: FactorCatalog; profile: GoalProfile | null; marks?: EffectiveMarks },
): RoundOverview[] {
  const ctx = factorContextFromProfile(profile);
  const criteria = { minSkills: 0, minHidden: 0, required: [] };
  return rounds.map((r) => {
    const { rows } = evaluateIndividual(
      { id: String(r.round), name: '', complete: r.complete, factors: r.factors },
      { catalog, ctx, criteria },
    );
    const of = (c: FactorCategory): RoundFactor[] =>
      rows.filter((x) => x.category === c).map((x) => ({ name: x.name, stars: starsOf(x) }));
    const effective = rows
      .map((x) => effectiveOf(x, catalog, profile, marks))
      .filter((x): x is EffectiveSkill => x !== null)
      .sort(
        (a, b) => BASIS_ORDER.indexOf(a.basis) - BASIS_ORDER.indexOf(b.basis) || b.value - a.value,
      );
    return {
      round: r.round,
      stats: of('stat'),
      aptitudes: of('aptitude'),
      uniques: of('unique'),
      effective,
      guided: effective.filter((e) => e.basis === 'guide' || e.basis === 'conditional').length,
      total: rows.length,
    };
  });
}

/** a에만 있고 b에는 없는 유효 스킬(같은 계열은 같은 것으로 본다) */
export function onlyIn(
  a: { readonly effective: readonly EffectiveSkill[] },
  b: { readonly effective: readonly EffectiveSkill[] } | undefined,
): EffectiveSkill[] {
  const have = new Set(b?.effective.map((e) => e.family));
  return a.effective.filter((e) => !have.has(e.family));
}
