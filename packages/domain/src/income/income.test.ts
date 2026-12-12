import { describe, expect, it } from 'vitest';
import type { IncomeData } from './index.ts';
import {
  DEFAULT_INCOME_STATE,
  PACKAGE_IDS,
  entryActive,
  expandIncome,
  legacyPurchases,
  purchaseDates,
  rankFor,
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
  packages: [
    {
      id: PACKAGE_IDS.dailyPack,
      name: '데일리 쥬얼팩',
      effect: { kind: 'dailyJewels', days: 30, first: R(550), daily: R(50) },
      sources: [],
    },
    {
      id: PACKAGE_IDS.passPremium,
      name: '트레이닝 패스 프리미엄',
      effect: { kind: 'tableRank', table: 'training-pass', rank: 'premium', fallback: 'normal' },
      sources: [],
    },
    {
      id: PACKAGE_IDS.selectTicket,
      name: '선택권',
      effect: { kind: 'offers', condition: 'selectTicket' },
      sources: [],
    },
    {
      id: PACKAGE_IDS.medalShop,
      name: '메달 상점',
      effect: { kind: 'monthlyShopShard', shards: 1 },
      sources: [],
    },
  ],
  tables: [
    {
      id: 'training-pass',
      rankKey: 'pass',
      label: '패스',
      group: 'routine',
      rows: [
        { rank: 'premium', reward: R(1850, 4, 4, 1) },
        { rank: 'normal', reward: R(500, 2, 2) },
      ],
    },
    {
      id: 'circle',
      rankKey: 'circle',
      label: '서클',
      group: 'routine',
      rows: [{ rank: 'A+', reward: R(1800) }],
    },
    {
      id: 'team-race',
      rankKey: 'teamRace',
      label: '팀레',
      group: 'pvp',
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

const entry = (
  packageId: string,
  from: string | null = null,
  to: string | null = null,
  count: number | null = null,
) => ({
  id: `${packageId}-${from}`,
  packageId,
  from,
  to,
  count,
});

const state = {
  ...DEFAULT_INCOME_STATE,
  purchases: [entry(PACKAGE_IDS.dailyPack, '2026-12-01'), entry(PACKAGE_IDS.medalShop)],
  monthlyShop: { charTickets: 7, supportTickets: 7 },
};

describe('반복 규칙', () => {
  it('매주: 시작 요일 유지, 끝일 포함', () => {
    const rule = data.rules.find((r) => r.id === 'team')!;
    const d = ruleDates(rule, '2026-12-10', '2027-01-31');
    expect(d).toEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']);
    expect(d.every((x) => weekday(x) === 1)).toBe(true);
  });

  it('매월 1일, 기간 (from, to]', () => {
    const rule = data.rules.find((r) => r.id === 'circle')!;
    expect(ruleDates(rule, '2026-12-01', '2027-02-01')).toEqual(['2027-01-01', '2027-02-01']);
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
    const none = { ...state, purchases: [entry(PACKAGE_IDS.medalShop)] };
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
    const at = '2027-01-01';
    const P = data.packages;
    expect(
      resolveReward({ kind: 'table', table: 'circle' }, state, data.tables, at, P).jewels,
    ).toBe(1800);
    expect(resolveReward({ kind: 'monthlyShop' }, state, data.tables, at, P)).toEqual(
      R(0, 7, 7, 1),
    );
    const other = { ...state, ranks: { ...state.ranks, circle: 'SS' } };
    expect(resolveReward({ kind: 'table', table: 'circle' }, other, data.tables, at, P)).toEqual(
      R(),
    );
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

describe('패키지 구매 일정(FUT-01)', () => {
  const P = data.packages;
  it('기간형: 시작일부터 30일마다, 횟수·끝일로 멈춘다', () => {
    expect(purchaseDates(entry('x', '2027-01-01'), 30, '2026-12-11', '2027-03-31')).toEqual([
      '2027-01-01',
      '2027-01-31',
      '2027-03-02',
    ]);
    expect(
      purchaseDates(entry('x', '2027-01-01', null, 1), 30, '2026-12-11', '2027-12-31'),
    ).toEqual(['2027-01-01']);
    expect(
      purchaseDates(entry('x', '2027-01-01', '2027-02-15'), 30, '2026-12-11', '2027-12-31'),
    ).toEqual(['2027-01-01', '2027-01-31']);
    // 시작이 없으면 기준 다음 날부터
    expect(purchaseDates(entry('x'), 30, '2026-12-11', '2027-01-09')).toEqual(['2026-12-11']);
  });

  it('2월 15일 쥬얼팩 한 번: 30일만 받는다', () => {
    const st = {
      ...DEFAULT_INCOME_STATE,
      purchases: [entry(PACKAGE_IDS.dailyPack, '2027-02-15', null, 1)],
    };
    const e = expandIncome(
      data,
      st,
      { from: '2027-01-01', to: '2027-06-30' },
      futureDateResolver(),
    ).filter((x) => x.category === 'daily-jewel-pack');
    expect(e).toHaveLength(30);
    expect(e[0]).toMatchObject({ date: '2027-02-15', reward: R(550) });
    expect(e.at(-1)!.date).toBe('2027-03-16');
  });

  it('1~3월 패스 프리미엄, 4월부터 일반', () => {
    const st = {
      ...DEFAULT_INCOME_STATE,
      purchases: [entry(PACKAGE_IDS.passPremium, '2027-01-01', '2027-03-31')],
    };
    expect(rankFor('training-pass', st, '2027-02-14', P)).toBe('premium');
    expect(rankFor('training-pass', st, '2027-04-14', P)).toBe('normal');
    expect(
      resolveReward({ kind: 'table', table: 'training-pass' }, st, data.tables, '2027-04-14', P),
    ).toEqual(R(500, 2, 2));
  });

  it('선택권: 산 기간에 나온 항목만', () => {
    const run = (from: string, to: string) =>
      expandIncome(
        data,
        { ...DEFAULT_INCOME_STATE, purchases: [entry(PACKAGE_IDS.selectTicket, from, to)] },
        { from: '2026-12-10', to: '2026-12-31' },
        futureDateResolver(),
      ).some((x) => x.sourceId === 'pkg');
    expect(run('2026-12-01', '2026-12-31')).toBe(true);
    expect(run('2026-12-16', '2026-12-31')).toBe(false);
  });

  it('옛 전역 구매 여부 → 끝 없는 일정', () => {
    const entries = legacyPurchases({
      pass: 'premium',
      purchases: {
        dailyPack: true,
        dailyPackDate: '2025-08-08',
        selectTicket: true,
        heukwoo: false,
        medalShop: true,
      },
    });
    expect(entries.map((e) => [e.packageId, e.from, e.to, e.count])).toEqual([
      [PACKAGE_IDS.dailyPack, '2025-08-08', null, null],
      [PACKAGE_IDS.passPremium, null, null, null],
      [PACKAGE_IDS.selectTicket, null, null, null],
      [PACKAGE_IDS.medalShop, null, null, null],
    ]);
    expect(entryActive(entries[1]!, '1999-01-01')).toBe(true);
  });
});
