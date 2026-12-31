/**
 * 스킬 가치 평가기(GOAL-03). 교체 가능한 `SkillValuator`와 구현 2개:
 * 1. 수집 데이터 평가기: 코스별 마신차(margins/{courseKey})
 * 2. 휴리스틱 평가기: 효과 종류·양·지속 × 조건 적합(각질별 발동 확률) × 발동 구간
 * 3. (후속) 레이스 시뮬레이터 평가기: 같은 인터페이스로 붙인다(지금은 없음)
 *
 * 값의 단위는 모두 "마신 환산"이다. 휴리스틱 효과 계수는 실측 마신차 37코스에 거리 구분별로
 * 최소제곱으로 맞췄다(HEURISTIC_BY_DISTANCE, 스위치 HEURISTIC_PROFILE로 처음 단일 계수 HEURISTIC_LEGACY로 되돌릴 수 있다).
 */
import type {
  CourseAnalysis,
  RecoveryEstimate,
  RecoveryTiming,
  SkillCategory,
  Span,
} from '@uma/schema/goal';
import type { MarginsFile, SkillDetail } from '@uma/schema/data';
import type { SkillJudgement } from '../conditions/index.ts';
import { parseCondition } from '../conditions/index.ts';
import type { SkillHarm } from '../event-rules/index.ts';
import { conditionStyle, type DistanceType, type Pace } from '../race/index.ts';
import { recoveryTiming } from './course.ts';
import { intersectSpans, spanLength } from './zones.ts';

/** 평가에 필요한 스킬 값 */
export interface ValuableSkill {
  id: string;
  name: string;
  rarity: number;
  inherited: boolean;
  passive?: boolean;
  harm?: SkillHarm | null;
  /** 상세(효과·지속시간). 없으면 휴리스틱은 값을 모른다 */
  detail: Pick<SkillDetail, 'groups'> | null;
}

export interface ValuationContext {
  course: CourseAnalysis;
  pace: Pace;
  recovery: RecoveryEstimate;
  judgement: SkillJudgement;
  /** 이 코스에서 발동 가능한 구간 */
  zones: readonly Span[];
  /** analyzeEffects 결과 */
  effects: EffectSummary;
}

export interface SkillValue {
  /** 마신 환산 값(0 이상) */
  value: number;
  confidence: 'measured' | 'estimated';
}

/**
 * 스킬 가치 평가기 계약. 값을 모르면 null을 돌려준다(다음 평가기로 넘어간다).
 * 시뮬레이터 평가기도 이 계약만 맞추면 `chainValuators`로 교체·조합된다.
 */
export interface SkillValuator {
  /** 'margins' | 'heuristic' | 'simulator' … */
  readonly id: string;
  /** 화면 이름 */
  readonly label: string;
  /** 실측(수집) 값인지 */
  readonly measured: boolean;
  value(skill: ValuableSkill, ctx: ValuationContext): SkillValue | null;
}

// ─── 효과 분석 ─────────────────────────────────────────

/** 효과 종류(원본 코드) */
const E = {
  speedStat: 1,
  staminaStat: 2,
  powerStat: 3,
  gutsStat: 4,
  witStat: 5,
  vision: 8,
  heal: 9,
  startDash: 10,
  /** 느려지는 효과에 쓴다(값이 음수) */
  slowDown: 21,
  currentSpeed: 22,
  targetSpeed: 27,
  laneSpeed: 28,
  accel: 31,
  allStats: 32,
} as const;

/** 스킬 효과 요약(가장 큰 조건 묶음 기준, 자기 대상 효과만) */
export interface EffectSummary {
  /** Σ 목표 속도(m/s) × 지속(초) */
  speed: number;
  /** Σ 현재 속도(m/s) × 지속(초) */
  current: number;
  /** Σ 가속(m/s²) × 지속(초) */
  accel: number;
  /** 스피드·파워 상승(스탯) */
  stat: number;
  /** 스태미나·근성·지능 상승(스탯) */
  minorStat: number;
  /** 회복량(최대 HP %), 음수 = 소모 */
  healPct: number;
  /** 레인 이동·시야·출발 */
  position: number;
  /** 회복이 주된 효과인지(다른 효과가 함께 있을 때, isHealMain) */
  healMain?: boolean;
}

