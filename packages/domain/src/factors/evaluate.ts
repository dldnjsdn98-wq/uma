/**
 * 인자 분류·판정(FAC-08·09, 현행 factor-engine 규칙).
 * 대회·각질은 목표(GoalProfile)에서 오고, 스킬 조건 판정은 주입한 `judge`(보통 domain/conditions)를 쓴다.
 * 수치는 없고 상태(통과/미달/확인 필요)와 종류·별 합계만 낸다. 목표 적합 점수는 score.ts.
 */
import type {
  FactorCategory,
  FactorCriteria,
  FactorEntry,
  FactorIndividual,
} from '@uma/schema/factors';
import { FACTOR_CATEGORIES } from '@uma/schema/factors';
import type { JudgeableSkill, SkillJudgement } from '../conditions/index.ts';
import { distanceTypeId, type RunningStyle } from '../race/index.ts';
import { normalizeFactorName, type FactorCatalog, type FactorCatalogEntry } from './catalog.ts';
import { isValidStars, mergeFactors } from './parse.ts';

/** 평가에 쓰는 레이스 값. 목표가 없으면 race = null(모든 조건 미확인) */
export interface FactorRace {
  ground: number | null;
  distance: number | null;
  trackId: number | string | null;
  trackName?: string | null;
  turn: number | null;
  season: number | null;
  weather: number | null;
  condition: number | null;
  /** 대회 조건 확정 여부(레이스·직접 입력은 확정으로 본다) */
  status: 'confirmed' | 'estimated' | null;
}

export interface FactorContext {
  race: FactorRace | null;
  /** 조건 판정용 각질(대도주는 도주) */
  style: RunningStyle | null;
  /** 스킬 정적 판정. null = 판단할 수 없음(목표 없음) */
  judge: (skill: JudgeableSkill) => SkillJudgement | null;
}

export type FactorRowStatus = 'valid' | 'mismatch' | 'pending';
export type FactorStatus = 'pass' | 'fail' | 'pending';
export type AptitudeGroup = 'ground' | 'distance' | 'style';

export const APTITUDE_GROUPS: Record<AptitudeGroup, readonly string[]> = {
  ground: ['잔디', '더트'],
  distance: ['단거리', '마일', '중거리', '장거리'],
  style: ['도주', '선행', '선입', '추입'],
};

/** 행 판정 근거. 문장은 describeRowReason */
export type FactorRowReason =
  | { code: 'unreviewed' }
  | { code: 'unclassified' }
  | { code: 'aptitude-unknown'; group: AptitudeGroup }
  | { code: 'aptitude'; group: AptitudeGroup; selected: string; factor: string; valid: boolean }
  | { code: 'aptitude-name' }
  | {
      code: 'skill';
      verdict: SkillJudgement['verdict'];
      reason: SkillJudgement['reason'];
      /** 불일치일 때 조건식에 나온 항목의 현재 값('계절: 여름' …) */
      selection: readonly string[];
    }
  | { code: 'no-goal' }
  | { code: 'awakening-unknown' }
  | { code: 'custom' }
  | { code: 'unconditional' }
  | { code: 'note'; text: string }
  | { code: 'unverified' };

export interface CourseFit {
  valid: boolean;
  unknown: boolean;
  banned?: boolean;
  reason: FactorRowReason;
}

export interface ClassifiedFactor extends FactorEntry {
  category: FactorCategory;
  /** 사용자 분류인지 */
  customCategory: boolean;
  status: FactorRowStatus;
  reason: FactorRowReason;
  courseFit: CourseFit | null;
  /** 사전 항목(없으면 미등록 이름) */
  known: FactorCatalogEntry | undefined;
}

export interface CategorySummary {
  types: number;
  stars: number;
  unknownStars: number;
}

