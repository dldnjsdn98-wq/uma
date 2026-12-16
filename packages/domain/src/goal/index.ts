/**
 * 목표 프로필(GOAL-01~05): 목표 + 대회·코스·스킬 데이터 + 사용자 조정 → GoalProfile.
 * UI 없음, 순수 함수. 소비 작업은 GoalProfile과 evaluateBalance만 쓴다.
 */
import { normalizeText } from '@uma/core';
import type { Competition, Course, MarginsFile, SkillDetail } from '@uma/schema/data';
import type {
  BalanceRule,
  Goal,
  GoalAdjustments,
  GoalProfile,
  GoalTarget,
  GradeReason,
  SkillGrade,
  SkillValuation,
} from '@uma/schema/goal';
import {
  conditionContext,
  evaluateCondition,
  isSuitable,
  judgeSkill,
  parseCondition,
  type ConditionContext,
  type JudgeableSkill,
  type Term,
} from '../conditions/index.ts';
import { isOriginalUniqueOrEvolution } from '../event-rules/index.ts';
import {
  customRace,
  distanceType,
  raceContext,
  type Pace,
  type RaceContext,
} from '../race/index.ts';
import { defaultBalanceRules } from './balance.ts';
import {
  analyzeCourse,
  estimateRecovery,
  recoveryTiming,
  REFERENCE_STATS,
  staminaCutGapPct,
  statProfile,
} from './course.ts';
import {
  analyzeEffects,
  chainValuators,
  createHeuristicValuator,
  createMarginsValuator,
  isLateAccel,
  skillCategory,
  type SkillValuator,
  type ValuableSkill,
} from './valuators.ts';
import { skillZones, spanLength, ZONE_KEYS } from './zones.ts';

export * from './balance.ts';
export * from './course.ts';
export * from './valuators.ts';
export * from './zones.ts';
export * from './runner.ts';
export * from './stamina.ts';

/** 목표 계산에 쓰는 스킬(SkillEntry가 이 모양을 따른다) */
export type GoalSkill = JudgeableSkill &
  Omit<ValuableSkill, 'detail'> & {
    /** 구입 기본 비용(없으면 null). 없거나 생략하면 비용 조건은 보지 않는다 */
    cost?: number | null;
    factorEligible?: boolean;
  };

/** 얻을 수 없는 이유: 본체 고유·진화 / 시나리오 전용(비용 없음·인자 불가) / 없음 */
export function unobtainableReason(s: GoalSkill): 'unique' | 'scenario' | null {
  if (isOriginalUniqueOrEvolution(s)) return 'unique';
  if (!s.inherited && s.cost === null && s.factorEligible === false) return 'scenario';
  return null;
}

export interface GoalData {
  skills: readonly GoalSkill[];
  /** 스킬 상세(효과). 없으면 휴리스틱 값이 0 */
  details: ReadonlyMap<string, Pick<SkillDetail, 'groups'>>;
  competitions: readonly Competition[];
  /** 목표 코스 형상(없으면 거리 비율 추정) */
  course: Course | null;
  /** 목표 코스의 수집 마신차(없으면 null) */
  margins: MarginsFile | null;
  /** 레이스·직접 입력의 경기장 이름(코스 데이터에 없을 때) */
  trackName?: string | null;
  /** 레이스 목표의 레이스 이름(raceId를 목록에서 찾았을 때). 없으면 "경기장 거리m" */
  raceName?: string | null;
  /**
   * 필요 회복 계산의 기준 스탯(공략의 목표 스탯·스태미나 컷). 없으면 거리 구분 프리셋(REFERENCE_STATS)
   */
  referenceStats?: { stamina: number; guts: number } | null;
  /**
   * 목표 주자(runnerCardId) 카드가 가진 고유·진화 스킬 id. 본체 고유·진화라도 이 스킬은 얻을 수 있다고 본다
   */
  runnerSkillIds?: readonly string[] | null;
  /**
   * 목표 공략 값(`@uma/domain/guides`의 guideTargetsFor 결과가 이 모양을 따른다).
   * 우선순위 스킬이 있으면 그 순서가 순위·핵심 등급을 정하고, accelMin은 종반 가속 프리셋이 된다
   */
  guide?: GoalGuideInput | null;
}

