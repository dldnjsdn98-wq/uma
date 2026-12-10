import type { AffinityGroup, FactorDetail } from '@uma/schema/data';
import { byId, sid, uniqSorted } from '../util';

export function buildAffinity(src: any): AffinityGroup[] {
  return src.groups
    .map((g: any) => ({ id: sid(g.id), point: g.point, members: uniqSorted(g.members.map(sid)) }))
    .sort(byId);
}

export function buildFactorCatalog(src: any) {
  return {
    items: src.entries.map((e: any) => ({
      name: e.name,
      category: e.category,
      evidence: e.evidence ?? '',
      verified: Boolean(e.verified),
      unconditional: Boolean(e.unconditional),
    })),
    raceNames: [...src.raceNames],
    specialFactorCounts: { ...src.specialFactorCounts },
    notes: [
      ...(src.notes ?? []),
      ...(src.raceEvidence ? [`레이스 인자 근거: ${src.raceEvidence}`] : []),
    ],
  };
}

export function buildFactorDetails(src: any): FactorDetail[] {
  return src.entries.map((e: any) => ({
    id: e.factorId != null && /^\d+$/.test(String(e.factorId)) ? String(e.factorId) : null,
    name: e.name,
    nameJa: e.japaneseName ?? null,
    category: e.category,
    kind: e.kind ?? null,
    localized: Boolean(e.localized),
    verified: Boolean(e.verified),
    hintSkillIds: uniqSorted((e.hintSkillIds ?? []).map(sid)),
    rawType: typeof e.rawType === 'number' ? e.rawType : null,
    effectKind: e.effectKind ?? null,
    aptitude: e.aptitude ?? null,
    stat: e.stat ?? null,
    skillId: e.skillId != null ? sid(e.skillId) : null,
    hintSkillName: e.hintSkill ?? null,
    unconditional: Boolean(e.unconditional),
    conditionHint: e.conditionHint ?? null,
    note: e.note ?? null,
    evidence: e.evidence ?? '',
    rawEffects: (e.rawEffects ?? []).map((r: any) => ({
      type: r.type,
      value1: r.value_1 ?? [],
      value2: r.value_2 ?? [],
    })),
  }));
}
