/**
 * 코스 분석(GOAL-02): 코스 형상 → 구간(초반~마지막, 코너, 직선, 오르막·내리막), 스탯 비중, 필요 회복량.
 * 순수 함수만 둔다. 코스 데이터가 없으면 거리 비율로 구간을 추정한다.
 */
import type {
  CourseAnalysis,
  RecoveryEstimate,
  RecoveryTiming,
  Span,
  StatKeyName,
  StatProfile,
  StatWeights,
} from '@uma/schema/goal';
import type { Course } from '@uma/schema/data';
import { distanceType, type DistanceType, type Pace } from '../race/index.ts';

export interface CourseInput {
  distance: number;
  ground: number;
  turn: number | null;
  trackId: string | null;
  trackName: string | null;
}

const STAT_CODES: Record<number, StatKeyName> = {
  1: 'speed',
  2: 'stamina',
  3: 'power',
  4: 'guts',
  5: 'wit',
};

/** 게임의 구간 경계: 초반 0~1/6, 중반 ~2/3, 종반 ~5/6, 마지막 ~끝 */
export function phaseSpans(distance: number): (Span & { id: number })[] {
  const at = (r: number) => Math.round(distance * r);
  return [
    { id: 0, start: 0, end: at(1 / 6) },
    { id: 1, start: at(1 / 6), end: at(2 / 3) },
    { id: 2, start: at(2 / 3), end: at(5 / 6) },
    { id: 3, start: at(5 / 6), end: distance },
  ];
}

/** 코스 데이터(있으면)와 레이스 값으로 코스 분석을 만든다 */
export function analyzeCourse(course: Course | null, race: CourseInput): CourseAnalysis {
  const distance = course?.length ?? race.distance;
  const dt = distanceType(distance);
  if (!course) {
    const phases = phaseSpans(distance);
    return {
      courseKey: null,
      trackId: race.trackId,
      trackName: race.trackName,
      distance,
      distanceType: dt,
      ground: race.ground,
      turn: race.turn,
      phases,
      corners: [],
      straights: [],
      uphills: [],
      downhills: [],
      spurtStart: phases[2]!.start,
      finalCorner: null,
      lastStraight: null,
      bonusStats: [],
      estimated: true,
    };
  }
  const corners = [...course.corners].sort((a, b) => a.start - b.start);
  const straights = [...course.straights].sort((a, b) => a.start - b.start);
  const phases = course.phases.length === 4 ? course.phases : phaseSpans(distance);
  const finalCorner = corners.at(-1) ?? null;
  const last = straights.at(-1);
  return {
    courseKey: course.courseKey,
    trackId: course.trackId,
    trackName: course.trackName,
    distance,
    distanceType: dt,
    ground: course.terrain,
    turn: course.turn,
    phases: phases.map(({ id, start, end }) => ({ id, start, end })),
    corners: corners.map(({ start, end, number }) => ({ start, end, number })),
    straights: straights.map(({ start, end }) => ({ start, end })),
    uphills: course.slopes.filter((s) => s.slope > 0).map(({ start, end }) => ({ start, end })),
    downhills: course.slopes.filter((s) => s.slope < 0).map(({ start, end }) => ({ start, end })),
    spurtStart: course.spurtStart?.meters ?? phases[2]!.start,
    finalCorner: finalCorner ? { start: finalCorner.start, end: finalCorner.end } : null,
    lastStraight: last && last.end >= distance - 1 ? { start: last.start, end: last.end } : null,
    bonusStats: [...new Set(course.statThresholds.map((c) => STAT_CODES[c]).filter(isStat))],
    estimated: false,
  };
}

const isStat = (s: StatKeyName | undefined): s is StatKeyName => s != null;

// ─── 스탯 프로필 ───────────────────────────────────────

const STAT_KEYS: readonly StatKeyName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];

/** 거리 구분별 기본 비중(합 1). 커뮤니티 육성 기준을 단순화한 프리셋 */
const BASE_WEIGHTS: Record<DistanceType, StatWeights> = {
  short: { speed: 0.36, stamina: 0.08, power: 0.3, guts: 0.1, wit: 0.16 },
  mile: { speed: 0.34, stamina: 0.13, power: 0.27, guts: 0.1, wit: 0.16 },
  middle: { speed: 0.3, stamina: 0.21, power: 0.22, guts: 0.11, wit: 0.16 },
  long: { speed: 0.26, stamina: 0.3, power: 0.18, guts: 0.13, wit: 0.13 },
};

