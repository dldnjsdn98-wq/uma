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
import {
  choiceHints,
  eventHints,
  summarizeChoice,
  type EventIndex,
  type IndexedEvent,
} from './catalog.ts';
import {
  cardOf,
  chainProgress,
  eventStatus,
  inDeck,
  isOver,
  outcomesByHints,
} from './event-progress.ts';
import { joinedAt } from './joined.ts';
import type { PlannedChoice, TrainingState } from './session.ts';

export interface PlannedSkill {
  skillId: string;
  name: string;
  hintLv: number | null;
}

export interface PlannedNow {
  choiceIndex: number;
  /** 이 선택지로 챙기는 스킬. 빈 목록이면 연속 이벤트를 잇는 선택지 */
  skills: PlannedSkill[];
  /** 결과가 갈려(성공 시, 조건 등) 이 스킬을 못 받을 수 있음 */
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
    const h = choiceHints(sum).find((x) => x.skillId === id);
    if (!h) return null;
    skills.push({ skillId: id, name: h.name, hintLv: h.hintLv });
  }
  // 조건이 맞아야 더해 받는 스킬도 못 받을 수 있다
  const branched =
    sum.branched || skills.some((s) => !sum.hints.some((h) => h.skillId === s.skillId));
  return { ev, choiceIndex: p.choiceIndex, skills, branched };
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

/** 정한 선택지로 챙기려던 스킬 가운데 놓친 것(이미 힌트를 얻었거나 배운 스킬은 뺀다) */
export function missedSkills(state: TrainingState, index: EventIndex): MissedSkill[] {
  const plans = state.planned.flatMap((p) => {
    const r = resolve(p, state, index);
    return r ? [{ ...r, auto: !!p.auto }] : [];
  });
  if (!plans.length) return [];
  const { passed, unreachable } = chainProgress(state, index);
  // 이어받은 육성에서는 확실히 남은 것만 남았다고 한다(T29)
  const status = joinedAt(state) == null ? null : eventStatus(state, index);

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
            (!status || status(e) === 'left') &&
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
