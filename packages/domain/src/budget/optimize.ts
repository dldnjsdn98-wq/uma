/**
 * 포인트 배분(SPB-05): 우선순위 단계 ① 필수 → ② 균형 충족 → ③ 공략 우선순위 → ④ 가치 합 최대.
 *
 * 같은 계열에서 하나만 고르는 배낭(multiple-choice knapsack) DP다(탐욕법 아님).
 * - 균형을 끄면 상태 = 사용 Pt 하나이고 현행 optimizePurchases와 같은 결과를 낸다(골든 대조).
 * - 공략 우선순위를 주면 균형 다음 기준으로, 앞 순위 스킬을 뒤 순위 전부보다 먼저 산다(사전식).
 * - 균형을 켜면 상태에 회복량(0.5% 단위)·종반 가속 개수를 목표치까지 더해,
 *   목표를 채우는 조합 중 가치가 가장 큰 것을 고른다. 채울 수 없으면 가치 최대 조합과 경고를 낸다.
 */
import { MAX_POINTS } from './cost.ts';

export interface OptimizeItem {
  id: string;
  /** 행 키(없으면 id) */
  key?: string;
  name?: string;
  group: string;
  cost: number | null;
  value: number | null;
  /** 제외 사유(빈 문자열·null = 계산 대상) */
  reason: string | null;
  required: boolean;
  unvaluedRequired: boolean;
  recoveryPct?: number;
  lateAccel?: boolean;
}

/** 균형 목표(채워야 할 양과 이미 채운 양: 습득 스킬) */
export interface BalanceTargets {
  recovery?: { minPct: number; ownedPct: number } | null;
  acceleration?: { minCount: number; ownedCount: number } | null;
}

export type OptimizeError =
  | { code: 'invalid-points'; points: number }
  | { code: 'required-invalid'; id: string; name: string; reason: string }
  | { code: 'required-over'; required: number; points: number; short: number }
  | { code: 'required-same-family'; group: string }
  | { code: 'infeasible' };

/** 고른 이유: 필수 / 균형(회복·가속) / 공략 우선순위 / 가치 */
export type PickReason = 'required' | 'recovery' | 'acceleration' | 'guide' | 'value';

export interface BalanceStatus {
  kind: 'recovery' | 'acceleration';
  required: number;
  /** 습득 + 고른 스킬 합 */
  actual: number;
  met: boolean;
}

export interface OptimizeSuccess<T extends OptimizeItem> {
  ok: true;
  items: T[];
  cost: number;
  value: number;
  remaining: number;
  excluded: T[];
  /** item.key ?? item.id → 고른 이유 */
  why: Record<string, PickReason>;
  /** 균형 목표 결과(균형을 끄면 빈 배열) */
  balance: BalanceStatus[];
  /** 균형 목표를 모두 채웠는지(목표가 없으면 true) */
  balanceMet: boolean;
}

type Fail = { ok: false; error: OptimizeError };

export type OptimizeResult<T extends OptimizeItem> = OptimizeSuccess<T> | Fail;

interface State<T> {
  /** 공략 우선순위 점수(높은 순위일수록 큰 2의 거듭제곱 합) */
  prio: number;
  value: number;
  items: T[];
}

/** 회복량 단위: 0.5% */
const healUnits = (pct: number) => Math.floor(pct * 2 + 1e-9);

/** 공략 우선순위로 볼 최대 개수(2의 거듭제곱 합이 double 정수 범위 안에 들도록) */
export const MAX_PRIORITY = 50;

/**
 * 우선순위 점수: 순위 r(0부터)에 2^(n-1-r). 앞 순위 하나가 뒤 순위 전부보다 크므로
 * 점수 비교 = 우선순위 순서대로의 사전식 비교다.
 */
function priorityWeights(priority: readonly string[]): Map<string, number> {
  const list = [...new Set(priority)].slice(0, MAX_PRIORITY);
  return new Map(list.map((id, r) => [id, 2 ** (list.length - 1 - r)]));
}

