import { describe, expect, it } from 'vitest';
import type { GachaPoolRule } from '@uma/schema/data';
import {
  allocationTable,
  copiesNeeded,
  exactModel,
  exactPullDistribution,
  monteCarloPullDistribution,
  planOdds,
  pullsFromBudget,
  successProbability,
} from './index.ts';

const rule: GachaPoolRule = { ssrRate: 0.03, pickupRate: 0.0075, exchangePulls: 200, maxCopies: 5 };

describe('가챠 정확 계산', () => {
  it('1장: 천장 전 기하분포 + 200회 보장', () => {
    const d = exactPullDistribution(rule, 1);
    expect(d.max).toBe(200);
    expect(d.cdf[200]).toBe(1);
    // P(N ≤ 100) = 1 − 0.9925^100
    expect(d.cdf[100]).toBeCloseTo(1 - 0.9925 ** 100, 12);
    // 기대값 = Σ_{n<200} 0.9925^n
    expect(d.mean).toBeCloseTo((1 - 0.9925 ** 200) / 0.0075, 9);
    expect(d.median).toBe(Math.ceil(Math.log(0.5) / Math.log(0.9925)));
  });

  it('5장(풀돌): 1000회면 반드시 달성, 분포가 단조 증가', () => {
    const d = exactPullDistribution(rule, 5);
    expect(d.max).toBe(1000);
    expect(d.cdf[1000]).toBe(1);
    for (let n = 1; n <= 1000; n++) expect(d.cdf[n]!).toBeGreaterThanOrEqual(d.cdf[n - 1]!);
    expect(d.median).toBeLessThan(d.p90);
  });

  it('0장이면 0회', () => {
    expect(exactPullDistribution(rule, 0).mean).toBe(0);
  });

  it('천장 칸: 199회까지 0장이어도 200회에 1장', () => {
    const d = exactPullDistribution({ ...rule, pickupRate: 0 }, 2);
    expect(d.cdf[399]).toBe(0);
    expect(d.cdf[400]).toBe(1);
    expect(d.mean).toBe(400);
  });
});

describe('정확 계산 vs 몬테카를로 100만 회', () => {
  it.each([1, 2, 5])('%i장', (k) => {
    const runs = 1_000_000;
    const exact = exactPullDistribution(rule, k);
    const mc = monteCarloPullDistribution(rule, k, runs, 7);
    // 평균: 표준오차의 4배 이내
    let variance = 0;
    for (let n = 0; n < exact.max; n++) variance += 2 * n * (1 - exact.cdf[n]!);
    variance += exact.mean - exact.mean ** 2;
    const se = Math.sqrt(variance / runs);
    expect(Math.abs(mc.mean - exact.mean)).toBeLessThan(4 * se);
    // 분포: 모든 n에서 차이 0.003 이내(100만 회 표준오차 ≤ 0.0005)
    let worst = 0;
    for (let n = 0; n <= exact.max; n++)
      worst = Math.max(worst, Math.abs(mc.cdf[n]! - exact.cdf[n]!));
    expect(worst).toBeLessThan(0.003);
    expect(Math.abs(mc.median - exact.median)).toBeLessThanOrEqual(2);
    expect(Math.abs(mc.p90 - exact.p90)).toBeLessThanOrEqual(3);
  });
});

describe('예산·목표', () => {
  it('예산 → 횟수(쥬얼 내림)', () => {
    expect(pullsFromBudget({ jewels: 1650, tickets: 3, freePulls: 10 }, 150)).toBe(24);
    expect(pullsFromBudget({ jewels: -500, tickets: -2, freePulls: 0 }, 150)).toBe(0);
  });

  it('보유·돌파 반영', () => {
    expect(copiesNeeded({ pool: 'support', owned: false })).toBe(5);
    expect(copiesNeeded({ pool: 'support', owned: true, limitBreak: 2 })).toBe(2);
    expect(copiesNeeded({ pool: 'support', owned: true, limitBreak: 2, stones: 1 })).toBe(1);
    expect(copiesNeeded({ pool: 'support', owned: true, limitBreak: null })).toBe(0);
    // 돌파석은 가진 서포트에만 쓴다: 없으면 적어도 한 장은 뽑는다(D323)
    const none = { pool: 'support' as const, owned: false };
    expect(copiesNeeded({ ...none, targetLimitBreak: 0, stones: 1 })).toBe(1);
    expect(copiesNeeded({ ...none, stones: 4 })).toBe(1);
    expect(copiesNeeded({ ...none, stones: 10 })).toBe(1);
    expect(copiesNeeded({ pool: 'support', owned: true, limitBreak: 0, stones: 10 })).toBe(0);
    expect(copiesNeeded({ pool: 'chara', owned: true })).toBe(0);
    expect(copiesNeeded({ pool: 'chara', owned: false })).toBe(1);
  });

  it('계획 확률과 배분 표', () => {
    const rules = { pullCost: 150, pools: { chara: { ...rule, maxCopies: 1 }, support: rule } };
    const odds = planOdds(rules, 'support', { jewels: 30000, tickets: 0, freePulls: 0 }, 5);
    expect(odds.pulls).toBe(200);
    expect(odds.one).toBe(1);
    expect(odds.target).toBeCloseTo(successProbability(exactModel.distribution(rule, 5), 200), 12);
    const table = allocationTable({ rule, copies: 1 }, { rule, copies: 1 }, 200, 2);
    expect(table.map((r) => r.pullsA)).toEqual([0, 100, 200]);
    expect(table[2]!.probA).toBe(1);
    expect(table[0]!.probA).toBe(0);
    // 횟수가 단계보다 적으면 같은 배분은 한 줄만(D306)
    const few = (pulls: number) =>
      allocationTable({ rule, copies: 1 }, { rule, copies: 1 }, pulls).map((r) => r.pullsA);
    expect(few(0)).toEqual([0]);
    expect(few(2)).toEqual([0, 1, 2]);
  });
});
