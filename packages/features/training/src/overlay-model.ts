/**
 * 오버레이에 보내는 내용(직렬화 가능한 값). 순수 계산.
 * 데스크톱 오버레이 창과 안드로이드 버블(T19)이 같은 OverlaySnapshot을 그린다
 */
import {
  choiceLabels,
  hasChoices,
  hintRows,
  latestTurn,
  missedSkills,
  plannedNow,
  remainingEvents,
  choiceHints,
  summarizeChoice,
  variesByCard,
  type CarriedCells,
  type EventIndex,
  type IndexedEvent,
  type MyEventIndex,
  type PlannedNow,
  type SkillDictionary,
  type TrainingState,
} from '@uma/domain/training';
import type { BudgetSkills } from '@uma/domain/budget';
import type { TrainingCover } from '@uma/capture';
import type { GoalProfile } from '@uma/schema/goal';
import type { ScenarioPlan, TrainingComparison } from '@uma/domain/training-advice';
import type { AdviceView, AdviceWait } from './advice/view.ts';
import type { AskView } from './ask/view.ts';
import type { InheritView } from './inherit/view.ts';
import type { ChoiceAdviceView } from './choice-advice-view.ts';
import type { DeckSlotView } from './deck-view.ts';
import { m } from './messages.ts';
import type { MissingHintView } from './missing-view.ts';
import {
  describeChoice,
  gradeOf,
  importantLeft,
  isImportant,
  ownerLabel,
  slotLabel,
  snapshotLabel,
  type GimmickCard,
  type OwnerLabelSource,
} from './model.ts';
import {
  missedView,
  plannedFirst,
  plannedView,
  type MissedView,
  type PlannedView,
} from './planned-view.ts';

