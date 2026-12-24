/** 육성 세션의 기록(entry)과 상태 타입. 규칙은 `replay.ts` 맨 위 */
import type { TrainingScenario } from '@uma/schema/data';
import type { BudgetSkills } from '../budget/index.ts';
import type { HudAgree } from '@uma/schema/capture';
import type { EventIndex, SkillDictionary } from './catalog.ts';
import type { MyEventIndex } from './my-events.ts';
import type { Mood, StatName, StatValues } from './text.ts';

/** 덱(TRN-01). id는 카탈로그 id(카드·서포트), 모르면 null */
export interface TrainingDeck {
  scenario: string | null;
  trainee: string | null;
  /** 서포트 6칸 */
  supports: (string | null)[];
  /** 부모 2칸(카드 id) */
  parents: (string | null)[];
}

export const EMPTY_DECK: TrainingDeck = {
  scenario: null,
  trainee: null,
  supports: [null, null, null, null, null, null],
  parents: [null, null],
};

export interface FactorRead {
  name: string | null;
  stars: 1 | 2 | 3 | null;
  color: 'blue' | 'red' | 'green' | 'white' | null;
  conflict: boolean;
}

/** 덱에서 정한 이벤트 선택지 하나(TRN-11). 덱 기능의 `deckSelection.eventChoices`와 같은 모양 */
export interface PlannedChoice {
  /** 서포트 카드 id */
  cardId: string;
  /** TrainingEvent.id */
  eventId: string;
  /** EventChoice.index(0부터) */
  choiceIndex: number;
  /** 이 선택지로 챙기는 스킬. 빈 목록이면 연속 이벤트를 잇기만 한다 */
  skillIds: readonly string[];
  /** 고르지 않아도 나오는 자동·조건 단계(D66). 강조하지 않고 놓친 스킬에서만 셈한다. 없으면 사용자가 고르는 선택지 */
  auto?: boolean;
}

/** 훈련 메뉴에서 눌러 본 훈련 하나의 상승량. 표시가 없으면 0, 못 읽었으면 null */
export interface MenuGains {
  selected: StatName;
  gains: StatValues;
  skillPt: number | null;
}

/** Pt를 쓴 스킬 화면에서 읽은 줄(D188) */
export interface SpentRow {
  name: string;
  /** 화면에 보인 비용(할인이 들어 있다). '획득 완료'로 바뀌었으면 그 전에 읽은 값 */
  cost: number | null;
  hintLv: number | null;
  /** 마지막에 '획득 완료'였는지 */
  acquired: boolean;
  /** 이번에 배운 것이 아니라 전부터 배운 것이 분명함 */
  old: boolean;
}

/** 쓴 Pt에 맞는 스킬이 여럿이라 사용자가 골라야 하는 것 */
export interface SpentAsk {
  /** `spent` 기록의 key(무시할 때 쓴다) */
  key: string;
  points: number;
  /** 후보마다 스킬 id(함께 배운 조합이면 둘) */
  options: string[][];
}

/** 기록 하나. auto = 화면 인식, 나머지는 사용자 */
export type TrainingEntryBody =
  // ── 자동(화면 인식) ──
  | {
      kind: 'hud';
      dateText: string | null;
      turnsLeft: number | null;
      stats: StatValues;
      skillPt: number | null;
      moodText: string | null;
      energy: number | null;
      /** 칸별로 새로 읽어 같게 나온 횟수(인식 사건 그대로). 옛 기록에는 없다 */
      agree?: HudAgree;
    }
  | { kind: 'event'; title: string | null; choices: readonly string[] }
  | { kind: 'hint'; text: string | null }
  | {
      kind: 'skill-seen';
      name: string | null;
      hintLv: number | null;
      cost: number | null;
      /** 습득 화면에서 '획득'으로 보였는지(모르면 생략) */
      acquired?: boolean | null;
    }
  | { kind: 'deck-seen'; deck: Partial<TrainingDeck> }
  | ({ kind: 'factor' } & FactorRead)
  /** 그 턴에 눌러 본 훈련 모두(추정 행동에 쓴다, D169). 턴마다 하나: key `menu:<턴>` */
  | { kind: 'menu'; turn: number; reads: readonly MenuGains[] }
  /** 스킬 화면에 다녀와 Pt가 줄었음(D188). HUD 기록은 턴마다 하나라 앞의 Pt가 덮이므로 따로 남긴다 */
  | {
      kind: 'spent';
      turn: number;
      points: number;
      rows: readonly SpentRow[];
      /** 스킬 화면에 들어갈 때의 마지막 기록 순번 */
      from: number;
      /** 보였는데 이름을 끝내 읽지 못한 줄이 있음(패널에 가려짐 등) */
      unread: boolean;
    }
  // ── 사용자 ──
  | { kind: 'deck'; deck: Partial<TrainingDeck> }
  | { kind: 'reject'; target: string }
  | { kind: 'restore'; target: string }
  /** 힌트 Lv 지정(0 = 표에서 뺌) */
  | { kind: 'set-hint'; skillId: string; hintLv: number }
  /** 이벤트 발생 표시 켜기·끄기 */
  | { kind: 'mark-event'; eventId: string; seen: boolean }
  /** 자동 이벤트 기록의 대조 결과를 고침(null = 대조 안 함) */
  | { kind: 'assign-event'; target: string; eventId: string | null }
  /** 힌트 기록의 스킬을 고침 */
  | { kind: 'assign-hint'; target: string; skillId: string | null }
  /** 스킬 획득 직접 체크·해제(null = 직접 값을 지우고 인식 값으로) */
  | { kind: 'set-acquired'; skillId: string; acquired: boolean | null }
  /** 부모 칸(0·1)에 인자 평가 개체를 연결(null = 연결 끊기). 연결이 있을 때만 흰 인자를 보인다 */
  | { kind: 'link-parent'; slot: 0 | 1; individualId: string | null }
  /** 덱에서 불러온 이벤트 선택지(불러온 시점의 값, 다시 불러오면 통째로 바뀐다, TRN-11) */
  | { kind: 'plan-choices'; choices: readonly PlannedChoice[] }
  /** 그 턴의 값 고치기(빈 칸은 그대로) */
  | {
      kind: 'set-turn';
      turn: number;
      stats?: StatValues;
      skillPt?: number | null;
      mood?: Mood | null;
    }
  | { kind: 'end' };