/** 목표 공략 값 중 프로필이 쓰는 것(GuideTargets의 부분집합) */
export interface GoalGuideInput {
  guideKey: string;
  itemId: string;
  prioritizedSkillIds: readonly string[];
  prioritySource: 'guide' | 'lists';
  accelMin: number | null;
  stats?: { stamina: number | null; guts: number | null } | null;
  staminaCut?: number | null;
}

/**
 * 공략 값 → 필요 회복 기준 스탯. 스태미나는 공략 목표 스탯 → 온존 컷 순, 근성은 공략 값이 없으면
 * 거리 구분 프리셋. 공략에 스태미나 값이 없으면 null(프리셋을 쓴다)
 */
export function guideReferenceStats(
  guide: Pick<GoalGuideInput, 'stats' | 'staminaCut'> | null | undefined,
  distance: number,
): { stamina: number; guts: number } | null {
  const stamina = guide?.stats?.stamina ?? guide?.staminaCut ?? null;
  if (stamina == null) return null;
  return {
    stamina,
    guts: guide?.stats?.guts ?? REFERENCE_STATS[distanceType(distance)].guts,
  };
}

export const toPace = (p: Goal['pace']): Pace =>
  p === 'escape' ? 'escape' : (Number(p) as 1 | 2 | 3 | 4);

/** 등급 경계(마신 환산 score) */
export const GRADE_THRESHOLDS = { core: 0.5, nice: 0.15 } as const;
/** 적합한 스킬 중 상위 몇 개까지 '핵심'으로 볼지(경계 미만이면 제외) */
export const CORE_TOP = 15;

export const EMPTY_ADJUSTMENTS: GoalAdjustments = { required: [], excluded: [], weights: {} };

export interface ResolvedRace {
  context: RaceContext;
  profile: GoalProfile['race'];
  competition: Competition | null;
  /** 코스 데이터를 찾을 열쇠 */
  courseKey: string | null;
}

/** 목표 대상 → 레이스 값. 대회를 못 찾으면 null */
export function resolveTarget(
  target: GoalTarget,
  competitions: readonly Competition[],
  course: Course | null,
  trackName: string | null = null,
  raceName: string | null = null,
): ResolvedRace | null {
  if (target.kind === 'competition') {
    const c = competitions.find((x) => x.id === target.competitionId);
    if (!c) return null;
    return {
      context: raceContext(c),
      competition: c,
      courseKey: c.courseKey,
      profile: {
        name: c.name,
        competitionId: c.id,
        status: c.status,
        startKr: c.dates.krDate ?? c.dates.krEstimated ?? null,
        endKr: c.endKr,
        ground: c.ground,
        distance: c.distance,
        trackId: c.trackId,
        turn: c.turn || null,
        season: c.season || null,
        weather: c.weather || null,
        condition: c.condition || null,
        banned: c.banned,
        banPolicy: c.banPolicy,
      },
    };
  }
  if (target.kind === 'race') {
    if (!course) return null;
    const fields = {
      ground: course.terrain,
      distance: course.length,
      trackId: course.trackId,
      turn: course.turn,
      season: target.season,
      weather: target.weather,
      condition: target.condition,
      banned: [],
    };
    return {
      context: customRace(fields),
      competition: null,
      courseKey: course.courseKey,
      profile: {
        name: raceName ?? `${course.trackName} ${course.length}m`,
        competitionId: null,
        status: null,
        startKr: null,
        endKr: null,
        ...fields,
        turn: fields.turn || null,
        season: fields.season || null,
        weather: fields.weather || null,
        condition: fields.condition || null,
        banPolicy: null,
      },
    };
  }
  const t = target;
  const trackId = t.trackId ? String(t.trackId) : null;
  return {
    context: customRace({ ...t, trackId }),
    competition: null,
    courseKey: course?.courseKey ?? null,
    profile: {
      name: `${trackName ?? course?.trackName ?? ''} ${t.distance}m`.trim(),
      competitionId: null,
      status: null,
      startKr: null,
      endKr: null,
      ground: t.ground,
      distance: t.distance,
      trackId,
      turn: t.turn || null,
      season: t.season || null,
      weather: t.weather || null,
      condition: t.condition || null,
      banned: t.banned,
      banPolicy: null,
    },
  };
}

/** 목표가 쓰는 코스 키(대회·레이스). 직접 입력은 호출 쪽이 경기장·거리로 찾는다 */
export function targetCourseKey(
  target: GoalTarget,
  competitions: readonly Competition[],
): string | null {
  if (target.kind === 'competition')
    return competitions.find((c) => c.id === target.competitionId)?.courseKey ?? null;
  if (target.kind === 'race') return target.courseKey;
  return null;
}