/** 계산할 수 없는 입력(Pt 범위, 계산 제외된 필수, 필수 비용 초과)이면 오류 */
function inputError(rows: readonly OptimizeItem[], points: number): OptimizeError | null {
  if (!Number.isInteger(points) || points < 0 || points > MAX_POINTS)
    return { code: 'invalid-points', points };
  const bad = rows.find((r) => r.required && r.reason);
  if (bad)
    return {
      code: 'required-invalid',
      id: bad.id,
      name: bad.name ?? bad.id,
      reason: bad.reason!,
    };
  const required = rows
    .filter((r) => r.required && !r.reason)
    .reduce((n, r) => n + (r.cost ?? 0), 0);
  if (required > points)
    return { code: 'required-over', required, points, short: required - points };
  return null;
}

/** 계산 대상 행을 계열별로 묶는다(같은 계열에서는 하나만 산다) */
function groupByFamily<T extends OptimizeItem>(rows: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    if (r.reason || !(Number.isFinite(r.value) || r.unvaluedRequired)) continue;
    const g = groups.get(r.group);
    if (g) g.push(r);
    else groups.set(r.group, [r]);
  }
  return groups;
}

/** 더 채워야 할 균형 양. 습득분으로 이미 채웠거나 목표가 없으면 0 */
interface BalanceNeed {
  /** 회복량(0.5% 단위) */
  rec: number;
  /** 종반 가속 개수 */
  acc: number;
}

function balanceNeed(balance: BalanceTargets | null): BalanceNeed {
  const { recovery, acceleration } = balance ?? {};
  return {
    rec: recovery ? Math.max(0, healUnits(recovery.minPct) - healUnits(recovery.ownedPct)) : 0,
    acc: acceleration ? Math.max(0, acceleration.minCount - acceleration.ownedCount) : 0,
  };
}

/**
 * DP 상태 키: ((cost × R) + rec) × A + acc. 채울 균형이 없으면 R = A = 1이라 키 = cost.
 * rec·acc는 필요한 양까지만 센다.
 */
interface KeySpace {
  need: BalanceNeed;
  R: number;
  A: number;
}

function splitKey(key: number, { R, A }: KeySpace): { cost: number; rec: number; acc: number } {
  const acc = key % A;
  const rest = (key - acc) / A;
  const rec = rest % R;
  return { cost: (rest - rec) / R, rec, acc };
}

/** 계열 하나를 더 본 다음 상태들(options의 null = 이 계열에서는 사지 않음) */
function addGroup<T extends OptimizeItem>(
  dp: ReadonlyMap<number, State<T>>,
  options: readonly (T | null)[],
  points: number,
  space: KeySpace,
  weights: ReadonlyMap<string, number>,
): Map<number, State<T>> {
  const { need, R, A } = space;
  const next = new Map<number, State<T>>();
  for (const [key, entry] of dp) {
    const s = splitKey(key, space);
    for (const row of options) {
      const c = s.cost + (row?.cost ?? 0);
      if (c > points) continue;
      const rec = Math.min(need.rec, s.rec + (row ? healUnits(row.recoveryPct ?? 0) : 0));
      const acc = Math.min(need.acc, s.acc + (row?.lateAccel ? 1 : 0));
      const k = (c * R + rec) * A + acc;
      const value = entry.value + (row?.value ?? 0);
      const prio = entry.prio + (row ? (weights.get(row.id) ?? 0) : 0);
      const prev = next.get(k);
      if (!prev || prev.prio < prio || (prev.prio === prio && prev.value < value))
        next.set(k, { prio, value, items: row ? [...entry.items, row] : entry.items });
    }
  }
  return next;
}

