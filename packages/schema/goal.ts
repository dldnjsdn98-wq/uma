/**
 * 목표 레이스·대회와 목표 프로필(GOAL-01~05, T06).
 *
 * - 저장되는 값(사용자가 만든 목표, 조정, 균형 규칙)은 zod 스키마로 검증한다.
 * - 목표 프로필(GoalProfile)은 목표 + 데이터로 다시 계산하는 결과값이다(저장하지 않고 백업은 목표만).
 *   소비 작업(T07·T08·T09·T12·T13·T15)이 읽는 형식이므로 `schemaVersion`을 둔다.
 *   필드를 더하는 것은 호환 변경, 빼거나 뜻을 바꾸면 버전을 올리고 "계약 변경"으로 알린다.
 */
import { z } from 'zod';
import type { BanPolicy } from './data/competitions';

const SkillId = z.string().regex(/^\d+$/);

/** 각질: 'escape' = 대도주, '1'~'4' = 도주·선행·선입·추입(조건 판정에서 대도주는 도주) */
export const GoalPace = z.enum(['escape', '1', '2', '3', '4']);
export type GoalPace = z.infer<typeof GoalPace>;

/**
 * 목표 대상.
 * - competition: 대회 데이터(competitions.json)의 id. 코스·날씨·마장·금지 스킬이 들어 있다.
 * - race: 단일 레이스. 코스(courseKey) + 계절·날씨·상태로 정하고, 레이스 목록(races.json)에서 골랐으면
 *   raceId도 둔다(선택, 이름 표시용). 계산은 courseKey로 하며 raceId가 목록에 없으면 코스 이름으로 보인다.
 * - custom: 직접 입력(DECK-04). 0 = 미확인. 금지 정책은 물려받지 않는다.
 */
export const GoalTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('competition'), competitionId: z.string().min(1) }),
  z.object({
    kind: z.literal('race'),
    courseKey: z.string().regex(/^\d+$/),
    /** races.json의 레이스 id(선택). 없거나 목록에 없으면 courseKey로만 본다 */
    raceId: z.string().regex(/^\d+$/).optional(),
    season: z.number().int().min(0).max(5),
    weather: z.number().int().min(0).max(4),
    condition: z.number().int().min(0).max(4),
  }),
  z.object({
    kind: z.literal('custom'),
    ground: z.number().int().min(1).max(2),
    distance: z.number().int().min(100).max(4000),
    trackId: z.number().int().min(0).max(99999),
    turn: z.number().int().min(0).max(4),
    season: z.number().int().min(0).max(5),
    weather: z.number().int().min(0).max(4),
    condition: z.number().int().min(0).max(4),
    banned: z.array(z.string()),
  }),
]);
export type GoalTarget = z.infer<typeof GoalTarget>;

/** 사용자 조정(GOAL-03): 필수·제외·가중치. 가중치 기본 1, 0~3 */
export const GoalAdjustments = z.object({
  required: z.array(SkillId),
  excluded: z.array(SkillId),
  weights: z.record(SkillId, z.number().min(0).max(3)),
});
export type GoalAdjustments = z.infer<typeof GoalAdjustments>;

/** 스킬 분야(균형 규칙·체감 계산 단위) */
export const SkillCategory = z.enum([
  'speed',
  'acceleration',
  'recovery',
  'position',
  'stat',
  'debuff',
  'other',
]);
export type SkillCategory = z.infer<typeof SkillCategory>;

/** 적성 대상 */
export const AptitudeTarget = z.enum(['ground', 'distance', 'style']);
export type AptitudeTarget = z.infer<typeof AptitudeTarget>;