const termText = (t: Term) => (t.kind === 'raw' ? t.text : `${t.key}${t.op}${t.value}`);

/** 조건식에서 이 레이스·각질로 정적으로 가능한 분기만 남긴다(모두 불가면 null) */
export function liveCondition(expr: string, ctx: ConditionContext): string | null {
  const ast = parseCondition(expr);
  const live = ast.branches.filter(
    (b) => evaluateCondition({ source: '', branches: [b] }, ctx).length > 0,
  );
  if (live.length === 0) return null;
  return live.length === ast.branches.length
    ? ast.source
    : live.map((b) => b.map(termText).join('&')).join('@');
}

/**
 * 상세의 조건 묶음 중 이 레이스·각질에서 발동할 수 있는 것만(분기도 줄인다).
 * 발동 구간·효과·조건 적합도를 불가능한 묶음으로 계산하지 않게 한다.
 */
export function liveGroups<G extends { precondition: string; condition: string }>(
  groups: readonly G[],
  ctx: ConditionContext,
): G[] {
  const out: G[] = [];
  for (const g of groups) {
    if (liveCondition(g.precondition, ctx) == null) continue;
    const condition = liveCondition(g.condition, ctx);
    if (condition != null) out.push({ ...g, condition });
  }
  return out;
}

function grade(
  s: {
    suitable: boolean;
    obtainable: boolean;
    score: number;
    rank: number | null;
    guideRank?: number | null;
  },
  required: boolean,
  excluded: boolean,
  hasGuide: boolean,
): SkillGrade {
  if (excluded) return 'none';
  if (required && (s.suitable || s.guideRank != null)) return 'required';
  // 공략이 있으면 공략 우선순위 스킬이 핵심, 나머지는 가치가 있어도 '있으면 좋음'까지
  if (hasGuide) {
    if (s.guideRank != null && s.rank != null) return 'core';
    if (!s.suitable || !s.obtainable) return 'none';
    return s.score >= GRADE_THRESHOLDS.nice ? 'nice' : 'none';
  }
  if (!s.suitable) return 'none';
  if (!s.obtainable) return 'none';
  if (s.score >= GRADE_THRESHOLDS.core && s.rank != null && s.rank <= CORE_TOP) return 'core';
  if (s.score >= GRADE_THRESHOLDS.nice) return 'nice';
  return 'none';
}

export interface BuildOptions {
  /** 평가기 직접 지정(테스트·시뮬레이터). 없으면 goal.valuator에 따라 수집값 → 휴리스틱 */
  valuator?: SkillValuator;
}

/**
 * 목표 프로필을 만든다(GOAL-03). 대회를 찾지 못하면 null.
 * 순서: 판정(DOM-06) → 발동 구간 → 평가기 값 × 가중치 → 순위 → 등급 → 균형 규칙.
 */