/** 각질 보정: 앞에서 달리면 지능(포지션 유지), 뒤에서 달리면 파워(추월) */
const PACE_SHIFT: Record<string, Partial<StatWeights>> = {
  escape: { wit: 0.03, stamina: 0.02, power: -0.03, guts: -0.02 },
  1: { wit: 0.02, power: -0.02 },
  2: {},
  3: { power: 0.02, wit: -0.02 },
  4: { power: 0.03, guts: 0.01, wit: -0.04 },
};

/** 코스 보정 스탯 하나당 더할 비중 */
const BONUS_STAT_WEIGHT = 0.03;

export function statProfile(course: CourseAnalysis, pace: Pace): StatProfile {
  const w: Record<StatKeyName, number> = { ...BASE_WEIGHTS[course.distanceType] };
  for (const [k, v] of Object.entries(PACE_SHIFT[String(pace)] ?? {}))
    w[k as StatKeyName] += v ?? 0;
  for (const s of course.bonusStats) w[s] += BONUS_STAT_WEIGHT;
  const sum = STAT_KEYS.reduce((a, k) => a + Math.max(0, w[k]), 0);
  const weights = Object.fromEntries(
    STAT_KEYS.map((k) => [k, round3(Math.max(0, w[k]) / sum)]),
  ) as StatWeights;
  const order = [...STAT_KEYS].sort((a, b) => weights[b] - weights[a]);
  return { weights, order };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ─── 필요 회복량 ───────────────────────────────────────

/** 거리 구분별 기준 스탯(육성 완료 개체의 흔한 값) */
export const REFERENCE_STATS: Record<DistanceType, { stamina: number; guts: number }> = {
  short: { stamina: 450, guts: 400 },
  mile: { stamina: 600, guts: 400 },
  middle: { stamina: 750, guts: 450 },
  long: { stamina: 850, guts: 500 },
};

/** 각질별 최대 HP 계수(게임 상수) */
const HP_COEF: Record<string, number> = { escape: 0.86, 1: 0.95, 2: 0.89, 3: 1.0, 4: 0.995 };
/** 각질별 초·중반 목표 속도 계수(게임 상수: 초반, 중반) */
const PACE_SPEED: Record<string, [number, number]> = {
  escape: [1.063, 0.962],
  1: [1.0, 0.98],
  2: [0.978, 0.991],
  3: [0.938, 0.998],
  4: [0.931, 1.0],
};
/** 종반 스퍼트 목표 속도 = 기준 속도 + 이 값(m/s) — 스피드 1000 안팎의 근사 */
const SPURT_GAIN = 3;

/** 거리 d 구간을 속도 v로 달릴 때 소모 HP(마장 양호 기준) */
function consumption(d: number, v: number, base: number, mod = 1): number {
  if (d <= 0) return 0;
  const perSec = (20 * (v - base + 12) ** 2) / 144;
  return (d / v) * perSec * mod;
}

/**
 * 지구력 온존(개선문 시나리오 이후 규칙). 진행 45.8~62.5% 구간에서 남은 HP가 풀 스퍼트 필요량의
 * 약 1.03~1.04배 미만이면 목표 속도를 낮춘다(2초 지속, 4초 쿨, 반복). 손해가 커서 이 구간 전에
 * 회복해 두어야 한다. 판정은 구간 시작이 가장 엄격하다(이후로는 남은 HP와 필요량이 같이 줄고
 * 계수만큼 여유가 생긴다).
 * 출처: 우마무스메 마이너 갤러리 정리글(2024-11-22)
 * https://gall.dcinside.com/mgallery/board/view/?id=umamusu&no=4014884 — 구간 45.8~62.5%,
 * "풀스퍼트에 필요한 스태미나보다 1.03~1.04 … 미만", 2초 지속·4초 쿨과 일치(2026-12-11 대조).
 * 계수 1.035는 그 범위의 가운데 값이다. 독립 출처·게임 데이터로는 확인하지 못했다(namu.wiki 접근 불가).
 * 속도 감소량은 글에 없어 이 모델은 감소량을 쓰지 않고 "온존을 피하는 회복량"만 계산한다.
 */
export const CONSERVE = { from: 0.458, to: 0.625, factor: 1.035 } as const;

/**
 * 스태미나 승부: 2101m 이상에서 스태미나가 1200을 넘으면 라스트 스퍼트 목표 속도 상한이 오른다
 * (2400m에서 1200 대 1250이 약 0.7마신). 출처는 위 정리글("1200스태가 넘으면 2101미터 이상의
 * 레이스에서 발동")과 일치(2026-12-11 대조). 상한 공식은 글에도 없어 정보 표시에만 쓴다.
 */
export const STAMINA_DUEL = { minDistance: 2101, threshold: 1200 } as const;

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 필요 회복량 추정(GOAL-02). 거리·각질·기준 스태미나로 소모 HP와 최대 HP를 비교한다.
 * 단순화: 초반(0~1/6)·중반(~2/3)은 각질 계수 속도, 종반은 스퍼트 속도 + 근성 보정, 포지션 경쟁·마장 상태 제외.
 * - spurtPct: 끝까지 쓰는 HP가 최대 HP를 넘는 만큼
 * - conservePct: 온존 판정 시작 시점에 남은 HP가 남은 필요량 × CONSERVE.factor가 되도록 필요한 만큼
 * requiredPct는 conservePct(더 엄격한 쪽)다. 단위는 최대 HP %(금 회복 5.5%, 흰 회복 3.5%).
 * 기준 스탯은 공략의 목표 스탯이 있으면 그것을, 없으면 REFERENCE_STATS를 쓴다.
 */
export function estimateRecovery(
  distance: number,
  pace: Pace,
  stats: { stamina: number; guts: number } = REFERENCE_STATS[distanceType(distance)],
): RecoveryEstimate {
  const key = String(pace);
  const base = 20 - (distance - 2000) / 1000;
  const [early, mid] = PACE_SPEED[key] ?? PACE_SPEED[2]!;
  const gutsMod = 1 + 200 / Math.sqrt(600 * Math.max(1, stats.guts));
  // [시작 비율, 끝 비율, 소모 함수]
  const legs: [number, number, (d: number) => number][] = [
    [0, 1 / 6, (d) => consumption(d, base * early, base)],
    [1 / 6, 2 / 3, (d) => consumption(d, base * mid, base)],
    [2 / 3, 1, (d) => consumption(d, base + SPURT_GAIN, base, gutsMod)],
  ];
  const usedBetween = (a: number, b: number) =>
    legs.reduce(
      (n, [s, e, f]) => n + f(Math.max(0, Math.min(b, e) - Math.max(a, s)) * distance),
      0,
    );
  const total = usedBetween(0, 1);
  const conserveNeed =
    usedBetween(0, CONSERVE.from) + CONSERVE.factor * usedBetween(CONSERVE.from, 1);
  const hpCoef = HP_COEF[key] ?? 1;
  const maxHp = 0.8 * hpCoef * stats.stamina + distance;
  const pct = (need: number) => round1(Math.max(0, ((need - maxHp) / maxHp) * 100));
  const conservePct = pct(conserveNeed);
  return {
    requiredPct: conservePct,
    conservePct,
    spurtPct: pct(total),
    conserveWindow: {
      start: Math.round(distance * CONSERVE.from),
      end: Math.round(distance * CONSERVE.to),
    },
    referenceStamina: stats.stamina,
    referenceGuts: stats.guts,
    staminaWithoutRecovery: Math.max(0, Math.ceil((conserveNeed - distance) / (0.8 * hpCoef))),
    staminaDuel: {
      eligible: distance >= STAMINA_DUEL.minDistance,
      threshold: STAMINA_DUEL.threshold,
    },
  };
}

/**
 * 공략의 온존 컷으로 본 필요 회복(최대 HP %): 스태미나가 컷보다 낮으면 그 차이만큼의 최대 HP를
 * 회복으로 채워야 온존을 피한다. 컷 이상이면 0.
 */
export function staminaCutGapPct(
  stamina: number,
  cut: number,
  distance: number,
  pace: Pace,
): number {
  if (stamina >= cut) return 0;
  const hpCoef = HP_COEF[String(pace)] ?? 1;
  const maxHp = 0.8 * hpCoef * stamina + distance;
  return round1(((0.8 * hpCoef * (cut - stamina)) / maxHp) * 100);
}

/**
 * 회복 스킬의 발동 시점: 발동 구간이 모두 온존 판정 구간 시작 전이면 before, 모두 구간 끝 이후면 after,
 * 그 밖(구간에 걸치거나 위치 조건 없음)은 inside. 구간이 없으면 null.
 */
export function recoveryTiming(
  zones: readonly Span[],
  recovery: Pick<RecoveryEstimate, 'conserveWindow'>,
): RecoveryTiming | null {
  if (zones.length === 0) return null;
  const w = recovery.conserveWindow;
  if (zones.every((z) => z.end <= w.start)) return 'before';
  if (zones.every((z) => z.start >= w.end)) return 'after';
  return 'inside';
}