/**
 * 균형 규칙(GOAL-04). 기본값은 거리·각질 프리셋(domain/goal의 defaultBalanceRules)이고 사용자가 고친다.
 * - recovery: 회복량 합(최대 HP %) ≥ minPct
 * - acceleration: 종반 가속 스킬 ≥ minCount
 * - diminishing: 같은 분야 스킬이 softCap개를 넘으면 그다음부터 가치 × decay^k
 * - aptitude: 목표 마장·거리·각질 적성 ≥ minGrade(1~8 = G~S, 인자로는 A=7까지, DOM-02)
 */
export const BalanceRule = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('recovery'),
    id: z.string(),
    enabled: z.boolean(),
    minPct: z.number().min(0).max(50),
  }),
  z.object({
    kind: z.literal('acceleration'),
    id: z.string(),
    enabled: z.boolean(),
    minCount: z.number().int().min(0).max(5),
  }),
  z.object({
    kind: z.literal('diminishing'),
    id: z.string(),
    enabled: z.boolean(),
    category: SkillCategory,
    softCap: z.number().int().min(0).max(20),
    decay: z.number().min(0).max(1),
  }),
  z.object({
    kind: z.literal('aptitude'),
    id: z.string(),
    enabled: z.boolean(),
    target: AptitudeTarget,
    minGrade: z.number().int().min(1).max(8),
  }),
]);
export type BalanceRule = z.infer<typeof BalanceRule>;

/** 저장되는 목표 하나 */
export const Goal = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  target: GoalTarget,
  pace: GoalPace,
  /** 최종 주자 카드(선택). null = 미정 */
  runnerCardId: z.string().nullable(),
  adjustments: GoalAdjustments,
  /** 사용자 균형 규칙. null = 거리·각질 프리셋 */
  balance: z.array(BalanceRule).nullable(),
  /** 평가기 선택. auto = 수집 데이터가 있으면 그것, 없으면 휴리스틱 */
  valuator: z.enum(['auto', 'heuristic']),
  /**
   * 지구력 온존 판정 여유. normal = 안전율(×1.05)을 더 둔 평소 기준, extreme = 게임 판정 그대로(×1).
   * 없으면 normal(예전 저장값 호환)
   */
  conserveMode: z.enum(['normal', 'extreme']).optional(),
  /**
   * 이 목표에 쓸 공략(GuideFile.key). 같은 대회·각질에 공략이 여럿일 때 사용자가 고른 것.
   * 없거나 맞는 공략이 아니면 앱이 고른다(`@uma/domain/guides`의 guideTargetsFor)
   */
  guideKey: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Goal = z.infer<typeof Goal>;

// ─── 목표 프로필(계산 결과) ─────────────────────────────

/** 등급: 필수 / 핵심 / 있으면 좋음 / 불필요 */
export const SKILL_GRADES = ['required', 'core', 'nice', 'none'] as const;
export type SkillGrade = (typeof SKILL_GRADES)[number];

export type StatKeyName = 'speed' | 'stamina' | 'power' | 'guts' | 'wit';
export type StatWeights = Readonly<Record<StatKeyName, number>>;

/** 코스 위 구간(미터). start < end */
export interface Span {
  start: number;
  end: number;
}

/** GOAL-02 코스 분석 */
export interface CourseAnalysis {
  /** 코스 데이터 키. 맞는 코스 데이터가 없으면 null(구간은 거리 비율로 추정) */
  courseKey: string | null;
  trackId: string | null;
  trackName: string | null;
  distance: number;
  /** 'short' | 'mile' | 'middle' | 'long' (DOM-03) */
  distanceType: 'short' | 'mile' | 'middle' | 'long';
  ground: number;
  turn: number | null;
  /** 0 초반 · 1 중반 · 2 종반 · 3 마지막 */
  phases: readonly (Span & { id: number })[];
  corners: readonly (Span & { number: number })[];
  straights: readonly Span[];
  uphills: readonly Span[];
  downhills: readonly Span[];
  /** 종반(스퍼트) 시작 위치 */
  spurtStart: number;
  finalCorner: Span | null;
  lastStraight: Span | null;
  /** 코스 보정 스탯(코스 데이터 statThresholds) */
  bonusStats: readonly StatKeyName[];
  /** 코스 데이터 없이 거리 비율로 만든 추정인지 */
  estimated: boolean;
}