/** 오버레이에 보내는 값(직렬화 가능). 버전이 바뀌면 v를 올린다 */
export interface OverlaySnapshot {
  v: 1;
  live: 'off' | 'on' | 'paused';
  /** 읽지 않는 것이 맞는 때(육성은 읽지 않고 가져오기만 읽는 중, 끝난 육성): 연결하라고 하지 않는다 */
  idle?: true;
  turn: {
    label: string | null;
    stats: (number | null)[];
    skillPt: number | null;
    mood: string | null;
    energy: number | null;
    turnsLeft: number | null;
    /** 패널이 가려 앞 턴의 값을 보이는 칸(D350). 없으면 생략 */
    carried?: CarriedCells;
    /** 스킬을 배운 뒤 스킬 Pt를 다시 읽지 못함(D483) */
    ptSpent?: true;
    /** 턴을 읽지 못해 짐작했다(D373). label에 괄호가 있다 */
    guessed?: true;
  } | null;
  /** 지금 이벤트 화면이 떠 있으면 선택지 결과 */
  event: {
    title: string;
    /** 내 이벤트 기록(TRN-10)으로 맞춘 이벤트 */
    mine?: boolean;
    /** 이번에 떴을 때 저장을 마친 기록이다: 버블이 '!'를 지운다 */
    saved?: boolean;
    /** 어느 카드의 이벤트인지 모르고, 카드마다 결과가 다르다(D127) */
    varies?: boolean;
    /** 견줬지만 추천이 없는 까닭(TRN-15). 추천이 있거나 견줄 일이 아니면 생략 */
    noAdvice?: string;
    choices: {
      label: string;
      effects: string[];
      important: boolean;
      /** 덱에서 정한 선택지(TRN-11). 있으면 맨 앞에 온다 */
      planned?: PlannedView;
      /** 추천 선택지(TRN-15)의 이유. 추천이 아니면 생략. 정한 선택지가 없으면 맨 앞에 온다 */
      advice?: string;
    }[];
  } | null;
  /** 아직 배우지 않은 힌트. 중요한 것부터 */
  hints: { name: string; lv: number; important: boolean; uncertain: boolean }[];
  /** 못 받은 힌트(TRN-14). 없거나 덱을 모르거나 끝난 육성이면 생략 */
  missing?: MissingHintView[];
  /** 서포트 카드별 남은 이벤트 */
  remaining: {
    label: string;
    remaining: number;
    total: number;
    important: number;
    /** 이어받기 전에 지나갔는지 모르는 수(TRN-18) */
    unknown?: number;
  }[];
  attribution: string | null;
  /** 개발용 진단 한 줄(설정 '인식 진단'일 때만, 숫자·이름만). 없으면 생략 */
  diag?: string | null;
  /** 덱 칸(TRN-09): 육성마·서포트·부모. 누르면 그 칸의 스킬(보기만, 체크는 앱 창에서). 빈 칸은 뺀다 */
  deck?: OverlayDeckSlot[];
  /** 지금 기믹 시점인 공략 카드(TRN-08). 시점이 아니면 생략 */
  gimmicks?: GimmickCard[];
  /** 이벤트 화면인데 데이터·내 기록 어디에도 없는 이벤트(TRN-10 [이 이벤트 저장] 대상). 없으면 생략 */
  unknownEvent?: { title: string };
  /** 덱에서 챙기려 했지만 놓친 스킬(TRN-11). 없으면 생략 */
  missed?: MissedView[];
  /** 지금 할 만한 일(TRN-13, 최대 2). 없으면 생략 */
  advice?: AdviceView[];
  /** 추천한 훈련이나 섬 특훈으로 오르는 양(`STAT_KEYS` 순, 못 읽은 칸은 null). 없으면 생략 */
  gains?: (number | null)[];
  /** 아직 추천이 없는 까닭: 훈련을 눌러 봐야 함, 더 눌러 봐야 함, 다 눌렀지만 없음, 목표 레이스의 날. 없으면 생략 */
  wait?: AdviceWait;
  /** 이번 턴에 눌러 본 훈련 비교(TRN-13 2단계). 두 개 이상 눌러 보기 전에는 생략 */
  compare?: TrainingComparison;
  /** 시나리오의 값(TRN-13 3단계). 읽지 않았으면 생략 */
  scenario?: ScenarioPlan;
  /** AI에게 물어보기의 단추와 답(TRN-17). 키를 넣지 않았거나 물을 수 없는 때면 생략 */
  ask?: AskView;
  /** 계승 인자 선택의 추천(TRN-16). 그 화면이 아니면 생략 */
  inherit?: InheritView;
  /** 이 패널이 게임의 읽을 자리를 덮음(전체 화면 공유, D85). 없으면 생략 */
  cover?: NonNullable<TrainingCover>;
  /** 화면을 읽지 못하는 까닭(T19b). 읽는 중이면 생략 */
  trouble?: OverlayTrouble;
  /** 저장한 덱과 잇기(TRN-11). 없으면 생략 */
  deckOffer?: DeckOffer;
  /** 진행 중인 육성을 이어받을 때의 덱(TRN-18). 없으면 생략 */
  joinOffer?: JoinOffer;
  /** 못 받은 힌트에 이미 받은 것이 섞여 있을 수 있음(TRN-18) */
  unchecked?: true;
  /** 같은 육성마의 지난 출주표와 목적(T25). 없으면 생략 */
  pastOffer?: PastOffer;
  /** 끝난 육성의 인자 등록. 없으면 생략 */
  result?: ResultOffer;
}

/** other: 다른 우마무스메의 스킬 화면이라 적지 않음(D375), away: 연결했지만 육성 화면을 아직 못 봄, stalled: 화면이 오지 않음, ended: 공유가 끝남 */
export type OverlayTrouble = 'away' | 'stalled' | 'ended' | 'other';

export type DeckOffer =
  { kind: 'linked'; deck: 'main' | 'factor' } | { kind: 'near'; changed: number; unread: number };

