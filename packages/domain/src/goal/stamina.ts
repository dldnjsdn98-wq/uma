/**
 * 온존 계산(GOAL-06): 코스·각질·스탯·적성·컨디션·회복·디버프로 한 레이스를 시간 단위로 달려 보고
 * 지구력 온존 회피 라인·완주 라인 대비 HP 여유, 라스트 스퍼트·스태미나 승부·전력 스퍼트를 낸다.
 *
 * 규칙·상수는 비공식 스태미나 계산기(https://gorillagame.jp/Umamusume-Stamina-Calculator/,
 * 비공식 도구 기준, 사용자 결정)와 같은 게임 규칙을 따르고, 구현은 이 저장소에서 새로 작성했다.
 * 온존 판정 상수·1200 초과 환산·스태미나 승부 거리 계수는 course.ts의 것을 그대로 쓴다.
 *
 * 무작위 요소(위치 잡기·내리막 모드·흥분)를 '기대값'으로 두면 시드 고정 난수로 여러 번 달려
 * 평균(HP)과 가장 빠듯한 경우(라인)를 쓴다. 같은 입력이면 같은 결과다(순수 함수).
 */
import type { Pace } from '../race/index.ts';
import {
  CONSERVE,
  STAMINA_DUEL,
  effectiveStamina,
  staminaDuelCoefficient,
  type ConserveMode,
} from './course.ts';

export type AptitudeGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
/** 컨디션: 2 절호조 … -2 절不調 */
export type Mood = -2 | -1 | 0 | 1 | 2;
/** 마장 상태: 1 양호, 2 다습, 3 포화, 4 불량 */
export type GroundCondition = 1 | 2 | 3 | 4;
export type RandomMode = 'off' | 'expected';

/** 회복 스킬 효과량(최대 HP %) */
export const RECOVERY_RATES = [0.35, 0.5, 1.5, 3.5, 5.5, 7.5, 9.5] as const;
/** 스태미나 디버프 효과량(최대 HP %) */
export const DEBUFF_RATES = [0.5, 1, 2, 3] as const;

export interface StaminaCourse {
  distance: number;
  /** 1 잔디, 2 더트 */
  ground: number;
  /** 경사(grade: %, 양수 오르막) */
  slopes: readonly { start: number; end: number; grade: number }[];
  /** 코스 보정 스탯(1~5 = 스피드~지능) */
  statThresholds: readonly number[];
}

export interface StaminaStats {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wit: number;
}

export interface StaminaInput {
  course: StaminaCourse;
  condition: GroundCondition;
  pace: Pace;
  /** 표시 스탯 */
  stats: StaminaStats;
  /** 스킬 등으로 더하는 값(보정 후 스탯에 더함) */
  bonus?: { speed?: number; stamina?: number };
  aptitude: { distance: AptitudeGrade; style: AptitudeGrade };
  mood: Mood;
  /** 효과량(문자열 키: '3.5') → 개수. 온존 판정 전에 발동하는 것만 */
  recoveries?: Readonly<Record<string, number>>;
  debuffs?: Readonly<Record<string, number>>;
  positionKeep?: RandomMode;
  downhill?: RandomMode;
  temptation?: RandomMode;
  mode?: ConserveMode;
  /** 기대값 계산 횟수(기본 256) */
  samples?: number;
}

export type StaminaVerdict = 'ample' | 'avoid' | 'finish' | 'short';

export interface StaminaResult {
  maxHp: number;
  /** 온존 판정 시작 시점의 HP(회복·디버프 반영, 평균) */
  usableHp: number;
  /** 온존을 피하는 데 필요한 HP(판정 시작 시점 기준) */
  conserveLineHp: number;
  /** 끝까지 달리는 데 필요한 HP(판정 시작 시점 기준) */
  finishLineHp: number;
  /** usableHp − conserveLineHp */
  marginHp: number;
  /** usableHp / conserveLineHp × 100 */
  reachPct: number;
  /** finishLineHp / conserveLineHp × 100 */
  finishLinePct: number;
  /** 완주(HP 0 전에 결승) 비율 0~1 */
  finishRate: number;
  verdict: StaminaVerdict;
  safety: number;
  lastSpurt: { rate: number; maxSpeedRate: number };
  staminaDuel: { eligible: boolean; rate: number; speedBonus: number; coefficient: number };
  fullSpurt: { eligible: boolean; rate: number };
  recoveryHp: number;
  wastedRecoveryHp: number;
  debuffHp: number;
  /** 흥분 발생률(%) — 참고 */
  temptationPct: number;
  positionAdjustments: number;
  secureLeads: number;
  correctedStats: StaminaStats;
}