export type TrainingEntry = TrainingEntryBody & {
  /** 기록 순번(세션 안에서 증가) */
  seq: number;
  /** 같은 key의 자동 기록은 갱신 */
  key: string;
  /** 시각(ms) */
  at: number;
};

export interface TurnSnapshot {
  turn: number;
  /** 시기 원문 */
  dateText: string | null;
  turnsLeft: number | null;
  stats: (number | null)[];
  skillPt: number | null;
  mood: Mood | null;
  energy: number | null;
  at: number;
  /** 사용자가 고친 칸이 있으면 true */
  edited: boolean;
  /**
   * 고친 칸(칸별): 고친 칸만 이후 HUD를 받지 않는다(리뷰 I2: 턴 단위면 한 칸만 고쳐도 나머지가 굳었다).
   * stats[i]·skillPt·mood
   */
  editedFields?: { stats: boolean[]; skillPt: boolean; mood: boolean };
}

export interface HintState {
  skillId: string;
  hintLv: number;
  /** 힌트를 준 이벤트 id(아는 것만) */
  sources: string[];
  /** 애매한 대조(사용자 확인 필요) */
  uncertain: boolean;
  /** 사용자가 Lv를 지정했으면 true */
  manual: boolean;
}

/** 대조하지 못한 인식 기록(확인 필요) */
export interface Unresolved {
  key: string;
  kind: 'event' | 'hint' | 'skill-seen';
  text: string;
  at: number;
  /** 이벤트만: 같은 이벤트를 거듭 읽은 묶음(처음 기록의 key, D180) */
  group?: string;
}

export interface SeenEvent {
  eventId: string;
  at: number;
  /** 자동 기록 key(사용자 표시면 null) */
  key: string | null;
}

/** 이벤트 하나를 얼마나 확실히 읽었는지(TRN-11) */
export interface EventRead {
  /** 다른 이벤트일 여지가 없음: 제목이 뚜렷이 맞은 후보가 하나뿐이거나 사용자가 직접 고름 */
  sure: boolean;
  /** 이 이벤트의 결과 창에서 확실히 읽은 힌트 스킬(훈련 중에 오른 힌트는 넣지 않는다) */
  got: string[];
}

export interface CurrentEvent {
  key: string;
  eventId: string | null;
  title: string | null;
  choices: readonly string[];
  at: number;
  /** 어느 이벤트인지 확실함(EventRead.sure와 같은 기준) */
  sure?: boolean;
  /** 데이터에서 못 찾고 내 이벤트 기록(TRN-10)으로 맞춘 기록 id */
  myEventId?: string | null;
  /** 이 이벤트가 떠 있는 동안 읽은 결과 문구("…의 힌트 Lv이 N 올랐다" 등). 저장 초안에 쓴다 */
  results?: string[];
}

export interface TrainingState {
  deck: TrainingDeck;
  /** 턴 순 */
  turns: TurnSnapshot[];
  /** 턴 → 그 턴에 눌러 본 훈련 */
  menus: Record<number, readonly MenuGains[]>;
  /** 스킬 id → 힌트 */
  hints: Record<string, HintState>;
  /** 이벤트 id → 발생 */
  seen: Record<string, SeenEvent>;
  current: CurrentEvent | null;
  factors: (FactorRead & { key: string })[];
  unresolved: Unresolved[];
  /** 무시한(거절한) 자동 기록 key */
  rejected: string[];
  ended: boolean;
  /** 스킬 id → 획득(직접 체크가 인식보다 우선) */
  acquired: Record<string, AcquiredState>;
  /** 쓴 Pt로 배운 스킬을 가리지 못해 골라야 하는 것(D188) */
  spentAsks: SpentAsk[];
  /** 부모 칸 → 연결한 인자 평가 개체 id(사용자가 직접 연결했을 때만) */
  parentLinks: [string | null, string | null];
  /** 이벤트 id → 읽은 정도(화면에서 읽은 이벤트만) */
  reads: Record<string, EventRead>;
  /** 덱에서 정해 불러온 이벤트 선택지(TRN-11). 없으면 빈 목록 */
  planned: readonly PlannedChoice[];
}

export interface AcquiredState {
  acquired: boolean;
  /** 사용자가 직접 체크·해제함 */
  manual: boolean;
  /** 화면에서 읽은 것이 아니라 쓴 Pt로 알아냈으면 그 `spent` 기록의 key(D188) */
  inferred?: string;
}

export interface TrainingContext {
  events?: EventIndex | null;
  skills?: SkillDictionary | null;
  /** 내 이벤트 기록(TRN-10): 데이터에서 못 찾은 제목을 다음으로 대조한다 */
  myEvents?: MyEventIndex | null;
  /** 스킬 계열과 비용: 쓴 Pt로 배운 스킬을 가릴 때 읽은 비용이 맞는지 본다(D188) */
  tiers?: BudgetSkills | null;
  /** 시작 화면에서 읽은 시나리오 이름을 맞출 목록. 없으면 읽은 이름은 쓰지 않는다 */
  scenarios?: readonly TrainingScenario[];
}