/** linked = 이 덱을 넣었음, ask = 그럴듯한 것부터의 후보(없으면 빈 목록) */
export type JoinOffer = { kind: 'linked'; name: string } | { kind: 'ask'; decks: JoinDeckView[] };
export interface JoinDeckView {
  id: string;
  name: string;
  /** 서포트 6칸. 모르는 칸은 null */
  cards: ({ id: string; name: string } | null)[];
}
/** 이 후보를 넣는 동작 이름의 앞부분 */
export const JOIN_USE = 'join-use:';

/** ask = 넣을지 물음, used = 넣었고 되돌릴 수 있음. purpose가 null이면 목적은 바꾸지 않는다 */
export interface PastOffer {
  kind: 'ask' | 'used';
  entries: number;
  purpose: 'main' | 'factor' | null;
}

export interface ResultOffer {
  /** 육성마 이름(모르면 null) */
  trainee: string | null;
  /** 화면에서 본 사람마다. id는 `RESULT_SEND` 뒤에 붙여 보낸다 */
  people: {
    id: string;
    heads: { name: string; stars: number | null; color: 'blue' | 'red' | 'green' }[];
    whites: number;
  }[];
  /** 누구의 것인지 몰라 뺀 줄 수 */
  dropped: number;
  state?: 'sending' | 'sent' | 'unlinked' | 'failed';
}

/** 이 사람의 인자를 등록하는 동작 이름의 앞부분 */
export const RESULT_SEND = 'result-send:';

export interface OverlayDeckSlot {
  kind: 'trainee' | 'support' | 'parent';
  label: string;
  /** null = 부모 인자 정보 없음(연결 안 함) */
  skills: { name: string; lv: number; acquired: boolean; important: boolean }[] | null;
}

interface SnapshotInput {
  state: TrainingState | null;
  live: OverlaySnapshot['live'];
  idle?: boolean;
  eventOnScreen: boolean;
  events: EventIndex | null;
  skills: SkillDictionary | null;
  /** 스킬 단계(◎를 배웠으면 ○의 힌트도 뺀다) */
  tiers?: BudgetSkills | null;
  profile: GoalProfile | null;
  names: OwnerLabelSource | null;
  attribution: string | null;
  diag?: string | null;
  deck?: readonly DeckSlotView[] | null;
  gimmicks?: readonly GimmickCard[] | null;
  myEvents?: MyEventIndex | null;
  /** 지금 이벤트를 방금 내 기록으로 저장했는지 */
  eventSaved?: boolean;
  cover?: TrainingCover;
  carried?: CarriedCells | null;
  ptSpent?: boolean;
  advice?: readonly AdviceView[];
  gains?: readonly (number | null)[] | null;
  wait?: AdviceWait | null;
  compare?: TrainingComparison | null;
  scenario?: ScenarioPlan | null;
  missing?: readonly MissingHintView[];
  choice?: ChoiceAdviceView | null;
  noChoice?: string | null;
  inherit?: InheritView | null;
  ask?: AskView | null;
  trouble?: OverlayTrouble | null;
  deckOffer?: DeckOffer | null;
  joinOffer?: JoinOffer | null;
  unchecked?: boolean;
  pastOffer?: PastOffer | null;
  result?: ResultOffer | null;
}

