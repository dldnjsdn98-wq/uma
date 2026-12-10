import { describe, expect, it } from 'vitest';
import type { IncomeData } from './index.ts';
import {
  DEFAULT_INCOME_STATE,
  expandIncome,
  futureDateResolver,
  incomeByCategory,
  incomeTimeline,
  resolveReward,
  ruleDates,
  sumIncome,
  weekday,
} from './index.ts';

const R = (jewels = 0, charTickets = 0, supportTickets = 0, shards = 0) => ({
  jewels,
  charTickets,
  supportTickets,
  shards,
});

const data: IncomeData = {
  tables: [
    { id: 'circle', rankKey: 'circle', label: '서클', rows: [{ rank: 'A+', reward: R(1800) }] },
    {
      id: 'team-race',
      rankKey: 'teamRace',
      label: '팀레',
      rows: [{ rank: 'CLASS 5', reward: R(150) }],
    },
  ],
  rules: [
    {
      id: 'daily',
      category: 'daily-mission',
      name: '일일',
      every: 'day',
      start: null,
      end: null,
      reward: { kind: 'fixed', value: R(50) },
    },
    {
      id: 'pack',
      category: 'daily-jewel-pack',
      name: '팩',
      every: 'day',
      start: null,
      startFrom: 'dailyPackPurchase',
      end: null,
      reward: { kind: 'fixed', value: R(50) },
      firstReward: R(550),
      cycleDays: 30,
      condition: 'dailyPack',
    },
    {
      id: 'team',
      category: 'team-race',
      name: '팀레',
      every: 'week',
      start: '2025-05-12',
      end: '2027-01-04',
      reward: { kind: 'table', table: 'team-race' },
    },
    {
      id: 'circle',
      category: 'circle',
      name: '서클',
      every: 'month',
      start: '2025-05-01',
      end: null,
      dayOfMonth: 1,
      reward: { kind: 'table', table: 'circle' },
    },
    {
      id: 'shop',
      category: 'monthly-shop',
      name: '월초',
      every: 'month',
      start: '2025-12-01',
      end: null,
      dayOfMonth: 1,
      reward: { kind: 'monthlyShop' },
    },
  ],
  items: [
    {
      id: 'ev',
      category: 'event',
      name: '이벤트',
      dates: { krDate: null, krEstimated: '2026-12-20', jpDate: '2025-08-31' },
      reward: { kind: 'fixed', value: R(2910, 2, 2, 3) },
    },
    {
      id: 'jp-only',
      category: 'misc',
      name: '일본만',
      dates: { krDate: null, krEstimated: null, jpDate: '2025-09-01' },
      reward: { kind: 'fixed', value: R(100) },
    },
    {
      id: 'pkg',
      category: 'package-select',
      name: '선택권',
      dates: { krDate: '2026-12-15', krEstimated: null, jpDate: null },
      reward: { kind: 'fixed', value: R(5000) },
      condition: 'selectTicket',
    },
  ],
};

const state = {
  ...DEFAULT_INCOME_STATE,
  purchases: {
    ...DEFAULT_INCOME_STATE.purchases,
    dailyPack: true,
    dailyPackDate: '2026-12-01',
    medalShop: true,
  },
  monthlyShop: { charTickets: 7, supportTickets: 7 },
};

describe('반복 규칙', () => {
  it('매주: 시작 요일 유지, 끝일 포함', () => {
    const rule = data.rules.find((r) => r.id === 'team')!;
    const d = ruleDates(rule, state, '2026-12-10', '2027-01-31');
    expect(d).toEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']);
    expect(d.every((x) => weekday(x) === 1)).toBe(true);
  });

  it('매월 1일, 기간 (from, to]', () => {
    const rule = data.rules.find((r) => r.id === 'circle')!;
    expect(ruleDates(rule, state, '2026-12-01', '2027-02-01')).toEqual([
      '2027-01-01',
      '2027-02-01',
    ]);
  });

  it('데일리 쥬얼팩: 구매일부터 30일마다 첫날 550', () => {
    const e = expandIncome(
      data,
      state,
      { from: '2026-11-30', to: '2027-01-01' },
      futureDateResolver(),
    );
    const pack = e.filter((x) => x.category === 'daily-jewel-pack');
    expect(pack).toHaveLength(32);
    expect(pack.filter((x) => x.reward.jewels === 550).map((x) => x.date)).toEqual([
      '2026-12-01',
      '2026-12-31',
    ]);
  });

  it('구매하지 않으면 쥬얼팩·선택권 없음', () => {
    const none = { ...state, purchases: { ...state.purchases, dailyPack: false } };
    const e = expandIncome(
      data,
      none,
      { from: '2026-12-10', to: '2026-12-31' },
      futureDateResolver(),
    );
    expect(
      e.some((x) => x.category === 'daily-jewel-pack' || x.category === 'package-select'),
    ).toBe(false);
  });
});

describe('보상 해석', () => {
  it('랭크 표·월초 상점·없는 랭크', () => {
    expect(resolveReward({ kind: 'table', table: 'circle' }, state, data.tables).jewels).toBe(1800);
    expect(resolveReward({ kind: 'monthlyShop' }, state, data.tables)).toEqual(R(0, 7, 7, 1));
    const other = { ...state, ranks: { ...state.ranks, circle: 'SS' } };
    expect(resolveReward({ kind: 'table', table: 'circle' }, other, data.tables)).toEqual(R());
  });
});

describe('기간 합계', () => {
  const resolve = futureDateResolver((jp) => `${Number(jp.slice(0, 4)) + 1}${jp.slice(4)}`);
  const e = expandIncome(data, state, { from: '2026-12-10', to: '2027-01-10' }, resolve);

  it('예상일 항목과 모델 예상', () => {
    const ev = e.find((x) => x.sourceId === 'ev')!;
    expect(ev).toMatchObject({ date: '2026-12-20', estimated: true });
    // 일본 날짜만 있으면 모델(여기서는 +1년) → 2026-09-01이라 범위 밖
    expect(e.some((x) => x.sourceId === 'jp-only')).toBe(false);
  });

  it('카테고리별 합계 = 전체 합계', () => {
    const by = incomeByCategory(e, '2026-12-10', '2027-01-10');
    const total = sumIncome(e, '2026-12-10', '2027-01-10');
    expect(by.total).toEqual(total);
    expect(by.rows.reduce((s, r) => s + r.total.jewels, 0)).toBe(total.jewels);
    // 일일 31 × 50, 팩 31일(12/31 550), 팀레 4회, 서클 1회, 이벤트, 월초 1회
    expect(total.jewels).toBe(31 * 50 + (30 * 50 + 550) + 4 * 150 + 1800 + 2910);
    expect(total.charTickets).toBe(2 + 7);
  });

  it('하루 단위 누적', () => {
    const t = incomeTimeline(e, '2026-12-10', '2027-01-10');
    expect(t).toHaveLength(31);
    expect(t.at(-1)!.total).toEqual(sumIncome(e, '2026-12-10', '2027-01-10'));
  });
});