const EMPTY_EFFECTS: EffectSummary = {
  speed: 0,
  current: 0,
  accel: 0,
  stat: 0,
  minorStat: 0,
  healPct: 0,
  position: 0,
};

const isSelf = (t: number | null) => t == null || t === 1;

/** 지속시간(초): 기본 지속 × 거리/1000(게임 규칙) */
const durationSec = (baseTime: number | null, distance: number) =>
  baseTime != null && baseTime > 0 ? (baseTime / 10000) * (distance / 1000) : 0;

function groupEffects(g: SkillDetail['groups'][number], distance: number): EffectSummary {
  const dur = durationSec(g.baseTime, distance);
  const s = { ...EMPTY_EFFECTS };
  for (const e of g.effects) {
    if (!isSelf(e.target)) continue;
    const v = e.value / 10000;
    switch (e.type) {
      case E.targetSpeed:
        s.speed += v * dur;
        break;
      case E.slowDown:
      case E.currentSpeed:
        s.current += v * dur;
        break;
      case E.accel:
        s.accel += v * dur;
        break;
      case E.speedStat:
      case E.powerStat:
        s.stat += v;
        break;
      case E.staminaStat:
      case E.gutsStat:
      case E.witStat:
        s.minorStat += v;
        break;
      case E.allStats:
        s.stat += v * 2; // 스피드·파워
        s.minorStat += v * 3; // 스태미나·근성·지능
        break;
      case E.heal:
        s.healPct += e.value / 100;
        break;
      case E.laneSpeed:
        s.position += v * dur * 10;
        break;
      case E.vision:
      case E.startDash:
        s.position += 0.1;
        break;
    }
  }
  return s;
}

/**
 * 회복에 다른 효과가 붙은 스킬에서 회복이 주된 효과인지(D361). 둘 다 맞아야 한다:
 * - 효과 목록에서 회복이 먼저다. 순서가 게임 설명문과 같다("지구력을 회복하고 속도가 상승한다")
 * - 회복의 세기가 속도·가속의 세기보다 약하지 않다. 설명문의 단계(약간·다소·표시 없음·많이)는
 *   회복 1.5·3.5·5.5·7.5%, 속도 0.15·0.25·0.35·0.45m/s라, 속도 0.1m/s를 회복 1%와 견준다
 * 다른 주자를 느리게 하는 효과는 견주지 않는다(혜안: "힘이 덜 들게 되고 앞의 속도를 다소 떨어트린다").
 * 지속시간은 보지 않는다. 거리에 비례해서 같은 스킬의 분야가 코스마다 달라진다.
 */
function isHealMain({ effects }: SkillDetail['groups'][number]): boolean {
  const [first] = effects;
  if (first?.type !== E.heal || !isSelf(first.target)) return false;
  const moves = effects
    .filter((e) => isSelf(e.target) && MOVE_TYPES.has(e.type))
    .map((e) => e.value / 1000);
  return first.value / 100 >= Math.max(0, ...moves);
}
const MOVE_TYPES: ReadonlySet<number> = new Set([E.currentSpeed, E.targetSpeed, E.accel]);

const magnitude = (s: EffectSummary) =>
  HEURISTIC.speed * s.speed +
  HEURISTIC.current * s.current +
  HEURISTIC.accel * s.accel +
  HEURISTIC.stat * s.stat +
  HEURISTIC.minorStat * s.minorStat +
  Math.abs(s.healPct) * 0.1 +
  s.position * 0.01;

