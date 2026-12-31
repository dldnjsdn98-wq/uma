import { describe, expect, it } from 'vitest';
import type { IncomeEntry } from '../income/index.ts';
import {
  EMPTY_PLAN,
  balanceSeries,
  plannedJewels,
  projectBalances,
  summarizePlan,
  type PlanBanner,
} from './index.ts';

const R = (jewels = 0, charTickets = 0, supportTickets = 0, shards = 0) => ({
  jewels,
  charTickets,
  supportTickets,
  shards,
});
const o = { expectedJewels: { chara: 19500, support: 45000 }, pullCost: 150, shardsPerStone: 20 };
const banner = (id: string, start: string, freePulls = 0): PlanBanner => ({
  id,
  name: id,
  start,
  end: null,
  estimated: false,
  freePulls,
  kind: 'both',
});
const daily = (from: number, to: number): IncomeEntry[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    date: `2026-12-${String(from + i).padStart(2, '0')}`,
    estimated: false,
    category: 'daily-mission' as const,
    name: '일일',
    sourceId: 'daily',
    reward: R(100, 1, 1, 1),
  }));

describe('사용 예정 쥬얼(시트 J열)', () => {
  it('말+서포트, 티켓·무료 연차 차감 + 추가 쥬얼', () => {
    const plan = {
      ...EMPTY_PLAN,
      pool: 'both' as const,
      pull: true,
      useCharTickets: 22,
      useSupportTickets: 94,
      extraJewels: 10000,
    };
    // 시트 2026-12-13 블록: 42,100
    expect(plannedJewels(banner('a', '2026-12-13', 100), plan, o)).toBe(42100);
  });
  it('뽑지 않아도 추가 쥬얼은 쓴다(시트와 같음), 음수는 0', () => {
    expect(plannedJewels(banner('a', '2026-12-13'), { ...EMPTY_PLAN, extraJewels: 15000 }, o)).toBe(
      15000,
    );
    const lots = { ...EMPTY_PLAN, pool: 'chara' as const, pull: true, useCharTickets: 500 };
    expect(plannedJewels(banner('a', '2026-12-13'), lots, o)).toBe(0);
  });
  it('한 풀에서 남는 티켓은 다른 풀의 쥬얼을 깎지 않는다(D299)', () => {
    const both = { ...EMPTY_PLAN, pool: 'both' as const, pull: true };
    const b = banner('a', '2026-12-13');
    expect(plannedJewels(b, { ...both, useCharTickets: 200 }, o)).toBe(45000);
    expect(plannedJewels(b, { ...both, useSupportTickets: 400 }, o)).toBe(19500);
    // 무료 연차는 두 풀을 더한 뒤 한 번 뺀다
    const free = banner('a', '2026-12-13', 100);
    expect(plannedJewels(free, { ...both, useCharTickets: 200 }, o)).toBe(30000);
  });
  it('직접 입력', () => {
    expect(
      plannedJewels(
        banner('a', '2026-12-13'),
        { ...EMPTY_PLAN, pull: true, jewelsOverride: 3000, extraJewels: 1000 },
        o,
      ),
    ).toBe(4000);
  });
});

describe('픽업별 잔액 누적', () => {
  const income = daily(11, 31);
  const banners = [banner('b2', '2026-12-20'), banner('b1', '2026-12-15')];
  const plans = {
    b1: { ...EMPTY_PLAN, pool: 'chara' as const, pull: true, useCharTickets: 3, useStones: 1 },
  };
  const p = projectBalances('2026-12-10', R(20000, 0, 0, 30), banners, plans, income, o);

  it('시작일 순서, (직전, 시작일] 수입', () => {
    expect(p.map((x) => x.bannerId)).toEqual(['b1', 'b2']);
    expect(p[0]!.income).toEqual(R(500, 5, 5, 5));
    expect(p[1]!.income).toEqual(R(500, 5, 5, 5));
    expect(p[0]!.daysUntil).toBe(-5);
  });

  it('잔액과 부족 표시', () => {
    // 20000 + 500 − (19500 − 450) = 1450, 티켓 5 − 3 = 2, 조각 35 − 20 = 15
    expect(p[0]!.after).toEqual(R(1450, 2, 5, 15));
    expect(p[0]!.shortfall).toEqual({});
    const broke = projectBalances('2026-12-10', R(0), banners, plans, income, o);
    expect(broke[0]!.shortfall.jewels).toBe(19050 - 500);
  });

  it('요약·그래프', () => {
    const s = summarizePlan('2026-12-10', R(20000, 0, 0, 30), p, income, '2026-12-31');
    expect(s.income.jewels).toBe(2100);
    expect(s.final.jewels).toBe(20000 + 2100 - 19050);
    const series = balanceSeries('2026-12-10', R(20000, 0, 0, 30), p, income, '2026-12-31');
    expect(series).toHaveLength(22);
    expect(series.at(-1)!.value).toBe(s.final.jewels);
  });

  it('진행 중 픽업(기준일 전 시작)의 사용은 그래프 첫날에 반영', () => {
    const plan = { live: { ...EMPTY_PLAN, pull: true, jewelsOverride: 3000 } };
    const q = projectBalances('2026-12-13', R(10000), [banner('live', '2026-12-10')], plan, [], o);
    expect(q[0]!.after.jewels).toBe(7000);
    const series = balanceSeries('2026-12-13', R(10000), q, [], '2026-12-15');
    expect(series.map((x) => x.value)).toEqual([7000, 7000, 7000]);
  });

  it('기준일 이전 픽업은 수입 없이 사용만', () => {
    const q = projectBalances('2026-12-10', R(1000), [banner('old', '2026-12-01')], {}, income, o);
    expect(q[0]!.income).toEqual(R());
  });
});