export function overlaySnapshot(i: SnapshotInput): OverlaySnapshot {
  const s = i.state;
  const shown = s && i.eventOnScreen ? shownEvent(s, i) : { event: null };
  const missed = s && i.events ? missedSkills(s, i.events) : [];
  return {
    v: 1,
    live: i.live,
    ...(i.idle ? { idle: true as const } : {}),
    turn: s ? overlayTurn(s, i) : null,
    event: shown.event,
    hints: s ? overlayHints(s, i) : [],
    ...(i.missing?.length ? { missing: [...i.missing] } : {}),
    remaining: s && i.events ? overlayRemaining(s, i.events, i) : [],
    attribution: i.attribution,
    ...(i.diag ? { diag: i.diag } : {}),
    ...(i.deck ? { deck: overlayDeck(i.deck, i.names) } : {}),
    ...(i.gimmicks?.length ? { gimmicks: [...i.gimmicks] } : {}),
    ...(shown.unknownEvent ? { unknownEvent: shown.unknownEvent } : {}),
    ...(i.cover ? { cover: i.cover } : {}),
    ...(i.trouble ? { trouble: i.trouble } : {}),
    ...(i.deckOffer ? { deckOffer: i.deckOffer } : {}),
    ...(i.joinOffer ? { joinOffer: i.joinOffer } : {}),
    ...(i.unchecked ? { unchecked: true as const } : {}),
    ...(i.pastOffer ? { pastOffer: i.pastOffer } : {}),
    ...(i.result ? { result: i.result } : {}),
    ...(i.inherit ? { inherit: i.inherit } : {}),
    ...(i.gains ? { gains: [...i.gains] } : {}),
    ...(i.wait ? { wait: i.wait } : {}),
    ...(i.compare ? { compare: i.compare } : {}),
    ...(i.scenario ? { scenario: i.scenario } : {}),
    ...(i.advice?.length ? { advice: [...i.advice] } : {}),
    ...(i.ask ? { ask: i.ask } : {}),
    ...(missed.length ? { missed: missedView(missed) } : {}),
  };
}

function overlayTurn(
  s: TrainingState,
  { carried, ptSpent }: Pick<SnapshotInput, 'carried' | 'ptSpent'>,
): OverlaySnapshot['turn'] {
  const t = latestTurn(s);
  if (!t) return null;
  return {
    label: snapshotLabel(t),
    stats: t.stats,
    skillPt: t.skillPt,
    mood: t.mood ? (m.mood[t.mood] ?? null) : null,
    energy: t.energy,
    turnsLeft: t.turnsLeft,
    ...(carried ? { carried } : {}),
    ...(ptSpent ? { ptSpent } : {}),
    ...(t.guessed ? { guessed: true } : {}),
  };
}

/** 지금 이벤트에서 맨 앞에 보일 선택지: 덱에서 정한 것(TRN-11), 없으면 추천(TRN-15). at = 자료의 선택지 순서 */
export function frontChoice(
  s: TrainingState,
  events: EventIndex | null,
  choice: ChoiceAdviceView | null | undefined,
): { event: IndexedEvent; at: number; planned: PlannedNow | null } | null {
  const event = s.current?.eventId ? events?.byId(s.current.eventId) : undefined;
  // 고를 것이 없으면 버블도 이벤트를 보이지 않는다
  if (!events || !event?.event.choices.some((c) => c.kind === 'choice')) return null;
  const planned = plannedNow(s, events);
  const index = planned?.choiceIndex ?? choice?.choiceIndex;
  const at = event.event.choices.findIndex((c) => c.index === index);
  return at < 0 ? null : { event, at, planned };
}

