/**
 * 공략 모음 화면 모델(GDE-01~03, T08). DOM·저장소 없이 공략 데이터만 다루는 순수 함수.
 */
import { matchText } from '@uma/core';
import type {
  Competition,
  GuideDeckPreset,
  GuideFile,
  GuideGroup,
  GuidePace,
  GuideRunner,
  GuideSkillRef,
} from '@uma/schema/data';
import type { IntentPayload } from '@uma/schema';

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

export const PACE_ORDER: readonly GuidePace[] = ['escape', '1', '2', '3', '4'];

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

/** 각질 필터 선택지: '전체' + 데이터에 있는 각질(정해진 순서). 현행의 깨진 마크업 대신 데이터에서 만든다 */
export function paceOptions(items: readonly GuideItem[]): ('all' | GuidePace)[] {
  const has = new Set(items.map((i) => i.group.pace));
  return ['all', ...PACE_ORDER.filter((p) => has.has(p))];
}

export interface GuideFilter {
  query: string;
  pace: 'all' | GuidePace;
}

const names = (list: readonly GuideSkillRef[]) => list.map((s) => s.name);

/** 검색 대상: 주자 이름·각질·그룹 메모·필수/추천 스킬 이름(GDE-01) + 공략 제목·편성 이름 */
export function searchTargets(
  item: GuideItem,
  runnerName: string | null,
  paceLabel: string,
): string[] {
  return [
    runnerName ?? '',
    item.runner?.name ?? '',
    paceLabel,
    item.guide.title,
    item.group.note ?? '',
    ...names(item.group.required),
    ...names(item.group.recommended),
    ...item.presets.map((p) => p.label),
  ].filter(Boolean);
}

export function filterItems(
  items: readonly GuideItem[],
  filter: GuideFilter,
  targets: (item: GuideItem) => readonly string[],
): GuideItem[] {
  return items.filter(
    (i) =>
      (filter.pace === 'all' || i.group.pace === filter.pace) &&
      matchText(filter.query, targets(i)),
  );
}

const ids = (list: readonly GuideSkillRef[]) => list.flatMap((s) => (s.id == null ? [] : [s.id]));
const uniq = (list: readonly string[]) => [...new Set(list)];

/** 목표의 필수로 넣을 스킬: 그룹의 필수(id를 맞춘 것만) */
export function requiredSkillIds(item: GuideItem): string[] {
  return uniq(ids(item.group.required));
}

/**
 * 목표 전환 요청(goal.setActive): 공략의 대회 + 각질 + 필수 스킬.
 * 같은 대회·각질 목표가 있으면 goal이 그것으로 전환하고 필수를 더한다(T06 계약).
 */
export function goalRequest(
  item: GuideItem,
  name: string,
): Extract<IntentPayload<'goal.setActive'>, { race: unknown }> {
  return {
    race: { kind: 'competition', competitionId: item.guide.eventId },
    pace: item.group.pace,
    name,
    required: requiredSkillIds(item),
  };
}

/**
 * 덱 설계 요청(deck.designFor): 육성할 주자 + 노릴 스킬.
 * 노릴 스킬 = 필수 → (고른 편성의 목표 스킬) → 추천 순서, id를 맞춘 것만.
 * 주자가 없으면(각질 공통 공략) fallbackCardId(현재 목표의 주자)를 쓰고, 그것도 없으면 null.
 */
export function deckRequest(
  item: GuideItem,
  preset: GuideDeckPreset | null,
  fallbackCardId: string | null,
): IntentPayload<'deck.designFor'> | null {
  const cardId = item.runner?.cardId ?? fallbackCardId;
  if (!cardId) return null;
  return {
    cardId,
    targetSkills: uniq([
      ...ids(item.group.required),
      ...ids(preset?.targets ?? []),
      ...ids(item.group.recommended),
    ]),
  };
}

/** 대회 선택지: 공략이 있는 대회만, 한국 날짜 최신순 */
export interface EventOption {
  id: string;
  name: string;
  date: string | null;
  ended: boolean;
}

export function eventOptions(
  guides: readonly Pick<GuideFile, 'eventId'>[],
  competitions: readonly Competition[],
  today: string,
): EventOption[] {
  const byId = new Map(competitions.map((c) => [c.id, c]));
  const opts = uniq(guides.map((g) => g.eventId)).map((id): EventOption => {
    const c = byId.get(id);
    const date = c ? (c.dates.krDate ?? c.dates.krEstimated) : null;
    const end = c?.endKr ?? date;
    return { id, name: c?.name ?? id, date, ended: end != null && end < today };
  });
  return opts.sort(
    (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id),
  );
}

/** 기본으로 고를 대회: 끝나지 않은 가장 가까운 대회, 없으면 가장 최근 대회 */
export function defaultEvent(opts: readonly EventOption[]): string | null {
  const live = opts.filter((o) => !o.ended);
  return (live.length ? live[live.length - 1] : opts[0])?.id ?? null;
}