/** 상세 → 효과 요약(조건 묶음이 여럿이면 효과가 가장 큰 묶음) */
export function analyzeEffects(
  detail: Pick<SkillDetail, 'groups'> | null,
  distance: number,
): EffectSummary {
  if (!detail || detail.groups.length === 0) return EMPTY_EFFECTS;
  let best = EMPTY_EFFECTS;
  let main: SkillDetail['groups'][number] | null = null;
  for (const g of detail.groups) {
    const s = groupEffects(g, distance);
    if (magnitude(s) > magnitude(best)) [best, main] = [s, g];
  }
  return main && isHealMain(main) ? { ...best, healMain: true } : best;
}

/** 분야(균형 규칙 단위) */
export function skillCategory(effects: EffectSummary, harm?: SkillHarm | null): SkillCategory {
  // 회복하면서 다른 주자도 느리게 하는 스킬(혜안)은 회복이다. 디버프 금지 판정은 harm으로 따로 한다
  if (harm === 'debuff' && !effects.healMain) return 'debuff';
  const parts: [SkillCategory, number][] = [
    ['speed', HEURISTIC.speed * effects.speed + HEURISTIC.current * effects.current],
    ['acceleration', HEURISTIC.accel * effects.accel],
    ['stat', HEURISTIC.stat * effects.stat + HEURISTIC.minorStat * effects.minorStat],
    ['position', effects.position * 0.5],
  ];
  const [cat, v] = parts.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (effects.healPct > 0 && (v < 0.2 || effects.healMain)) return 'recovery';
  return v > 0 ? cat : effects.healPct > 0 ? 'recovery' : 'other';
}

/** 종반 가속 스킬: 가속 효과가 있고 발동 구간이 종반(스퍼트 시작) 뒤에 걸침 */
export function isLateAccel(
  effects: EffectSummary,
  zones: readonly Span[],
  course: CourseAnalysis,
): boolean {
  if (effects.accel <= 0) return false;
  return (
    spanLength(intersectSpans(zones, [{ start: course.spurtStart, end: course.distance }])) > 0
  );
}

// ─── 수집 데이터 평가기 ────────────────────────────────

/** 대도주는 도주 행을 쓴다 */
const styleKey = (pace: Pace) => String(conditionStyle(pace));

/**
 * 수집 데이터 평가기: margins/{courseKey}의 각질별 마신차.
 * 목표 코스와 수집 코스가 다르거나 그 스킬·각질 행이 없으면 null.
 */
export function createMarginsValuator(margins: MarginsFile): SkillValuator {
  const rows = new Map<string, number>();
  for (const r of margins.items) rows.set(`${r.skillId}:${r.style}`, r.lengths);
  return {
    id: 'margins',
    label: '실측 마신차',
    measured: true,
    value(skill, ctx) {
      if (ctx.course.courseKey !== margins.courseKey) return null;
      const v = rows.get(`${skill.id}:${styleKey(ctx.pace)}`);
      return v == null ? null : { value: Math.max(0, v), confidence: 'measured' };
    },
  };
}

// ─── 휴리스틱 평가기 ───────────────────────────────────

/**
 * 휴리스틱 기본 계수(마신 환산). 효과 계수(speed~minorStat)는 한신 2200 수집값에 맞춘 처음 값으로,
 * 분야 판정·효과 크기 비교에만 쓴다(가치 계산은 heuristicCoefficients: HEURISTIC_PROFILE 스위치). 회복 계수는 가치 계산에 쓴다.
 * speed·current·accel: (m/s 또는 m/s²)·초당, stat·minorStat: 스탯 1당.
 */
export const HEURISTIC = {
  speed: 0.45,
  current: 0.5,
  accel: 0.55,
  stat: 0.0075,
  minorStat: 0.0015,
  /** 부족한 회복 1%당 */
  neededHeal: 0.25,
  /** 남는 회복 1%당 */
  spareHeal: 0.02,
  /** 온존 판정 구간 뒤에만 발동하는 회복의 효율(RECOVERY_TIMING_FACTOR.after) */
  lateHeal: 0.5,
} as const;

