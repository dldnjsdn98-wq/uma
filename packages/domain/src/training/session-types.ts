/** 육성 세션의 기록(entry)과 상태 타입. 규칙은 `replay.ts` 맨 위 */
import type { AptitudeKey } from '../grades/index.ts';
import type { TrainingScenario } from '@uma/schema/data';
import type { BudgetSkills } from '../budget/index.ts';
import type { HudAgree, HudGoal, IslandMain, TrainingPartner } from '@uma/schema/capture';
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
  /** 본인의 것이 분명하다(육성 끝의 인자획득 화면, D504). 인자 상세에서 읽은 줄에는 없다 */
  own?: true;
  /** 읽은 칸의 높이(줄 간격 = 1). 같은 스크롤에서 읽은 칸끼리만 견줄 수 있다. 예전 기록에는 없다(D504) */
  line?: number;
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

/** 출주표 한 줄: 그 턴에 나갈 레이스. `raceId`는 `races.json`의 id */
export interface RaceEntry {
  turn: number;
  raceId: string;
}

/** 사용자가 고친 적성(1~8 = G~S) */
export type AptitudeEdits = Readonly<Partial<Record<AptitudeKey, number>>>;

/** 육성 목적: 본육성 / 인자작 */
export type TrainingPurpose = 'main' | 'factor';

/** 아키카와 이사장의 우정 게이지(B10a). 길이는 몇쯤 어긋날 수 있다. 못 읽은 칸은 null */
export type DirectorGauge = Pick<TrainingPartner, 'bond' | 'band'>;

/** 훈련 메뉴에서 눌러 본 훈련 하나의 상승량. 표시가 없으면 0, 못 읽었으면 null */
export interface MenuGains {
  selected: StatName;
  gains: StatValues;
  skillPt: number | null;
  /** 그때 본 훈련 단추 다섯의 무지개 테두리(우정 훈련). 모르는 단추는 null. 옛 기록에는 없다 */
  friendshipButtons?: readonly (boolean | null)[];
  /**
   * 그 턴에 눌러 본 훈련들에서 읽은 이사장의 게이지를 읽은 차례대로. 그 턴의 맨 뒤 훈련에 모은다(옛 기록은 이사장이 있던 훈련마다
   * 있다). 못 읽었거나 이사장을 알아보지 못했으면 없음(= 모름)
   */
  director?: readonly DirectorGauge[];
}