// ─── 게임 상수 ─────────────────────────────────────────

type StyleKey = 'runaway' | 'escape' | 'lead' | 'between' | 'chase';
const STYLE_OF: Record<string, StyleKey> = {
  escape: 'runaway',
  1: 'escape',
  2: 'lead',
  3: 'between',
  4: 'chase',
};

interface StyleConst {
  hp: number;
  speed: [early: number, mid: number, late: number];
  accel: [early: number, mid: number, late: number];
  /** 위치 잡기 조정: HP 비용 배수, 속도 배수 */
  adjust: [cost: number, speed: number];
  /** 리드 확보: HP 비용 배수, 속도 배수 */
  lead: [cost: number, speed: number];
}
const STYLE: Record<StyleKey, StyleConst> = {
  runaway: {
    hp: 0.86,
    speed: [1.063, 0.962, 0.95],
    accel: [1.17, 0.94, 0.956],
    adjust: [1.5, 0.2],
    lead: [1.2, 0.2],
  },
  escape: {
    hp: 0.95,
    speed: [1, 0.98, 0.962],
    accel: [1, 1, 0.996],
    adjust: [1.2, 0.8],
    lead: [1, 1],
  },
  lead: {
    hp: 0.89,
    speed: [0.978, 0.991, 0.975],
    accel: [0.985, 1, 0.996],
    adjust: [1, 1],
    lead: [0.8, 1],
  },
  between: {
    hp: 1,
    speed: [0.938, 0.998, 0.994],
    accel: [0.975, 1, 1],
    adjust: [1, 1],
    lead: [0.8, 0.8],
  },
  chase: {
    hp: 0.995,
    speed: [0.931, 1, 1],
    accel: [0.945, 1, 0.997],
    adjust: [1, 1],
    lead: [0, 0],
  },
};

const MOOD_COEF: Record<Mood, number> = { 2: 1.04, 1: 1.02, 0: 1, [-1]: 0.98, [-2]: 0.96 };
/** 거리 적성 → 속도 계수, 가속 계수 */
const DIST_SPEED: Record<AptitudeGrade, number> = {
  S: 1.05,
  A: 1,
  B: 0.9,
  C: 0.8,
  D: 0.6,
  E: 0.4,
  F: 0.2,
  G: 0.1,
};
const DIST_ACCEL: Record<AptitudeGrade, number> = {
  S: 1,
  A: 1,
  B: 1,
  C: 1,
  D: 1,
  E: 0.6,
  F: 0.5,
  G: 0.4,
};
/** 각질 적성 → 지능 계수 */
const STYLE_WIT: Record<AptitudeGrade, number> = {
  S: 1.1,
  A: 1,
  B: 0.85,
  C: 0.75,
  D: 0.6,
  E: 0.4,
  F: 0.2,
  G: 0.1,
};
/** 마장 상태별 [HP 소모 계수(잔디, 더트), 파워 보정(잔디, 더트)] */
const GROUND: Record<GroundCondition, { hp: [number, number]; power: [number, number] }> = {
  1: { hp: [1, 1], power: [0, -100] },
  2: { hp: [1, 1], power: [-50, -50] },
  3: { hp: [1.02, 1.01], power: [-50, -100] },
  4: { hp: [1.02, 1.02], power: [-50, -100] },
};

/** 위치 잡기(조정·리드 확보) HP 비용의 거리 계수 */
export function positionKeepDistanceCoef(distance: number): number {
  if (distance < 1801) return 0.3;
  if (distance < 2101) return 0.5;
  if (distance < 2201) return 0.8;
  if (distance < 2401) return 1;
  if (distance < 2601) return 1.1;
  return 1.2;
}