/** 효과 계수 묶음(마신 환산): speed·current·accel은 (m/s 또는 m/s²)·초당, stat·minorStat은 스탯 1당 */
export interface EffectCoefficients {
  speed: number;
  current: number;
  accel: number;
  stat: number;
  minorStat: number;
}

/**
 * 거리 구분별 휴리스틱 효과 계수(T06b). 실측 마신차 37코스(61,397행)를 거리 구분마다 최소제곱(절편 없음)으로 맞춘 값.
 * 근거·오차: docs/tasks/T06-heuristic-fit.md(`fit-heuristic`의 '구분' 줄을 그대로 옮긴다, tools/build-data/README.md).
 * 실측이 있는 코스는 수집값을 쓰므로 실측 없는 코스용이다.
 */
export const HEURISTIC_BY_DISTANCE: Readonly<Record<DistanceType, EffectCoefficients>> = {
  short: { speed: 0.4219, current: 0.6062, accel: 1.0071, stat: 0.0036, minorStat: 0.0012 },
  mile: { speed: 0.4161, current: 0.6228, accel: 1.0041, stat: 0.0052, minorStat: 0.0016 },
  middle: { speed: 0.4435, current: 0.5297, accel: 0.6606, stat: 0.0073, minorStat: 0.0016 },
  long: { speed: 0.4462, current: 0.4648, accel: 0.5859, stat: 0.0111, minorStat: 0.0024 },
};

/** 처음 계수: 한신 2200 수집값(1,998행) 하나로 맞춘 단일 계수(T06). 되돌리기용으로 보존한다. */
export const HEURISTIC_LEGACY: Readonly<EffectCoefficients> = {
  speed: 0.45,
  current: 0.5,
  accel: 0.55,
  stat: 0.0075,
  minorStat: 0.0015,
};

export type HeuristicProfile = 'by-distance' | 'legacy';

/**
 * 휴리스틱 가치 계산에 쓸 계수표 스위치. 문제가 생기면 이 한 줄을 'legacy'로 바꾸면 처음 계수로 돌아간다.
 * 분야 판정(skillCategory)·효과 크기 비교는 스위치와 무관하게 HEURISTIC(처음 계수와 같은 값)을 쓴다.
 */
export const HEURISTIC_PROFILE: HeuristicProfile = 'by-distance';

/** 거리 구분 → 효과 계수(스위치 반영) */
export function heuristicCoefficients(
  distanceType: DistanceType,
  profile: HeuristicProfile = HEURISTIC_PROFILE,
): Readonly<EffectCoefficients> {
  return profile === 'legacy' ? HEURISTIC_LEGACY : HEURISTIC_BY_DISTANCE[distanceType];
}

/** 각질별 흔한 순위 비율(%)·순위(9인 기준) — 순위 조건 발동 확률 근사 */
const TYPICAL_ORDER_RATE: Record<string, number> = { escape: 5, 1: 10, 2: 35, 3: 60, 4: 85 };
const TYPICAL_ORDER: Record<string, number> = { escape: 1, 1: 1, 2: 3, 3: 6, 4: 8 };

/**
 * 조건 적합도(0~1): 순위·확률 조건을 각질의 흔한 위치로 근사한다.
 * 정적 조건(마장·거리·각질 등)은 판정(DOM-06)이 이미 걸렀다.
 */
export function conditionFitness(groups: readonly { condition: string }[], pace: Pace): number {
  if (groups.length === 0) return 1;
  const rate = TYPICAL_ORDER_RATE[String(pace)] ?? 50;
  const order = TYPICAL_ORDER[String(pace)] ?? 5;
  let best = 0;
  for (const g of groups)
    for (const branch of parseCondition(g.condition).branches) {
      let p = 1;
      for (const t of branch) {
        if (t.kind !== 'compare') continue;
        const { key, op, value } = t;
        if (key === 'order_rate') {
          const ok = cmp(rate, op, value);
          // 경계 근처면 반쯤(같음·다름 조건은 근사하지 않는다)
          const near = op !== '==' && op !== '!=' && Math.abs(rate - value) <= 15;
          p *= ok ? 1 : near ? 0.5 : 0.15;
        } else if (key === 'order') {
          p *= cmp(order, op, value) ? 1 : 0.3;
        } else if (key === 'random_lot') p *= value / 100;
      }
      best = Math.max(best, p);
    }
  return best;
}

