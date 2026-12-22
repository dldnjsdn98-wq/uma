/**
 * 덱에서 정한 이벤트 선택지(TRN-11): 지금 이벤트에서 강조할 선택지와 놓친 스킬.
 * 앱이 대신 정하지 않는다. 사용자가 덱에서 정해 불러온 것(`state.planned`)만 다룬다.
 *
 * 화면에서 어느 선택지를 눌렀는지는 읽지 않는다. 확실히 맞춘 이벤트의 결과 창에서 읽은 힌트(`state.reads`)로만 가린다:
 * - 다른 선택지에만 있는 힌트가 오름 → 다른 선택지를 골랐다(확실)
 * - 정한 선택지였지만 그 스킬이 없는 결과가 나옴(결과가 갈리는 선택지) → 놓쳤다(확실)
 * - 그 힌트가 나온 결과가 모두 연속 이벤트를 끊음 → 뒤 단계의 스킬도 못 얻는다(확실)
 * - 이벤트가 지나갔는데 힌트를 못 읽음 → 놓쳤거나 못 읽은 것(확실하지 않음)
 *
 * 자동·조건 단계(`auto`)는 사용자가 정한 것이 아니다: 강조하지 않고, 놓친 이유로 '다른 선택지'를 대지 않는다(D66).
 */
import { eventHints, summarizeChoice, type EventIndex, type IndexedEvent } from './catalog.ts';
import type { PlannedChoice, TrainingState } from './session.ts';

/** 이벤트를 본 뒤 HUD가 이만큼(ms) 지나 다시 보이면 지나간 것으로 본다(결과 문구를 읽을 시간) */
export const EVENT_OVER_MS = 10_000;

export interface PlannedSkill {
  skillId: string;
  name: string;
  hintLv: number | null;
}

export interface PlannedNow {
  choiceIndex: number;
  /** 이 선택지로 챙기는 스킬. 빈 목록이면 연속 이벤트를 잇는 선택지 */
  skills: PlannedSkill[];
  /** 결과가 갈리는 선택지(성공 시 등) */
  branched: boolean;
}

export type MissedReason = 'other-choice' | 'other-result' | 'chain-broken' | 'not-read';

export interface MissedSkill {
  skillId: string;
  name: string;
  reason: MissedReason;
  /** 못 읽었을 뿐일 수 있으면 false(확인 필요) */
  sure: boolean;
  /** 아직 남은 이벤트 가운데 이 스킬을 주는 것 */
  left: { eventId: string; nameKo: string }[];
}

/** 서포트 카드 id(육성마·공통 이벤트는 null) */
const cardOf = (ev: IndexedEvent) => (ev.owner.kind === 'support' ? ev.owner.id : null);

/** 덱에서 일어날 수 있는 이벤트인지. 대조표에는 제목으로 더한 덱 밖 카드도 있다 */
const inDeck = (state: TrainingState, ev: IndexedEvent) => {
  const card = cardOf(ev);
  return !card || state.deck.supports.includes(card);
};

const endsChain = (ev: IndexedEvent) =>
  ev.event.choices.some((c) =>
    c.outcomes.some((o) => o.rewards.some((r) => r.type === 'chainEnd')),
  );

/** 외출이 끊기면 나오지 않는 이벤트. 자료에 적힌 조건만 본다 */
const needsOuting = (ev: IndexedEvent) =>
  [...(ev.event.condition ?? []), ...ev.event.choices.map((c) => c.label ?? '')].some((t) =>
    /외출 가능 시|외출 이벤트 모두 완료(?!하지)/.test(t),
  );

/**
 * 카드의 연속 이벤트에서 몇 번째인지. 덱의 카드 찾기(`domain/deck` event-options.ts)와 같은 기준이다(D70):
 * 단계 없이 연속 이벤트를 끊는 이벤트(외출 제안 등)는 관문이라 0, 외출이 이어져야 나오는 이벤트는 맨 뒤(Infinity).
 * 연속 이벤트와 상관없으면 null
 */
const orderOf = (ev: IndexedEvent): number | null =>
  ev.event.step ?? (endsChain(ev) ? 0 : needsOuting(ev) ? Infinity : null);

/** 정한 것이 지금 데이터와 맞을 때만 풀어낸다(카드·선택지·스킬이 다르면 null) */
function resolve(
  p: PlannedChoice,
  state: TrainingState,
  index: EventIndex,
): (PlannedNow & { ev: IndexedEvent }) | null {
  const ev = index.byId(p.eventId);
  if (!ev || cardOf(ev) !== p.cardId || !inDeck(state, ev)) return null;
  const choice = ev.event.choices.find((c) => c.index === p.choiceIndex);
  if (!choice) return null;
  const sum = summarizeChoice(choice);
  const skills: PlannedSkill[] = [];
  for (const id of p.skillIds) {
    const h = sum.hints.find((x) => x.skillId === id);
    if (!h) return null;
    skills.push({ skillId: id, name: h.name, hintLv: h.hintLv });
  }
  return { ev, choiceIndex: p.choiceIndex, skills, branched: sum.branched };
}