/** 필요 회복량 추정(GOAL-02). 단위는 최대 HP 대비 % */
/** 회복 스킬의 발동 시점: 지구력 온존 판정 구간 이전 / 안 / 이후 */
export type RecoveryTiming = 'before' | 'inside' | 'after';

export interface RecoveryEstimate {
  /**
   * 필요한 회복(최대 HP %). 지구력 온존을 피하는 기준(conservePct)이다.
   * 온존 판정 구간 뒤에 발동하는 회복은 이 기준을 채우지 못한다.
   */
  requiredPct: number;
  /** 온존 판정 시작 시점에 남은 HP ≥ 남은 풀 스퍼트 필요량 × 계수가 되도록 필요한 회복 */
  conservePct: number;
  /** 끝까지 풀 스퍼트만 보면 필요한 회복(온존 규칙 전 기준) */
  spurtPct: number;
  /** 온존 판정 구간(미터) */
  conserveWindow: Span;
  referenceStamina: number;
  referenceGuts: number;
  /** 회복 스킬 없이 온존을 피하는 스태미나(추정) */
  staminaWithoutRecovery: number;
  /** 스태미나 승부(거리 2101m 이상): 스태미나가 threshold를 넘으면 라스트 스퍼트 속도 상한이 오른다 */
  staminaDuel: {
    eligible: boolean;
    threshold: number;
    /** 거리별 효과 계수(정보 표시용, 비공식 도구 기준): 2101m 미만 0 … 2601m 이상 1.8 */
    coefficient: number;
  };
  /** 온존 판정에 쓴 여유(normal = 안전율 포함, extreme = 게임 판정 그대로) */
  conserveMode?: 'normal' | 'extreme';
}

export interface StatProfile {
  /** 비중(합 1) */
  weights: StatWeights;
  /** 우선순위(비중 큰 순) */
  order: readonly StatKeyName[];
}

/** '왜 이 등급인가' 근거. 문구는 UI가 code로 만든다 */
export type GradeReason =
  | { code: 'required-user' }
  | { code: 'guide' }
  | { code: 'excluded' }
  | { code: 'banned' }
  | { code: 'mismatch' }
  | { code: 'penalty' }
  | { code: 'debuff' }
  | { code: 'no-zone' }
  /** 본체 고유·진화 스킬: 그 카드로 육성할 때만 얻는다(인자·구입 대상 아님) */
  | { code: 'unique' }
  /** 시나리오 전용 등 구입·인자로 얻을 수 없는 스킬 */
  | { code: 'scenario' }
  /** 육성할 우마무스메(목표 주자)가 가진 고유·진화 스킬 */
  | { code: 'runner' }
  /** 목표 주자의 고유·진화가 이 스킬을 쓴 뒤에만 발동한다(최소 '핵심'). skillIds = 그 고유·진화 */
  | {
      code: 'runner-trigger';
      skillIds: readonly string[];
      kinds: readonly ('unique' | 'evolution')[];
    }
  | { code: 'dynamic'; keys: readonly string[] }
  | { code: 'measured'; lengths: number }
  | { code: 'estimated'; lengths: number }
  | { code: 'recovery'; pct: number; requiredPct: number; timing?: RecoveryTiming }
  | { code: 'late-accel' }
  | { code: 'weight'; weight: number }
  | { code: 'rank'; rank: number; of: number }
  /** 목표 공략의 스킬 우선순위 안 순위(1부터). source: guide = 공략이 정한 순서, lists = 필수·추천 목록 순서 */
  | { code: 'guide-priority'; rank: number; of: number; source: 'guide' | 'lists' };

