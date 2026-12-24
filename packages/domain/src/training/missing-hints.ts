/**
 * 못 받은 힌트(TRN-14): 지금 덱에서 얻을 수 있는데 힌트도 없고 배우지도 않은 스킬. 순수 계산.
 *
 * '지나감'은 확실할 때만 적는다: 그 스킬을 주는 이벤트가 덱 전체에서 모두 지나갔고 훈련 힌트로는 얻지 못한다.
 * 이벤트 자료를 못 읽었거나, 어느 이벤트가 주는지 모르거나, 본 이벤트가 그것인지 확실하지 않으면 길을 비워 둔다.
 */
import type { SkillGrade } from '@uma/schema/goal';
import { kinOf } from '../factors/index.ts';
import type { SkillIndex } from '../skills/index.ts';
import { eventHints, type EventIndex, type IndexedEvent } from './catalog.ts';
import { chainProgress, EVENT_OVER_MS, isOver } from './event-progress.ts';
import { missedSkills } from './planned-choices.ts';
import type { TrainingState } from './session.ts';
import { learnedSkills } from './views.ts';

/** 스킬을 주는 카드 */
export interface HintCard {
  kind: 'support' | 'trainee';
  id: string;
}

export interface MissingHint {
  skillId: string;
  /** 아직 줄 수 있는 카드(덱 칸 순, 육성마는 맨 뒤). 모두 지나갔으면 주던 카드 */
  cards: HintCard[];
  /** 훈련 힌트로 얻을 수 있음 */
  training: boolean;
  /** 이 스킬을 주는 이벤트가 남아 있음 */
  event: boolean;
  /** 이벤트로만 얻는데 모두 지나감 */
  gone: boolean;
  /** 덱에서 정한 선택지로 챙기는 스킬(TRN-11) */
  planned: boolean;
  grade: SkillGrade | null;
}

export interface MissingHintInput {
  state: TrainingState;
  /** 카드 자료. 모르는 카드는 undefined */
  support: (
    id: string,
  ) => { hintSkills: readonly string[]; eventSkills: readonly string[] } | undefined;
  card: (id: string) => { skills: { event: readonly string[] } } | undefined;
  /** 덱 이벤트 대조표. 못 불러왔으면 null */
  events: EventIndex | null;
  skills: SkillIndex;
  gradeOf: (skillId: string) => SkillGrade | null;
  /** 뺄 스킬(인자작 덱의 [빼기]). 같은 계열도 함께 뺀다 */
  excluded?: ReadonlySet<string>;
}

/** 칸 순서와 관계없이 같은 6장인지. 빈 칸이 있으면 같다고 하지 않는다 */
function sameSix(a: readonly (string | null)[], b: readonly (string | null)[]): boolean {
  const key = (xs: readonly (string | null)[]) =>
    xs.length === 6 && xs.every(Boolean) ? [...xs].sort().join('|') : null;
  return key(a) !== null && key(a) === key(b);
}

/**
 * 지금 육성의 덱이 인자작 덱인지. 기록에는 덱의 출처가 없으므로, 인자작 덱과 같은 6장이거나 덱에서 불러온 선택지의 카드가
 * 모두 지금 덱에 있을 때만 그렇다고 본다. 본육성 덱과 같으면 아니거나 알 수 없다(불러온 뒤 카드를 손으로 바꿔도 선택지는
 * 기록에 남는다)
 */
export function isFactorRun(
  state: Pick<TrainingState, 'deck' | 'planned'>,
  decks: { mainDeck: readonly (string | null)[]; factorDeck: readonly (string | null)[] } | null,
): boolean {
  const { supports } = state.deck;
  if (decks && sameSix(supports, decks.mainDeck)) return false;
  if (decks && sameSix(supports, decks.factorDeck)) return true;
  return state.planned.length > 0 && state.planned.every((p) => supports.includes(p.cardId));
}

type EventStatus = 'left' | 'gone' | 'unknown';

/** 이벤트마다 남았는지, 지나갔는지. 확실히 읽었거나 사용자가 체크한 것으로만 지나갔다고 한다 */
function eventStatus(state: TrainingState, index: EventIndex): (ev: IndexedEvent) => EventStatus {
  const sure = (id: string) => {
    const seen = state.seen[id];
    return !!seen && (seen.key === null || !!state.reads[id]?.sure);
  };
  const known = chainProgress(state, index, sure);
  const maybe = chainProgress(state, index);
  const lastHud = Math.max(...state.turns.map((t) => t.at), 0);
  const lastSeen = Math.max(...Object.values(state.seen).map((x) => x.at), 0);
  return (ev) => {
    const id = ev.event.id;
    const seen = state.seen[id];
    if (!seen) {
      if (known.passed(ev) || known.unreachable(ev)) return 'gone';
      return maybe.passed(ev) || maybe.unreachable(ev) ? 'unknown' : 'left';
    }
    if (!sure(id)) return 'unknown';
    if (seen.key === null) return 'gone';
    // 지금 이 이벤트가 떠 있으면 받을 수 있다. 다른 이벤트가 떠 있으면(무엇인지 몰라도) 그 사이에 지나간 근거를 본다
    if (state.current?.eventId === id) return isOver(state, id) ? 'gone' : 'left';
    const over = isOver(state, id) || lastSeen > seen.at || lastHud >= seen.at + EVENT_OVER_MS;
    return over ? 'gone' : 'left';
  };
}

