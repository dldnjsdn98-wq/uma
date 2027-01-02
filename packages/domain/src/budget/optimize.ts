/**
 * 포인트 배분(SPB-05): 우선순위 단계 ① 필수 → ② 균형 충족 → ③ 공략 우선순위 → ④ 가치 합 최대.
 *
 * 같은 계열에서 하나만 고르는 배낭(multiple-choice knapsack) DP다(탐욕법 아님).
 * - 균형을 끄면 상태 = 사용 Pt 하나이고 현행 optimizePurchases와 같은 결과를 낸다(골든 대조).
 * - 공략 우선순위를 주면 균형 다음 기준으로, 앞 순위 스킬을 뒤 순위 전부보다 먼저 산다(사전식).
 * - 균형을 켜면 상태에 회복량·종반 가속 개수를 목표치까지 더해,
 *   목표를 채우는 조합 중 가치가 가장 큰 것을 고른다. 채울 수 없으면 가치 최대 조합과 경고를 낸다.
 * - 계열마다 '지금 것을 그대로 두기'도 선택지다. 상위로 바꾸며 잃는 회복·가속까지 함께 센다(B19).
 */
import { MAX_POINTS } from './cost.ts';

/** 계열 하나가 균형에 내는 양 */
export interface Contribution {
  /** 회복량(최대 HP %) */
  recoveryPct: number;
  /** 종반 가속 개수 */
  accel: number;
}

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
  /** 지금보다 나아지는 정도(나빠지면 음수). 없으면 value */
  net?: number | null;
  /** 사지 않을 때 이 계열에 남는 기여(습득분). 없으면 0 */
  keeps?: Contribution;
  /** 샀을 때 이 계열이 내는 기여. 없으면 recoveryPct·lateAccel */
  gives?: Contribution;
  /** 사면 함께 얻는 아래 단계의 id. 필수 하위는 이 스킬로도 확보된다 */
  covers?: readonly string[];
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
  /** 계산 한도를 넘어 필수만 골랐음 */
  limited?: true;
}

type Fail = { ok: false; error: OptimizeError };

export type OptimizeResult<T extends OptimizeItem> = OptimizeSuccess<T> | Fail;

/** 회복량을 0.1% 단위 정수로(프로필의 회복량이 소수 첫째 자리까지다) */
const tenths = (pct: number) => Math.round(pct * 10);
/** 회복 목표를 넘는 가장 작은 0.1% 단위 값(5.3 → 53). evaluateBalance와 같은 판정이 된다 */
const targetTenths = (pct: number) => Math.ceil(pct * 10 - 1e-9);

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

/** 필수 하나를 확보하는 선택지: 그 스킬이나 그것을 포함하는 상위 */
const choicesFor = <T extends OptimizeItem>(must: T, list: readonly T[]): T[] => [
  must,
  ...list.filter((r) => r !== must && !r.reason && !r.required && r.covers?.includes(must.id)),
];

const cheapest = <T extends OptimizeItem>(list: readonly T[]): T =>
  list.reduce((a, b) => ((b.cost ?? 0) < (a.cost ?? 0) ? b : a));

/** 필수를 모두 확보하는 데 드는 최소 Pt */
const requiredCost = (rows: readonly OptimizeItem[]): number =>
  rows
    .filter((r) => r.required && !r.reason)
    .reduce((n, r) => n + (cheapest(choicesFor(r, rows)).cost ?? 0), 0);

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
  const required = requiredCost(rows);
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

const givesOf = (r: OptimizeItem): Contribution =>
  r.gives ?? { recoveryPct: r.recoveryPct ?? 0, accel: r.lateAccel ? 1 : 0 };
const NOTHING: Contribution = { recoveryPct: 0, accel: 0 };
const keepsOf = (r: OptimizeItem | undefined): Contribution => r?.keeps ?? NOTHING;

/** 계열들이 채워야 할 균형 양. 계산 대상 계열 밖의 습득분은 미리 뺀다. 목표가 없으면 0 */
interface BalanceNeed {
  /** 회복량(0.1% 단위) */
  rec: number;
  /** 종반 가속 개수 */
  acc: number;
}