/** 이벤트 화면의 지금 이벤트: 공개 데이터 → 내 기록(TRN-10) → 어디에도 없으면 제목만(unknownEvent) */
function shownEvent(
  s: TrainingState,
  i: SnapshotInput,
): Pick<OverlaySnapshot, 'event' | 'unknownEvent'> {
  const cur = s.current;
  if (!cur) return { event: null };
  const known = cur.eventId ? i.events?.byId(cur.eventId) : undefined;
  // 고를 것이 없으면(결과가 정해진 이벤트) 알리지 않는다: 버블의 '!'는 이 값으로 뜬다(D114)
  if (known && !known.event.choices.some((c) => c.kind === 'choice')) return { event: null };
  if (known) {
    const front = frontChoice(s, i.events, i.choice);
    const planned = front?.planned;
    const labels = choiceLabels(known, cur);
    // 낮은 패널에서 스크롤 없이 보이게, 정한 것이 없으면 추천을 맨 앞에 둔다(T24)
    const first = front && known.event.choices[front.at];
    const list = plannedFirst(known.event.choices, (c) => c === first);
    return {
      event: {
        title: known.event.nameKo,
        ...(i.events && variesByCard(i.events, known) ? { varies: true } : {}),
        ...(i.noChoice && !planned ? { noAdvice: i.noChoice } : {}),
        choices: list.map((c) => {
          const sum = summarizeChoice(c);
          return {
            label: labels[known.event.choices.indexOf(c)] ?? m.helper.choice(c.index),
            effects: describeChoice(sum),
            important: choiceHints(sum).some((h) => isImportant(gradeOf(i.profile, h.skillId))),
            ...(planned?.choiceIndex === c.index ? { planned: plannedView(planned) } : {}),
            ...(i.choice?.choiceIndex === c.index ? { advice: i.choice.reason } : {}),
          };
        }),
      },
    };
  }
  // 내 기록으로 맞춘 이벤트: 저장한 선택지와 결과 문구
  const my = cur.myEventId ? i.myEvents?.byId(cur.myEventId) : undefined;
  if (my && !my.choices.length) return { event: null };
  if (my)
    return {
      event: {
        title: my.title,
        mine: true,
        ...(i.eventSaved ? { saved: true } : {}),
        choices: my.choices.map((c, k) => ({
          label: c.label || m.helper.choice(k),
          effects: c.result ? [c.result] : [],
          important: false,
        })),
      },
    };
  // 데이터에도 내 기록에도 없는 이벤트: 제목만(저장은 앱 창에서, 버블은 단추를 연결한 뒤)
  return !cur.eventId && cur.title && hasChoices(cur.choices)
    ? { event: null, unknownEvent: { title: cur.title } }
    : { event: null };
}

/** 아직 배우지 않은 힌트. 목표 스킬 먼저, Lv 높은 순 */
function overlayHints(s: TrainingState, i: SnapshotInput): OverlaySnapshot['hints'] {
  return hintRows(s, i.skills, { tiers: i.tiers ?? null })
    .filter((h) => !h.acquired)
    .map((h) => ({
      name: h.name,
      lv: h.hintLv,
      important: isImportant(gradeOf(i.profile, h.skillId)),
      uncertain: h.uncertain,
    }))
    .sort((a, b) => Number(b.important) - Number(a.important) || b.lv - a.lv);
}

function overlayRemaining(
  s: TrainingState,
  events: EventIndex,
  i: Pick<SnapshotInput, 'names' | 'profile'>,
): OverlaySnapshot['remaining'] {
  return remainingEvents(s, events)
    .filter((o) => o.owner.kind === 'support')
    .map((o) => ({
      label: ownerLabel(o.owner, i.names),
      remaining: o.remaining,
      total: o.total,
      important: importantLeft(i.profile, o),
      ...(o.unknown ? { unknown: o.unknown } : {}),
    }));
}

/** 덱 칸 → 오버레이 값(빈 칸 제외, 이름은 짧은 이름). 카드를 모르는 부모 칸은 연결한 개체의 이름으로 보인다(D412) */
export function overlayDeck(
  slots: readonly DeckSlotView[],
  names: OwnerLabelSource | null,
): OverlayDeckSlot[] {
  return slots
    .filter((x) => x.id || x.linked)
    .map((x) => ({
      kind: x.ref.kind,
      label: x.id
        ? ((x.ref.kind === 'support' ? names?.support(x.id) : names?.card(x.id)) ?? m.unknownCard)
        : x.linkedName || slotLabel(x.ref),
      skills:
        x.rows?.map((r) => ({
          name: r.name,
          lv: r.hintLv,
          acquired: r.acquired,
          important: r.important,
        })) ?? null,
    }));
}

/** 오버레이가 받은 값 검사(다른 버전·깨진 값은 버린다) */
export function isOverlaySnapshot(v: unknown): v is OverlaySnapshot {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<OverlaySnapshot>;
  return (
    o.v === 1 && Array.isArray(o.hints) && Array.isArray(o.remaining) && typeof o.live === 'string'
  );
}