export type FactorReason =
  | {
      code: 'min';
      kind: 'skills' | 'hidden';
      actual: number;
      min: number;
      pending: boolean;
      /** 채울 수도 있는 줄 가운데 사용자가 확인하거나 고쳐야 하는 것이 있는지 */
      toConfirm: boolean;
      /** 전체 목록을 아직 확인하지 않아 빠진 인자가 있을 수 있는지 */
      incomplete: boolean;
    }
  | { code: 'required-missing'; name: string; stars: number }
  | { code: 'required-unreviewed'; name: string }
  | { code: 'required-stars'; name: string }
  | { code: 'required-row'; name: string; reason: FactorRowReason }
  | { code: 'incomplete' }
  /** count = 확인 필요인 행 모두, toConfirm = 그 가운데 사용자가 확인하거나 고쳐야 하는 행(D505) */
  | { code: 'uncertain'; count: number; toConfirm: number }
  | { code: 'empty' }
  | { code: 'estimated-race' }
  | { code: 'no-goal' }
  | { code: 'ok' };

export interface FactorEvaluation {
  id: string;
  name: string;
  rows: ClassifiedFactor[];
  summary: Record<FactorCategory, CategorySummary>;
  counts: Record<FactorRowStatus, number>;
  /** 유효 흰 인자(스킬) 종류 수. 녹인자는 넣지 않는다 */
  skills: number;
  /** 확인한 히든 종류 수 */
  hidden: number;
  status: FactorStatus;
  reasons: FactorReason[];
  duplicates: number;
}

const COLOR: readonly FactorCategory[] = ['stat', 'aptitude', 'unique'];
const isCategory = (c: unknown): c is FactorCategory =>
  typeof c === 'string' && (FACTOR_CATEGORIES as readonly string[]).includes(c);

/** 적인자·유전자 적성이 목표와 맞는지 */
export function aptitudeFit(name: string, ctx: FactorContext): CourseFit {
  const race = ctx.race;
  const values: Record<AptitudeGroup, number | null> = {
    ground: race?.ground ?? null,
    distance: race?.distance && race.distance > 0 ? distanceTypeId(race.distance) : null,
    style: ctx.style,
  };
  const key = normalizeFactorName(name);
  for (const group of ['ground', 'distance', 'style'] as const) {
    const names = APTITUDE_GROUPS[group];
    const index = names.findIndex((n) => normalizeFactorName(n) === key);
    if (index < 0) continue;
    const v = values[group];
    const selected = v ? names[v - 1] : undefined;
    if (!selected)
      return { valid: true, unknown: true, reason: { code: 'aptitude-unknown', group } };
    const valid = index === v! - 1;
    return {
      valid,
      unknown: false,
      reason: { code: 'aptitude', group, selected, factor: name, valid },
    };
  }
  return { valid: true, unknown: true, reason: { code: 'aptitude-name' } };
}

const SEASONS = ['미확인', '봄', '여름', '가을', '겨울', '봄(5)'];
const WEATHERS = ['미확인', '맑음', '흐림', '비', '눈'];
const STYLES = ['미확인', '도주', '선행', '선입', '추입'];
const CONDITIONS = ['미확인', '양호', '다습', '포화', '불량'];

/** 불일치 사유에 붙일 현재 선택값(스킬 조건식에 나온 항목만) */
function selection(skill: JudgeableSkill, ctx: FactorContext): string[] {
  const r = ctx.race;
  if (!r) return [];
  const text = JSON.stringify(skill.conditionGroups);
  const labels: [string, string, string][] = [
    ['season', '계절', SEASONS[r.season ?? 0] ?? '미확인'],
    ['weather', '날씨', WEATHERS[r.weather ?? 0] ?? '미확인'],
    ['track_id', '경기장', String(r.trackName || r.trackId || '미확인')],
    ['distance_type', '거리', `${r.distance}m`],
    ['course_distance', '거리', `${r.distance}m`],
    ['running_style', '각질', STYLES[ctx.style ?? 0] ?? '미확인'],
    ['ground_type', '마장', r.ground === 1 ? '잔디' : '더트'],
    ['ground_condition', '경기장 상태', CONDITIONS[r.condition ?? 0] ?? '미확인'],
    ['rotation', '방향', r.turn === 1 ? '우' : r.turn === 2 ? '좌' : '미확인'],
  ];
  return [...new Set(labels.filter(([k]) => text.includes(k)).map(([, l, v]) => `${l}: ${v}`))];
}

