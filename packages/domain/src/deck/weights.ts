/**
 * 덱 계산용 스킬 가치(DECK 변경 상자).
 * - 목표 가중치(기본): 목표 프로필의 점수(가치 × 가중치)를 쓰고, 필수·북마크·제외는 덮어쓰기로 반영한다.
 * - 고정 가중치(현행): 필수 1000 / 북마크 60 / 공략 40 / 기본 5 + 정적 일치 8×n, 본육성 중복 ×0.15,
 *   덱 계산에서는 60으로 자른다(필수는 가치가 아니라 사전식으로 우선). 골든 대조용이다.
 */
import type { GoalProfile, SkillCategory } from '@uma/schema/goal';
import type { DeckSkill } from './types.ts';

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
  /** 북마크: 가치가 낮아도 핵심 대상으로 넣음(하한 BOOKMARK_FLOOR 뒤 핵심과 같은 보정) */
  bookmarked?: ReadonlySet<string>;
  /** 제외 */
  excluded?: ReadonlySet<string>;
  /** 본육성 경로와 같은 계열(필수가 아니면 ×duplicate) */
  duplicate?: ReadonlySet<string>;
}

/** 북마크 하한 = 덱 대상 최고 점수 × 이 비율. 그 뒤 핵심 대상과 같이 √(가치 × 최고) × boost를 받는다 */
export const BOOKMARK_FLOOR = 0.5;
export const GOAL_DUPLICATE = LEGACY_WEIGHTS.duplicate;

/**
 * 덱의 '핵심' 대상. 목표 프로필의 핵심 등급은 전체 스킬 상위라 대부분 금색(흰 인자 대상 아님)이다.
 * 그래서 흰 인자로 남길 수 있는 스킬 안에서 다시 정한다: 최고 점수 × ratio 이상, 최대 top개.
 * 핵심 대상은 가치를 √(가치 × 최고 점수)로 고르게 한 뒤 boost를 곱해 덱이 먼저 덮게 한다. ratio·top은 확보율 리포트로 정했다(T07 결정 기록).
 */
export const DECK_CORE = { ratio: 0.2, top: 40, boost: 4 } as const;

/**
 * 금색(상위) 스킬 가치 중 하위 흰 스킬에 넘기는 기본 비율(수완가 없음).
 * 하위 흰 인자의 힌트는 상위 구입의 선행 조건이라 상위 가치의 일부를 하위가 갖는다.
 * 수완가처럼 스킬 Pt 할인이 있으면 design.ts의 upperShareFor가 구입 비용 비율만큼 올린다.
 */
export const UPPER_SHARE = 0.5;

export interface GoalDeckSkill extends DeckSkill {
  /** 덱 핵심 대상(확보 리포트 대상) */
  core: boolean;
  /** 공략 우선순위에 있는 핵심 대상 */
  guide: boolean;
}

export interface GoalValueOptions extends GoalOverrides {
  /** 흰 스킬 id → 그 상위(금색 등) 스킬 id */
  upper?: (id: string) => readonly string[];
  /** 상위 가치 중 하위 흰 스킬에 넘기는 비율. 기본 UPPER_SHARE */
  upperShare?: (lowerId: string, upperId: string) => number;
  /** 덱 핵심 대상 기준(기본 DECK_CORE) */
  core?: { ratio: number; top: number };
  /**
   * 공략의 스킬 우선순위(흰 인자 대상 id, 앞이 높음). 주면 이 목록이 먼저 덱 핵심 대상이 되고(top개까지),
   * 모자란 만큼 목표 점수 순(ratio 이상)으로 채운다. 비었거나 없으면 목표 점수 기준만 쓴다
   */
  priority?: readonly string[];
}

/** 공략 우선순위 핵심 가치: 1위 = 최고 × boost, 꼴찌 = 그 절반(순위에 따라 고르게 줄임). 채운 핵심은 꼴찌를 넘지 않는다 */
export const PRIORITY_TAIL = 0.5;