/** 배낭 DP. 균형을 채우는 조합이 있으면 그중에서, 없으면 전체에서 가장 좋은 조합을 고른다 */
function search<T extends OptimizeItem>(
  groups: ReadonlyMap<string, readonly T[]>,
  points: number,
  need: BalanceNeed,
  weights: ReadonlyMap<string, number>,
): { ok: true; cost: number; best: State<T> } | Fail {
  const space: KeySpace = { need, R: need.rec + 1, A: need.acc + 1 };
  let dp = new Map<number, State<T>>([[0, { prio: 0, value: 0, items: [] }]]);
  for (const [group, list] of groups) {
    const must = list.filter((r) => r.required);
    if (must.length > 1) return { ok: false, error: { code: 'required-same-family', group } };
    dp = addGroup(dp, must.length ? must : [null, ...list], points, space, weights);
  }
  if (!dp.size) return { ok: false, error: { code: 'infeasible' } };

  const all = [...dp].map(([key, st]) => ({ ...splitKey(key, space), st }));
  const feasible = all.filter((x) => x.rec >= need.rec && x.acc >= need.acc);
  const pool = feasible.length ? feasible : all;
  const best = [...pool].sort(
    (a, b) => b.st.prio - a.st.prio || b.st.value - a.st.value || a.cost - b.cost,
  )[0]!;
  return { ok: true, cost: best.cost, best: best.st };
}

/** 고른 조합의 회복량(%)·종반 가속 합(습득분 포함) */
interface BalanceTotals {
  recovery: number;
  acceleration: number;
}

function balanceTotals(
  items: readonly OptimizeItem[],
  balance: BalanceTargets | null,
): BalanceTotals {
  return {
    recovery:
      (balance?.recovery?.ownedPct ?? 0) + items.reduce((n, r) => n + (r.recoveryPct ?? 0), 0),
    acceleration:
      (balance?.acceleration?.ownedCount ?? 0) + items.filter((r) => r.lateAccel).length,
  };
}

function balanceStatus(balance: BalanceTargets | null, totals: BalanceTotals): BalanceStatus[] {
  const status: BalanceStatus[] = [];
  if (balance?.recovery)
    status.push({
      kind: 'recovery',
      required: balance.recovery.minPct,
      actual: Math.round(totals.recovery * 10) / 10,
      met: healUnits(totals.recovery) >= healUnits(balance.recovery.minPct),
    });
  if (balance?.acceleration)
    status.push({
      kind: 'acceleration',
      required: balance.acceleration.minCount,
      actual: totals.acceleration,
      met: totals.acceleration >= balance.acceleration.minCount,
    });
  return status;
}

/** 고른 이유. 균형은 그 스킬을 빼면 목표에 모자랄 때만 이유가 된다 */
function pickReasons(
  items: readonly OptimizeItem[],
  balance: BalanceTargets | null,
  need: BalanceNeed,
  totals: BalanceTotals,
  weights: ReadonlyMap<string, number>,
): Record<string, PickReason> {
  const reasonOf = (r: OptimizeItem): PickReason => {
    if (r.required) return 'required';
    const pct = r.recoveryPct ?? 0;
    if (
      need.rec > 0 &&
      pct > 0 &&
      healUnits(totals.recovery - pct) < healUnits(balance!.recovery!.minPct)
    )
      return 'recovery';
    if (need.acc > 0 && r.lateAccel && totals.acceleration - 1 < balance!.acceleration!.minCount)
      return 'acceleration';
    return weights.has(r.id) ? 'guide' : 'value';
  };
  const why: Record<string, PickReason> = {};
  for (const r of items) why[r.key ?? r.id] = reasonOf(r);
  return why;
}

export function optimizeBudget<T extends OptimizeItem>(
  rows: readonly T[],
  points: number,
  balance: BalanceTargets | null = null,
  /** 공략 우선순위(스킬 id, 앞이 높음). 균형 다음, 가치 합보다 먼저 본다. 비우면 가치만 */
  priority: readonly string[] = [],
): OptimizeResult<T> {
  const error = inputError(rows, points);
  if (error) return { ok: false, error };
  const weights = priorityWeights(priority);
  const need = balanceNeed(balance);
  const found = search(groupByFamily(rows), points, need, weights);
  if (!found.ok) return found;

  const { items, value } = found.best;
  const totals = balanceTotals(items, balance);
  const status = balanceStatus(balance, totals);
  return {
    ok: true,
    items,
    cost: found.cost,
    value,
    remaining: points - found.cost,
    excluded: rows.filter((r) => r.reason),
    why: pickReasons(items, balance, need, totals, weights),
    balance: status,
    balanceMet: status.every((s) => s.met),
  };
}
