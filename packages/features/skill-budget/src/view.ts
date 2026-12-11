/** 화면용 값 만들기(순수) */
import type { BudgetPlan, Candidate, PickReason } from '@uma/domain/budget';
import type { SkillGrade } from '@uma/schema/goal';
import type { BadgeTone } from '@uma/ui';
import type { StoredRow } from './store.ts';

export const GRADE_TONE: Record<SkillGrade, BadgeTone> = {
  required: 'accent',
  core: 'ok',
  nice: 'neutral',
  none: 'neutral',
};

export const WHY_TONE: Record<PickReason, BadgeTone> = {
  required: 'accent',
  recovery: 'ok',
  acceleration: 'ok',
  guide: 'accent',
  value: 'neutral',
};

export interface PickRow {
  key: string;
  candidate: Candidate;
  why: PickReason;
}

/**
 * 추천 목록: 필수 → 균형 → 공략 우선 → 가치 순. 같은 이유 안에서는 공략 우선순위(있으면) → 가치 큰 순
 */
export function pickRows(plan: BudgetPlan | null, priority: readonly string[] = []): PickRow[] {
  if (!plan?.result.ok) return [];
  const r = plan.result;
  const order: Record<PickReason, number> = {
    required: 0,
    recovery: 1,
    acceleration: 2,
    guide: 3,
    value: 4,
  };
  const rank = new Map(priority.map((id, i) => [id, i]));
  const rankOf = (id: string) => rank.get(id) ?? Infinity;
  return r.items
    .map((c) => ({ key: c.key, candidate: c, why: r.why[c.key]! }))
    .sort(
      (a, b) =>
        order[a.why] - order[b.why] ||
        rankOf(a.candidate.id) - rankOf(b.candidate.id) ||
        (b.candidate.value ?? 0) - (a.candidate.value ?? 0),
    );
}

export interface CandidateRow {
  row: StoredRow;
  /** 습득 행은 후보가 없다 */
  candidate: Candidate | null;
  picked: boolean;
}

export function candidateRows(rows: readonly StoredRow[], plan: BudgetPlan | null): CandidateRow[] {
  const byKey = new Map(plan?.candidates.map((c) => [c.key, c]) ?? []);
  const picked = new Set(plan?.result.ok ? plan.result.items.map((c) => c.key) : []);
  return rows.map((row) => ({
    row,
    candidate: byKey.get(row.key) ?? null,
    picked: picked.has(row.key),
  }));
}

/** 점수 표시(소수 둘째 자리) */
export const fmtValue = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(2));
