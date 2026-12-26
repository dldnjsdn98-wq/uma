/**
 * 공략 모음 화면 모델(GDE-01~03, T08). DOM·저장소 없이 공략 데이터만 다루는 순수 함수.
 */
import { matchText } from '@uma/core';
import type {
  Competition,
  GuideDeckPreset,
  GuideFile,
  GuidePace,
  GuideSkillRef,
  TrainingScenario,
} from '@uma/schema/data';
import type { IntentPayload } from '@uma/schema';
import { gimmicksFor, presetMainDeck, type GuideItem, type TimedGimmick } from '@uma/domain/guides';

export { guideItems, type GuideItem } from '@uma/domain/guides';

const PACE_ORDER: readonly GuidePace[] = ['escape', '1', '2', '3', '4'];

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
 * 목표 전환 요청(goal.setActive): 공략의 대회 + 각질 + 필수 스킬 + 이 공략 (+ 주자 한정 공략이면 주자).
 * 같은 대회·각질(·주자) 목표가 있으면 goal이 그것으로 전환하고 필수를 더한다(T06 계약).
 * 주자를 넣어야 목표에 맞는 공략(`guideTargetsFor`)이 그 주자의 공략 값을 고른다.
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
    ...(item.runner ? { runnerCardId: item.runner.cardId } : {}),
    guideKey: item.guide.key,
  };
}

/** 덱에 넣을 본육성 편성: 고른 편성이 본육성이면 그것, 아니면 첫 본육성 편성(없으면 null) */
function mainPresetOf(item: GuideItem, selected: GuideDeckPreset | null): GuideDeckPreset | null {
  if (selected?.purpose === 'main') return selected;
  return item.presets.find((p) => p.purpose === 'main') ?? null;
}

/**
 * 덱 설계 요청(deck.designFor): 육성할 주자 + 노릴 스킬 (+ 본육성 덱 제안).
 * 노릴 스킬 = 필수 → (고른 편성의 목표 스킬) → 추천 순서, id를 맞춘 것만.
 * 주자가 없으면(각질 공통 공략) fallbackCardId(현재 목표의 주자)를 쓰고, 그것도 없으면 null.
 * owned(서포트 보유 판정)를 주면 본육성 편성으로 덱 6칸 제안(mainDeck)을 붙인다(GDE-03).
 * 덱은 자기 본육성 덱이 비어 있을 때만 이 제안을 적용한다.
 */
export function deckRequest(
  item: GuideItem,
  preset: GuideDeckPreset | null,
  fallbackCardId: string | null,
  owned?: (supportId: string) => boolean,
): IntentPayload<'deck.designFor'> | null {
  const cardId = item.runner?.cardId ?? fallbackCardId;
  if (!cardId) return null;
  const main = mainPresetOf(item, preset);
  return {
    cardId,
    targetSkills: uniq([
      ...ids(item.group.required),
      ...ids(preset?.targets ?? []),
      ...ids(item.group.recommended),
    ]),
    ...(main && owned ? { mainDeck: presetMainDeck(main, owned).slots } : {}),
  };
}

/** 참고 자료 링크: 공략의 링크(주소가 같으면 한 번)와 출처가 있는 시나리오(id가 같으면 한 번) */
export function guideReferences(guides: readonly Pick<GuideFile, 'links' | 'scenario'>[]) {
  const links = guides.flatMap((g) => g.links);
  const scenarios = guides.flatMap(({ scenario }) =>
    scenario?.source ? [{ id: scenario.id, name: scenario.name, source: scenario.source }] : [],
  );
  return {
    links: [...new Map(links.map((l) => [l.url, l])).values()],
    scenarios: [...new Map(scenarios.map((s) => [s.id, s])).values()],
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

/** 한 대회에 같은 주자나 '선입 공통'이 여러 공략에 있는 항목 id. 목록에서 공략 제목으로 구별한다 */
export function repeatedItems(items: readonly GuideItem[]): Set<string> {
  const keyOf = (i: GuideItem) => i.runner?.cardId ?? `pace-${i.group.pace}`;
  const count = new Map<string, number>();
  for (const i of items) count.set(keyOf(i), (count.get(keyOf(i)) ?? 0) + 1);
  return new Set(items.filter((i) => count.get(keyOf(i))! > 1).map((i) => i.id));
}

/** 기본으로 고를 대회: 끝나지 않은 가장 가까운 대회, 없으면 가장 최근 대회 */
export function defaultEvent(opts: readonly EventOption[]): string | null {
  const live = opts.filter((o) => !o.ended);
  return (live.length ? live[live.length - 1] : opts[0])?.id ?? null;
}

/**
 * "시나리오" 탭(GDE-04)의 시나리오 선택지와 기본 선택.
 * listed: 이미 출시 판정(DOM-08 isListed)을 통과한 시나리오. 최근 출시 순으로 돌려준다.
 * 기본 = 요청한 id → 기믹이 있는 가장 최근 시나리오 → 가장 최근 시나리오.
 * '미출시 포함'이면 listed에 나오지 않은 시나리오도 있다. 기본은 나온 것(isOut)에서 먼저 고른다.
 */
export function scenarioChoice(
  listed: readonly TrainingScenario[],
  gimmicks: readonly TimedGimmick[],
  requested: string | null,
  isOut: (s: TrainingScenario) => boolean = () => true,
): { options: TrainingScenario[]; current: TrainingScenario | null } {
  const options = [...listed].sort((a, b) => b.order - a.order);
  const has = (s: TrainingScenario) => gimmicksFor(gimmicks, s.id).length > 0;
  const byDefault = [...options.filter(isOut), ...options.filter((s) => !isOut(s))];
  const current =
    options.find((s) => s.id === requested) ?? byDefault.find(has) ?? byDefault[0] ?? null;
  return { options, current };
}
