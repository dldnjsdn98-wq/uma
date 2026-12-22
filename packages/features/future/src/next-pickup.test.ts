import { describe, expect, it } from 'vitest';
import { projectBalances, type PlanBanner } from '@uma/domain/future-plan';
import { nextPickup } from './next-pickup.ts';

const banner = (id: string, start: string, over: Partial<PlanBanner> = {}): PlanBanner => ({
  id,
  name: id,
  start,
  end: null,
  estimated: false,
  freePulls: 0,
  kind: 'chara',
  ...over,
});
const options = {
  expectedJewels: { chara: 19500, support: 45000 },
  pullCost: 150,
  shardsPerStone: 60,
};
const base = '2026-12-22';
const holdings = { jewels: 1000, charTickets: 3, supportTickets: 5, shards: 0 };
const view = (upcoming: PlanBanner[], h = holdings, plans = {}) => ({
  base,
  upcoming,
  options,
  projections: projectBalances(base, h, upcoming, plans, [], options),
});

describe('다음 픽업까지 몇 연(B2)', () => {
  it('쥬얼은 1회 비용으로 내림하고, 픽업 종류에 맞는 티켓과 무료 연차를 더한다', () => {
    const at = (over: Partial<PlanBanner>) => nextPickup(view([banner('a', '2026-12-25', over)]))!;
    expect(at({ freePulls: 10 })).toMatchObject({
      daysLeft: 3,
      pulls: 19,
      fromJewels: 6,
      fromTickets: 3,
      freePulls: 10,
    });
    expect(at({ kind: 'support' }).fromTickets).toBe(5);
    expect(at({ kind: 'both' }).fromTickets).toBe(8);
  });

  it('진행 중인 픽업은 건너뛰되 거기에 쓰기로 한 재화는 뺀다', () => {
    const upcoming = [
      banner('now', '2026-12-20', { end: '2026-12-30' }),
      banner('next', '2027-01-05'),
    ];
    const plan = {
      pool: 'chara' as const,
      pull: true,
      useCharTickets: 3,
      useSupportTickets: 0,
      extraJewels: 0,
      useStones: 0,
      jewelsOverride: 700,
      targetLimitBreak: 4,
    };
    const next = nextPickup(view(upcoming, holdings, { now: plan }))!;
    expect(next.banner.id).toBe('next');
    expect(next).toMatchObject({ pulls: 2, fromJewels: 2, fromTickets: 0 });
  });

  it('오늘 시작하면 0일 남음, 잔액이 모자라면 0연, 앞으로 시작하는 픽업이 없으면 null', () => {
    const short = { ...holdings, jewels: -500, charTickets: -1 };
    expect(nextPickup(view([banner('a', base)], short))).toMatchObject({ daysLeft: 0, pulls: 0 });
    expect(nextPickup(view([banner('a', '2026-12-20', { end: '2026-12-30' })]))).toBeNull();
    expect(nextPickup(view([]))).toBeNull();
  });
});
