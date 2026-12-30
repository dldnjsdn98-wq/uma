/** 이벤트가 지나갔는지, 연속 이벤트가 끊겼는지. 놓친 스킬(TRN-11)과 못 받은 힌트(TRN-14)가 같은 규칙을 쓴다 */
import { chainOrder, choiceResults, endsChain } from '../event-chain/index.ts';
import type { EventIndex, IndexedEvent } from './catalog.ts';
import { joinedAt } from './joined.ts';
import type { TrainingState } from './session.ts';
import { parseTrainingDate } from './text.ts';

/** 이벤트를 본 뒤 HUD가 이만큼(ms) 지나 다시 보이면 지나간 것으로 본다(결과 문구를 읽을 시간) */
export const EVENT_OVER_MS = 10_000;

/** 서포트 카드 id(육성마·공통 이벤트는 null) */
export const cardOf = (ev: IndexedEvent) => (ev.owner.kind === 'support' ? ev.owner.id : null);

/** 덱에서 일어날 수 있는 이벤트인지. 대조표에는 제목으로 더한 덱 밖 카드도 있다 */
export const inDeck = (state: TrainingState, ev: IndexedEvent) => {
  const card = cardOf(ev);
  return !card || state.deck.supports.includes(card);
};

/** 카드의 연속 이벤트에서 몇 번째인지. 덱의 카드 찾기와 같은 규칙을 쓴다(D70·D80) */
const orderOf = (ev: IndexedEvent) => chainOrder(ev.event);

/** 그 이벤트에서 읽은 힌트와 맞는 결과들(선택지 번호, 주는 스킬, 연속 이벤트가 끊기는지). 확실히 읽은 것이 없으면 빈 목록 */
export function outcomesByHints(state: TrainingState, ev: IndexedEvent) {
  const read = state.reads[ev.event.id];
  if (!read?.sure || !read.got.length) return [];
  return ev.event.choices
    .flatMap((c) => {
      const { results, extras } = choiceResults(c);
      // 조건이 맞으면 더해 받는 스킬도 함께 읽힐 수 있다
      const added = extras.flatMap((o) => o.rewards);
      return results.map((o) => ({
        choice: c.index,
        skills: [...o.rewards, ...added].flatMap((r) =>
          r.type === 'skillHint' && r.skillId ? [r.skillId] : [],
        ),
        ends: endsChain(o),
      }));
    })
    .filter((o) => read.got.every((id) => o.skills.includes(id)));
}

/** 이벤트가 지나갔는지: 다른 이벤트로 넘어갔거나, 시간이 지나 HUD가 다시 보임 */
export function isOver(state: TrainingState, eventId: string): boolean {
  const seen = state.seen[eventId];
  if (!seen) return false;
  const cur = state.current;
  const same = cur?.eventId === eventId;
  if (!same && (cur?.eventId || cur?.myEventId)) return true;
  // 지금 화면을 어느 이벤트인지 못 맞췄으면 아직 같은 이벤트일 수 있다: 시간으로만 본다. 그 화면이 뜨기 전에 이미
  // 지나갔을 수도 있으므로, 이 이벤트를 본 때부터 잰다(D245)
  return Math.max(...state.turns.map((t) => t.at), 0) >= (same ? cur.at : seen.at) + EVENT_OVER_MS;
}

/** 카드마다의 연속 이벤트 진행: 본 단계보다 앞이라 지나갔는지(passed), 끊겨서 나오지 않는지(unreachable) */
export function chainProgress(
  state: TrainingState,
  index: EventIndex,
  /** 본 것으로 칠 이벤트 */
  isSeen: (eventId: string) => boolean = (id) => !!state.seen[id],
) {
  // 연속 이벤트가 끊긴 단계(카드 → 가장 이른 단계). 정하지 않은 단계에서 끊긴 것도 본다
  const brokenAt = new Map<string, number>();
  for (const ev of index.all) {
    const at = orderOf(ev);
    const card = cardOf(ev);
    if (at == null || !card) continue;
    const found = outcomesByHints(state, ev);
    if (found.length && found.every((o) => o.ends))
      brokenAt.set(card, Math.min(at, brokenAt.get(card) ?? Infinity));
  }
  // 카드마다 본 단계 가운데 가장 늦은 것: 그 앞 단계는 못 읽었어도 이미 지나갔다.
  // 외출이 이어져야 나오는 이벤트는 단계 사이에도 나오므로 지나간 근거로 쓰지 않는다
  const latest = new Map<string, number>();
  for (const e of index.all) {
    const card = cardOf(e);
    const at = orderOf(e);
    if (!card || at == null || !isSeen(e.event.id)) continue;
    // 끊겼다고 본 뒤의 단계가 나타났으면 끊기지 않은 것이다
    if (at > (brokenAt.get(card) ?? Infinity)) brokenAt.delete(card);
    if (at !== Infinity) latest.set(card, Math.max(at, latest.get(card) ?? 0));
  }
  const passed = (ev: IndexedEvent) =>
    (orderOf(ev) ?? Infinity) < (latest.get(cardOf(ev) ?? '') ?? 0);
  const unreachable = (ev: IndexedEvent) => {
    const broken = brokenAt.get(cardOf(ev) ?? '');
    return broken != null && (orderOf(ev) ?? -1) > broken;
  };
  return { passed, unreachable };
}

