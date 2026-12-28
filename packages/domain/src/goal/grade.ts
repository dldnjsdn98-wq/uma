/** 스킬 등급과 근거(GOAL-03) */
import type { GradeReason, SkillGrade, SkillValuation } from '@uma/schema/goal';
import type { RunnerNeed } from './runner-needs.ts';
import { ZONE_KEYS } from './zones.ts';

/** 등급 경계(마신 환산 score) */
export const GRADE_THRESHOLDS = { core: 0.5, nice: 0.15 } as const;
/** 적합한 스킬 중 상위 몇 개까지 '핵심'으로 볼지(경계 미만이면 제외) */
export const CORE_TOP = 15;

/** 얻을 수 없는 이유(unobtainableReason) */
export type ObtainLimit = 'unique' | 'scenario' | null;

function baseGrade(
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
  coreRank: number | null,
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
  if (s.score >= GRADE_THRESHOLDS.core && coreRank != null && coreRank <= CORE_TOP) return 'core';
  if (s.score >= GRADE_THRESHOLDS.nice) return 'nice';
  return 'none';
}

/**
 * 스킬 등급. 순위가 있으면 다음은 최소 '핵심': 목표 주자의 고유·진화 발동에 필요한 스킬,
 * 대회 추천 스킬(공략이 있으면 공략 우선순위가 대신 정한다)
 */
export function gradeSkill(
  s: Parameters<typeof baseGrade>[0],
  o: {
    required: boolean;
    excluded: boolean;
    hasGuide: boolean;
    recommended: boolean;
    runnerNeeds: boolean;
    /** '핵심' 개수를 세는 순위(고를 수 없는 스킬을 뺀 순위, 그런 스킬은 null). 없으면 순위 그대로 */
    coreRank?: number | null;
  },
): SkillGrade {
  const g = baseGrade(
    s,
    o.required,
    o.excluded,
    o.hasGuide,
    o.coreRank === undefined ? s.rank : o.coreRank,
  );
  const raise = s.rank != null && (o.runnerNeeds || (!o.hasGuide && o.recommended));
  return raise && (g === 'nice' || g === 'none') ? 'core' : g;
}

/** 등급 근거(화면이 순서대로 보여 준다) */
export function reasonsFor(
  d: Omit<SkillValuation, 'grade' | 'reasons'>,
  o: {
    isRequired: boolean;
    isExcluded: boolean;
    /** 대회 추천 스킬 */
    recommended: boolean;
    limit: ObtainLimit;
    runner: boolean;
    /** 목표 주자의 고유·진화가 이 스킬을 요구함 */
    need: RunnerNeed | null;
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
  if (o.need && d.rank != null) r.push({ code: 'runner-trigger', ...o.need });
  if (o.guide && d.guideRank != null)
    r.push({ code: 'guide-priority', rank: d.guideRank, of: o.guide.of, source: o.guide.source });
  if (o.recommended && !o.guide) r.push({ code: 'guide' });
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