export function buildGoalProfile(
  goal: Goal,
  data: GoalData,
  options: BuildOptions = {},
): GoalProfile | null {
  const resolved = resolveTarget(
    goal.target,
    data.competitions,
    data.course,
    data.trackName,
    data.raceName,
  );
  if (!resolved) return null;
  const pace = toPace(goal.pace);
  const course = analyzeCourse(data.course, {
    distance: resolved.profile.distance,
    ground: resolved.profile.ground,
    turn: resolved.profile.turn,
    trackId: resolved.profile.trackId,
    trackName: data.course?.trackName ?? resolved.competition?.trackName ?? data.trackName ?? null,
  });
  const refStats = data.referenceStats ?? guideReferenceStats(data.guide, course.distance);
  const estimated = estimateRecovery(
    course.distance,
    pace,
    refStats ?? undefined,
    goal.conserveMode ?? 'normal',
  );
  // 공략이 온존 컷을 주면 기준 스태미나가 컷에 못 미치는 만큼은 회복이 필요하다(모델 추정과 큰 쪽)
  const cut = data.referenceStats ? null : (data.guide?.staminaCut ?? null);
  const cutPct =
    cut != null ? staminaCutGapPct(estimated.referenceStamina, cut, course.distance, pace) : 0;
  const recovery =
    cutPct > estimated.conservePct
      ? { ...estimated, requiredPct: cutPct, conservePct: cutPct }
      : estimated;
  const guidePriority = new Map(
    (data.guide?.prioritizedSkillIds ?? []).map((id, i) => [id, i + 1] as const),
  );
  const hasGuide = guidePriority.size > 0;
  const valuator =
    options.valuator ??
    (goal.valuator === 'auto' && data.margins
      ? chainValuators(createMarginsValuator(data.margins), createHeuristicValuator())
      : chainValuators(createHeuristicValuator()));
  const adj = goal.adjustments;
  const required = new Set(adj.required);
  const excluded = new Set(adj.excluded);
  const guide = new Set(
    (resolved.competition?.recommendedByStyle[String(pace === 'escape' ? 1 : pace)] ?? []).map(
      normalizeText,
    ),
  );

  const ctx = conditionContext(resolved.context, pace);
  const runnerOwn = new Set(data.runnerSkillIds ?? []);
  type Draft = Omit<SkillValuation, 'grade' | 'rank' | 'reasons'> & {
    guide: boolean;
    limit: 'unique' | 'scenario' | null;
    runner: boolean;
  };
  const drafts: Draft[] = data.skills.map((skill) => {
    const judgement = judgeSkill(skill, resolved.context, pace);
    const full = data.details.get(skill.id) ?? null;
    const live = full ? liveGroups(full.groups, ctx) : [];
    // 판정은 통과했는데 상세 묶음이 하나도 안 남으면(인덱스·상세 불일치) 원본을 쓴다
    const detail = full ? { groups: live.length > 0 ? live : full.groups } : null;
    const zones = detail ? skillZones(detail.groups, course) : [{ start: 0, end: course.distance }];
    const effects = analyzeEffects(detail, course.distance);
    const reachable = spanLength(zones) > 0;
    const suitable = isSuitable(judgement) && reachable;
    const v = suitable
      ? valuator.value({ ...skill, detail }, { course, pace, recovery, judgement, zones, effects })
      : null;
    // chainValuators는 값을 낸 평가기 id를 source로 붙인다
    const source = v ? ((v as { source?: string }).source ?? valuator.id) : 'none';
    const weight = adj.weights[skill.id] ?? 1;
    const value = v?.value ?? 0;
    return {
      skillId: skill.id,
      judgement: { ...judgement },
      suitable,
      obtainable: unobtainableReason(skill) == null || runnerOwn.has(skill.id),
      limit: runnerOwn.has(skill.id) ? null : unobtainableReason(skill),
      runner: runnerOwn.has(skill.id),
      category: skillCategory(effects, skill.harm),
      lateAccel: isLateAccel(effects, zones, course),
      recoveryPct: Math.max(0, Math.round(effects.healPct * 10) / 10),
      recoveryTiming: effects.healPct > 0 ? recoveryTiming(zones, recovery) : null,
      value,
      source,
      confidence: v?.confidence ?? 'none',
      weight,
      score: value * weight,
      zones,
      guide: guide.has(normalizeText(skill.name)),
      guideRank: guidePriority.get(skill.id) ?? null,
    };
  });

  // 순위 대상: 제외·금지 아님 + 적합(공략이 고른 스킬은 정적 판정과 상관없이: 공략 작성자의 판단)
  //   + (얻을 수 있음 또는 직접 필수 또는 공략 우선순위)
  const inGuide = (d: Draft) => d.guideRank != null;
  const rankable = (d: Draft) =>
    !excluded.has(d.skillId) &&
    d.judgement.verdict !== 'banned' &&
    (d.suitable || inGuide(d)) &&
    (d.obtainable || required.has(d.skillId) || inGuide(d));
  // 순서: 순위 대상 → 직접 필수 → 공략 우선순위(공략 순서) → 계산 가치
  const guideOrder = (d: Draft) => d.guideRank ?? Number.POSITIVE_INFINITY;
  const ordered = [...drafts].sort(
    (a, b) =>
      Number(rankable(b)) - Number(rankable(a)) ||
      Number(required.has(b.skillId)) - Number(required.has(a.skillId)) ||
      (inGuide(a) || inGuide(b) ? guideOrder(a) - guideOrder(b) : 0) ||
      b.score - a.score ||
      Number(a.skillId) - Number(b.skillId),
  );
  let rank = 0;
  const ranked = ordered.map((d) => ({ ...d, rank: rankable(d) ? ++rank : null }));
  const total = rank;
  const skills: SkillValuation[] = ranked.map(({ guide: isGuide, limit, runner, ...d }) => {
    const isRequired = required.has(d.skillId);
    const isExcluded = excluded.has(d.skillId);
    let g = grade(d, isRequired, isExcluded, hasGuide);
    // 대회 추천 스킬은 적합하고 얻을 수 있으면 최소 '핵심'(공략이 있으면 공략 우선순위가 대신 정한다)
    if (!hasGuide && isGuide && (g === 'nice' || g === 'none') && d.rank != null) g = 'core';
    return {
      ...d,
      grade: g,
      reasons: reasonsFor(d, {
        isRequired,
        isExcluded,
        isGuide,
        limit,
        runner,
        total,
        recovery: recovery.requiredPct,
        guide: hasGuide ? { of: guidePriority.size, source: data.guide!.prioritySource } : null,
      }),
    };
  });
  const index: Record<string, number> = {};
  skills.forEach((s, i) => (index[s.skillId] = i));
  const balance: BalanceRule[] =
    goal.balance ??
    defaultBalanceRules(course, pace, recovery, { accelMin: data.guide?.accelMin ?? null });
  return {
    schemaVersion: 1,
    goal: {
      id: goal.id,
      name: goal.name,
      target: goal.target,
      pace: goal.pace,
      runnerCardId: goal.runnerCardId,
    },
    race: resolved.profile,
    course,
    statProfile: statProfile(course, pace),
    recovery,
    valuator: { id: valuator.id, label: valuator.label, measured: valuator.measured },
    skills,
    index,
    balance,
    adjustments: adj,
    guide: data.guide
      ? {
          guideKey: data.guide.guideKey,
          itemId: data.guide.itemId,
          prioritySource: data.guide.prioritySource,
          skillCount: guidePriority.size,
          accelMin: data.guide.accelMin,
          referenceStamina: guideReferenceStats(data.guide, course.distance)?.stamina ?? null,
        }
      : null,
  };
}

