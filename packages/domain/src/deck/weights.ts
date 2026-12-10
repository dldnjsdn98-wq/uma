/**
 * 덱 계산용 스킬 가치(DECK 변경 상자).
 * - 목표 가중치(기본): 목표 프로필의 점수(가치 × 가중치)를 쓰고, 필수·북마크·제외는 덮어쓰기로 반영한다.
 * - 고정 가중치(현행): 필수 1000 / 북마크 60 / 공략 40 / 기본 5 + 정적 일치 8×n, 본육성 중복 ×0.15,
 *   덱 계산에서는 60으로 자른다(필수는 가치가 아니라 사전식으로 우선). 골든 대조용이다.
 */
import type { GoalProfile, SkillCategory } from '@uma/schema/goal';
import type { DeckSkill } from './balanced.ts';

/** 현행 고정 가중치 */
export interface FixedWeights {
  required: number;
  bookmark: number;
  guide: number;
  base: number;
  perMatch: number;
  /** 본육성에서 얻는 스킬과 같은 계열이면 곱함 */
  duplicate: number;
  /** 덱 계산에서 자르는 상한 */
  cap: number;
}
export const LEGACY_WEIGHTS: Readonly<FixedWeights> = {
  required: 1000,
  bookmark: 60,
  guide: 40,
  base: 5,
  perMatch: 8,
  duplicate: 0.15,
  cap: 60,
};

export interface FixedSkillInput {
  id: string;
  /** 적합 판정(ok·dynamic) */
  suitable: boolean;
  /** 정적 일치 항 수 */
  matches: number;
  required: boolean;
  bookmarked: boolean;
  /** 대회 각질별 추천 */
  guide: boolean;
  /** 본육성 경로와 같은 계열 */
  duplicate: boolean;
  category?: SkillCategory;
}

/** 현행 rankSkills 점수 */
export function fixedScore(s: FixedSkillInput, w: FixedWeights = LEGACY_WEIGHTS): number {
  if (!s.suitable) return 0;
  const base = s.required
    ? w.required
    : s.bookmarked
      ? w.bookmark
      : s.guide
        ? w.guide
        : w.base + s.matches * w.perMatch;
  return base * (s.duplicate && !s.required ? w.duplicate : 1);
}

/** 고정 가중치 → 덱 스킬 가치(상한 적용) */
export function fixedSkillValues(
  skills: readonly FixedSkillInput[],
  w: FixedWeights = LEGACY_WEIGHTS,
): DeckSkill[] {
  return skills.flatMap((s) => {
    const score = fixedScore(s, w);
    return score > 0
      ? [{ id: s.id, value: Math.min(w.cap, score), must: s.required, category: s.category }]
      : [];
  });
}

export interface GoalOverrides {
  /** 덮어쓰기 필수(목표의 필수 등급에 더함) */
  required?: ReadonlySet<string>;
  /** 북마크: 가치가 낮아도 핵심 수준으로 올림 */
  bookmarked?: ReadonlySet<string>;
  /** 제외 */
  excluded?: ReadonlySet<string>;
  /** 본육성 경로와 같은 계열(필수가 아니면 ×duplicate) */
  duplicate?: ReadonlySet<string>;
}

/** 북마크 하한 = 최고 점수 × 이 비율(목표의 '핵심' 기준과 같음) */
export const BOOKMARK_FLOOR = 0.5;
export const GOAL_DUPLICATE = LEGACY_WEIGHTS.duplicate;

/**
 * 목표 프로필 → 덱 스킬 가치. 적합하고 얻을 수 있는 스킬만, 가치 = 프로필 점수(가치 × 사용자 가중치).
 * 필수 등급(사용자·공략)과 덮어쓰기 필수는 must.
 */
export function goalSkillValues(
  profile: GoalProfile,
  eligible: (id: string) => boolean,
  o: GoalOverrides = {},
): DeckSkill[] {
  const top = Math.max(0, ...profile.skills.filter((s) => s.rank != null).map((s) => s.score));
  const floor = top * BOOKMARK_FLOOR;
  return profile.skills.flatMap((v) => {
    if (o.excluded?.has(v.skillId) || !eligible(v.skillId)) return [];
    const must = (v.grade === 'required' || !!o.required?.has(v.skillId)) && v.suitable;
    if (!v.suitable || (!v.obtainable && !must)) return [];
    let value = v.score;
    if (o.bookmarked?.has(v.skillId)) value = Math.max(value, floor);
    if (o.duplicate?.has(v.skillId) && !must) value *= GOAL_DUPLICATE;
    return value > 0 || must ? [{ id: v.skillId, value, must, category: v.category }] : [];
  });
}