function skillFit(skill: JudgeableSkill, ctx: FactorContext, explain = true): CourseFit {
  const j = ctx.judge(skill);
  if (!j) return { valid: true, unknown: true, reason: { code: 'no-goal' } };
  const valid = j.verdict === 'ok' || j.verdict === 'dynamic';
  return {
    valid,
    unknown: j.verdict === 'dynamic',
    banned: j.verdict === 'banned',
    reason: {
      code: 'skill',
      verdict: j.verdict,
      reason: j.reason,
      selection: explain && j.verdict === 'ng' ? selection(skill, ctx) : [],
    },
  };
}

/** 마장·거리·각질·스킬 조건 적합(해당 없는 분류는 null) */
export function factorCourseFit(
  row: Pick<FactorEntry, 'name' | 'category' | 'colorCategory'>,
  catalog: FactorCatalog,
  ctx: FactorContext,
): CourseFit | null {
  const known = catalog.get(row.name);
  const category =
    row.category ??
    (row.colorCategory && COLOR.includes(row.colorCategory) ? row.colorCategory : known?.category);
  if (category === 'aptitude') return aptitudeFit(row.name, ctx);
  if (category === 'gene' && known?.aptitude) return aptitudeFit(known.aptitude, ctx);
  if ((category === 'skill' || category === 'unique') && known?.skill)
    return skillFit(known.skill, ctx);
  if (category === 'awakening' && (known?.hintSkillIds.length || known?.hintSkillName)) {
    const skill =
      (known.hintSkillIds[0] && catalog.skill(known.hintSkillIds[0])) ||
      (known.hintSkillName ? catalog.get(known.hintSkillName)?.skill : undefined);
    // 힌트 스킬 사유에는 선택값을 붙이지 않는다(현행과 같음)
    return skill
      ? skillFit(skill, ctx, false)
      : { valid: true, unknown: true, reason: { code: 'awakening-unknown' } };
  }
  return null;
}

const reviewedOk = (r: FactorEntry) => r.reviewed && isValidStars(r.stars) && !r.conflict;

/**
 * 사용자가 확인하거나 고치면 풀리는 확인 필요인지(D505).
 * 나머지는 이름과 별을 확인했어도 발동이 경기 상황에 달렸거나 효과를 몰라 남는다.
 */
const TO_CONFIRM: readonly FactorRowReason['code'][] = [
  'unreviewed',
  'unclassified',
  'aptitude-name',
];
const needsConfirm = (r: ClassifiedFactor) =>
  r.status === 'pending' &&
  (TO_CONFIRM.includes(r.reason.code) ||
    // 적인자로 잘못 분류한 스킬은 행의 사유가 스킬 조건이라 적성 이름 문제가 가려진다
    r.courseFit?.reason.code === 'aptitude-name');

/** 행 판정. 확인(이름·별)되고 충돌이 없을 때만 판정한다 */
function judgeRow(
  row: FactorEntry,
  category: FactorCategory,
  custom: boolean,
  known: FactorCatalogEntry | undefined,
  courseFit: CourseFit | null,
  ctx: FactorContext,
): { status: FactorRowStatus; reason: FactorRowReason } {
  if (!reviewedOk(row)) return { status: 'pending', reason: { code: 'unreviewed' } };
  if (category === 'unclassified') return { status: 'pending', reason: { code: 'unclassified' } };
  if (courseFit && !courseFit.valid) return { status: 'mismatch', reason: courseFit.reason };
  if (known?.skill) {
    const fit = skillFit(known.skill, ctx);
    return {
      status: !fit.valid ? 'mismatch' : fit.unknown ? 'pending' : 'valid',
      reason: fit.reason,
    };
  }
  if (courseFit?.unknown) return { status: 'pending', reason: courseFit.reason };
  if (custom) return { status: 'pending', reason: { code: 'custom' } };
  if (known?.verified && known.unconditional)
    return { status: 'valid', reason: { code: 'unconditional' } };
  return {
    status: 'pending',
    reason: known?.note ? { code: 'note', text: known.note } : { code: 'unverified' },
  };
}

