/**
 * 공략(GDE, T08) 순수 계산: 공략 파일 → 공략 칸, 공략 목표 값(v3: 목표 스탯·온존 컷·종반 가속·스킬 우선순위).
 * 공략 화면(features/guides)과 목표·덱·인자·스킬 구입이 같이 쓴다. 공략 데이터는 `@uma/data`의
 * `client.guides(eventId?)`로 읽어 넘긴다(이 모듈은 데이터를 읽지 않는다).
 */
import type {
  GuideDeckPreset,
  GuideFile,
  GuideSkillCategory,
  GuideSkillRef,
  GuideStats,
} from '@uma/schema/data';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import { intersectSpans, phaseSpans, spanLength } from '../goal/index.ts';
import { guideItems, type GuideItem } from './items.ts';

export const STAT_KEYS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
export type GuideStatKey = (typeof STAT_KEYS)[number];

/** 공략 목표 값. 공략에 없는 값은 null(이때 각 기능은 기존 계산을 그대로 쓴다) */
export interface GuideTargets {
  /** 값을 꺼낸 공략 칸(근거 표시용) */
  guideKey: string;
  itemId: string;
  /** 목표 스탯(항목마다 null 가능). 주자 값이 그룹 값을 항목별로 덮는다 */
  stats: Record<GuideStatKey, number | null>;
  /** 온존 컷: 지구력 온존을 피하는 스태미나 기준 */
  staminaCut: number | null;
  /** 종반 가속 스킬 최소 개수 */
  accelMin: number | null;
  /**
   * 스킬 우선순위(앞이 가장 높음, id를 맞춘 것만, 중복 없음).
   * 공략에 priority가 있으면 그 순서, 없으면 required → recommended → conditional 순서
   */
  prioritizedSkillIds: string[];
  /** 조건부 후보(발동 조건이 맞을 때만 좋은 스킬). 우선순위에 없을 수 있다 */
  conditionalSkillIds: string[];
  /** 'guide' = 공략이 우선순위를 정함, 'lists' = 스킬 목록 순서로 만든 값 */
  prioritySource: 'guide' | 'lists';
  /**
   * 목표 프로필이 없어 펼치지 못한 분류 참조("초반 가속"·"힐 스킬"). 프로필을 넘기면 빈 배열.
   * 이 분류의 스킬은 prioritizedSkillIds에 빠져 있다
   */
  pendingCategories: GuideSkillCategory[];
}

/** 분류 참조 하나를 펼칠 때 넣는 스킬 수(목표 프로필 순위가 높은 것부터) */
export const CATEGORY_LIMIT = 3;

/**
 * 분류 참조를 목표 프로필의 스킬로 펼친다(프로필 순서 = 점수 높은 순). 적합하고 얻을 수 있는 스킬만 넣고,
 * 제외·금지한 스킬(순위 없음)은 뺀다(D256). 공략을 반영하기 전의 프로필을 넘긴다.
 * - heal: 분류가 회복(recovery)
 * - early-accel: 분류가 가속(acceleration)이고 발동 구간이 초반(0~1/6)과 겹침
 */
export function expandCategory(
  category: GuideSkillCategory,
  profile: Pick<GoalProfile, 'skills' | 'course'>,
  limit = CATEGORY_LIMIT,
): string[] {
  const early = phaseSpans(profile.course.distance).filter((p) => p.id === 0);
  const hit = profile.skills.filter((v) => {
    if (!v.suitable || !v.obtainable || v.rank === null) return false;
    if (category === 'heal') return v.category === 'recovery';
    return v.category === 'acceleration' && spanLength(intersectSpans(v.zones, early)) > 0;
  });
  return hit.slice(0, limit).map((v) => v.skillId);
}

/**
 * 스킬 참조 목록 → 스킬 id(순서 유지, 중복 없음). 분류 참조는 profile이 있으면 그 자리에 펼치고,
 * 없으면 건너뛰고 pending에 적는다. id 없는 이름은 뺀다.
 */