/** 배운 스킬. 진화한 스킬을 배웠으면 진화 전 스킬과 그 아래 단계도 배운 것이다 */
function learnedWithBases(state: TrainingState, skills: SkillIndex): Set<string> {
  const acquired = { ...state.acquired };
  for (const [id, a] of Object.entries(state.acquired)) {
    const base = a.acquired ? skills.byId(id)?.evolvesFrom?.skillId : undefined;
    if (base) acquired[base] ??= { acquired: true, manual: false };
  }
  return learnedSkills({ acquired }, skills);
}

interface Source {
  card: HintCard;
  training: boolean;
  /** 이 카드에서 이 스킬을 주는 이벤트들 */
  events: EventStatus[];
}

/** 못 받은 힌트. 정한 선택지 → 필수·핵심 → 나머지 → 지나감, 같은 묶음 안에서는 덱 칸 순 */
export function missingHints(i: MissingHintInput): MissingHint[] {
  const { state, events, skills } = i;
  const { deck } = state;
  // 서포트를 모르면 덱을 모르는 것이다
  if (state.ended || !deck.supports.some(Boolean)) return [];

  const status = events ? eventStatus(state, events) : null;
  const sources = new Map<string, Source[]>();
  const add = (card: HintCard, training: readonly string[], listed: readonly string[]) => {
    /** 이 카드의 이벤트가 주는 스킬 → 이벤트 상태 */
    const given = new Map<string, EventStatus[]>();
    for (const ev of events?.all ?? []) {
      const { owner } = ev;
      const mine =
        card.kind === 'support'
          ? owner.kind === 'support' && owner.id === card.id
          : owner.kind === 'chara' && owner.id === card.id;
      if (!mine) continue;
      for (const { skillId } of eventHints(ev.event))
        if (skillId) given.set(skillId, [...(given.get(skillId) ?? []), status!(ev)]);
    }
    for (const id of new Set([...training, ...listed, ...given.keys()])) {
      // 카드에는 있는데 어느 이벤트인지 모르면 '모름'
      const mine = given.get(id) ?? (listed.includes(id) ? ['unknown' as const] : []);
      const source = { card, training: training.includes(id), events: mine };
      sources.set(id, [...(sources.get(id) ?? []), source]);
    }
  };
  for (const id of new Set(deck.supports)) {
    const s = id ? i.support(id) : undefined;
    if (id && s) add({ kind: 'support', id }, s.hintSkills, s.eventSkills);
  }
  const trainee = deck.trainee ? i.card(deck.trainee) : undefined;
  if (deck.trainee && trainee) add({ kind: 'trainee', id: deck.trainee }, [], trainee.skills.event);

  const learned = learnedWithBases(state, skills);
  const got = (id: string) => learned.has(id) || (state.hints[id]?.hintLv ?? 0) > 0;
  const out = new Set([...(i.excluded ?? [])].flatMap((id) => kinOf(id, skills)));
  // 자기에게 불리한 스킬('코너 회복×' 등)은 받을 것이 아니다. 상대를 늦추는 스킬(debuff, '추입 주저' 등)은 남긴다
  const unwanted = (id: string) => {
    const s = skills.byId(id);
    return !s || s.harm === 'penalty' || s.name.endsWith('×');
  };
  const planned = new Set(
    // 자동·조건 단계는 사용자가 정한 것이 아니다(D66)
    state.planned
      .filter((p) => !p.auto && deck.supports.includes(p.cardId))
      .flatMap((p) => p.skillIds),
  );
  /** '놓친 스킬'에 이미 나온 것 */
  const missed = new Set(events ? missedSkills(state, events).map((x) => x.skillId) : []);
  /** 공통 이벤트 자료를 못 읽었으면 다른 데서 얻을 수 있는지 모른다 */
  const commonKnown = !!events?.owners.some((o) => o.owner.kind === 'common');
  /** 공통 이벤트로도 얻을 수 있으면 지나갔다고 하지 않는다 */
  const elsewhere = new Set(
    (events?.all ?? [])
      .filter((ev) => ev.owner.kind === 'common' && status!(ev) !== 'gone')
      .flatMap((ev) => eventHints(ev.event).map((h) => h.skillId)),
  );

  const rows: MissingHint[] = [];
  for (const [skillId, from] of sources) {
    if (got(skillId) || out.has(skillId) || unwanted(skillId)) continue;
    const open = from.filter((s) => s.training || s.events.some((e) => e !== 'gone'));
    const gone = !open.length && commonKnown && !elsewhere.has(skillId);
    if (gone && missed.has(skillId)) continue;
    rows.push({
      skillId,
      cards: (open.length ? open : from).map((s) => s.card),
      training: from.some((s) => s.training),
      event: from.some((s) => s.events.includes('left')),
      gone,
      planned: planned.has(skillId),
      grade: i.gradeOf(skillId),
    });
  }
  const rank = (r: MissingHint) =>
    r.gone ? 3 : r.planned ? 0 : r.grade === 'required' || r.grade === 'core' ? 1 : 2;
  return rows.sort((a, b) => rank(a) - rank(b));
}