/** 인자 한 줄 분류·판정 */
export function classifyFactor(
  row: FactorEntry,
  catalog: FactorCatalog,
  ctx: FactorContext,
): ClassifiedFactor {
  const known = catalog.get(row.name);
  const custom = isCategory(row.category);
  const category: FactorCategory = custom
    ? row.category!
    : row.colorCategory && COLOR.includes(row.colorCategory)
      ? row.colorCategory
      : (known?.category ?? 'unclassified');
  const courseFit = factorCourseFit(row, catalog, ctx);
  const { status, reason } = judgeRow(row, category, custom, known, courseFit, ctx);
  return { ...row, category, customCategory: custom, status, reason, courseFit, known };
}

/** 분류별 종류 수·별 합계 */
function summarize(rows: readonly ClassifiedFactor[]): Record<FactorCategory, CategorySummary> {
  const summary = Object.fromEntries(
    FACTOR_CATEGORIES.map((c) => [c, { types: 0, stars: 0, unknownStars: 0 }]),
  ) as Record<FactorCategory, CategorySummary>;
  for (const r of rows) {
    const s = summary[r.category];
    s.types++;
    if (isValidStars(r.stars)) s.stars += r.stars;
    else s.unknownStars++;
  }
  return summary;
}

/** 개체 판정에 더하는 근거 하나. 근거 중 하나라도 fail이면 미달, 아니면 pending이면 확인 필요 */
interface Finding {
  outcome: 'fail' | 'pending';
  reason: FactorReason;
}

/** 최소 유효 스킬·확인 히든. 아직 확인 안 한 행으로 채울 수 있으면 확인 필요 */
function checkMinimums(
  rows: readonly ClassifiedFactor[],
  complete: boolean,
  actuals: { skills: number; hidden: number },
  criteria: FactorCriteria,
): Finding[] {
  const mayBeSkill = (r: ClassifiedFactor) =>
    r.status === 'pending' && (r.category === 'skill' || r.category === 'unclassified');
  const mayBeHidden = (r: ClassifiedFactor) =>
    r.category === 'unclassified' || (r.category === 'hidden' && !reviewedOk(r));
  const out: Finding[] = [];
  for (const [kind, actual, min, possible] of [
    ['skills', actuals.skills, criteria.minSkills, mayBeSkill],
    ['hidden', actuals.hidden, criteria.minHidden, mayBeHidden],
  ] as const) {
    if (actual >= min) continue;
    const candidates = rows.filter(possible);
    const pending = actual + candidates.length >= min || !complete;
    const toConfirm = candidates.some(needsConfirm);
    out.push({
      outcome: pending ? 'pending' : 'fail',
      reason: { code: 'min', kind, actual, min, pending, toConfirm, incomplete: !complete },
    });
  }
  return out;
}

/** 조건 인자 하나. 통과면 null */
function checkRequired(
  req: FactorCriteria['required'][number],
  rows: readonly ClassifiedFactor[],
  complete: boolean,
  catalog: FactorCatalog,
): Finding | null {
  const { name } = req;
  const key = normalizeFactorName(catalog.get(name)?.name ?? name);
  const row = rows.find((r) => normalizeFactorName(r.name) === key);
  if (!row) {
    const mayExist = !complete || rows.some((r) => !r.reviewed || r.category === 'unclassified');
    return {
      outcome: mayExist ? 'pending' : 'fail',
      reason: { code: 'required-missing', name, stars: req.stars },
    };
  }
  if (!reviewedOk(row))
    return { outcome: 'pending', reason: { code: 'required-unreviewed', name } };
  if (row.stars! < req.stars) return { outcome: 'fail', reason: { code: 'required-stars', name } };
  if (row.status === 'valid') return null;
  return {
    outcome: row.status === 'mismatch' ? 'fail' : 'pending',
    reason: { code: 'required-row', name, reason: row.reason },
  };
}