/** 시뮬레이션 상수 */
export const STAMINA_SIM = {
  /** 한 걸음(초) — 게임 프레임 */
  dt: 1 / 15,
  startSpeed: 3,
  /** 판정 간격(초) */
  decision: 2,
  /** 위치 잡기 조정 성립 가정, 리드 확보 기본 판정률 */
  adjustChance: 0.8,
  leadChance: 0.2,
  /** 흥분: 기본 3초, 3초마다 55%로 끝, 최대 12초 → 걸렸을 때 평균 지속 */
  temptationSeconds: 3 * (1 + 0.45 + 0.45 ** 2 + 0.45 ** 3),
  temptationHp: 1.6,
  /** 내리막 모드: 초당 진입률 = 지능 × 0.0004, 초당 종료 20%, 소모 ×0.4 */
  downhillEnter: 0.0004,
  downhillExit: 0.2,
  downhillHp: 0.4,
  /** 라스트 스퍼트 계산에서 남겨 두는 거리(m) */
  spurtTail: 60,
  /** 여유 있음 판정: 라인의 2% 이상 */
  ampleRatio: 0.02,
  /** 회복·디버프가 발동하는 위치(거리 비율, 판정 시작 전) */
  effectAt: 0.4,
  samples: 256,
} as const;

// ─── 보조 ──────────────────────────────────────────────

/** 시드 고정 난수(mulberry32) */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 층화 난수: 같은 흐름(stream)의 같은 순번(k)은 표본 n개에 걸쳐 (0,1)을 고르게 나눈 값을 섞어 나눠 준다.
 * 표본 수가 적어도 기대값(예: 80% 성립)이 정확히 맞는다.
 */
function stratified(n: number) {
  const cache = new Map<string, number[]>();
  return (sample: number, stream: number, k: number) => {
    const key = `${stream}:${k}`;
    let perm = cache.get(key);
    if (!perm) {
      const r = rng((stream + 1) * 7919 + k * 104729);
      perm = Array.from({ length: n }, (_, i) => (i + 0.5) / n);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [perm[i], perm[j]] = [perm[j]!, perm[i]!];
      }
      cache.set(key, perm);
    }
    return perm[sample % n]!;
  };
}

/** 난수 흐름: 같은 종류의 판정끼리 층화한다 */
const STREAM = { adjust: 0, lead: 1, downhill: 2, temptation: 3, spurt: 4 } as const;
type Draw = (stream: number) => number;

const clampStat = (n: number) => Math.min(2500, Math.max(1, n));

/** 표시 스탯 → 레이스 보정 스탯(1200 초과 절반, 컨디션, 마장, 코스 보정, 적성) */
export function correctStats(input: StaminaInput): StaminaStats {
  const mood = MOOD_COEF[input.mood];
  const s = input.stats;
  const g = input.course.ground === 2 ? 1 : 0;
  const byCode: Record<number, number> = {
    1: s.speed,
    2: s.stamina,
    3: s.power,
    4: s.guts,
    5: s.wit,
  };
  const th = input.course.statThresholds;
  const courseBonus =
    th.length === 0
      ? 1
      : 1 +
        th.reduce((n, code) => {
          const v = (byCode[code] ?? 0) * mood;
          return n + (v <= 300 ? 0.05 : v <= 600 ? 0.1 : v <= 900 ? 0.15 : 0.2) / th.length;
        }, 0);
  const cap = effectiveStamina; // 1200 초과 절반은 모든 스탯에 같다
  return {
    speed: clampStat(
      Math.floor(cap(s.speed) * courseBonus * mood) +
        (input.condition === 4 ? -50 : 0) +
        (input.bonus?.speed ?? 0),
    ),
    stamina: clampStat(Math.floor(cap(s.stamina) * mood + (input.bonus?.stamina ?? 0))),
    power: clampStat(Math.floor(cap(s.power) * mood) + GROUND[input.condition].power[g]!),
    guts: clampStat(Math.floor(cap(s.guts) * mood)),
    wit: clampStat(Math.floor(cap(s.wit) * mood * STYLE_WIT[input.aptitude.style])),
  };
}

