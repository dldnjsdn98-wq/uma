/**
 * 완료 기준 1·2: 사용자 시트와 같은 입력(기준일 2026-12-10)에서 픽업별 예상 보유·기간 수입이 시트 값과 같은지.
 * 기대값은 시트 xlsx에서 뽑은 test/fixtures/future-sheet.json(collect future-sheet가 만든다).
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FutureBannersFile, FutureIncomeFile, Resources } from '@uma/schema/data';
import {
  addDays,
  expandIncome,
  futureDateResolver,
  sumIncome,
  legacyPurchases,
  type IncomeState,
  type LegacyPurchases,
} from '@uma/domain/income';
import {
  EMPTY_PLAN,
  projectBalances,
  type BannerPlan,
  type PlanBanner,
} from '@uma/domain/future-plan';
import { readJson } from '../src/util';
import { GENERATED } from '../src/paths';

interface Block {
  bannerId: string;
  start: string;
  plan: Partial<BannerPlan>;
  expected: { plannedJewels: number; after: Resources };
}
interface Range {
  from: string;
  to: string;
  total: Resources;
}
const fixture = readJson(path.join(__dirname, 'fixtures/future-sheet.json')) as {
  calculator: {
    base: string;
    holdings: Resources;
    /** 시트 입력 그대로(옛 전역 구매 여부) */
    income: Omit<IncomeState, 'purchases'> & LegacyPurchases;
    expectedJewels: { chara: number; support: number };
    blocks: Block[];
  };
  period: { start: string; end: string; total: Resources };
  rawRanges: Range[];
};
const income = readJson(path.join(GENERATED, 'future/income.json')) as FutureIncomeFile;
const bannersFile = readJson(path.join(GENERATED, 'future/banners.json')) as FutureBannersFile;
const calc = fixture.calculator;
// 시트의 전역 구매 여부를 구매 일정으로 옮긴다(store v1 → v2 마이그레이션과 같은 함수)
const state: IncomeState = {
  ranks: calc.income.ranks,
  monthlyShop: calc.income.monthlyShop,
  purchases: legacyPurchases(calc.income),
};
const entries = expandIncome(
  income,
  state,
  { from: '2020-01-01', to: '2035-12-31' },
  futureDateResolver(),
);

describe('시트 계산기 탭 대조', () => {
  const ids = new Set(calc.blocks.map((b) => b.bannerId));
  const banners: PlanBanner[] = bannersFile.items
    .filter((b) => ids.has(b.id))
    .map((b) => ({
      id: b.id,
      name: b.name,
      start: (b.dates.krDate ?? b.dates.krEstimated)!,
      end: b.endKr,
      estimated: !b.dates.krDate,
      freePulls: b.freePulls,
      kind: b.kind,
    }));
  const plans = Object.fromEntries(
    calc.blocks.map((b) => [b.bannerId, { ...EMPTY_PLAN, ...b.plan }]),
  );
  const result = projectBalances(calc.base, calc.holdings, banners, plans, entries, {
    expectedJewels: calc.expectedJewels,
    pullCost: 150,
    shardsPerStone: 20,
  });

  it('픽업 32개 모두 데이터에 있다', () => {
    expect(calc.blocks).toHaveLength(32);
    expect(result).toHaveLength(32);
  });

  it.each(calc.blocks.map((b) => ({ start: b.start, b })))(
    '$start 픽업 예상 보유·사용 예정 쥬얼',
    ({ b }) => {
      const p = result.find((r) => r.bannerId === b.bannerId)!;
      expect(p.after).toEqual(b.expected.after);
      expect(p.spend.jewels).toBe(b.expected.plannedJewels);
    },
  );
});

describe('시트 기간 사료 계산기 대조', () => {
  it.each(fixture.rawRanges.filter((r) => r.from >= calc.base))(
    '기준일 이후 ($from, $to]: 원본 행 합계와 같다',
    (range) => {
      expect(sumIncome(entries, range.from, range.to)).toEqual(range.total);
    },
  );

  it('과거 기간: 일일 미션만 차이(시트 목록이 기준일부터 시작) — 결정 기록', () => {
    const p = fixture.period;
    const from = addDays(p.start, -1);
    const days = (Date.parse(p.end) - Date.parse(from)) / 86_400_000;
    const ours = sumIncome(entries, from, p.end);
    expect(ours.jewels - p.total.jewels).toBe(days * 50);
    expect({ ...ours, jewels: 0 }).toEqual({ ...p.total, jewels: 0 });
    const past = fixture.rawRanges.find((r) => r.from < calc.base)!;
    const diff = sumIncome(entries, past.from, past.to).jewels - past.total.jewels;
    const pastDays = (Date.parse(calc.base) - Date.parse(past.from)) / 86_400_000;
    expect(diff).toBe(
      Math.min(pastDays, (Date.parse(past.to) - Date.parse(past.from)) / 86_400_000) * 50,
    );
  });
});