function reasonsFor(
  d: Omit<SkillValuation, 'grade' | 'reasons'>,
  o: {
    isRequired: boolean;
    isExcluded: boolean;
    isGuide: boolean;
    limit: 'unique' | 'scenario' | null;
    runner: boolean;
    total: number;
    recovery: number;
    guide: { of: number; source: 'guide' | 'lists' } | null;
  },
): GradeReason[] {
  const r: GradeReason[] = [];
  const j = d.judgement;
  if (o.isRequired) r.push({ code: 'required-user' });
  if (o.isExcluded) r.push({ code: 'excluded' });
  if (j.verdict === 'banned') r.push({ code: 'banned' });
  else if (j.reason === 'penalty') r.push({ code: 'penalty' });
  else if (j.verdict === 'ng') r.push({ code: 'mismatch' });
  else if (!d.suitable) r.push({ code: 'no-zone' });
  if (o.limit && !o.isRequired) r.push({ code: o.limit });
  if (o.runner) r.push({ code: 'runner' });
  if (o.guide && d.guideRank != null)
    r.push({ code: 'guide-priority', rank: d.guideRank, of: o.guide.of, source: o.guide.source });
  if (o.isGuide && !o.guide) r.push({ code: 'guide' });
  if (d.suitable) {
    if (d.confidence === 'measured') r.push({ code: 'measured', lengths: d.value });
    else if (d.confidence === 'estimated') r.push({ code: 'estimated', lengths: d.value });
    if (d.recoveryPct > 0)
      r.push({
        code: 'recovery',
        pct: d.recoveryPct,
        requiredPct: o.recovery,
        ...(d.recoveryTiming ? { timing: d.recoveryTiming } : {}),
      });
    if (d.lateAccel) r.push({ code: 'late-accel' });
    if (d.weight !== 1) r.push({ code: 'weight', weight: d.weight });
    const dynamicKeys = j.unknownKeys.filter((k) => !ZONE_KEYS.has(k));
    if (j.verdict === 'dynamic' && dynamicKeys.length > 0)
      r.push({ code: 'dynamic', keys: dynamicKeys });
    if (d.rank != null) r.push({ code: 'rank', rank: d.rank, of: o.total });
  }
  return r;
}

/** 프로필에서 스킬 하나 찾기 */
export function valuationOf(profile: GoalProfile, skillId: string): SkillValuation | undefined {
  const i = profile.index[skillId];
  return i == null ? undefined : profile.skills[i];
}

/** 등급별 스킬(프로필 순서 유지) */
export function skillsByGrade(profile: GoalProfile, g: SkillGrade): SkillValuation[] {
  return profile.skills.filter((s) => s.grade === g);
}