/** 지금 이벤트에서 고르기로 정한 선택지. 이벤트를 확실히 맞추지 못했으면 null */
export function plannedNow(state: TrainingState, index: EventIndex): PlannedNow | null {
  const id = state.current?.eventId;
  const p = id ? state.planned.find((x) => x.eventId === id && !x.auto) : undefined;
  if (!id || !p || !state.current?.sure) return null;
  const r = resolve(p, state, index);
  return r && { choiceIndex: r.choiceIndex, skills: r.skills, branched: r.branched };
}

const has = (state: TrainingState, skillId: string) =>
  (state.hints[skillId]?.hintLv ?? 0) > 0 || !!state.acquired[skillId]?.acquired;

/** 그 이벤트에서 읽은 힌트와 맞는 결과들(선택지 번호, 주는 스킬, 연속 이벤트가 끊기는지). 확실히 읽은 것이 없으면 빈 목록 */
function outcomesByHints(state: TrainingState, ev: IndexedEvent) {
  const read = state.reads[ev.event.id];
  if (!read?.sure || !read.got.length) return [];
  return ev.event.choices
    .flatMap((c) =>
      c.outcomes.map((o) => ({
        choice: c.index,
        skills: o.rewards.flatMap((r) => (r.type === 'skillHint' && r.skillId ? [r.skillId] : [])),
        ends: o.rewards.some((r) => r.type === 'chainEnd'),
      })),
    )
    .filter((o) => read.got.every((id) => o.skills.includes(id)));
}

/** 이벤트가 지나갔는지: 다른 이벤트로 넘어갔거나, 시간이 지나 HUD가 다시 보임 */
function isOver(state: TrainingState, eventId: string): boolean {
  const seen = state.seen[eventId];
  if (!seen) return false;
  const cur = state.current;
  if (cur?.eventId && cur.eventId !== eventId) return true;
  // 지금 화면을 어느 이벤트인지 못 맞췄으면 아직 같은 이벤트일 수 있다: 시간으로만 본다
  return Math.max(...state.turns.map((t) => t.at), 0) >= (cur?.at ?? seen.at) + EVENT_OVER_MS;
}

/** 정한 선택지로 챙기려던 스킬 가운데 놓친 것(이미 힌트를 얻었거나 배운 스킬은 뺀다) */
export function missedSkills(state: TrainingState, index: EventIndex): MissedSkill[] {
  const plans = state.planned.flatMap((p) => {
    const r = resolve(p, state, index);
    return r ? [{ ...r, auto: !!p.auto }] : [];
  });
  if (!plans.length) return [];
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
    if (!card || at == null || !state.seen[e.event.id]) continue;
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

  const out = new Map<string, MissedSkill>();
  const rank: MissedReason[] = ['other-choice', 'other-result', 'chain-broken', 'not-read'];
  for (const { ev, skills, choiceIndex, auto } of plans) {
    const id = ev.event.id;
    const found = outcomesByHints(state, ev);
    // 화면에서 읽었는데 어느 이벤트인지 확실하지 않으면 판정하지 않는다(사용자가 체크한 것은 reads가 없다)
    const unsure = state.reads[id] && !state.reads[id].sure;
    if (unsure) continue;
    const mine = found.filter((o) => o.choice === choiceIndex);
    const reasonOf = (skillId: string): MissedReason | null => {
      if (found.length && !mine.length) return auto ? 'other-result' : 'other-choice';
      if (mine.length && !mine.some((o) => o.skills.includes(skillId))) return 'other-result';
      if (!state.seen[id] && unreachable(ev)) return 'chain-broken';
      return isOver(state, id) || (!state.seen[id] && passed(ev)) ? 'not-read' : null;
    };
    for (const s of skills) {
      const reason = reasonOf(s.skillId);
      if (!reason || has(state, s.skillId)) continue;
      const before = out.get(s.skillId);
      if (before && rank.indexOf(before.reason) <= rank.indexOf(reason)) continue;
      const left = index.all
        .filter(
          (e) =>
            !state.seen[e.event.id] &&
            !unreachable(e) &&
            !passed(e) &&
            inDeck(state, e) &&
            eventHints(e.event).some((h) => h.skillId === s.skillId),
        )
        .map((e) => ({ eventId: e.event.id, nameKo: e.event.nameKo }));
      out.set(s.skillId, {
        skillId: s.skillId,
        name: s.name,
        reason,
        sure: reason !== 'not-read',
        left,
      });
    }
  }
  return [...out.values()];
}