export interface SkillValuation {
  skillId: string;
  /** 정적 판정 결과(DOM-06, domain/conditions의 SkillJudgement와 같은 모양) */
  judgement: {
    verdict: 'ok' | 'dynamic' | 'ng' | 'banned';
    reason: string;
    matches: number;
    unknownKeys: readonly string[];
  };
  suitable: boolean;
  category: SkillCategory;
  /** 종반 가속 스킬(균형 규칙 acceleration 대상) */
  lateAccel: boolean;
  /** 회복량(최대 HP %, 회복 스킬만) */
  recoveryPct: number;
  /** 목표 공략의 스킬 우선순위 안 순위(1부터). 공략이 없거나 목록에 없으면 null·없음 */
  guideRank?: number | null;
  /** 회복 스킬의 발동 시점(온존 판정 구간 기준). 회복이 아니면 없음 */
  recoveryTiming?: RecoveryTiming | null;
  /** 평가기 값(마신 환산, 발동 불가면 0) */
  value: number;
  /** 값을 낸 평가기 id */
  source: string;
  confidence: 'measured' | 'estimated' | 'none';
  weight: number;
  /** value × weight(정렬 기준) */
  score: number;
  grade: SkillGrade;
  /**
   * 구입·인자로 얻을 수 있는지. false = 본체 고유·진화(등급 3~6, 계승 아님) 또는
   * 시나리오 전용(구입 비용 없음·인자 불가). 얻을 수 없는 스킬은 직접 필수로 정하지 않으면 순위·등급에서 빠진다
   */
  obtainable: boolean;
  /** 1부터. 적합하고 얻을 수 있는 스킬 안 순위, 그 밖은 null */
  rank: number | null;
  /** 이 코스에서 발동 가능한 구간(위치 조건이 없으면 전 구간) */
  zones: readonly Span[];
  reasons: readonly GradeReason[];
}

/** 목표 프로필(GOAL-03 결과). 모든 기능의 공통 입력 */
export interface GoalProfile {
  schemaVersion: 1;
  goal: {
    id: string;
    name: string;
    target: GoalTarget;
    pace: GoalPace;
    runnerCardId: string | null;
    /** 사용자가 고른 공략(Goal.guideKey). 고르지 않았으면 없음 */
    guideKey?: string;
  };
  race: {
    /** 화면 이름: 대회명 또는 "한신 잔디 2200m" */
    name: string;
    competitionId: string | null;
    status: 'confirmed' | 'estimated' | null;
    /** 한국 서버 기준 시작·종료(대회만) */
    startKr: string | null;
    endKr: string | null;
    ground: number;
    distance: number;
    trackId: string | null;
    turn: number | null;
    season: number | null;
    weather: number | null;
    condition: number | null;
    banned: readonly string[];
    banPolicy: BanPolicy | null;
  };
  course: CourseAnalysis;
  statProfile: StatProfile;
  recovery: RecoveryEstimate;
  valuator: { id: string; label: string; measured: boolean };
  /** score 내림차순(적합 먼저) */
  skills: readonly SkillValuation[];
  /** skillId → skills 안 위치 */
  index: Readonly<Record<string, number>>;
  balance: readonly BalanceRule[];
  adjustments: GoalAdjustments;
  /**
   * 등급·순위·균형 규칙에 쓴 목표 공략(GOAL-01 공략 프리셋, T08). 없으면 null·없음.
   * 공략이 있으면 우선순위 스킬이 앞(핵심)이고 나머지는 계산 가치 순으로 뒤에 붙는다
   */
  guide?: {
    guideKey: string;
    itemId: string;
    prioritySource: 'guide' | 'lists';
    /** 우선순위 스킬 수 */
    skillCount: number;
    /** 종반 가속 최소 개수(균형 규칙 프리셋에 씀) */
    accelMin: number | null;
    /** 필요 회복 기준 스태미나(공략 목표 스탯 또는 온존 컷). 없으면 null */
    referenceStamina: number | null;
  } | null;
}
