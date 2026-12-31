/**
 * 저장소의 수집 결과(sources/training-events-kr)를 지키는 규칙(순수 함수).
 * 인벤은 이벤트를 뺄 때가 있다(2026-12-24: 선택지 없는 이벤트가 사라짐). 그래서 새 주인만 더하고,
 * 있던 주인은 무엇이 바뀌었는지만 알린다. 쓰기 전에는 줄어든 것이 없는지 확인한다.
 */
import type { TrainingEvent } from '@uma/schema/data';
import type { InvenList } from './list';
import type { KrEventsSource, KrOwnerEvents } from './types';

export type SourceKind = KrEventsSource['kind'];

/** 목록 가운데 저장소에 없는 주인만 */
export function newOwnersOf(
  list: InvenList,
  base: { chara: readonly KrOwnerEvents[]; support: readonly KrOwnerEvents[] },
): InvenList {
  const missing = (items: InvenList['umamusume'], owners: readonly KrOwnerEvents[]) => {
    const have = new Set(owners.map((o) => o.ownerId));
    return items.filter((x) => !have.has(x.code));
  };
  return {
    umamusume: missing(list.umamusume, base.chara),
    supportCard: missing(list.supportCard, base.support),
  };
}

/** 이벤트가 하나도 없는 새 주인은 넣지 않는다(넣으면 다음 실행에서 새 주인으로 보지 않아 영영 빈다) */
export const hasEvents = (o: KrOwnerEvents): boolean =>
  o.events.length + o.commonEventIds.length > 0;

const rewardCount = (e: TrainingEvent): number =>
  e.choices.reduce((n, c) => n + c.outcomes.reduce((m, o) => m + o.rewards.length, 0), 0);

/** before에는 있고 after에는 없는 것(주인·이벤트·선택지·보상). 비어 있으면 줄어든 것이 없다 */
export function lostItems(
  kind: SourceKind,
  before: readonly KrOwnerEvents[],
  after: readonly KrOwnerEvents[],
): string[] {
  const next = new Map(after.map((o) => [o.ownerId, o]));
  return before.flatMap((o) => {
    const label = `${kind} ${o.ownerId} ${o.invenName}`;
    const now = next.get(o.ownerId);
    if (!now) return [`${label}: 통째로 없어짐(이벤트 ${o.events.length}개)`];
    const events = new Map(now.events.map((e) => [e.id, e]));
    const lost = o.events.flatMap((e) => {
      const n = events.get(e.id);
      if (!n) return [`${label}: "${e.nameKo}" 없어짐`];
      const less: string[] = [];
      if (n.choices.length < e.choices.length)
        less.push(`선택지 ${e.choices.length}→${n.choices.length}`);
      if (rewardCount(n) < rewardCount(e)) less.push(`보상 ${rewardCount(e)}→${rewardCount(n)}`);
      return less.length ? [`${label}: "${e.nameKo}" ${less.join(', ')}`] : [];
    });
    const commons = new Set(now.commonEventIds);
    const lostCommons = o.commonEventIds.filter((id) => !commons.has(id));
    if (lostCommons.length)
      lost.push(`${label}: 공통 이벤트 참조 ${lostCommons.join(', ')} 없어짐`);
    return lost;
  });
}

/** 일본어 자료로 채운 값은 인벤이 바뀐 것이 아니므로 빼고 비교한다 */
const comparable = (e: TrainingEvent): string =>
  JSON.stringify([
    e.step,
    e.condition,
    e.choices.map((c) => ({
      ...c,
      outcomes: c.outcomes.map((o) => ({
        ...o,
        rewards: o.rewards.filter((r) => !('fix' in r && r.fix === 'jp')),
      })),
    })),
  ]);

/** 있던 주인이 인벤에서 어떻게 달라졌는지(보고용). 새 주인은 다루지 않는다 */
export function ownerChanges(
  kind: SourceKind,
  base: readonly KrOwnerEvents[],
  latest: readonly KrOwnerEvents[],
): string[] {
  const now = new Map(latest.map((o) => [o.ownerId, o]));
  return base.flatMap((o) => {
    const label = `${kind} ${o.ownerId} ${o.invenName}`;
    const n = now.get(o.ownerId);
    if (!n) return [`${label}: 인벤 목록에 없음`];
    const before = new Map(o.events.map((e) => [e.id, e]));
    const after = new Map(n.events.map((e) => [e.id, e]));
    return [
      ...o.events
        .filter((e) => !after.has(e.id))
        .map((e) => `${label}: "${e.nameKo}" 인벤에서 빠짐`),
      ...n.events
        .filter((e) => !before.has(e.id))
        .map((e) => `${label}: "${e.nameKo}" 인벤에 새로 생김`),
      ...o.events
        .filter((e) => after.has(e.id) && comparable(after.get(e.id)!) !== comparable(e))
        .map((e) => `${label}: "${e.nameKo}" 내용이 다름`),
    ];
  });
}