function balanceNeed(
  balance: BalanceTargets | null,
  groups: ReadonlyMap<string, readonly OptimizeItem[]>,
): BalanceNeed {
  const { recovery, acceleration } = balance ?? {};
  const kept = [...groups.values()].map((list) => keepsOf(list[0]));
  const rec = kept.reduce((n, k) => n + tenths(k.recoveryPct), 0);
  const acc = kept.reduce((n, k) => n + k.accel, 0);
  return {
    rec: recovery
      ? Math.max(0, targetTenths(recovery.minPct) - (tenths(recovery.ownedPct) - rec))
      : 0,
    acc: acceleration ? Math.max(0, acceleration.minCount - (acceleration.ownedCount - acc)) : 0,
  };
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** 계열 하나의 선택지(row = null: 이 계열에서는 사지 않음) */
interface Choice<T> {
  row: T | null;
  cost: number;
  rec: number;
  acc: number;
  value: number;
  prio: number;
}

/** 이만큼 따져 보고도 끝나지 않으면 멈춘다(느린 기기에서 화면이 굳지 않게) */
const MAX_STEPS = 250_000_000;

/** 이보다 상태가 많을 수 있으면 배열 대신 Map으로 찾는다(메모리) */
const MAX_TABLE = 2 ** 25;

/** 필수만 가장 싸게 확보한 조합 */
function requiredOnly<T extends OptimizeItem>(groups: ReadonlyMap<string, readonly T[]>) {
  const items = [...groups.values()].flatMap((list) =>
    list.filter((r) => r.required).map((r) => cheapest(choicesFor(r, list))),
  );
  return {
    ok: true as const,
    items,
    cost: items.reduce((n, r) => n + (r.cost ?? 0), 0),
    value: items.reduce((n, r) => n + (r.net ?? r.value ?? 0), 0),
    limited: true as const,
  };
}

/**
 * 배낭 DP. 상태는 (쓴 Pt, 채운 회복, 채운 가속)이고 회복·가속은 필요한 양까지만 센다.
 * 상태마다 공략 우선순위 → 가치가 가장 큰 조합 하나를 남기고, 같으면 먼저 나온 것을 지킨다.
 * 조합은 목록으로 복사하지 않고 어느 상태에서 왔는지만 적어 두었다가 마지막에 되짚는다(D254).
 * 균형을 채우는 조합이 있으면 그중에서, 없으면 전체에서 가장 좋은 것을 고른다.
 */
function search<T extends OptimizeItem>(
  groups: ReadonlyMap<string, readonly T[]>,
  points: number,
  need: BalanceNeed,
  weights: ReadonlyMap<string, number>,
  maxSteps: number,
): { ok: true; cost: number; value: number; items: T[]; limited?: true } | Fail {
  // 회복량을 후보들의 공약수로 묶어 상태 수를 줄인다(보통 0.5% 단위)
  const rows = [...groups.values()].flat();
  const step =
    rows.reduce(
      (g, r) => gcd(gcd(g, tenths(givesOf(r).recoveryPct)), tenths(keepsOf(r).recoveryPct)),
      0,
    ) || 1;
  const needRec = Math.ceil(need.rec / step);
  const steps: Choice<T>[][] = [];
  for (const [group, list] of groups) {
    const must = list.filter((r) => r.required);
    if (must.length > 1) return { ok: false, error: { code: 'required-same-family', group } };
    const choices = (must.length ? choicesFor(must[0]!, list) : list).map((row) => {
      const gives = givesOf(row);
      const value = row.net ?? row.value ?? 0;
      return {
        row,
        cost: row.cost ?? 0,
        rec: tenths(gives.recoveryPct) / step,
        acc: gives.accel,
        value,
        // 지금보다 나아지지 않는 스킬은 공략에 있어도 앞세우지 않는다: Pt만 쓴다
        prio: value > 0 ? (weights.get(row.id) ?? 0) : 0,
      };
    });
    const keeps = keepsOf(list[0]);
    const none: Choice<T> = {
      row: null,
      cost: 0,
      rec: tenths(keeps.recoveryPct) / step,
      acc: keeps.accel,
      value: 0,
      prio: 0,
    };
    steps.push(must.length ? choices : [none, ...choices]);
  }

  const R = needRec + 1;
  const A = need.acc + 1;
  // 후보를 다 사도 못 쓰는 Pt는 볼 필요가 없다
  const most = steps.reduce((n, s) => n + Math.max(...s.map((c) => c.cost)), 0);
  const size = (Math.min(points, most) + 1) * R * A;
  const table = size <= MAX_TABLE ? new Int32Array(size).fill(-1) : null;
  const map = new Map<number, number>();

  let count = 1;
  let keys = new Int32Array([0]);
  let prios = new Float64Array([0]);
  let values = new Float64Array([0]);
  /** 단계마다: 상태 → 앞 단계의 상태 × 선택지 수 + 선택지 */
  const origins: Int32Array[] = [];
  let done = 0;
  for (const choices of steps) {
    done += count * choices.length;
    if (done > maxSteps) return requiredOnly(groups);
    const room = Math.min(size, count * choices.length);
    const nextKeys = new Int32Array(room);
    const nextPrios = new Float64Array(room);
    const nextValues = new Float64Array(room);
    const origin = new Int32Array(room);
    let n = 0;
    for (let i = 0; i < count; i++) {
      const key = keys[i]!;
      const acc = key % A;
      const rest = (key - acc) / A;
      const rec = rest % R;
      const cost = (rest - rec) / R;
      for (let o = 0; o < choices.length; o++) {
        const x = choices[o]!;
        const c = cost + x.cost;
        if (c > points) continue;
        const k = (c * R + Math.min(needRec, rec + x.rec)) * A + Math.min(need.acc, acc + x.acc);
        const prio = prios[i]! + x.prio;
        const value = values[i]! + x.value;
        let at = table ? table[k]! : (map.get(k) ?? -1);
        if (at < 0) {
          at = n++;
          if (table) table[k] = at;
          else map.set(k, at);
          nextKeys[at] = k;
        } else if (!(nextPrios[at]! < prio || (nextPrios[at]! === prio && nextValues[at]! < value)))
          continue;
        nextPrios[at] = prio;
        nextValues[at] = value;
        origin[at] = i * choices.length + o;
      }
    }
    if (table) for (let i = 0; i < n; i++) table[nextKeys[i]!] = -1;
    else map.clear();
    origins.push(origin.slice(0, n));
    [count, keys, prios, values] = [n, nextKeys, nextPrios, nextValues];
  }
  if (!count) return { ok: false, error: { code: 'infeasible' } };

  const costOf = (i: number) => Math.floor(keys[i]! / (R * A));
  const met = (i: number) => keys[i]! % (R * A) === R * A - 1;
  /** a가 b보다 나은지: 공략 우선순위 → 가치 → 적게 쓴 것 */
  const better = (a: number, b: number) =>
    prios[a]! - prios[b]! || values[a]! - values[b]! || costOf(b) - costOf(a);
  let best = 0;
  for (let i = 1; i < count; i++) if (met(i) !== met(best) ? met(i) : better(i, best) > 0) best = i;

  const items: T[] = [];
  let at = best;
  for (let s = steps.length - 1; s >= 0; s--) {
    const from = origins[s]![at]!;
    const { row } = steps[s]![from % steps[s]!.length]!;
    if (row) items.push(row);
    at = Math.floor(from / steps[s]!.length);
  }
  return { ok: true, cost: costOf(best), value: values[best]!, items: items.reverse() };
}

/** 고르면 지금보다 늘어나는(줄면 음수) 균형 기여 */
function gainOf(r: OptimizeItem): Contribution {
  const gives = givesOf(r);
  const keeps = keepsOf(r);
  return {
    recoveryPct: gives.recoveryPct - keeps.recoveryPct,
    accel: gives.accel - keeps.accel,
  };
}

/** 고른 조합의 회복량(%)·종반 가속 합(습득분 포함) */
function balanceTotals(
  items: readonly OptimizeItem[],
  balance: BalanceTargets | null,
): Contribution {
  const gains = items.map(gainOf);
  return {
    recoveryPct: (balance?.recovery?.ownedPct ?? 0) + gains.reduce((n, g) => n + g.recoveryPct, 0),
    accel: (balance?.acceleration?.ownedCount ?? 0) + gains.reduce((n, g) => n + g.accel, 0),
  };
}

function balanceStatus(balance: BalanceTargets | null, totals: Contribution): BalanceStatus[] {
  const status: BalanceStatus[] = [];
  if (balance?.recovery)
    status.push({
      kind: 'recovery',
      required: balance.recovery.minPct,
      actual: Math.round(totals.recoveryPct * 10) / 10,
      met: tenths(totals.recoveryPct) >= targetTenths(balance.recovery.minPct),
    });
  if (balance?.acceleration)
    status.push({
      kind: 'acceleration',
      required: balance.acceleration.minCount,
      actual: totals.accel,
      met: totals.accel >= balance.acceleration.minCount,
    });
  return status;
}

/** 고른 이유. 균형은 그 스킬을 빼면 목표에 모자랄 때만 이유가 된다 */
function pickReasons(
  items: readonly OptimizeItem[],
  rows: readonly OptimizeItem[],
  balance: BalanceTargets | null,
  totals: Contribution,
  weights: ReadonlyMap<string, number>,
): Record<string, PickReason> {
  const { recovery, acceleration } = balance ?? {};
  const musts = new Set(rows.filter((r) => r.required && !r.reason).map((r) => r.id));
  const reasonOf = (r: OptimizeItem): PickReason => {
    if (r.required || r.covers?.some((id) => musts.has(id))) return 'required';
    const gain = gainOf(r);
    if (
      recovery &&
      tenths(recovery.ownedPct) < targetTenths(recovery.minPct) &&
      gain.recoveryPct > 0 &&
      tenths(totals.recoveryPct - gain.recoveryPct) < targetTenths(recovery.minPct)
    )
      return 'recovery';
    if (
      acceleration &&
      acceleration.ownedCount < acceleration.minCount &&
      gain.accel > 0 &&
      totals.accel - gain.accel < acceleration.minCount
    )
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
  /** 시험용: 계산 한도 */
  { maxSteps = MAX_STEPS }: { maxSteps?: number } = {},
): OptimizeResult<T> {
  const error = inputError(rows, points);
  if (error) return { ok: false, error };
  const weights = priorityWeights(priority);
  const groups = groupByFamily(rows);
  const found = search(groups, points, balanceNeed(balance, groups), weights, maxSteps);
  if (!found.ok) return found;

  const { items, value } = found;
  const totals = balanceTotals(items, balance);
  const status = balanceStatus(balance, totals);
  return {
    ok: true,
    items,
    cost: found.cost,
    value,
    remaining: points - found.cost,
    excluded: rows.filter((r) => r.reason),
    why: pickReasons(items, rows, balance, totals, weights),
    balance: status,
    balanceMet: status.every((s) => s.met),
    ...(found.limited ? { limited: true as const } : {}),
  };
}
