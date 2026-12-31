/** 대조 못 한 이벤트 제목 → 덱 밖 주인(제목 색인으로 찾음). 화면의 상태와 지난 기록의 상태가 같은 규칙을 쓴다 */
import type { TitleOwner, TrainingState } from '@uma/domain/training';
import type { ExtraOwners } from './data.ts';

export const NO_EXTRA: ExtraOwners = { supports: [], chara: null, shared: [] };

/** 제목 원문 → 색인 대조 결과(같은 원문을 다시 대조하지 않는다) */
const cache = new Map<string, TitleOwner[]>();

/** 주인을 찾아야 하는 제목(앞서 읽은 제목까지, D210) */
export const lostTitles = (s: TrainingState): string[] =>
  s.unresolved.filter((u) => u.kind === 'event').flatMap((u) => [u.text, ...(u.earlier ?? [])]);

/** 새로 찾은 주인을 더한 것. 더할 것이 없으면 `cur` 그대로 */
export function withOwners(
  s: TrainingState,
  lookup: (raw: string | null) => TitleOwner[],
  cur: ExtraOwners,
): ExtraOwners {
  const { deck } = s;
  const supports = new Set(cur.supports);
  let chara = cur.chara;
  const shared = new Map(cur.shared.map((o) => [o.eventId, o]));
  for (const t of lostTitles(s)) {
    let owners = cache.get(t);
    if (!owners) cache.set(t, (owners = lookup(t)));
    for (const o of owners) {
      if (o.eventId) {
        // 육성마를 알면 다른 육성마의 이벤트는 아니다
        if (o.kind === 'support' || !deck.trainee) shared.set(o.eventId, o);
        continue;
      }
      if (o.kind === 'support' && !deck.supports.includes(o.id)) supports.add(o.id);
      if (o.kind === 'chara' && !deck.trainee && !chara) chara = o.id;
    }
  }
  const same =
    supports.size === cur.supports.length &&
    chara === cur.chara &&
    shared.size === cur.shared.length;
  return same ? cur : { supports: [...supports], chara, shared: [...shared.values()] };
}