interface Run {
  pos: number;
  hp: number;
  minHp: number;
  speed: number;
  /** 전력 스퍼트로 더해진 속도 */
  extra: number;
  startDash: boolean;
  exhausted: boolean;
  duel: boolean;
  full: boolean;
  temptLeft: number;
  temptAt: number | null;
  downSlope: number;
  downActive: boolean;
  downClock: number;
}

// ─── 레이스 모델 ───────────────────────────────────────

type SlopeAt = { grade: number } | undefined;

/** 입력에서 정해지는 값: 속도·소모·판정선과 스퍼트·위치 잡기 상수. 달리는 동안 바뀌지 않는다 */
function raceModel(input: StaminaInput) {
  const D = input.course.distance;
  const styleKey = STYLE_OF[String(input.pace)] ?? 'lead';
  const style = STYLE[styleKey];
  const st = correctStats(input);
  const mood = MOOD_COEF[input.mood];
  const distSpeed = DIST_SPEED[input.aptitude.distance];
  const distAccel = DIST_ACCEL[input.aptitude.distance];
  const hpMod = GROUND[input.condition].hp[input.course.ground === 2 ? 1 : 0]!;
  const mode = input.mode ?? 'normal';
  const safety = mode === 'extreme' ? 1 : CONSERVE.safety;

  const maxHp = D + 0.8 * style.hp * st.stamina;
  const base = 20 - (D - 2000) / 1000;
  // 지능 무작위 속도 변동의 평균(목표 속도 계수에 더함)
  const witShift = (st.wit * Math.log10(st.wit / 10)) / 550000 - 0.00325;
  const vEarly = base * (style.speed[0] + witShift);
  const vMid = base * (style.speed[1] + witShift);
  const speedTerm = Math.sqrt(st.speed / 500) * distSpeed;
  const vLate = base * (style.speed[2] + witShift) + speedTerm;
  const vMax =
    (base * (style.speed[2] + 0.01) + speedTerm) * 1.05 +
    Math.sqrt(500 * st.speed) * distSpeed * 0.002 +
    (450 * st.guts) ** 0.597 * 1e-4;
  const vMin = base * 0.85 + Math.sqrt(200 * st.guts) * 0.001;
  const gutsMod = 1 + 200 / Math.sqrt(600 * Math.max(1, st.guts));
  const burn = (v: number, late: boolean) =>
    ((20 * (v - base + 12) ** 2) / 144) * hpMod * (late ? gutsMod : 1);

  const winStart = D * CONSERVE.from;
  const winEnd = D * CONSERVE.to;
  const lateStart = (D * 2) / 3;
  const earlyEnd = D / 6;

  const slopes = input.course.slopes.filter((x) => Math.abs(x.grade) >= 1);
  const slopeAt = (p: number) => slopes.find((x) => p >= x.start - 1e-6 && p < x.end - 1e-6);
  const uphillCut = (sl: SlopeAt) =>
    sl && sl.grade > 0 ? (sl.grade * 200) / Math.max(1, st.power) : 0;

  // 스태미나 승부(표시 스태미나 × 컨디션 + 더하는 값, 1200 초과 환산 전)
  const duelCoef = staminaDuelCoefficient(D);
  const duelStamina = Math.min(2500, input.stats.stamina * mood + (input.bonus?.stamina ?? 0));
  const duelEligible = duelStamina > STAMINA_DUEL.threshold && duelCoef > 0;
  const duelBonus = duelEligible
    ? Math.sqrt(duelStamina - STAMINA_DUEL.threshold) * 0.0085 * duelCoef
    : 0;
  // 전력 스퍼트: 스피드 2000 초과
  const fullEligible =
    input.stats.speed > 2000 && input.stats.speed * mood + (input.bonus?.speed ?? 0) > 2000;

  // 위치 잡기
  const pkCoef = positionKeepDistanceCoef(D);
  const adjustCost = 20 * style.adjust[0] * pkCoef;
  const leadCost = 20 * style.lead[0] * pkCoef;
  const adjustSpeed =
    ((st.power / 1500) ** 0.5 * 2 + (st.guts / 3000) ** 0.2) * 0.1 * style.adjust[1];
  const leadSpeed = styleKey === 'chase' ? 0 : (st.guts / 2000) ** 0.5 * 0.3 * style.lead[1];
  const positionKeep = input.positionKeep ?? 'off';
  const downhill = input.downhill ?? 'off';
  const temptation = input.temptation ?? 'off';
  const downEnter = Math.min(1, st.wit * STAMINA_SIM.downhillEnter);

  // 판정 기준 필요량: 남은 중반을 중반 속도로 + 마지막 1/3을 최고 스퍼트로
  const lateNeed = ((burn(vMax, true) * (D / 3)) / Math.max(1, vMax)) * 1;
  const needAt = (pos: number) =>
    ((burn(vMid, false) * Math.max(0, lateStart - pos)) / Math.max(1, vMid) + lateNeed) *
    CONSERVE.factor;

  // 회복·디버프(판정 시작 전 한 위치에서 발동: 디버프 먼저)
  const amount = (table: Readonly<Record<string, number>> | undefined) =>
    Object.entries(table ?? {}).reduce(
      (n, [rate, count]) => n + ((maxHp * Number(rate)) / 100) * Math.max(0, count),
      0,
    );
  const healTotal = amount(input.recoveries);
  const debuffTotal = amount(input.debuffs);
  const effectAt = Math.min(winStart, D * STAMINA_SIM.effectAt);

  const random =
    positionKeep === 'expected' ||
    temptation === 'expected' ||
    (downhill === 'expected' && slopes.some((x) => x.grade < 0 && x.start < lateStart));
  const samples = random ? Math.max(1, input.samples ?? STAMINA_SIM.samples) : 1;

  return {
    D,
    base,
    st,
    styleKey,
    accelStyle: style.accel,
    distAccel,
    safety,
    maxHp,
    vEarly,
    vMid,
    vLate,
    vMax,
    vMin,
    burn,
    needAt,
    winStart,
    winEnd,
    lateStart,
    earlyEnd,
    effectAt,
    slopes,
    slopeAt,
    uphillCut,
    duelCoef,
    duelEligible,
    duelBonus,
    fullEligible,
    adjustCost,
    adjustSpeed,
    leadCost,
    leadSpeed,
    positionKeep,
    downhill,
    temptation,
    downEnter,
    healTotal,
    debuffTotal,
    samples,
  };
}
type RaceModel = ReturnType<typeof raceModel>;

