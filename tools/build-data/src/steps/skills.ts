import type {
  InheritedSkill,
  SkillConditionDefinition,
  SkillDetail,
  SkillIndexItem,
} from '@uma/schema/data';
import type { z } from 'zod';
import type { SkillEvolution } from '../collect/skill-evolutions';
import { byId, cmpStr, sid, uniqSorted } from '../util';
import { isKoreanName } from './korean-name';

export interface SkillsOutput {
  index: SkillIndexItem[];
  details: SkillDetail[];
  conditions: z.infer<typeof SkillConditionDefinition>[];
  inherited: z.infer<typeof InheritedSkill>[];
  warnings: string[];
}

type ConditionGroup = SkillIndexItem['conditionGroups'][number];

function conditionGroups(s: any): ConditionGroup[] {
  // 계승 스킬 등은 conditionGroups가 비어 있고 conditions만 있다 → precondition 없이 채운다
  return Array.isArray(s.conditionGroups) && s.conditionGroups.length
    ? s.conditionGroups.map((g: any) => ({
        precondition: g.precondition ?? '',
        condition: g.condition ?? '',
      }))
    : (s.conditions ?? []).map((c: string) => ({ precondition: '', condition: c }));
}

function toIndexItem(
  id: string,
  s: any,
  cost: unknown,
  groups: ConditionGroup[],
  unreleased: boolean,
): SkillIndexItem {
  return {
    id,
    name: s.name,
    localized: Boolean(s.localized) && isKoreanName(s.name, unreleased),
    rarity: s.rarity,
    category: s.category,
    inherited: Boolean(s.inherited),
    passive: Boolean(s.passive),
    factorEligible: Boolean(s.factorEligible),
    cost: typeof cost === 'number' ? cost : null,
    versions: uniqSorted((s.versions ?? []).map(sid)),
    parents: uniqSorted((s.parents ?? []).map(sid)),
    conditionGroups: groups,
    hintSupports: uniqSorted((s.hint ?? []).map(sid)),
    eventSupports: uniqSorted((s.event ?? []).map(sid)),
  };
}

/** GameTora의 조건 묶음 → details.json의 모양 */
export const detailGroups = (
  groups: readonly any[],
  precondition: (g: any, i: number) => string,
): SkillDetail['groups'] =>
  groups.map((g, i) => ({
    baseTime: typeof g.base_time === 'number' ? g.base_time : null,
    cooldown: typeof g.cd === 'number' ? g.cd : null,
    precondition: precondition(g, i),
    condition: g.condition ?? '',
    effects: (g.effects ?? []).map((e: any) => ({
      type: e.type,
      value: e.value,
      target: typeof e.target === 'number' ? e.target : null,
    })),
  }));

/** d: skill-details 항목(없을 수 있음) */
function toDetail(id: string, s: any, d: any, groups: ConditionGroup[]): SkillDetail {
  return {
    id,
    nameJa: d?.japaneseName ?? null,
    description: d?.description ?? s.description ?? '',
    groups: detailGroups(d?.groups ?? [], (g, i) =>
      groups[i]?.condition === g.condition ? (groups[i]?.precondition ?? '') : '',
    ),
  };
}

/** 진화 스킬에 원래 스킬을 붙인다. 목록에 아직 없는 진화 스킬은 넘어간다 */
function linkEvolutions(index: SkillIndexItem[], evolutions: readonly SkillEvolution[]): void {
  const items = new Map(index.map((s) => [s.id, s]));
  for (const { id, from, cardId, scenario } of evolutions) {
    const s = items.get(id);
    if (!s) continue;
    if (!items.has(from)) throw new Error(`skill ${id}: 원래 스킬 ${from} 없음`);
    s.evolvesFrom = { skillId: from, cardId, scenario };
  }
}

export interface SkillGroupsSource {
  source: string;
  checkedAt: string;
  items: { id: string; groups: SkillDetail['groups'] }[];
}

/** 원본보다 새로운 한국 서버의 조건·시간·효과로 바꾼다. 없는 스킬이거나 이미 같으면 실패(표를 정리해야 한다) */
export function applySkillGroups(
  { index, details }: Pick<SkillsOutput, 'index' | 'details'>,
  { items }: Pick<SkillGroupsSource, 'items'>,
): void {
  for (const { id, groups } of items) {
    const detail = details.find((s) => s.id === id);
    if (!detail) throw new Error(`skill-groups: 없는 스킬 ${id}`);
    if (JSON.stringify(detail.groups) === JSON.stringify(groups))
      throw new Error(`skill-groups ${id}: 원본과 같음. 표에서 지우세요`);
    detail.groups = groups;
  }
  // 원본의 목록과 상세는 조건이 다를 때가 있다. 목록은 언제나 상세를 따른다
  const byDetail = new Map(details.map((d) => [d.id, d.groups]));
  for (const item of index) {
    const groups = byDetail.get(item.id);
    if (groups?.length)
      item.conditionGroups = groups.map(({ precondition, condition }) => ({
        precondition,
        condition,
      }));
  }
}

export function buildSkills(
  skills: any,
  details: any,
  inheritedSrc: any,
  evolutions: readonly SkillEvolution[],
  /** 한국에 나오지 않은 카드만 가진 스킬 */
  unreleased: ReadonlySet<string>,
): SkillsOutput {
  const warnings: string[] = [];
  const detailById = new Map<string, any>(details.skills.map((d: any) => [sid(d.id), d]));
  const index: SkillIndexItem[] = [];
  const out: SkillDetail[] = [];
  for (const s of skills.skills) {
    const id = sid(s.id);
    const d = detailById.get(id);
    const groups = conditionGroups(s);
    const detailGroups = d?.groups?.length ?? 0;
    if (!d) warnings.push(`skill ${id}: skill-details 없음`);
    else if (detailGroups !== groups.length)
      warnings.push(
        `skill ${id}: 조건 묶음 수 불일치(skills ${groups.length}, details ${detailGroups})`,
      );
    index.push(toIndexItem(id, s, d?.cost, groups, unreleased.has(id)));
    out.push(toDetail(id, s, d, groups));
  }
  linkEvolutions(index, evolutions);
  index.sort(byId);
  out.sort(byId);

  const conditions = [...details.conditionDefinitions]
    .map((c: any) => ({
      name: c.name,
      desc: c.desc ?? '',
      example: c.example ?? '',
      exampleMeaning: c.example_meaning ?? '',
      note: c.note ?? '',
      values: typeof c.values === 'string' ? c.values : JSON.stringify(c.values ?? ''),
    }))
    .sort((a, b) => cmpStr(a.name, b.name));

  const inherited = inheritedSrc.skills
    .map((s: any) => ({
      id: sid(s.id),
      originalId: sid(s.originalId),
      name: s.name,
      cards: uniqSorted((s.cards ?? []).map(sid)),
      description: s.description ?? '',
    }))
    .sort(byId);
  return { index, details: out, conditions, inherited, warnings };
}
