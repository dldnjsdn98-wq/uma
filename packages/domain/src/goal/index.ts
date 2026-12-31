/**
 * 목표 프로필(GOAL-01~05): 목표 + 대회·코스·스킬 데이터 + 사용자 조정 → GoalProfile.
 * UI 없음, 순수 함수. 소비 작업은 GoalProfile과 evaluateBalance만 쓴다.
 */
import { normalizeText } from '@uma/core';
import type { Competition, Course, MarginsFile, SkillDetail } from '@uma/schema/data';
import type {
  BalanceRule,
  CourseAnalysis,
  Goal,
  GoalAdjustments,
  GoalProfile,
  RecoveryEstimate,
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
import { distanceType, type Pace, type RaceContext } from '../race/index.ts';
import { defaultBalanceRules } from './balance.ts';
import {
  analyzeCourse,
  estimateRecovery,
  recoveryTiming,
  REFERENCE_STATS,
  staminaCutGapPct,
  statProfile,
} from './course.ts';
import { gradeSkill, reasonsFor, type ObtainLimit } from './grade.ts';
import { runnerNeeds, type RunnerNeed } from './runner-needs.ts';
import type { StaminaInput } from './stamina.ts';
import { resolveTarget } from './target.ts';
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
import { skillZones, spanLength } from './zones.ts';

export { CORE_TOP, GRADE_THRESHOLDS } from './grade.ts';
export { resolveTarget, targetCourseKey, type ResolvedRace } from './target.ts';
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
    /** false = 한국 이름이 없는(미출시) 스킬. 알아볼 수 없어 핵심으로 고르지 않는다 */
    localized?: boolean;
  };

