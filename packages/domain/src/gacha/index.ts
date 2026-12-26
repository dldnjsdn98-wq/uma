/**
 * 가챠 기대값(FUT-06). 순수 함수.
 * 모델: 픽업 대상 1장의 출현 확률 p(뽑기마다 독립), 천장 E회마다 픽업 1장 교환.
 * n회 뽑았을 때 확보 장수 = Binomial(n, p) + floor(n / E).
 * 목표 k장 확보에 필요한 횟수 N의 분포를 정확 계산(exact)과 몬테카를로(monteCarlo) 두 GachaModel로 낸다.
 */
import type { GachaPoolRule, GachaRulesFile } from '@uma/schema/data';

export interface PullStats {
  /** 기대 횟수 */
  mean: number;
  /** 중앙값(P(N≤n) ≥ 0.5인 최소 n) */
  median: number;
  /** 90% 지점(P(N≤n) ≥ 0.9인 최소 n) */
  p90: number;
  /** 최대 필요 횟수(천장으로 보장되는 상한) */
  max: number;
}

export interface PullDistribution extends PullStats {
  /** cdf[n] = P(N ≤ n), n = 0..max */
  cdf: Float64Array;
}

/** 교체 가능한 계산 방식(02 문서 3.4) */
export interface GachaModel {
  readonly name: 'exact' | 'monteCarlo';
  distribution(rule: GachaPoolRule, copies: number): PullDistribution;
}

/** 천장으로 보장되는 최대 필요 횟수 */
export const maxPulls = (rule: GachaPoolRule, copies: number): number =>
  Math.max(0, copies) * rule.exchangePulls;

function statsFromCdf(cdf: Float64Array): PullDistribution {
  const max = cdf.length - 1;
  let mean = 0;
  let median = max;
  let p90 = max;
  let medianSet = false;
  let p90Set = false;
  for (let n = 0; n <= max; n++) {
    if (n < max) mean += 1 - cdf[n]!;
    if (!medianSet && cdf[n]! >= 0.5) {
      median = n;
      medianSet = true;
    }
    if (!p90Set && cdf[n]! >= 0.9) {
      p90 = n;
      p90Set = true;
    }
  }
  return { cdf, mean, median, p90, max };
}

/**
 * 정확 계산: 뽑기마다 "자연 출현 장수" 분포(목표 장수에서 흡수)를 갱신하고,
 * P(N ≤ n) = P(출현 ≥ k − floor(n/E)).
 */
export function exactPullDistribution(rule: GachaPoolRule, copies: number): PullDistribution {
  const k = Math.max(0, Math.floor(copies));
  const max = maxPulls(rule, k);
  const cdf = new Float64Array(max + 1);
  if (k === 0) {
    cdf[0] = 1;
    return statsFromCdf(cdf);
  }
  const p = rule.pickupRate;
  let dp = new Float64Array(k + 1);
  dp[0] = 1;
  for (let n = 0; n <= max; n++) {
    if (n > 0) {
      const next = new Float64Array(k + 1);
      for (let c = 0; c < k; c++) {
        next[c]! += dp[c]! * (1 - p);
        next[c + 1]! += dp[c]! * p;
      }
      next[k]! += dp[k]!;
      dp = next;
    }
    const need = k - Math.floor(n / rule.exchangePulls);
    if (need <= 0) cdf[n] = 1;
    else {
      let s = 0;
      for (let c = need; c <= k; c++) s += dp[c]!;
      cdf[n] = Math.min(1, s);
    }
  }
  return statsFromCdf(cdf);
}