/** 기록 하나. auto = 화면 인식, 나머지는 사용자 */
export type TrainingEntryBody =
  // ── 자동(화면 인식) ──
  | {
      kind: 'hud';
      dateText: string | null;
      turnsLeft: number | null;
      /** 남은 턴 0이 '실전'을 읽은 것이다. 옛 기록의 0에는 없다: 숫자를 잘못 읽은 것일 수 있다(D332) */
      raceDay?: true;
      stats: StatValues;
      skillPt: number | null;
      /** 스킬 Pt만 스킬 화면에서 읽어 고친 것이다(스킬을 산 뒤 B13, 들어오기 전에 오름 D503) */
      learnedPt?: true;
      /** 스킬 Pt를 읽은 시각. 그 뒤로 가려져 앞의 값을 그대로 둔 때만 있다(없으면 기록의 시각) */
      ptAt?: number;
      /** 이 화면에서 읽은 스킬 Pt와 그 확인 수. 살 때마다 그 앞의 것을 남긴다: 데뷔 전의 턴은 오른 값으로 짐작한다 */
      unspent?: readonly { skillPt: number | null; agree?: number }[];
      moodText: string | null;
      energy: number | null;
      /** 목표 칸. 가려졌거나 못 읽었으면 없음 */
      goal?: HudGoal;
      /** 무인도의 건설 Pt(D385). 메인에서만 읽는다. 못 읽었으면 없음 */
      islandMain?: IslandMain;
      /** 스탯마다의 상한(T31). 못 읽은 칸은 null. 한 칸도 못 읽었거나 옛 기록이면 없음 */
      statCaps?: (number | null)[];
      /** [양호실]이 켜졌는지(T31). 메인에서만 읽는다. 모르면 없음 */
      infirmary?: boolean;
      /** 칸별로 새로 읽어 같게 나온 횟수(인식 사건 그대로). 옛 기록에는 없다 */
      agree?: HudAgree;
    }
  | {
      kind: 'event';
      title: string | null;
      choices: readonly string[];
      /** 같은 화면(key)에서 앞서 읽은 다른 제목(최근 것이 앞). 새 제목으로 못 찾을 때 쓴다(D210) */
      earlier?: readonly string[];
      /** 이벤트가 떴을 때의 체력(0~100)과 의욕 원문. 못 읽었으면 생략 */
      energy?: number;
      moodText?: string;
    }
  | { kind: 'hint'; text: string | null }
  | {
      kind: 'skill-seen';
      name: string | null;
      hintLv: number | null;
      cost: number | null;
      /** 습득 화면에서 '획득'으로 보였는지(모르면 생략) */
      acquired?: boolean | null;
    }
  /** fromEvent = 시작 화면이 아니라 이벤트의 주인으로 안 것(TRN-18) */
  | { kind: 'deck-seen'; deck: Partial<TrainingDeck>; fromEvent?: true }
  | ({ kind: 'factor' } & FactorRead)
  /** 그 턴에 눌러 본 훈련 모두(추정 행동에 쓴다, D169). 턴마다 하나: key `menu:<턴>` */
  | { kind: 'menu'; turn: number; reads: readonly MenuGains[] }
  // ── 사용자 ──
  | { kind: 'deck'; deck: Partial<TrainingDeck> }
  /** 지난 육성에서 미리 채운 시나리오. 정하지도 읽지도 않았을 때만 쓴다 */
  | { kind: 'scenario-guess'; scenario: string }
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
  /** 사용자가 정한 출주표(고칠 때마다 통째로 바뀐다) */
  | { kind: 'race-entries'; entries: readonly RaceEntry[] }
  /** 고친 적성을 통째로 바꾼다(빈 것 = 모두 되돌림). 다른 육성마로 바꾸면 쓰지 않는다 */
  | { kind: 'aptitudes'; trainee: string | null; aptitudes: AptitudeEdits }
  /** 육성 목적(null = 정하지 않음으로 되돌림). fromDeck = 덱을 불러오며 함께 정함: 다른 덱을 불러오면 바뀐다 */
  | { kind: 'set-purpose'; purpose: TrainingPurpose | null; fromDeck?: boolean }
  /**
   * 이어받은 육성의 덱(TRN-18). id = 후보, did: auto = 앱이 넣음, load = 사용자가 누름, undo = 되돌림, close = 묻지 않기.
   * 덱·선택지·목적은 이 뒤에 보통의 기록으로 적는다
   */
  | {
      kind: 'join-deck';
      id: string;
      did: 'auto' | 'load' | 'undo' | 'close';
      /** 육성마도 함께 넣었다: 되돌리면 비운다 */
      trainee?: true;
    }
  /** 그 턴의 값 고치기(빈 칸은 그대로) */
  | {
      kind: 'set-turn';
      turn: number;
      stats?: StatValues;
      skillPt?: number | null;
      mood?: Mood | null;
    }
  | { kind: 'end' }
  /** 끝낸 것을 되돌려 이어서 한다(D340) */
  | { kind: 'reopen' };

export type TrainingEntry = TrainingEntryBody & {
  /** 기록 순번(세션 안에서 증가) */
  seq: number;
  /** 같은 key의 자동 기록은 갱신 */
  key: string;
  /** 시각(ms) */
  at: number;
};

/** 스탯 5칸과 스킬 Pt마다 앞 턴의 값인지 */
export interface CarriedCells {
  stats: boolean[];
  skillPt: boolean;
}