// ─── 구간별 달리기 ─────────────────────────────────────

const S = STAMINA_SIM;

const accelOf = (M: RaceModel, r: Run, sl: SlopeAt, phase: 0 | 1 | 2) =>
  (sl && sl.grade > 0 ? 0.0004 : 0.0006) *
    Math.sqrt(500 * M.st.power) *
    M.accelStyle[phase] *
    M.distAccel +
  (r.startDash ? 24 : 0);

/** dt초 뒤의 속도 */
const step = (M: RaceModel, r: Run, target: number, accel: number, decel: number, dt: number) => {
  const v =
    r.speed < target
      ? Math.min(r.speed + accel * dt, target)
      : Math.max(r.speed + decel * dt, target);
  return r.startDash ? Math.min(v, M.base * 0.85) : Math.max(v, M.vMin);
};

const markHp = (r: Run) => {
  r.minHp = Math.min(r.minHp, r.hp);
  if (r.hp < 0) r.exhausted = true;
};

/** 2/3 지점 전까지 달린다: until 위치 또는 seconds 초 */
function runEarly(M: RaceModel, r: Run, until: number, seconds: number, boost: number, rand: Draw) {
  const { base, vEarly, vMid, earlyEnd, slopes, slopeAt, uphillCut, burn, downhill, downEnter } = M;
  let t = 0;
  while (r.pos < until - 1e-6 && t < seconds - 1e-9) {
    const sl = slopeAt(r.pos);
    // 내리막 모드(1초마다 판정, 경사가 끊기면 해제)
    const downIdx = sl && sl.grade < 0 ? slopes.indexOf(sl) : -1;
    if (downIdx !== r.downSlope) {
      r.downSlope = downIdx;
      r.downActive = false;
      r.downClock = 0;
    }
    if (r.temptAt != null && r.pos >= r.temptAt && r.temptLeft === 0) {
      r.temptLeft = S.temptationSeconds;
      r.temptAt = null;
    }
    const phase = r.pos < earlyEnd ? 0 : 1;
    const down = r.downActive && sl ? Math.abs(sl.grade) / 10 + 0.3 : 0;
    const target = Math.max(1, (phase === 0 ? vEarly : vMid) + boost - uphillCut(sl) + down);
    let dt = Math.min(S.dt, seconds - t);
    const v0 = step(M, r, target, accelOf(M, r, sl, phase), phase === 0 ? -1.2 : -0.8, dt);
    dt = Math.min(dt, (until - r.pos) / Math.max(1, v0));
    if (dt <= 1e-9) break;
    const v = step(M, r, target, accelOf(M, r, sl, phase), phase === 0 ? -1.2 : -0.8, dt);
    const mult = (r.temptLeft > 0 ? S.temptationHp : 1) * (r.downActive && sl ? S.downhillHp : 1);
    r.hp -= burn(v, false) * mult * dt;
    r.speed = v;
    r.pos = Math.min(until, r.pos + v * dt);
    markHp(r);
    t += dt;
    if (r.temptLeft > 0) r.temptLeft = Math.max(0, r.temptLeft - dt);
    if (r.startDash && r.speed >= base * 0.85 - 1e-6) r.startDash = false;
    if (downIdx >= 0 && downhill === 'expected') {
      const before = Math.floor(r.downClock);
      r.downClock += dt;
      for (let k = before; k < Math.floor(r.downClock); k++)
        r.downActive = r.downActive
          ? rand(STREAM.downhill) >= S.downhillExit
          : rand(STREAM.downhill) < downEnter;
    }
  }
}