/** 개체 하나를 기준으로 판정한다(FAC-08) */
export function evaluateIndividual(
  individual: Pick<FactorIndividual, 'id' | 'name' | 'complete' | 'factors'>,
  opts: { catalog: FactorCatalog; ctx: FactorContext; criteria: FactorCriteria },
): FactorEvaluation {
  const { catalog, ctx, criteria } = opts;
  const { complete } = individual;
  const merged = mergeFactors(individual.factors ?? [], catalog);
  const rows = merged.factors.map((f) => classifyFactor(f, catalog, ctx));
  const counts: Record<FactorRowStatus, number> = { valid: 0, mismatch: 0, pending: 0 };
  for (const r of rows) counts[r.status]++;
  const skills = rows.filter((r) => r.category === 'skill' && r.status === 'valid').length;
  const hidden = rows.filter((r) => r.category === 'hidden' && reviewedOk(r)).length;

  const findings = checkMinimums(rows, complete, { skills, hidden }, criteria);
  for (const req of criteria.required) {
    const f = checkRequired(req, rows, complete, catalog);
    if (f) findings.push(f);
  }
  const pend = (reason: FactorReason) => findings.push({ outcome: 'pending', reason });
  if (!complete) pend({ code: 'incomplete' });
  if (counts.pending)
    pend({
      code: 'uncertain',
      count: counts.pending,
      toConfirm: rows.filter(needsConfirm).length,
    });
  if (!rows.length) pend({ code: 'empty' });
  if (!ctx.race) pend({ code: 'no-goal' });
  else if (ctx.race.status !== 'confirmed') pend({ code: 'estimated-race' });

  const failed = findings.some((f) => f.outcome === 'fail');
  return {
    id: individual.id,
    name: individual.name,
    rows,
    summary: summarize(rows),
    counts,
    skills,
    hidden,
    status: failed ? 'fail' : findings.length ? 'pending' : 'pass',
    reasons: findings.length ? findings.map((f) => f.reason) : [{ code: 'ok' }],
    duplicates: merged.duplicates,
  };
}

export type CompareGroup = 'all' | 'some' | 'single';

export interface CompareRow {
  name: string;
  group: CompareGroup;
  /** 개체 id → 값(없으면 그 개체에 없음) */
  values: Record<
    string,
    { stars: FactorEntry['stars']; status: FactorRowStatus; reviewed: boolean; conflict: boolean }
  >;
}

/** 나란히 비교(FAC-09): 인자 × 개체. 모두 공통 → 일부 공통 → 개체 단독, 같은 그룹은 가나다순 */
export function compareIndividuals(evaluations: readonly FactorEvaluation[]): CompareRow[] {
  const map = new Map<string, { name: string; values: CompareRow['values'] }>();
  for (const e of evaluations)
    for (const row of e.rows) {
      const key = normalizeFactorName(row.name);
      let entry = map.get(key);
      if (!entry) map.set(key, (entry = { name: row.name, values: {} }));
      entry.values[e.id] = {
        stars: row.stars,
        status: row.status,
        reviewed: row.reviewed,
        conflict: row.conflict === true,
      };
    }
  const order: Record<CompareGroup, number> = { all: 0, some: 1, single: 2 };
  return [...map.values()]
    .map((r): CompareRow => {
      const n = Object.keys(r.values).length;
      const group: CompareGroup =
        evaluations.length > 1 && n === evaluations.length ? 'all' : n === 1 ? 'single' : 'some';
      return { ...r, group };
    })
    .sort((a, b) => order[a.group] - order[b.group] || a.name.localeCompare(b.name, 'ko'));
}