function cmp(a: number, op: string, b: number): boolean {
  switch (op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    default:
      return a < b;
  }
}

/**
 * 발동 시점별 회복 효율(온존 판정 구간 기준, course.ts CONSERVE).
 * - before: 온존을 막는 회복(필요 회복 conservePct를 채운다)
 * - inside: 판정 중에 발동해 막을 때도 못 막을 때도 있다
 * - after: 온존은 못 막고 스퍼트 부족분(spurtPct)만 채운다
 */
export const RECOVERY_TIMING_FACTOR: Readonly<Record<RecoveryTiming, number>> = {
  before: 1,
  inside: 0.6,
  after: HEURISTIC.lateHeal,
};

/**
 * 회복 효과의 가치: 필요한 회복까지는 크게(1%당 neededHeal), 남는 회복은 작게(spareHeal).
 * 온존 판정 뒤 회복은 스퍼트 부족분만 필요분으로 본다.
 */
export function recoveryValue(
  healPct: number,
  recovery: Pick<RecoveryEstimate, 'conservePct' | 'spurtPct'>,
  timing: RecoveryTiming,
): number {
  if (healPct <= 0) return 0;
  const required = timing === 'after' ? recovery.spurtPct : recovery.conservePct;
  const needed = Math.min(healPct, required);
  const v = needed * HEURISTIC.neededHeal + (healPct - needed) * HEURISTIC.spareHeal;
  return v * RECOVERY_TIMING_FACTOR[timing];
}

export function createHeuristicValuator(
  options: { profile?: HeuristicProfile } = {},
): SkillValuator {
  return {
    id: 'heuristic',
    label: '추정',
    measured: false,
    value(skill, ctx) {
      if (!skill.detail) return null;
      const s = ctx.effects;
      if (spanLength(ctx.zones) <= 0) return { value: 0, confidence: 'estimated' };
      const fit = conditionFitness(skill.detail.groups, ctx.pace);
      const timing = recoveryTiming(ctx.zones, ctx.recovery) ?? 'inside';
      const k = heuristicCoefficients(ctx.course.distanceType, options.profile);
      const v =
        (k.speed * s.speed +
          k.current * s.current +
          k.accel * s.accel +
          k.stat * s.stat +
          k.minorStat * s.minorStat +
          recoveryValue(s.healPct, ctx.recovery, timing) +
          s.position * 0.01) *
        fit;
      return { value: Math.max(0, round4(v)), confidence: 'estimated' };
    },
  };
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * 평가기 묶음: 앞에서부터 처음으로 값을 낸 평가기의 값을 쓴다.
 * 예: chainValuators(margins, heuristic) = 수집값 우선, 없으면 추정.
 */
export function chainValuators(...list: readonly SkillValuator[]): SkillValuator & {
  /** 값을 낸 평가기 */
  valueWithSource(
    skill: ValuableSkill,
    ctx: ValuationContext,
  ): (SkillValue & { source: string }) | null;
} {
  const valueWithSource = (skill: ValuableSkill, ctx: ValuationContext) => {
    for (const v of list) {
      const r = v.value(skill, ctx);
      if (r) return { ...r, source: v.id };
    }
    return null;
  };
  return {
    id: list.map((v) => v.id).join('+'),
    label: list.map((v) => v.label).join(', '),
    measured: list.some((v) => v.measured),
    value: valueWithSource,
    valueWithSource,
  };
}