/** 2/3 지점부터 결승까지 */
function runLate(M: RaceModel, r: Run, spurtFrom: number, spurtSpeed: number, isMax: boolean) {
  const { D, vLate, vMax, slopeAt, uphillCut, burn, duelEligible, duelBonus, fullEligible } = M;
  let guard = 0;
  while (r.pos < D - 1e-6 && guard++ < 100000) {
    if (r.hp < 0) r.exhausted = true;
    const sl = slopeAt(r.pos);
    const inSpurt = r.pos >= spurtFrom - 1e-6;
    if (isMax && inSpurt && r.speed >= vMax - 1e-6) {
      if (duelEligible) r.duel = true;
      if (fullEligible) r.full = true;
    }
    const target = Math.max(
      1,
      (inSpurt ? spurtSpeed : vLate) + (r.duel ? duelBonus : 0) - uphillCut(sl),
    );
    const accel = accelOf(M, r, sl, 2);
    const fullAccel = r.full ? (accel * 0.068) / (D / 1000) ** 1.5 : 0;
    let dt = S.dt;
    let v = step(M, r, target, accel, -1, dt);
    let move = Math.max(1, v + r.extra + fullAccel * dt);
    dt = Math.min(dt, (D - r.pos) / move);
    if (!inSpurt && spurtFrom > r.pos) dt = Math.min(dt, (spurtFrom - r.pos) / move);
    if (dt <= 1e-9) break;
    v = step(M, r, target, accel, -1, dt);
    r.extra += fullAccel * dt;
    move = Math.max(1, v + r.extra);
    r.speed = v;
    r.hp -= burn(move, true) * dt;
    r.pos = Math.min(D, r.pos + move * dt);
    markHp(r);
  }
  return !r.exhausted && r.hp >= 0;
}

