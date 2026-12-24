import type { TrainingIsland, TrainingPartner } from '@uma/schema/capture';
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import {
  STAT_KEYS,
  type EventIndex,
  type MissingHint,
  type Mood,
  type SkillDictionary,
  type StatName,
  type TrainingState,
  type TurnSnapshot,
} from '../training/index.ts';

export { STAT_KEYS };

export type AdviceTurn = Pick<
  TurnSnapshot,
  'turn' | 'turnsLeft' | 'stats' | 'skillPt' | 'mood' | 'energy'
>;

/** friendship = 얼굴의 무지개 테두리(우정 훈련). 가려졌으면 null, 옛 기록에는 없음 */
export type TrainingFace = TrainingPartner & { friendship?: boolean | null };
/** done = 이미 `계획 달성!`(이때 left는 null). left 0은 이 훈련으로 채운다는 뜻이다 */
export type IslandRead = TrainingIsland & { done?: boolean };

/** 훈련 메뉴에서 읽은 값 하나(인식 사건 `training-menu`의 값). 선택 칸은 없으면 '모름' */
export interface TrainingMenuRead {
  selected: StatName;
  /** `STAT_KEYS` 순. 표시가 없으면 0, 못 읽었으면 null */
  gains: readonly (number | null)[];
  skillPt: number | null;
  /** % */
  failRate: number | null;
  partners?: readonly TrainingFace[];
  /** 훈련 단추 다섯의 `!`(`STAT_KEYS` 순). 가려졌으면 null */
  hintButtons?: readonly (boolean | null)[];
  /** 훈련 단추 다섯의 무지개 테두리(우정 훈련). 가려졌으면 null */
  friendshipButtons?: readonly (boolean | null)[];
  island?: IslandRead;
}

export interface AdviceSupport {
  /** 카드 유형(훈련 또는 friend·group) */
  type: string;
  hintSkills: readonly string[];
}

export interface AdviceInput {
  state: TrainingState;
  /** 지금 화면에서 읽은 값. 못 읽었거나 오래됐으면 null을 넘긴다(그 값을 쓰는 규칙이 모두 쉰다) */
  turn: AdviceTurn | null;
  /** 시나리오 id. 모르면 null */
  scenarioId: string | null;
  /** 키우는 카드(`state.deck.trainee`) */
  trainee: string | null;
  /** 목표의 주자 */
  runnerCardId: string | null;
  /** 공략의 목표 스탯(끝날 때의 값). 없으면 null */
  targetStats: Readonly<Record<StatName, number | null>> | null;
  gradeOf: (skillId: string) => SkillGrade | null;
  skills: SkillDictionary | null;
  tiers: BudgetSkills | null;
  events: EventIndex | null;
  /** 이번 턴에 눌러 본 훈련(3단계) */
  menus?: readonly TrainingMenuRead[];
  /** 못 받은 힌트(`missingHints`) */
  missing?: readonly MissingHint[];
  support?: (id: string) => AdviceSupport | undefined;
}

export interface StatGap {
  stat: StatName;
  value: number;
  target: number;
  gap: number;
}

/**
 * 켜고 끄는 단위(사용자 선택). condition = 휴식·합숙 전 회복·외출, bond = 우정 훈련·우정 쌓기, hints = 훈련의 `!`,
 * scenario = 시나리오 값, stats = 모자란 스탯, skills = 스킬 구입, events = 남은 이벤트, compare = 훈련 비교 표
 */
export const ADVICE_GROUPS = [
  'condition',
  'bond',
  'hints',
  'scenario',
  'stats',
  'skills',
  'events',
  'compare',
] as const;
export type AdviceGroup = (typeof ADVICE_GROUPS)[number];

/** 훈련을 말하는 이유 하나 */
export type TrainingReason =
  /** count = 우정 훈련을 켜는 서포트 수. 얼굴을 못 읽었으면 null */
  | { kind: 'friendship'; count: number | null }
  /** more = 색을 모르는 게이지가 있어 더 많을 수 있음 */
  | { kind: 'bond'; count: number; more: boolean }
  /** supportId = 힌트를 주는 카드(하나로 좁혀졌을 때만). names = 그 카드(모르면 덱)에 남은 필수·핵심 힌트 */
  | { kind: 'hint'; supportId: string | null; names: string[] };

/** 추천 하나. 문구는 화면이 만든다 */
export type Advice =
  | { kind: 'low-energy'; energy: number }
  | { kind: 'before-camp'; energy: number }
  /** camp = 합숙 중(외출이 없고 휴식이 의욕도 올린다) */
  | { kind: 'low-mood'; mood: Mood; camp: boolean }
  /** 눌러 본 훈련 하나와 그 이유 모두(중요한 순). failRate를 못 읽었으면 null */
  | { kind: 'training'; stat: StatName; reasons: TrainingReason[]; failRate: number | null }
  /** 아직 안 눌러 본 우정 훈련들. hint = 그 가운데 `!`도 뜬 훈련과 덱에 남은 필수·핵심 힌트 */
  | {
      kind: 'friendship-buttons';
      stats: StatName[];
      hint: { stats: StatName[]; names: string[] } | null;
    }
  /** 무인도: 평가회 전에 건설 계획을 채울 여유가 없음. fills = 눌러 본 훈련 가운데 이번에 채우는 것 */
  | { kind: 'island-plan'; evalTurns: number; fills: StatName[] }
  /** 아직 안 눌러 본, `!`가 뜬 훈련들. names = 덱에 남은 필수·핵심 힌트 */
  | { kind: 'hint-buttons'; stats: StatName[]; names: string[] }
  | { kind: 'stat-gap'; first: StatGap; second: StatGap | null }
  /** names = 지금 Pt로 함께 살 수 있는 핵심 스킬. ending = 파이널즈 */
  | { kind: 'buy-skills'; skillPt: number; names: string[]; ending: boolean }
  | { kind: 'key-events'; supportId: string; names: string[] };

/** 규칙 하나. 근거가 되는 값이 없으면 null */
export type AdviceRule = (i: AdviceInput) => Advice | null;
