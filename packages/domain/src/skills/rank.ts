/**
 * 스킬 도감 정렬(SKL-02). 현행의 "조건 일치 항 수 × 8" 가산을 없앴다:
 * 조건이 많은 스킬이 위로 오는 편향이 있었다(지시서 결정 기록).
 */
import { normalizeText } from '@uma/core';
import type { SkillJudgement, Verdict } from '../conditions/index.ts';

export type SkillSort = 'recommended' | 'name' | 'rarity' | 'cost';
export const SKILL_SORTS: readonly SkillSort[] = ['recommended', 'name', 'rarity', 'cost'];

export interface RankedSkill {
  id: string;
  name: string;
  rarity: number;
  cost: number | null;
  localized: boolean;
  judgement: SkillJudgement;
  required: boolean;
  bookmarked: boolean;
  /** 대회 데이터의 각질별 추천 스킬 */
  guide: boolean;
}

const VERDICT_ORDER: Record<Verdict, number> = { ok: 0, dynamic: 1, ng: 2, banned: 3 };
const suitable = (v: Verdict) => v === 'ok' || v === 'dynamic';
const byName = (a: RankedSkill, b: RankedSkill) => a.name.localeCompare(b.name, 'ko');
const mark = (s: RankedSkill) => (s.required ? 0 : s.bookmarked ? 1 : s.guide ? 2 : 3);

/**
 * 추천순: 적합(정적 일치·확인 필요) → 필수 → 북마크 → 대회 추천 → 정적 일치 → 한국어 명칭 → 이름.
 * 부적합은 뒤로(불일치 → 금지), 필수여도 부적합이면 앞으로 오지 않는다.
 */
export function compareRecommended(a: RankedSkill, b: RankedSkill): number {
  const sa = suitable(a.judgement.verdict);
  const sb = suitable(b.judgement.verdict);
  if (sa !== sb) return sa ? -1 : 1;
  if (sa) {
    const m = mark(a) - mark(b);
    if (m) return m;
  }
  return (
    VERDICT_ORDER[a.judgement.verdict] - VERDICT_ORDER[b.judgement.verdict] ||
    Number(b.localized) - Number(a.localized) ||
    byName(a, b)
  );
}

const COMPARATORS: Record<SkillSort, (a: RankedSkill, b: RankedSkill) => number> = {
  recommended: compareRecommended,
  name: byName,
  rarity: (a, b) => b.rarity - a.rarity || byName(a, b),
  cost: (a, b) => (b.cost ?? -1) - (a.cost ?? -1) || byName(a, b),
};

/** 정렬한 새 배열을 돌려준다 */
export function sortSkills<T extends RankedSkill>(list: readonly T[], sort: SkillSort): T[] {
  return [...list].sort(COMPARATORS[sort]);
}

/** 대회의 각질별 추천 스킬 이름에 들어 있는지(공백·기호 무시) */
export function guideNames(
  recommendedByStyle: Readonly<Record<string, readonly string[]>> | undefined,
  style: number,
): ReadonlySet<string> {
  return new Set((recommendedByStyle?.[String(style)] ?? []).map(normalizeText));
}