/** 종반 시작 시점의 라스트 스퍼트 계획(최고 속도가 안 되면 0.1m/s 단위 후보 중 고른다) */
function planSpurt(M: RaceModel, hp: number, rand: Draw) {
  const { D, lateStart, vLate, vMax, burn, st } = M;
  const left = D - lateStart;
  const paid = Math.max(0, left - S.spurtTail);
  const perM = (v: number) => burn(v, true) / Math.max(1, v);
  const cruise = perM(vLate) * paid;
  const reach = (v: number) => {
    const extra = perM(v) - perM(vLate);
    return extra <= 1e-9 ? left : (hp - cruise) / extra + S.spurtTail;
  };
  if (reach(vMax) >= left) return { speed: vMax, from: lateStart, max: true };
  if (hp < cruise) return { speed: vLate, from: D, max: false };
  const options: { speed: number; from: number; time: number }[] = [];
  for (let k = Math.ceil(vLate * 10 - 1e-9); k <= Math.floor(vMax * 10 - 1e-9); k++) {
    const v = k / 10;
    if (v <= vLate + 1e-9) continue;
    const len = Math.min(left, Math.max(0, reach(v)));
    options.push({ speed: v, from: D - len, time: len / v + (left - len) / Math.max(1, vLate) });
  }
  if (options.length === 0) return { speed: vLate, from: D, max: false };
  options.sort((a, b) => a.time - b.time);
  // 지능에 따라 빠른 후보부터 받아들인다
  const accept = Math.min(1, (15 + 0.05 * st.wit) / 100);
  const pick = options.find(() => rand(STREAM.spurt) < accept) ?? options.at(-1)!;
  return { speed: pick.speed, from: pick.from, max: false };
}

/** 온존 판정 구간을 달린다. guard면 온존이 걸린 뒤 위치 잡기 조정을 하지 않는다 */
function runWindow(M: RaceModel, r: Run, guard: boolean, rand: Draw) {
  const {
    winEnd,
    needAt,
    safety,
    positionKeep,
    styleKey,
    adjustCost,
    adjustSpeed,
    leadCost,
    leadSpeed,
  } = M;
  let margin = r.hp - needAt(r.pos) * safety;
  let kept = false;
  let adjustCool = false;
  let leadCool = false;
  let adjusts = 0;
  let leads = 0;
  while (r.pos < winEnd - 1e-6) {
    const need = needAt(r.pos);
    margin = Math.min(margin, r.hp - need * safety);
    if (r.hp < need) kept = true;
    let boost = 0;
    if (positionKeep === 'expected') {
      if (!adjustCool && !(guard && kept) && rand(STREAM.adjust) < S.adjustChance) {
        r.hp -= adjustCost;
        boost += adjustSpeed;
        adjusts++;
        adjustCool = true;
      } else adjustCool = false;
      if (styleKey !== 'chase' && !leadCool && rand(STREAM.lead) < S.leadChance) {
        r.hp -= leadCost;
        boost += leadSpeed;
        leads++;
        leadCool = true;
      } else leadCool = false;
      markHp(r);
    }
    runEarly(M, r, winEnd, S.decision, boost, rand);
  }
  return { margin, kept, adjusts, leads };
}

// ─── 본체 ──────────────────────────────────────────────

/** 출발 상태. 흥분은 앞 1/3의 여덟 구간 가운데 한 곳에서 일어난다 */
function startRun(M: RaceModel, rand: Draw): Run {
  const sections = Array.from({ length: 8 }, (_, k) => (M.D * (k + 1)) / 24);
  return {
    pos: 0,
    hp: M.maxHp,
    minHp: M.maxHp,
    speed: S.startSpeed,
    extra: 0,
    startDash: true,
    exhausted: false,
    duel: false,
    full: false,
    temptLeft: 0,
    temptAt:
      M.temptation === 'expected'
        ? sections[Math.floor(rand(STREAM.temptation) * sections.length)]!
        : null,
    downSlope: -1,
    downActive: false,
    downClock: 0,
  };
}

