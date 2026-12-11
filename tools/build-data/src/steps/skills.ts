import type {
  InheritedSkill,
  SkillConditionDefinition,
  SkillDetail,
  SkillIndexItem,
} from '@uma/schema/data';
import type { z } from 'zod';
import { byId, cmpStr, sid, uniqSorted } from '../util';

export interface SkillsOutput {
  index: SkillIndexItem[];
  details: SkillDetail[];
  conditions: z.infer<typeof SkillConditionDefinition>[];
  inherited: z.infer<typeof InheritedSkill>[];
  warnings: string[];
}

const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;

export function buildSkills(skills: any, details: any, inheritedSrc: any): SkillsOutput {
  const warnings: string[] = [];
  const detailById = new Map<string, any>(details.skills.map((d: any) => [sid(d.id), d]));
  const index: SkillIndexItem[] = [];
  const out: SkillDetail[] = [];
  for (const s of skills.skills) {
    const id = sid(s.id);
    const d = detailById.get(id);
    if (!d) warnings.push(`skill ${id}: skill-details 없음`);
    // 계승 스킬 등은 conditionGroups가 비어 있고 conditions만 있다 → precondition 없이 채운다
    const groups: { precondition: string; condition: string }[] =
      Array.isArray(s.conditionGroups) && s.conditionGroups.length
        ? s.conditionGroups.map((g: any) => ({
            precondition: g.precondition ?? '',
            condition: g.condition ?? '',
          }))
        : (s.conditions ?? []).map((c: string) => ({ precondition: '', condition: c }));
    index.push({
      id,
      name: s.name,
      // 원본 localized가 true여도 이름이 일본어면 한국어 미확인으로 본다
      localized: Boolean(s.localized) && !JAPANESE.test(s.name),
      rarity: s.rarity,
      category: s.category,
      inherited: Boolean(s.inherited),
      passive: Boolean(s.passive),
      factorEligible: Boolean(s.factorEligible),
      cost: typeof d?.cost === 'number' ? d.cost : null,
      versions: uniqSorted((s.versions ?? []).map(sid)),
      parents: uniqSorted((s.parents ?? []).map(sid)),
      conditionGroups: groups,
      hintSupports: uniqSorted((s.hint ?? []).map(sid)),
      eventSupports: uniqSorted((s.event ?? []).map(sid)),
    });
    const dg: any[] = d?.groups ?? [];
    if (d && dg.length !== groups.length)
      warnings.push(
        `skill ${id}: 조건 묶음 수 불일치(skills ${groups.length}, details ${dg.length})`,
      );
    out.push({
      id,
      nameJa: d?.japaneseName ?? null,
      description: d?.description ?? s.description ?? '',
      groups: dg.map((g, i) => ({
        baseTime: typeof g.base_time === 'number' ? g.base_time : null,
        cooldown: typeof g.cd === 'number' ? g.cd : null,
        precondition: groups[i]?.condition === g.condition ? (groups[i]?.precondition ?? '') : '',
        condition: g.condition ?? '',
        effects: (g.effects ?? []).map((e: any) => ({
          type: e.type,
          value: e.value,
          target: typeof e.target === 'number' ? e.target : null,
        })),
      })),
    });
  }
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
