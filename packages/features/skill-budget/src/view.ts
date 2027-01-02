/** 화면용 값 만들기(순수) */
import {
  MAX_POINTS,
  type BudgetPlan,
  type Candidate,
  type ExcludeReason,
  type OptimizeSuccess,
  type PickReason,
  type SkipReason,
} from '@uma/domain/budget';
import type { IconName } from '@uma/schema';
import type { SkillGrade } from '@uma/schema/goal';
import type { BadgeTone } from '@uma/ui';
import { m } from './messages.ts';
import type { RunnerTrigger } from './model.ts';
import type { BudgetState, StoredRow } from './store.ts';
import type { PointsInfo, PointsState } from './sync-model.ts';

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

/** 상태 배지: 색 말고 아이콘으로도 가른다 */
interface BadgeLook {
  tone: BadgeTone;
  icon: IconName;
}
export const POINTS_LOOK: Record<PointsState, BadgeLook> = {
  unlinked: { tone: 'neutral', icon: 'info' },
  pending: { tone: 'neutral', icon: 'activity' },
  stale: { tone: 'warn', icon: 'redo' },
  confirmed: { tone: 'ok', icon: 'check' },
  manual: { tone: 'neutral', icon: 'sliders' },
};
export const CANDIDATES_LOOK: Record<
  NonNullable<BudgetState['link']>['candidatesState'],
  BadgeLook
> = {
  unread: { tone: 'neutral', icon: 'activity' },
  partial: { tone: 'warn', icon: 'warning' },
  ready: { tone: 'ok', icon: 'check' },
};

/** 화면에 보일 추천: 우선 구매를 다 살 수 없으면 대안 */
export const shownResult = (plan: BudgetPlan | null): OptimizeSuccess<Candidate> | null =>
  plan?.result.ok ? plan.result : (plan?.relaxed?.result ?? null);

export interface PickRow {
  key: string;
  candidate: Candidate;
  why: PickReason;
  /** 목표 주자의 고유·진화 발동에 필요해서 우선 구매인 스킬 */
  trigger: RunnerTrigger | null;
  /** 진화하려면 먼저 배워야 해서 우선 구매인 스킬 */
  evolution: boolean;
}

/**
 * 추천 목록: 필수 → 균형 → 공략 우선 → 가치 순. 같은 이유 안에서는 공략 우선순위(있으면) → 가치 큰 순
 */
export function pickRows(
  plan: BudgetPlan | null,
  priority: readonly string[] = [],
  triggers: ReadonlyMap<string, RunnerTrigger> = new Map(),
  evolutions: Pick<ReadonlyMap<string, string>, 'has'> = new Map(),
): PickRow[] {
  const r = shownResult(plan);
  if (!r) return [];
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
      const evolution = why === 'required' && !trigger && evolutions.has(c.id);
      return { key: c.key, candidate: c, why, trigger, evolution };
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
  /** 계산했지만 고르지 않은 까닭 */
  skip: SkipReason | null;
}

export function candidateRows(rows: readonly StoredRow[], plan: BudgetPlan | null): CandidateRow[] {
  const byKey = new Map(plan?.candidates.map((c) => [c.key, c]) ?? []);
  const picked = new Set(shownResult(plan)?.items.map((c) => c.key) ?? []);
  return rows.map((row) => ({
    row,
    candidate: byKey.get(row.key) ?? null,
    picked: picked.has(row.key),
    skip: plan?.skips[row.key] ?? null,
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
  { points, state }: PointsInfo,
  { rows, working }: { rows: number; working: boolean },
): { title: string; note?: string } {
  if (rows === 0) return { title: m.headline.empty };
  if (!plan || working) return { title: m.headline.working };
  const buy = (r: OptimizeSuccess<Candidate>) => ({
    title: m.headline.buy(r.cost + r.remaining, r.items.length),
    note: m.headline.spend(r.cost, r.remaining),
  });
  const { result, relaxed } = plan;
  if (!result.ok) {
    const e = result.error;
    if (e.code === 'points-unknown') {
      if (plan.candidates.some(needsCheck)) return { title: m.headline.check };
      const title = state === 'pending' ? m.headline.pending : m.headline.points;
      return { title, ...(e.required ? { note: m.headline.need(e.required, e.least) } : {}) };
    }
    if (e.code !== 'required-over') return { title: m.headline.fix };
    const items = relaxed?.result.items ?? [];
    if (relaxed?.kind === 'soft' && items.length)
      return { ...buy(relaxed.result), ...(e.unsure ? { note: m.headline.unsure } : {}) };
    return {
      title: e.unsure ? m.headline.maybeOver(e.short) : m.headline.over(e.short, e.least),
      ...(items.length ? { note: m.headline.partial(items.length, relaxed!.result.cost) } : {}),
    };
  }
  if (result.items.length) return buy(result);
  if (plan.candidates.some(needsCheck)) return { title: m.headline.check };
  const have = points ?? 0;
  const over = plan.candidates.filter(
    (c) => c.reason == null && (c.value ?? 0) > 0 && c.cost != null && c.cost > have,
  );
  // 하위 힌트를 몰라 비싸게 잡은 것이면 모자란다고 할 수 없다
  if (over.some((c) => c.costLow != null && c.costLow <= have)) return { title: m.headline.maybe };
  // 살 만한데 Pt가 모자란 스킬 가운데 가장 싼 것
  const least = (costs: number[]) => Math.min(...costs) - have;
  return {
    title: over.length
      ? m.headline.more(
          least(over.map((c) => c.cost!)),
          least(over.map((c) => c.costLow ?? c.cost!)),
        )
      : m.headline.none,
  };
}