/** 표본 하나를 출발부터 결승까지 달린다. draw는 (흐름, 순번) → 이 표본의 난수 */
function runSample(M: RaceModel, draw: (stream: number, k: number) => number) {
  let counters = [0, 0, 0, 0, 0];
  const rand: Draw = (stream) => draw(stream, counters[stream]!++);
  let r = startRun(M, rand);
  // 회복·디버프 전까지
  runEarly(M, r, M.effectAt, Infinity, 0, rand);
  r.hp -= M.debuffTotal;
  markHp(r);
  const heal = Math.min(M.healTotal, Math.max(0, M.maxHp - r.hp));
  r.hp += heal;
  runEarly(M, r, M.winStart, Infinity, 0, rand);
  const usable = r.hp;

  // 온존 판정 구간: 2초마다 판정, 위치 잡기. 여유(라인)는 위치 잡기를 끝까지 하는 경우로 보고,
  // 그 사이 온존이 걸리면 실제 진행은 온존이 걸린 뒤 위치 잡기 조정을 멈춘 경우로 다시 달린다.
  const trial = { ...r };
  const trialCounters = [...counters];
  const first = runWindow(M, trial, false, (stream) => draw(stream, trialCounters[stream]!++));
  let used = first;
  if (M.positionKeep === 'expected' && first.kept) {
    used = runWindow(M, r, true, rand);
  } else {
    r = trial;
    counters = trialCounters;
  }
  runEarly(M, r, M.lateStart, Infinity, 0, rand);

  const plan = planSpurt(M, r.hp, rand);
  const finished = runLate(M, r, plan.from, plan.speed, plan.max);
  return {
    heal,
    usable,
    margin: first.margin,
    minHp: r.minHp,
    adjusts: used.adjusts,
    leads: used.leads,
    finished,
    // 스퍼트는 종반 시작 시점의 계획으로 센다(끝까지 버티는지는 finishRate)
    spurted: plan.from < M.D,
    maxSpurt: plan.max,
    duel: r.duel,
    full: r.full,
  };
}

/** 온존 계산(GOAL-06) */
export function simulateStamina(input: StaminaInput): StaminaResult {
  const M = raceModel(input);
  const { samples, maxHp } = M;
  const draw = stratified(samples);
  let usable = 0;
  let margin = Infinity;
  let minHp = Infinity;
  let finished = 0;
  let spurted = 0;
  let maxSpurt = 0;
  let duel = 0;
  let full = 0;
  let healed = 0;
  let adjusts = 0;
  let leads = 0;

  for (let i = 0; i < samples; i++) {
    const one = runSample(M, (stream, k) => draw(i, stream, k));
    usable += one.usable / samples;
    healed += one.heal / samples;
    adjusts += one.adjusts / samples;
    leads += one.leads / samples;
    if (one.finished) finished += 1 / samples;
    if (one.spurted) spurted += 1 / samples;
    if (one.maxSpurt) maxSpurt += 1 / samples;
    if (one.duel) duel += 1 / samples;
    if (one.full) full += 1 / samples;
    margin = Math.min(margin, one.margin);
    minHp = Math.min(minHp, one.minHp);
  }

  const conserveLineHp = usable - margin;
  const finishLineHp = usable - minHp;
  const finishRate = finished;
  const verdict: StaminaVerdict =
    finishRate < 0.999
      ? 'short'
      : margin >= conserveLineHp * S.ampleRatio
        ? 'ample'
        : margin >= 0
          ? 'avoid'
          : 'finish';
  const round = (n: number) => Math.round(n);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    maxHp: round(maxHp),
    usableHp: round(usable),
    conserveLineHp: round(conserveLineHp),
    finishLineHp: round(finishLineHp),
    marginHp: round(margin),
    reachPct: conserveLineHp > 0 ? round1((usable / conserveLineHp) * 100) : 0,
    finishLinePct: conserveLineHp > 0 ? round1((finishLineHp / conserveLineHp) * 100) : 0,
    finishRate,
    verdict,
    safety: M.safety,
    lastSpurt: { rate: spurted, maxSpeedRate: maxSpurt },
    staminaDuel: {
      eligible: M.duelEligible,
      rate: duel,
      speedBonus: Math.round(M.duelBonus * 1000) / 1000,
      coefficient: M.duelCoef,
    },
    fullSpurt: { eligible: M.fullEligible, rate: full },
    recoveryHp: round(healed),
    wastedRecoveryHp: round(Math.max(0, M.healTotal - healed)),
    debuffHp: round(M.debuffTotal),
    temptationPct: Math.ceil(Math.min(100, (6.5 / Math.log10(0.1 * M.st.wit + 1)) ** 2)),
    positionAdjustments: round1(adjusts),
    secureLeads: round1(leads),
    correctedStats: M.st,
  };
}
