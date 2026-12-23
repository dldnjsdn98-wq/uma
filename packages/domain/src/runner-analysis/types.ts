/** 완성 주자 분석(RUN)의 입력과 결과. 화면 문구는 넣지 않는다(문구는 features/runners) */
import type { Course, SkillDetail } from '@uma/schema/data';
import type {
  AptitudeTarget,
  GoalProfile,
  RecoveryTiming,
  SkillGrade,
  StatKeyName,
} from '@uma/schema/goal';
import type { AptitudeKey } from '../grades/index.ts';
import type { RuleResult, StaminaResult } from '../goal/index.ts';
import type { SkillIndex } from '../skills/index.ts';

/** 완성 주자. 모르는 값은 비워 둔다(추측하지 않는다) */
export interface RunnerInput {
  /** 육성 우마무스메 카드 */
  cardId: string | null;
  stats: Readonly<Record<StatKeyName, number | null>>;
  /** 적성 칸별 등급(1~8 = G~S). 목표를 바꿔도 다른 칸을 잘못 읽지 않게 칸 이름으로 둔다 */
  aptitudes: Readonly<Partial<Record<AptitudeKey, number>>>;
  /** 습득 스킬 */
  skillIds: readonly string[];
}

/** 분석에 쓰는 카드 값(CardView가 이 모양을 따른다) */
export interface RunnerCard {
  id: string;
  skills: {
    unique: readonly string[];
    evolution: readonly string[];
    innate: readonly string[];
    awakening: readonly string[];
    event: readonly string[];
  };
}

export interface RunnerContext {
  profile: GoalProfile;
  index: SkillIndex;
  details: ReadonlyMap<string, Pick<SkillDetail, 'groups'>>;
  /** 주자의 카드(없으면 고유·진화 요구 스킬을 보지 않는다) */
  card: RunnerCard | null;
  /** 목표 코스 형상(온존 계산용). 특정하지 못했으면 null */
  course: Course | null;
  /** 공략의 목표 값(activeGuideTargets). 없으면 null */
  targets: {
    stats: Readonly<Record<StatKeyName, number | null>>;
    staminaCut: number | null;
  } | null;
}

export type CheckStatus = 'pass' | 'fail' | 'unknown';

/** 주자의 고유·진화가 요구하는 스킬 하나 */
export interface TriggerNeed {
  skillId: string;
  kinds: readonly ('unique' | 'evolution')[];
  /** 이 스킬을 요구하는 고유·진화 */
  forSkillIds: readonly string[];
  owned: boolean;
}

/** 점검 항목 하나. 부족 → 확인 필요 → 충족 순으로 늘어놓는다 */
export type RunnerCheck = { status: CheckStatus } & (
  | { kind: 'trigger'; need: TriggerNeed }
  | { kind: 'aptitude'; target: AptitudeTarget; key: AptitudeKey; rule: RuleResult }
  | { kind: 'stamina' }
  | { kind: 'recovery'; rule: RuleResult }
  | { kind: 'acceleration'; rule: RuleResult }
  | { kind: 'required'; have: number; total: number }
  | { kind: 'stats'; short: readonly StatKeyName[]; empty: readonly StatKeyName[] }
);

/**
 * 목표 스킬을 가졌는지.
 * - have: 그 스킬이나 상위 단계를 가짐
 * - lower-only: 하위 단계만 가짐(상위 스킬 없음)
 * - maybe-evolved: 이 카드의 금색 스킬이고 진화 스킬을 가졌다. 진화의 원래 스킬 자료가 없어 확인이 필요하다
 * - absent: 없음
 */
export type OwnState = 'have' | 'lower-only' | 'maybe-evolved' | 'absent';

export interface MissingSkill {
  skillId: string;
  grade: Extract<SkillGrade, 'required' | 'core'>;
  state: Exclude<OwnState, 'have'>;
  /** 가지고 있는 하위 단계(lower-only일 때) */
  lowerId: string | null;
  /** 고유·진화 발동에 필요함 */
  trigger: boolean;
}

export interface Coverage {
  have: number;
  total: number;
}

export const SKILL_GROUPS = ['speed', 'acceleration', 'recovery', 'other'] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export interface OwnedSkill {
  skillId: string;
  grade: SkillGrade;
  /** 회복 스킬의 발동 시점 */
  recoveryTiming: RecoveryTiming | null;
  /** 이 고유·진화가 요구하는 스킬 가운데 없는 것 */
  blockedBy: readonly string[];
}

/** 이 목표에서 발동하지 않는 이유 */
export type UnusableReason = 'banned' | 'penalty' | 'mismatch' | 'no-zone';

export interface SkillComposition {
  groups: Readonly<Record<SkillGroup, readonly OwnedSkill[]>>;
  unusable: readonly { skillId: string; reason: UnusableReason }[];
  /** 스킬 데이터에 없는 id */
  unknown: readonly string[];
}

export interface StatRow {
  key: StatKeyName;
  value: number | null;
  /** 공략의 목표 스탯(스태미나는 없으면 온존 컷) */
  target: number | null;
  /** value − target */
  diff: number | null;
  /** 코스 추정 비중(0~1) */
  weight: number;
}

/** 온존 계산에 모자란 입력 */
export type StaminaGap = 'course' | 'stats' | 'distance' | 'style';

export type RunnerStamina =
  | { kind: 'missing'; gaps: readonly StaminaGap[] }
  | {
      kind: 'result';
      /** 온존 판정 구간 전에 확실히 발동하는 회복만 넣은 값 */
      result: StaminaResult;
      /** 판정 구간에 걸치는 회복도 제때 발동했을 때. 그런 회복이 없으면 null */
      best: StaminaResult | null;
      /** 계산에 넣은 회복 / 구간에 걸치는 회복 / 너무 늦어 뺀 회복 */
      heals: Readonly<Record<RecoveryTiming, readonly string[]>>;
    };

export interface RunnerAnalysis {
  goalId: string;
  checks: readonly RunnerCheck[];
  /** 필수·핵심 가운데 없는 것(고유·진화 발동 → 필수 → 목표 순위) */
  missing: readonly MissingSkill[];
  coverage: { required: Coverage; core: Coverage };
  skills: SkillComposition;
  stats: readonly StatRow[];
  stamina: RunnerStamina;
}