/** 같은 시드면 같은 수열(mulberry32) */
export function seededRandom(seed: number): () => number {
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
 * 몬테카를로 한 번: 다음 자연 출현까지의 횟수를 기하분포로 뽑아 건너뛰며,
 * 그 사이에 천장 교환으로 목표에 닿으면 그 지점에서 멈춘다.
 */
export function simulatePulls(rule: GachaPoolRule, copies: number, rand: () => number): number {
  const k = Math.max(0, Math.floor(copies));
  if (k === 0) return 0;
  const E = rule.exchangePulls;
  const logQ = Math.log1p(-rule.pickupRate);
  let hits = 0;
  let pos = 0;
  for (;;) {
    // 천장만으로 목표에 닿는 지점
    const pityAt = (k - hits) * E;
    const u = rand();
    const gap = rule.pickupRate >= 1 ? 1 : Math.max(1, Math.ceil(Math.log(1 - u) / logQ));
    const next = pos + gap;
    if (pityAt <= next - 1 || pityAt <= pos) return Math.max(pityAt, pos);
    hits += 1;
    pos = next;
    if (hits + Math.floor(pos / E) >= k) return pos;
  }
}

export function monteCarloPullDistribution(
  rule: GachaPoolRule,
  copies: number,
  runs = 200_000,
  seed = 20261210,
): PullDistribution {
  const max = maxPulls(rule, copies);
  const hist = new Float64Array(max + 1);
  const rand = seededRandom(seed);
  for (let i = 0; i < runs; i++) hist[Math.min(max, simulatePulls(rule, copies, rand))]! += 1;
  const cdf = new Float64Array(max + 1);
  let acc = 0;
  for (let n = 0; n <= max; n++) {
    acc += hist[n]!;
    cdf[n] = acc / runs;
  }
  return statsFromCdf(cdf);
}

export const exactModel: GachaModel = {
  name: 'exact',
  distribution: exactPullDistribution,
};

export function monteCarloModel(runs = 200_000, seed = 20261210): GachaModel {
  return {
    name: 'monteCarlo',
    distribution: (rule, copies) => monteCarloPullDistribution(rule, copies, runs, seed),
  };
}

/** n회 안에 목표를 달성할 확률 */
export function successProbability(dist: PullDistribution, pulls: number): number {
  if (pulls < 0) return 0;
  return dist.cdf[Math.min(dist.max, Math.floor(pulls))]!;
}

export interface GachaBudget {
  jewels: number;
  tickets: number;
  freePulls: number;
}

/** 예산 → 뽑기 횟수(쥬얼은 1회 비용 단위로 내림) */
export const pullsFromBudget = (b: GachaBudget, pullCost: number): number =>
  Math.max(0, Math.floor(Math.max(0, b.jewels) / pullCost)) +
  Math.max(0, b.tickets) +
  Math.max(0, b.freePulls);

/**
 * 목표 장수(COL-06 보유·돌파 반영).
 * 서포트: 풀돌(4돌)까지 targetLB+1장. 이미 가진 장수와 한계돌파석 사용 수만큼 줄인다.
 * 돌파석은 가진 서포트에만 쓸 수 있어, 없으면 적어도 1장은 뽑아야 한다.
 * 말: 1장(이미 있으면 0).
 */
export function copiesNeeded(opts: {
  pool: 'chara' | 'support';
  owned: boolean;
  /** 서포트 현재 돌파 0~4(미보유면 무시) */
  limitBreak?: number | null;
  /** 목표 돌파 0~4(기본 4=풀돌) */
  targetLimitBreak?: number;
  /** 한계돌파석으로 대신할 장수 */
  stones?: number;
}): number {
  if (opts.pool === 'chara') return opts.owned ? 0 : 1;
  const target = (opts.targetLimitBreak ?? 4) + 1;
  const have = opts.owned ? (opts.limitBreak ?? 4) + 1 : 0;
  return Math.max(opts.owned ? 0 : 1, target - have - Math.max(0, opts.stones ?? 0));
}

/** 계획 요약용: 예산으로 1장 확보 확률·목표 장수 확보 확률 */
export function planOdds(
  rules: Pick<GachaRulesFile, 'pools' | 'pullCost'>,
  pool: 'chara' | 'support',
  budget: GachaBudget,
  copies: number,
  model: GachaModel = exactModel,
): { pulls: number; one: number; target: number } {
  const rule = rules.pools[pool];
  const pulls = pullsFromBudget(budget, rules.pullCost);
  const one = successProbability(model.distribution(rule, 1), pulls);
  const target = successProbability(model.distribution(rule, Math.max(1, copies)), pulls);
  return { pulls, one, target };
}

/**
 * 두 픽업에 뽑기 횟수를 나눌 때 각 픽업 확보 확률 표(FUT-06).
 * steps=4면 0%·25%·50%·75%·100%를 A에 배정. 횟수가 적어 같은 배분이 되풀이되면 한 줄만 둔다.
 */
export function allocationTable(
  a: { rule: GachaPoolRule; copies: number },
  b: { rule: GachaPoolRule; copies: number },
  totalPulls: number,
  steps = 4,
  model: GachaModel = exactModel,
): { pullsA: number; pullsB: number; probA: number; probB: number; both: number }[] {
  const da = model.distribution(a.rule, a.copies);
  const db = model.distribution(b.rule, b.copies);
  const out: ReturnType<typeof allocationTable> = [];
  for (let i = 0; i <= steps; i++) {
    const pullsA = Math.round((totalPulls * i) / steps);
    if (out.at(-1)?.pullsA === pullsA) continue;
    const pullsB = totalPulls - pullsA;
    const probA = successProbability(da, pullsA);
    const probB = successProbability(db, pullsB);
    out.push({ pullsA, pullsB, probA, probB, both: probA * probB });
  }
  return out;
}
