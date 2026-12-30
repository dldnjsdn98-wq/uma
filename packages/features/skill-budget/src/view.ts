/** 화면용 값 만들기(순수) */
import {
  MAX_POINTS,
  type BudgetPlan,
  type Candidate,
  type ExcludeReason,
  type PickReason,
} from '@uma/domain/budget';
import type { IconName } from '@uma/schema';
import type { SkillGrade } from '@uma/schema/goal';
import type { BadgeTone } from '@uma/ui';
import { m } from './messages.ts';
import type { RunnerTrigger } from './model.ts';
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
  /** 목표 주자의 고유·진화 발동에 필요해서 우선 구매인 스킬 */
  trigger: RunnerTrigger | null;
}

/**
 * 추천 목록: 필수 → 균형 → 공략 우선 → 가치 순. 같은 이유 안에서는 공략 우선순위(있으면) → 가치 큰 순
 */
export function pickRows(
  plan: BudgetPlan | null,
  priority: readonly string[] = [],
  triggers: ReadonlyMap<string, RunnerTrigger> = new Map(),
): PickRow[] {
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
    .map((c) => {
      const why = r.why[c.key]!;
      const trigger = why === 'required' ? (triggers.get(c.id) ?? null) : null;
      return { key: c.key, candidate: c, why, trigger };
    })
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

/** 스킬 분류(SPB-03): 계승 / 레어 / 패시브 / 회복 / 일반. 위에서부터 먼저 맞는 것 */
export type SkillClass = 'inherited' | 'rare' | 'passive' | 'recovery' | 'normal';

export function skillClass(
  skill: { rarity: number; inherited: boolean; passive: boolean } | undefined,
  candidate: Pick<Candidate, 'category'> | null,
): SkillClass {
  if (skill?.inherited) return 'inherited';
  if (skill && skill.rarity === 2) return 'rare';
  if (skill?.passive) return 'passive';
  if (candidate?.category === 'recovery') return 'recovery';
  return 'normal';
}

export const CLASS_ICON: Record<SkillClass, IconName> = {
  inherited: 'star',
  rare: 'star',
  passive: 'sliders',
  recovery: 'activity',
  normal: 'book',
};

/** 계산 제외 목록(SPB-05): 사유별로 묶어 이름을 모은다(사유 순서는 처음 나온 순) */
export function excludedGroups(
  plan: BudgetPlan | null,
): { reason: NonNullable<Candidate['reason']>; names: string[] }[] {
  const out = new Map<NonNullable<Candidate['reason']>, string[]>();
  for (const c of plan?.candidates ?? []) {
    if (c.reason == null) continue;
    const l = out.get(c.reason);
    if (l) l.push(c.name);
    else out.set(c.reason, [c.name]);
  }
  return [...out].map(([reason, names]) => ({ reason, names }));
}

/** 천 단위 쉼표(한국어) */
export const fmtInt = (n: number) => n.toLocaleString('ko-KR');

/** 보유 Pt 입력: 쉼표·공백을 지운 0~20,000 정수. 비우면 0, 숫자가 아니거나 범위를 넘으면 null */
export function parsePoints(text: string): number | null {
  const t = text.replace(/[,\s]/g, '');
  if (t === '') return 0;
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_POINTS ? n : null;
}

/** 총비용 입력: 비우거나 정수가 아니면 자동 계산(null), 범위를 넘으면 맞춘다 */
export function parseCost(text: string): number | null {
  const n = Number(text);
  if (text.trim() === '' || !Number.isInteger(n)) return null;
  return Math.min(MAX_POINTS, Math.max(0, n));
}

/** 사람이 확인하면 풀리는 제외 사유 */
const NEEDS_CHECK: ReadonlySet<ExcludeReason> = new Set(['unresolved', 'unreviewed', 'no-cost']);
export const needsCheck = (c: Pick<Candidate, 'reason'>): boolean =>
  c.reason != null && NEEDS_CHECK.has(c.reason);

/**
 * 화면의 제목과 그 아래 한 줄. 지금 Pt로 무엇을 사면 되는지를 먼저 말하고,
 * 아직 말할 수 없으면 다음에 할 일을 말한다.
 */
export function headline(
  plan: BudgetPlan | null,
  points: number,
  { rows, working }: { rows: number; working: boolean },
): { title: string; note?: string } {
  if (rows === 0) return { title: m.headline.empty };
  if (!plan || working) return { title: m.headline.working };
  const r = plan.result;
  if (!r.ok)
    return {
      title: r.error.code === 'required-over' ? m.headline.over(r.error.short) : m.headline.fix,
    };
  if (r.items.length)
    return {
      title: m.headline.buy(points, r.items.length),
      note: m.headline.spend(r.cost, r.remaining),
    };
  if (plan.candidates.some(needsCheck)) return { title: m.headline.check };
  if (points === 0) return { title: m.headline.points };
  // 살 만한데 Pt가 모자란 스킬 가운데 가장 싼 것
  const short = plan.candidates
    .filter((c) => c.reason == null && (c.value ?? 0) > 0 && c.cost != null && c.cost > points)
    .map((c) => c.cost! - points);
  return { title: short.length ? m.headline.more(Math.min(...short)) : m.headline.none };
}