export function expandSkillRefs(
  list: readonly GuideSkillRef[],
  profile?: Pick<GoalProfile, 'skills' | 'course'> | null,
): { ids: string[]; pending: GuideSkillCategory[] } {
  const out = new Set<string>();
  const pending = new Set<GuideSkillCategory>();
  for (const r of list) {
    if (r.category) {
      if (profile) for (const id of expandCategory(r.category, profile)) out.add(id);
      else pending.add(r.category);
    } else if (r.id != null) out.add(r.id);
  }
  return { ids: [...out], pending: [...pending] };
}

function mergeStats(
  group: GuideStats | null,
  runner: GuideStats | null,
): Record<GuideStatKey, number | null> {
  const out = {} as Record<GuideStatKey, number | null>;
  for (const k of STAT_KEYS) out[k] = runner?.[k] ?? group?.[k] ?? null;
  return out;
}

export interface GuideTargetsOptions {
  /**
   * 목표 프로필. 주면 우선순위의 분류 참조를 실제 스킬로 펼친다.
   * 이 공략 칸을 이미 반영한 프로필이면 다시 펼치지 않고 목표 계산이 쓴 우선순위를 그대로 돌려준다
   */
  profile?: Pick<GoalProfile, 'skills' | 'course' | 'guide'> | null;
}

/**
 * 프로필이 이 공략 칸으로 계산됐으면 그때 쓴 우선순위(guideRank 순), 아니면 null.
 * 공략을 반영하면 순서와 회복 스킬의 점수가 바뀌어, 다시 펼치면 목표 화면과 다른 스킬이 나온다(D258).
 */
function usedPriority(item: GuideItem, profile: GuideTargetsOptions['profile']): string[] | null {
  const used = profile?.guide;
  if (!profile || used?.guideKey !== item.guide.key || used.itemId !== item.id) return null;
  return profile.skills
    .filter((v) => v.guideRank != null)
    .sort((a, b) => a.guideRank! - b.guideRank!)
    .map((v) => v.skillId);
}

/**
 * 공략 칸 하나의 목표 값(주자 값이 그룹 값을 덮음).
 * options.profile(목표 프로필)을 주면 우선순위의 분류 참조("초반 가속"·"힐 스킬")를 실제 스킬로 펼친다.
 */
export function itemTargets(item: GuideItem, { profile }: GuideTargetsOptions = {}): GuideTargets {
  const g = item.group;
  const r = item.runner;
  const custom = r?.priority.length ? r.priority : g.priority;
  const used = usedPriority(item, profile);
  const prioritized = used
    ? { ids: used, pending: [] }
    : expandSkillRefs(
        custom.length ? custom : [...g.required, ...g.recommended, ...g.conditional],
        profile,
      );
  return {
    guideKey: item.guide.key,
    itemId: item.id,
    stats: mergeStats(g.stats, r?.stats ?? null),
    staminaCut: r?.staminaCut ?? g.staminaCut,
    accelMin: r?.accelMin ?? g.accelMin,
    prioritizedSkillIds: prioritized.ids,
    conditionalSkillIds: expandSkillRefs(g.conditional, profile).ids,
    prioritySource: custom.length ? 'guide' : 'lists',
    pendingCategories: prioritized.pending,
  };
}

/** 공략이 목표 값(스탯·온존 컷·가속·우선순위)을 하나라도 정했는지 */
export function hasTargets(t: GuideTargets): boolean {
  return (
    STAT_KEYS.some((k) => t.stats[k] != null) ||
    t.staminaCut != null ||
    t.accelMin != null ||
    t.prioritySource === 'guide'
  );
}

/** 목표의 대회·각질에 맞는 공략 칸. 대회 목표가 아니면 빈 목록 */
function itemsForGoal(guides: readonly GuideFile[], goal: Pick<Goal, 'target' | 'pace'>) {
  const { target } = goal;
  if (target.kind !== 'competition') return [];
  return guideItems(guides.filter((g) => g.eventId === target.competitionId)).filter(
    (i) => i.group.pace === goal.pace,
  );
}