export type EventStatus = 'left' | 'gone' | 'unknown';

/**
 * 자료에 정해진 턴("시니어급 12월 후반에 발생", "육성 종료 시" = Infinity). 조건 칸에 없으면 선택지 문구에 적혀 있기도 하다. 없거나 여럿으로
 * 갈리면 null
 */
function fixedTurn({ event }: IndexedEvent): number | null {
  const texts = [...(event.condition ?? []), ...event.choices.map((c) => c.label ?? '')];
  const turns = texts.flatMap((text) => {
    if (text.includes('육성 종료 시')) return [Infinity];
    const date = /[가-힣]+급 \d+월 [전후]반(?=에 발[생동])/.exec(text);
    return (date && parseTrainingDate(date[0])?.turn) ?? [];
  });
  return new Set(turns).size === 1 ? turns[0]! : null;
}

/**
 * 이어받은 육성에서, 본 적 없는 이벤트가 앞으로만 나올 수 있는 것이 확실한지: 이어받은 뒤의 정해진 턴이 아직 지나지 않았거나, 화면에서 확실히
 * 읽은 단계보다 뒤의 연속 이벤트다. 사용자가 체크하기만 한 단계는 그 뒤를 어디까지 보았는지 몰라 근거로 쓰지 않는다
 */
function aheadOf(
  state: TrainingState,
  index: EventIndex,
  joined: number,
): (ev: IndexedEvent) => boolean {
  const now = Math.max(...state.turns.map((t) => t.turn), 0);
  const reached = new Map<string, number>();
  for (const e of index.all) {
    const [card, at, id] = [cardOf(e), orderOf(e), e.event.id];
    if (!card || at == null || at === Infinity || !state.reads[id]?.sure) continue;
    reached.set(card, Math.max(at, reached.get(card) ?? 0));
  }
  return (ev) => {
    const turn = fixedTurn(ev);
    // 이어받은 턴의 것은 이어받기 전에 이미 나왔을 수 있다. 레이스 뒤에 나오는 것도 있어 그 턴이 지나기 전에는 남은 것이다
    if (turn != null) return !state.ended && turn > joined && turn >= now;
    const at = orderOf(ev);
    const last = reached.get(cardOf(ev) ?? '');
    return at != null && at !== Infinity && last != null && at > last;
  };
}

/**
 * 이벤트마다 남았는지, 지나갔는지(못 받은 힌트, 추천, 카드별 남은 이벤트가 함께 쓴다). 확실히 읽었거나 사용자가 체크한 것으로만 지나갔다고 한다.
 * 이어받은 육성(`joinedAt`)이면 본 적 없는 이벤트는 이어받기 전에 지나갔을 수 있어 모름이다(T29)
 */
export function eventStatus(
  state: TrainingState,
  index: EventIndex,
): (ev: IndexedEvent) => EventStatus {
  const sure = (id: string) => {
    const seen = state.seen[id];
    return !!seen && (seen.key === null || !!state.reads[id]?.sure);
  };
  const known = chainProgress(state, index, sure);
  const maybe = chainProgress(state, index);
  const lastHud = Math.max(...state.turns.map((t) => t.at), 0);
  const lastSeen = Math.max(...Object.values(state.seen).map((x) => x.at), 0);
  const joined = joinedAt(state);
  const ahead = joined == null ? null : aheadOf(state, index, joined);
  return (ev) => {
    const id = ev.event.id;
    const seen = state.seen[id];
    if (!seen) {
      if (known.passed(ev) || known.unreachable(ev)) return 'gone';
      if (maybe.passed(ev) || maybe.unreachable(ev)) return 'unknown';
      return ahead && !ahead(ev) ? 'unknown' : 'left';
    }
    if (!sure(id)) return 'unknown';
    if (seen.key === null) return 'gone';
    // 지금 이 이벤트가 떠 있으면 받을 수 있다. 다른 이벤트가 떠 있으면(무엇인지 몰라도) 그 사이에 지나간 근거를 본다
    if (state.current?.eventId === id) return isOver(state, id) ? 'gone' : 'left';
    const over = isOver(state, id) || lastSeen > seen.at || lastHud >= seen.at + EVENT_OVER_MS;
    return over ? 'gone' : 'left';
  };
}