/**
 * 목표 프로필 → 덱 스킬 가치. 적합하고 얻을 수 있는 흰 인자 대상만.
 * 가치 = max(프로필 점수, 상위 스킬 점수 × 넘기는 비율), 핵심 대상은 √(가치 × 최고) × boost.
 * 필수 등급(사용자·공략)과 덮어쓰기 필수는 must(핵심 대상에도 포함).
 */
export function goalSkillValues(
  profile: GoalProfile,
  eligible: (id: string) => boolean,
  o: GoalValueOptions = {},
): GoalDeckSkill[] {
  const scoreOf = new Map(
    profile.skills.map((v) => [
      v.skillId,
      // 뺀 금색은 하위 흰 스킬에 가치를 넘기지 않는다
      v.suitable && v.obtainable && !o.excluded?.has(v.skillId) ? v.score : 0,
    ]),
  );
  const share = o.upperShare ?? (() => UPPER_SHARE);
  const { ratio, top: topN } = o.core ?? DECK_CORE;
  const priority = (o.priority ?? []).filter((id) => eligible(id) && !o.excluded?.has(id));
  const rank = new Map(priority.slice(0, topN).map((id, i) => [id, i]));
  const rows = profile.skills.flatMap((v) => {
    // 공략이 고른 스킬은 정적 판정과 상관없이 대상으로 둔다(공략 작성자의 판단)
    if (o.excluded?.has(v.skillId) || !eligible(v.skillId)) return [];
    if (!v.suitable && !rank.has(v.skillId)) return [];
    const must = v.grade === 'required' || !!o.required?.has(v.skillId);
    if (!v.obtainable && !must) return [];
    const inherited = Math.max(
      0,
      ...(o.upper?.(v.skillId) ?? []).map((u) => (scoreOf.get(u) ?? 0) * share(v.skillId, u)),
    );
    return [{ v, must, base: Math.max(v.score, inherited) }];
  });
  const top = Math.max(0, ...rows.map((r) => r.base));
  const byScore = rows
    .filter((r) => !rank.has(r.v.skillId) && r.base > 0 && r.base >= top * ratio)
    .sort((a, b) => b.base - a.base || a.v.skillId.localeCompare(b.v.skillId))
    .slice(0, topN - rank.size)
    .map((r) => r.v.skillId);
  const core = new Set<string>([...rank.keys(), ...byScore]);
  // 북마크는 사용자가 고른 것이라 핵심 대상에 넣는다(값이 있는 흰 인자 대상만)
  for (const r of rows) if (o.bookmarked?.has(r.v.skillId)) core.add(r.v.skillId);
  const unit = top > 0 ? top : 1;
  return rows.flatMap(({ v, must, base }) => {
    let value = base;
    if (o.bookmarked?.has(v.skillId)) value = Math.max(value, top * BOOKMARK_FLOOR);
    // 핵심 대상은 √(가치 × 최고)로 차이를 줄인다: 순서는 지키되 대상을 고르게 덮는다(대상을 넓힌 뒤 확보율로 정함)
    const r = rank.get(v.skillId);
    if (r !== undefined)
      value = unit * DECK_CORE.boost * (1 - (PRIORITY_TAIL * r) / Math.max(1, rank.size - 1));
    else if (core.has(v.skillId)) {
      value = Math.sqrt(value * top) * DECK_CORE.boost;
      if (rank.size && !o.bookmarked?.has(v.skillId)) value *= PRIORITY_TAIL;
    }
    if (o.duplicate?.has(v.skillId) && !must) value *= GOAL_DUPLICATE;
    return value > 0 || must
      ? [
          {
            id: v.skillId,
            value,
            must,
            core: must || core.has(v.skillId),
            guide: r !== undefined,
            noDecay: must || core.has(v.skillId),
            category: v.category,
          },
        ]
      : [];
  });
}