export interface TurnSnapshot {
  turn: number;
  /** 시기 원문 */
  dateText: string | null;
  turnsLeft: number | null;
  stats: (number | null)[];
  skillPt: number | null;
  mood: Mood | null;
  energy: number | null;
  /** 이 턴에 읽은 목표 칸. 앞 턴의 것을 이어 쓰지 않는다(팬 수가 달라진다). 옛 기록이나 못 읽은 턴에는 없음 */
  goal?: HudGoal;
  /** 이 턴의 메인에서 읽은 무인도의 건설 Pt. 앞 턴의 것을 이어 쓰지 않는다 */
  islandMain?: IslandMain;
  /** 스탯마다의 상한(T31). 육성 중에 오르기만 하므로 못 읽은 칸은 앞 턴의 것을 이어 쓴다. 한 번도 못 읽었으면 없음 */
  statCaps?: (number | null)[];
  /** 이 턴의 메인에서 [양호실]이 켜져 있었는지. 앞 턴의 것을 이어 쓰지 않는다 */
  infirmary?: boolean;
  at: number;
  /**
   * 이 턴에 읽지 못해(가려짐, 확인 전) 앞 턴의 값을 이어 온 칸(D350). 하나라도 있을 때만. 이 턴에 한 번 읽었으면 그 뒤에
   * 가려져도 이 턴의 값이다
   */
  carried?: CarriedCells;
  /** 남은 턴 자리에 '실전'이 적힌 턴: 레이스만 할 수 있다(D332) */
  raceDay?: true;
  /** 남은 턴을 못 읽어(가려짐, 오독) 값이 나아간 것만 보고 짐작한 턴이다. 읽으면 없어진다(D106, D373) */
  guessed?: true;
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
  /** 거듭 읽은 묶음. 이벤트는 처음 기록의 key(D180), 스킬 줄은 이름(D211) */
  group?: string;
  /** 이벤트만: 같은 화면에서 앞서 읽은 제목(D210). 주인을 찾는 데 쓴다 */
  earlier?: readonly string[];
  /** 이벤트만: 고를 것이 있는 이벤트로 읽음(`hasChoices`) */
  choices?: boolean;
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
  /** 이벤트가 떴을 때의 체력(0~100)과 의욕. 못 읽었으면 생략(턴 기록의 값은 훈련이나 휴식 전의 것일 수 있다) */
  energy?: number;
  mood?: Mood;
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
  /** 부모 칸 → 연결한 인자 평가 개체 id(사용자가 직접 연결했을 때만) */
  parentLinks: [string | null, string | null];
  /** 이벤트 id → 읽은 정도(화면에서 읽은 이벤트만) */
  reads: Record<string, EventRead>;
  /** 덱에서 정해 불러온 이벤트 선택지(TRN-11). 없으면 빈 목록 */
  planned: readonly PlannedChoice[];
  /** 출주표: 턴마다 하나, 턴 순. 정하지 않았으면 빈 목록 */
  entries: readonly RaceEntry[];
  /** 사용자가 고친 적성(T25). 없으면 빈 것 */
  aptitudes: AptitudeEdits;
  /** 육성 목적. 사용자가 정하지 않았으면 null */
  purpose: TrainingPurpose | null;
  /** 스킬 id → 스킬 획득 화면의 줄. 읽은 것이 없으면 없음. 힌트 표와 달리 Lv0도 들어 있다 */
  shown?: Record<string, ShownSkill>;
  /** 이 기록에서 첫 턴을 읽기 전에 시작 화면을 보았음(`joinedAt`) */
  startSeen?: true;
}

/** 스킬 획득 화면에서 확실히 읽은, 아직 배우지 않은 줄(B19) */
export interface ShownSkill {
  /** 화면의 힌트 Lv. 0 = 힌트 없이 살 수 있음 */
  hintLv: number;
  /** 화면의 필요 Pt(하위 단계 포함). 못 읽었으면 null */
  cost: number | null;
  at: number;
}

export interface AcquiredState {
  acquired: boolean;
  /** 사용자가 직접 체크·해제함 */
  manual: boolean;
}

export interface TrainingContext {
  events?: EventIndex | null;
  skills?: SkillDictionary | null;
  /** 내 이벤트 기록(TRN-10): 데이터에서 못 찾은 제목을 다음으로 대조한다 */
  myEvents?: MyEventIndex | null;
  /** 스킬 계열과 비용. 살 수 있는 줄로 확실히 읽었는지 볼 때 쓴다(D196). 없으면 읽은 획득을 풀지 않는다 */
  tiers?: BudgetSkills | null;
  /** 시작 화면에서 읽은 시나리오 이름을 맞출 목록. 없으면 읽은 이름은 쓰지 않는다 */
  scenarios?: readonly TrainingScenario[];
}
