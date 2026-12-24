/** 흰 인자 출처와 겹침의 뷰모델(순수, FAC-12). 규칙은 @uma/domain/factors의 origins */
import {
  NO_GOAL_CONTEXT,
  classifyFactor,
  factorSkillId,
  factorSkillIds,
  kinOf,
  originFinder,
  overlapFinder,
  type ClassifiedFactor,
  type FactorCatalog,
  type FactorHolder,
  type FactorOrigin,
  type OriginKind,
  type OriginRoute,
  type OverlapKind,
} from '@uma/domain/factors';
import type { SkillIndex } from '@uma/domain/skills';
import type { Card, Support } from '@uma/schema/data';
import type { FactorIndividual, FactorRaising, FactorRaisingInput } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';

/** 출처별 보기의 갈래. unknown = 얻을 길을 찾지 못함 */
export const ORIGIN_FILTERS = ['support', 'trainee', 'scenario', 'inherit', 'unknown'] as const;
export type OriginFilter = (typeof ORIGIN_FILTERS)[number];

/** 인자 하나가 드는 갈래(여럿일 수 있다). 출처를 따지지 않는 인자는 빈 목록 */
export function originFiltersOf(origin: FactorOrigin | undefined): OriginFilter[] {
  if (!origin) return [];
  const kinds = new Set<OriginKind>(origin.routes.map((r) => r.kind));
  return kinds.size ? ORIGIN_FILTERS.filter((k) => k !== 'unknown' && kinds.has(k)) : ['unknown'];
}

/** 계산에 쓰는 데이터(카드·서포트 찾기, 스킬 계열, 시나리오가 주는 스킬) */
export interface OriginLookups {
  card: (id: string) => Pick<Card, 'id' | 'skills'> | undefined;
  support: (id: string) => Pick<Support, 'id' | 'hintSkills' | 'eventSkills'> | undefined;
  index: SkillIndex;
  /** 시나리오 id → 그 시나리오가 주는 스킬(다른 길이 있을 수도 있다) */
  scenarioSkills: ReadonlyMap<string, readonly string[]>;
}

const present = <T>(x: T | undefined | null): x is T => x != null;
const supportsOf = (ids: readonly (string | null)[], data: OriginLookups) =>
  ids
    .filter(present)
    .map((id) => data.support(id))
    .filter(present);

/** 부모 칸이 가리키는 개체. 지워진 개체는 없는 것으로 본다 */
export function parentsOf(
  raising: Pick<FactorRaising, 'parents'> | undefined,
  individuals: readonly FactorIndividual[],
): FactorIndividual[] {
  return (raising?.parents ?? []).map((id) => individuals.find((i) => i.id === id)).filter(present);
}

/** 개체 → 흰 인자 스킬 */
export const holderOf = (
  ind: FactorIndividual,
  catalog: FactorCatalog,
  index: SkillIndex,
): FactorHolder => ({
  id: ind.id,
  skillIds: factorSkillIds(
    ind.factors.map((f) => classifyFactor(f, catalog, NO_GOAL_CONTEXT)),
    index,
  ),
});

/** 줄 id → 출처. 스킬이 아닌 인자는 넣지 않는다 */
export function originsByRow(
  rows: readonly ClassifiedFactor[],
  raising: FactorRaising,
  parents: readonly FactorHolder[],
  data: OriginLookups,
): Map<string, FactorOrigin> {
  const skills = raising.scenario ? data.scenarioSkills.get(raising.scenario) : undefined;
  const origin = originFinder(
    {
      supports: supportsOf(raising.supports, data),
      trainee: (raising.trainee && data.card(raising.trainee)) || null,
      scenario: raising.scenario && skills ? { id: raising.scenario, skillIds: skills } : null,
      parents,
      hintSkillIds: raising.hintSkillIds,
    },
    data.index,
  );
  const out = new Map<string, FactorOrigin>();
  for (const r of rows) {
    const id = factorSkillId(r, data.index);
    if (id) out.set(r.id, origin(id));
  }
  return out;
}

export interface OverlapRow {
  id: string;
  skillId: string;
  name: string;
  stars: number | null;
  kind: Exclude<OverlapKind, 'none'>;
  routes: OriginRoute[];
  /** 사용자가 인자작에서 뺀 같은 계열의 스킬. 덱은 계열째로 빼므로 하나라도 있으면 이 줄도 빠진 것이다 */
  excluded: readonly string[];
  /** 지금 목표에 도움이 되지 않는다. 뺀 스킬과 필수로 정한 스킬은 아니다. 목표가 없으면 늘 false */
  unneeded: boolean;
}

export type MissingPart = 'goal' | 'runner' | 'deck' | 'grandparents';

export interface OverlapView {
  rows: OverlapRow[];
  /** 없어서 빼고 계산한 것 */
  missing: MissingPart[];
}

const KIND_ORDER: Record<OverlapKind, number> = {
  covered: 0,
  awakening: 1,
  chance: 2,
  keep: 3,
  target: 4,
  none: 5,
};

/** 이 개체를 부모로 쓸 때의 겹침 표. 표시할 것이 없는 인자(none)는 뺀다 */
export function overlapView(
  rows: readonly ClassifiedFactor[],
  profile: GoalProfile | null,
  mainDeck: readonly (string | null)[],
  grandparents: readonly FactorHolder[],
  data: OriginLookups,
  /** 이 목표에서 사용자가 필수로 정한 스킬과 인자작에서 뺀 스킬 */
  chosen: { required: ReadonlySet<string>; excluded: ReadonlySet<string> },
): OverlapView {
  const runnerId = profile?.goal.runnerCardId ?? null;
  const supports = supportsOf(mainDeck, data);
  const overlap = overlapFinder(
    {
      runner: (runnerId && data.card(runnerId)) || null,
      supports,
      grandparents,
      gradeOf: (id) => profile?.skills[profile.index[id] ?? -1]?.grade ?? 'none',
      required: chosen.required,
    },
    data.index,
  );
  const out: OverlapRow[] = [];
  for (const r of rows) {
    const id = factorSkillId(r, data.index);
    if (!id) continue;
    const found = overlap(id);
    if (!found || found.kind === 'none') continue;
    const excluded = kinOf(id, data.index).filter((k) => chosen.excluded.has(k));
    out.push({
      id: r.id,
      skillId: id,
      name: r.name,
      stars: r.stars,
      kind: found.kind,
      routes: found.routes,
      excluded,
      unneeded: profile !== null && !excluded.length && !found.useful,
    });
  }
  out.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name, 'ko'));
  const missing: MissingPart[] = [];
  if (!profile) missing.push('goal');
  else if (!runnerId) missing.push('runner');
  if (!supports.length) missing.push('deck');
  if (!grandparents.length) missing.push('grandparents');
  return { rows: out, missing };
}

export const emptyRaising = (trainee: string | null = null): FactorRaisingInput => ({
  scenario: null,
  trainee,
  supports: [null, null, null, null, null, null],
  parents: [null, null],
  hintSkillIds: [],
  source: 'manual',
});

/** 아무것도 넣지 않았는지(저장하지 않고 지운다) */
export const isEmptyRaising = (r: FactorRaisingInput): boolean =>
  !r.scenario &&
  !r.trainee &&
  !r.hintSkillIds.length &&
  [...r.supports, ...r.parents].every((x) => x === null);
