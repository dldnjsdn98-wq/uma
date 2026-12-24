import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import {
  STAT_KEYS,
  type EventIndex,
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
}

export interface StatGap {
  stat: StatName;
  value: number;
  target: number;
  gap: number;
}

/**
 * 켜고 끄는 단위(사용자 선택). condition = 휴식·합숙 전 회복·외출, stats = 모자란 스탯, skills = 스킬 구입,
 * events = 남은 이벤트, compare = 훈련 비교 표
 */
export const ADVICE_GROUPS = ['condition', 'stats', 'skills', 'events', 'compare'] as const;
export type AdviceGroup = (typeof ADVICE_GROUPS)[number];

/** 추천 하나. 문구는 화면이 만든다 */
export type Advice =
  | { kind: 'low-energy'; energy: number }
  | { kind: 'before-camp'; energy: number }
  /** camp = 합숙 중(외출이 없고 휴식이 의욕도 올린다) */
  | { kind: 'low-mood'; mood: Mood; camp: boolean }
  | { kind: 'stat-gap'; first: StatGap; second: StatGap | null }
  /** names = 지금 Pt로 함께 살 수 있는 핵심 스킬. ending = 파이널즈 */
  | { kind: 'buy-skills'; skillPt: number; names: string[]; ending: boolean }
  | { kind: 'key-events'; supportId: string; names: string[] };
