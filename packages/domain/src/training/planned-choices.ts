/**
 * 덱에서 정한 이벤트 선택지(TRN-11): 지금 이벤트에서 강조할 선택지와 놓친 스킬.
 * 앱이 대신 정하지 않는다. 사용자가 덱에서 정해 불러온 것(`state.planned`)만 다룬다.
 *
 * 화면에서 어느 선택지를 눌렀는지는 읽지 않는다. 그 이벤트 동안 읽은 힌트로만 가린다:
 * - 다른 선택지에만 있는 힌트가 오름 → 다른 선택지를 골랐다(확실)
 * - 그 선택지가 연속 이벤트를 끊음 → 뒤 단계의 스킬도 못 얻는다(확실)
 * - 이벤트가 지나갔는데 힌트를 못 읽음 → 놓쳤거나 못 읽은 것(확실하지 않음)
 */
import {
  eventHints,
  matchEventTitle,
  summarizeChoice,
  type EventIndex,
  type IndexedEvent,
} from './catalog.ts';
import type { PlannedChoice, TrainingState } from './session.ts';

/** 강조할 만큼 확실한 제목 대조 점수. 같은 점수대 후보가 둘 이상이면 강조하지 않는다 */
export const PLANNED_MATCH_MIN = 0.85;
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

export type MissedReason = 'other-choice' | 'chain-broken' | 'not-read';

export interface MissedSkill {
  skillId: string;
  name: string;
  reason: MissedReason;
  /** 못 읽었을 뿐일 수 있으면 false(확인 필요) */
  sure: boolean;
  /** 아직 남은 이벤트 가운데 이 스킬을 주는 것 */
  left: { eventId: string; nameKo: string }[];
}

/** 정한 것이 지금 데이터와 맞을 때만 풀어낸다(카드·선택지·스킬이 다르면 null) */
function resolve(p: PlannedChoice, index: EventIndex): (PlannedNow & { ev: IndexedEvent }) | null {
  const ev = index.byId(p.eventId);
  if (!ev || ev.owner.kind !== 'support' || ev.owner.id !== p.cardId) return null;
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
  const cur = state.current;
  const p = cur?.eventId ? state.planned.find((x) => x.eventId === cur.eventId) : undefined;
  if (!cur || !p) return null;
  if (!cur.assigned) {
    const found = matchEventTitle(index, cur.title);
    if (found.length !== 1 || found[0]!.score < PLANNED_MATCH_MIN) return null;
  }
  const r = resolve(p, index);
  return r && { choiceIndex: r.choiceIndex, skills: r.skills, branched: r.branched };
}

const has = (state: TrainingState, skillId: string) =>
  (state.hints[skillId]?.hintLv ?? 0) > 0 || !!state.acquired[skillId]?.acquired;

/** 그 이벤트에서 읽은 힌트가 모두 들어 있는 선택지(힌트를 못 읽었으면 null = 모름) */
function choicesByHints(state: TrainingState, ev: IndexedEvent) {
  const got = Object.values(state.hints)
    .filter((h) => h.sources.includes(ev.event.id))
    .map((h) => h.skillId);
  if (!got.length) return null;
  return ev.event.choices
    .map(summarizeChoice)
    .filter((c) => got.every((id) => c.hints.some((h) => h.skillId === id)));
}

/** 이벤트가 지나갔는지: 다른 이벤트로 넘어갔거나, 시간이 지나 HUD가 다시 보임 */
function isOver(state: TrainingState, eventId: string): boolean {
  const seen = state.seen[eventId];
  if (!seen) return false;
  if (state.current?.eventId !== eventId) return true;
  return Math.max(...state.turns.map((t) => t.at), 0) >= state.current.at + EVENT_OVER_MS;
}

/** 정한 선택지로 챙기려던 스킬 가운데 놓친 것(이미 힌트를 얻었거나 배운 스킬은 뺀다) */
export function missedSkills(state: TrainingState, index: EventIndex): MissedSkill[] {
  const plans = state.planned.flatMap((p) => resolve(p, index) ?? []);
  // 연속 이벤트를 끊는 선택지를 고른 단계: 카드 → 가장 이른 단계
  const brokenAt = new Map<string, number>();
  const other = new Set<string>();
  for (const { ev, choiceIndex } of plans) {
    const picked = choicesByHints(state, ev);
    if (!picked?.length || picked.some((c) => c.index === choiceIndex)) continue;
    other.add(ev.event.id);
    const { step } = ev.event;
    if (step == null || !picked.every((c) => c.chainEnd)) continue;
    const card = cardOf(ev);
    brokenAt.set(card, Math.min(step, brokenAt.get(card) ?? Infinity));
  }
  const unreachable = (ev: IndexedEvent) =>
    ev.event.step != null && ev.event.step > (brokenAt.get(cardOf(ev)) ?? Infinity);

  const out = new Map<string, MissedSkill>();
  const rank: MissedReason[] = ['other-choice', 'chain-broken', 'not-read'];
  for (const { ev, skills } of plans) {
    const id = ev.event.id;
    const reason: MissedReason | null = other.has(id)
      ? 'other-choice'
      : !state.seen[id] && unreachable(ev)
        ? 'chain-broken'
        : isOver(state, id)
          ? 'not-read'
          : null;
    if (!reason) continue;
    for (const s of skills) {
      if (has(state, s.skillId)) continue;
      const before = out.get(s.skillId);
      if (before && rank.indexOf(before.reason) <= rank.indexOf(reason)) continue;
      const left = index.all
        .filter(
          (e) =>
            !state.seen[e.event.id] &&
            !unreachable(e) &&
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

const cardOf = (ev: IndexedEvent) => (ev.owner.kind === 'support' ? ev.owner.id : ev.owner.kind);