/** 얻을 수 없는 이유: 본체 고유·진화 / 시나리오 전용(비용 없음·인자 불가) / 없음 */
export function unobtainableReason(s: GoalSkill): ObtainLimit {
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

/** 코스 데이터와 목표의 각질 → 온존 계산 입력. 온존 계산 화면과 완성 주자 분석이 함께 쓴다 */
export const staminaInputOf = (
  course: Course,
  { pace, ...values }: Omit<StaminaInput, 'course' | 'pace'> & { pace: Goal['pace'] },
): StaminaInput => ({
  ...values,
  pace: toPace(pace),
  course: {
    distance: course.length,
    ground: course.terrain,
    statThresholds: course.statThresholds,
    // 코스 데이터의 경사는 만분율, 계산 입력은 %
    slopes: course.slopes.map((s) => ({ start: s.start, end: s.end, grade: s.slope / 10000 })),
  },
});

export const EMPTY_ADJUSTMENTS: GoalAdjustments = { required: [], excluded: [], weights: {} };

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

export interface BuildOptions {
  /** 평가기 직접 지정(테스트·시뮬레이터). 없으면 goal.valuator에 따라 수집값 → 휴리스틱 */
  valuator?: SkillValuator;
}

/** 필요 회복: 기준 스탯(직접 지정 → 공략 → 프리셋)으로 추정하고 공략의 온존 컷과 견준다 */
function recoveryFor(
  goal: Goal,
  data: GoalData,
  course: CourseAnalysis,
  pace: Pace,
): RecoveryEstimate {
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
  return cutPct > estimated.conservePct
    ? { ...estimated, requiredPct: cutPct, conservePct: cutPct }
    : estimated;
}

const defaultValuator = (goal: Goal, margins: MarginsFile | null): SkillValuator =>
  goal.valuator === 'auto' && margins
    ? chainValuators(createMarginsValuator(margins), createHeuristicValuator())
    : chainValuators(createHeuristicValuator());

/** 등급·순위를 매기기 전의 스킬 값 */
type Draft = Omit<SkillValuation, 'grade' | 'rank' | 'reasons'> & {
  /** 대회 추천 스킬 */
  recommended: boolean;
  limit: ObtainLimit;
  /** 목표 주자의 고유·진화 */
  runner: boolean;
  /** 목표 주자의 고유·진화가 이 스킬을 요구함 */
  need: RunnerNeed | null;
  /** 한국 이름이 없어 핵심으로 고르지 않는다(육성할 우마무스메의 고유·진화는 고른다) */
  unnamed: boolean;
};

interface DraftContext {
  race: RaceContext;
  conditions: ConditionContext;
  pace: Pace;
  course: CourseAnalysis;
  recovery: RecoveryEstimate;
  valuator: SkillValuator;
  details: GoalData['details'];
  weights: GoalAdjustments['weights'];
  /** 대회 추천 스킬 이름(정규화) */
  recommended: ReadonlySet<string>;
  /** 공략 우선순위: 스킬 id → 순위 */
  guidePriority: ReadonlyMap<string, number>;
  runnerSkillIds: ReadonlySet<string>;
  runnerNeeds: ReadonlyMap<string, RunnerNeed>;
}

/** 이 대회·각질·코스에서 발동할 수 있는 고유·진화의 효과가 요구하는 스킬 */
function needsOf(
  runnerSkillIds: ReadonlySet<string>,
  data: GoalData,
  ctx: ConditionContext,
  course: CourseAnalysis,
): Map<string, RunnerNeed> {
  const owned = data.skills.filter((s) => runnerSkillIds.has(s.id));
  return runnerNeeds(
    owned.map((s) => ({
      id: s.id,
      kind: s.rarity >= 6 ? 'evolution' : 'unique',
      groups: liveGroups(data.details.get(s.id)?.groups ?? [], ctx).filter(
        (g) => spanLength(skillZones([g], course)) > 0,
      ),
    })),
  );
}

/** 스킬 하나: 판정(DOM-06) → 발동 구간 → 평가기 값 × 가중치 */
function draftSkill(skill: GoalSkill, c: DraftContext): Draft {
  const { course, recovery } = c;
  const judgement = judgeSkill(skill, c.race, c.pace);
  const full = c.details.get(skill.id) ?? null;
  const live = full ? liveGroups(full.groups, c.conditions) : [];
  // 판정은 통과했는데 상세 묶음이 하나도 안 남으면(인덱스·상세 불일치) 원본을 쓴다
  const detail = full ? { groups: live.length > 0 ? live : full.groups } : null;
  const zones = detail ? skillZones(detail.groups, course) : [{ start: 0, end: course.distance }];
  const effects = analyzeEffects(detail, course.distance);
  const reachable = spanLength(zones) > 0;
  const suitable = isSuitable(judgement) && reachable;
  const v = suitable
    ? c.valuator.value(
        { ...skill, detail },
        { course, pace: c.pace, recovery, judgement, zones, effects },
      )
    : null;
  // chainValuators는 값을 낸 평가기 id를 source로 붙인다
  const source = v ? ((v as { source?: string }).source ?? c.valuator.id) : 'none';
  const weight = c.weights[skill.id] ?? 1;
  const value = v?.value ?? 0;
  const runner = c.runnerSkillIds.has(skill.id);
  const limit = runner ? null : unobtainableReason(skill);
  return {
    skillId: skill.id,
    judgement: { ...judgement },
    suitable,
    obtainable: limit == null,
    limit,
    runner,
    need: c.runnerNeeds.get(skill.id) ?? null,
    unnamed: skill.localized === false && !runner,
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
    recommended: c.recommended.has(normalizeText(skill.name)),
    guideRank: c.guidePriority.get(skill.id) ?? null,
  };
}

/** 순위를 매긴다. total은 순위가 있는 스킬 수 */
function rankDrafts(
  drafts: readonly Draft[],
  required: ReadonlySet<string>,
  excluded: ReadonlySet<string>,
) {
  // 순위 대상: 제외·금지 아님 + 적합(공략이 고른 스킬은 정적 판정과 상관없이: 공략 작성자의 판단)
  //   + (얻을 수 있음 또는 직접 필수 또는 공략 우선순위)
  const inGuide = (d: Draft) => d.guideRank != null;
  const rankable = (d: Draft) =>
    !excluded.has(d.skillId) &&
    d.judgement.verdict !== 'banned' &&
    (d.suitable || inGuide(d)) &&
    (d.obtainable || required.has(d.skillId) || inGuide(d));
  // 순서: 순위 대상 → 직접 필수 → 주자의 고유·진화에 필요 → 공략 우선순위(공략 순서) → 계산 가치
  const guideOrder = (d: Draft) => d.guideRank ?? Number.POSITIVE_INFINITY;
  const ordered = [...drafts].sort(
    (a, b) =>
      Number(rankable(b)) - Number(rankable(a)) ||
      Number(required.has(b.skillId)) - Number(required.has(a.skillId)) ||
      Number(b.need != null) - Number(a.need != null) ||
      (inGuide(a) || inGuide(b) ? guideOrder(a) - guideOrder(b) : 0) ||
      b.score - a.score ||
      Number(a.skillId) - Number(b.skillId),
  );
  let total = 0;
  let named = 0;
  const ranked = ordered.map((d) => ({
    ...d,
    rank: rankable(d) ? ++total : null,
    coreRank: rankable(d) && !d.unnamed ? ++named : null,
  }));
  return { ranked, total };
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
  const recovery = recoveryFor(goal, data, course, pace);
  const guidePriority = new Map(
    (data.guide?.prioritizedSkillIds ?? []).map((id, i) => [id, i + 1] as const),
  );
  const hasGuide = guidePriority.size > 0;
  const valuator = options.valuator ?? defaultValuator(goal, data.margins);
  const adj = goal.adjustments;
  const required = new Set(adj.required);
  const excluded = new Set(adj.excluded);
  const conditions = conditionContext(resolved.context, pace);
  const runnerSkillIds = new Set(data.runnerSkillIds ?? []);
  const draftContext: DraftContext = {
    race: resolved.context,
    conditions,
    pace,
    course,
    recovery,
    valuator,
    details: data.details,
    weights: adj.weights,
    recommended: new Set(
      (resolved.competition?.recommendedByStyle[String(pace === 'escape' ? 1 : pace)] ?? []).map(
        normalizeText,
      ),
    ),
    guidePriority,
    runnerSkillIds,
    runnerNeeds: needsOf(runnerSkillIds, data, conditions, course),
  };
  const { ranked, total } = rankDrafts(
    data.skills.map((skill) => draftSkill(skill, draftContext)),
    required,
    excluded,
  );
  const skills: SkillValuation[] = ranked.map((draft) => {
    const { recommended, limit, runner, need, unnamed: _, coreRank, ...d } = draft;
    const isRequired = required.has(d.skillId);
    const isExcluded = excluded.has(d.skillId);
    return {
      ...d,
      grade: gradeSkill(d, {
        required: isRequired,
        excluded: isExcluded,
        hasGuide,
        recommended,
        runnerNeeds: need != null,
        coreRank,
      }),
      reasons: reasonsFor(d, {
        isRequired,
        isExcluded,
        recommended,
        limit,
        runner,
        need,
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
      ...(goal.guideKey ? { guideKey: goal.guideKey } : {}),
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

/** 프로필에서 스킬 하나 찾기 */
export function valuationOf(profile: GoalProfile, skillId: string): SkillValuation | undefined {
  const i = profile.index[skillId];
  return i == null ? undefined : profile.skills[i];
}

/** 등급별 스킬(프로필 순서 유지) */
export function skillsByGrade(profile: GoalProfile, g: SkillGrade): SkillValuation[] {
  return profile.skills.filter((s) => s.grade === g);
}
