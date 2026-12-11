/**
 * 공략(GDE, T08) 순수 계산: 공략 파일 → 공략 칸, 공략 목표 값(v3: 목표 스탯·온존 컷·종반 가속·스킬 우선순위).
 * 공략 화면(features/guides)과 목표·덱·인자·스킬 구입이 같이 쓴다. 공략 데이터는 `@uma/data`의
 * `client.guides(eventId?)`로 읽어 넘긴다(이 모듈은 데이터를 읽지 않는다).
 */
import type {
  GuideDeckPreset,
  GuideFile,
  GuideGroup,
  GuideRunner,
  GuideSkillRef,
  GuideStats,
} from '@uma/schema/data';
import type { Goal } from '@uma/schema/goal';

/** 화면에 보이는 공략 한 칸: 주자 공략, 또는 주자 한정 없는 각질 공략(그룹) */
export interface GuideItem {
  /** '{guideKey}:{cardId}' 또는 '{guideKey}:group-{groupId}' */
  id: string;
  guide: GuideFile;
  group: GuideGroup;
  runner: GuideRunner | null;
  /** 주자 편성 + 그룹(각질 공통) 편성 */
  presets: GuideDeckPreset[];
}

/** 공략 파일들 → 화면 항목(파일 순서, 그 안에서 주자 순서 → 주자 없는 그룹) */
export function guideItems(guides: readonly GuideFile[]): GuideItem[] {
  const out: GuideItem[] = [];
  for (const guide of guides) {
    const byId = new Map(guide.groups.map((g) => [g.id, g]));
    for (const runner of guide.runners) {
      const group = byId.get(runner.group);
      if (!group) continue; // 스키마가 막지만 방어
      out.push({
        id: `${guide.key}:${runner.cardId}`,
        guide,
        group,
        runner,
        presets: [...runner.presets, ...group.presets],
      });
    }
    const withRunner = new Set(guide.runners.map((r) => r.group));
    for (const group of guide.groups) {
      if (withRunner.has(group.id)) continue;
      out.push({
        id: `${guide.key}:group-${group.id}`,
        guide,
        group,
        runner: null,
        presets: group.presets,
      });
    }
  }
  return out;
}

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
  /** 'guide' = 공략이 우선순위를 정함, 'lists' = 스킬 목록 순서로 만든 값 */
  prioritySource: 'guide' | 'lists';
}

const ids = (list: readonly GuideSkillRef[]) => [
  ...new Set(list.flatMap((s) => (s.id == null ? [] : [s.id]))),
];

function mergeStats(
  group: GuideStats | null,
  runner: GuideStats | null,
): Record<GuideStatKey, number | null> {
  const out = {} as Record<GuideStatKey, number | null>;
  for (const k of STAT_KEYS) out[k] = runner?.[k] ?? group?.[k] ?? null;
  return out;
}

/** 공략 칸 하나의 목표 값(주자 값이 그룹 값을 덮음) */
export function itemTargets(item: GuideItem): GuideTargets {
  const g = item.group;
  const r = item.runner;
  const custom = r?.priority.length ? r.priority : g.priority;
  return {
    guideKey: item.guide.key,
    itemId: item.id,
    stats: mergeStats(g.stats, r?.stats ?? null),
    staminaCut: r?.staminaCut ?? g.staminaCut,
    accelMin: r?.accelMin ?? g.accelMin,
    prioritizedSkillIds: custom.length
      ? ids(custom)
      : ids([...g.required, ...g.recommended, ...g.conditional]),
    prioritySource: custom.length ? 'guide' : 'lists',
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

/**
 * 목표에 맞는 공략 값. 대회(competition) 목표만 대상이고, 공략의 대회·각질이 목표와 같아야 한다.
 * 고르는 순서: 목표 주자의 공략 → 주자 한정 없는 각질 공략 → 같은 각질의 다른 주자 공략(그룹 값만).
 * 그 순서 안에서 목표 값을 정한 칸을 먼저 쓰고, 아무 칸도 정하지 않았으면 첫 칸(우선순위만 목록 순서).
 * 맞는 공략이 없으면 null.
 */
export function guideTargetsFor(
  guides: readonly GuideFile[],
  goal: Pick<Goal, 'target' | 'pace' | 'runnerCardId'>,
): GuideTargets | null {
  if (goal.target.kind !== 'competition') return null;
  const eventId = goal.target.competitionId;
  const items = guideItems(guides.filter((g) => g.eventId === eventId)).filter(
    (i) => i.group.pace === goal.pace,
  );
  const runner = goal.runnerCardId;
  const ordered: GuideItem[] = [
    ...items.filter((i) => runner != null && i.runner?.cardId === runner),
    ...items.filter((i) => i.runner == null),
    // 다른 주자 칸은 주자 값을 빼고 그룹 값만 쓴다
    ...items.filter((i) => i.runner != null && i.runner.cardId !== runner).map(groupOnly),
  ];
  const all = ordered.map(itemTargets);
  return all.find(hasTargets) ?? all[0] ?? null;
}

const groupOnly = (i: GuideItem): GuideItem => ({
  ...i,
  id: `${i.guide.key}:group-${i.group.id}`,
  runner: null,
});