/** 목표에 쓸 수 있는 공략 파일(같은 대회·각질). 둘 이상이면 사용자가 고른다(Goal.guideKey) */
export function guideChoices(
  guides: readonly GuideFile[],
  goal: Pick<Goal, 'target' | 'pace'>,
): GuideFile[] {
  return [...new Set(itemsForGoal(guides, goal).map((i) => i.guide))];
}

/**
 * 목표에 맞는 공략 값. 대회(competition) 목표만 대상이고, 공략의 대회·각질이 목표와 같아야 한다.
 * 사용자가 공략을 골랐으면(guideKey) 그 공략 안에서만 고른다. 맞는 칸이 없으면 고르지 않은 것으로 본다.
 * 고르는 순서: 목표 주자의 공략 → 주자 한정 없는 각질 공략 → 같은 각질의 다른 주자 공략(그룹 값만).
 * 그 순서 안에서 목표 값을 정한 칸을 먼저 쓰고, 아무 칸도 정하지 않았으면 첫 칸(우선순위만 목록 순서).
 * 맞는 공략이 없으면 null.
 */
export function guideTargetsFor(
  guides: readonly GuideFile[],
  goal: Pick<Goal, 'target' | 'pace' | 'runnerCardId' | 'guideKey'>,
  options: GuideTargetsOptions = {},
): GuideTargets | null {
  const matched = itemsForGoal(guides, goal);
  const chosen = matched.filter((i) => i.guide.key === goal.guideKey);
  const items = chosen.length ? chosen : matched;
  const runner = goal.runnerCardId;
  const ordered: GuideItem[] = [
    ...items.filter((i) => runner != null && i.runner?.cardId === runner),
    ...items.filter((i) => i.runner == null),
    // 다른 주자 칸은 주자 값을 빼고 그룹 값만 쓴다
    ...items.filter((i) => i.runner != null && i.runner.cardId !== runner).map(groupOnly),
  ];
  const all = ordered.map((i) => itemTargets(i, options));
  return all.find(hasTargets) ?? all[0] ?? null;
}

const groupOnly = (i: GuideItem): GuideItem => ({
  ...i,
  id: `${i.guide.key}:group-${i.group.id}`,
  runner: null,
});

/**
 * 본육성 편성 → 덱 6칸(5 = 대여, GDE-03). 현행 initializeCampaignProfile과 같은 규칙:
 * - 6장 모두 보유: 편성 그대로(대여 카드가 정해져 있으면 대여 칸으로 옮김)
 * - 아니면 [보유 카드…, 빈 칸…, 첫 미보유 카드(대여 칸)]. 나머지 미보유는 missing으로 돌려준다
 * 대여 카드가 정해져 있으면 미보유 첫 장 대신 그 카드를 대여 칸에 둔다.
 */
export function presetMainDeck(
  preset: Pick<GuideDeckPreset, 'cards' | 'rental'>,
  owned: (supportId: string) => boolean,
): { slots: (string | null)[]; missing: string[] } {
  const cards = preset.cards;
  const unowned = cards.filter((id) => !owned(id));
  if (unowned.length === 0) {
    const rental = preset.rental;
    const slots = rental ? [...cards.filter((id) => id !== rental), rental] : [...cards];
    return { slots, missing: [] };
  }
  const rental = preset.rental ?? unowned[0]!;
  const own = cards.filter((id) => id !== rental && owned(id)).slice(0, 5);
  return {
    slots: [...own, ...Array<null>(5 - own.length).fill(null), rental],
    missing: unowned.filter((id) => id !== rental),
  };
}

export * from './build-plan.ts';
export * from './gimmicks.ts';
export * from './items.ts';
export * from './reasons.ts';
