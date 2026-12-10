/**
 * 수입원 규칙 → 날짜별 수입(FUT-02·05). 순수 함수.
 * 시트('말딸 미래시 계산기')와 같은 집계 규칙: 기간 (from, to] — 시작일은 빼고 끝일은 넣는다.
 */
import type {
  IncomeCategory,
  IncomeItem,
  IncomeRule,
  PurchaseCondition,
  Resources,
  RewardSpec,
  RewardTable,
  RewardTableId,
  ServerDates,
} from '@uma/schema/data';
import { addDays, dayNumber, fromDayNumber } from './dates.ts';

export { addDays, dayNumber, diffDays, fromDayNumber, maxDate, minDate, weekday } from './dates.ts';

export const ZERO: Resources = Object.freeze({
  jewels: 0,
  charTickets: 0,
  supportTickets: 0,
  shards: 0,
});

export const RESOURCE_KEYS = ['jewels', 'charTickets', 'supportTickets', 'shards'] as const;
export type ResourceKey = (typeof RESOURCE_KEYS)[number];

export const addRes = (a: Resources, b: Resources): Resources => ({
  jewels: a.jewels + b.jewels,
  charTickets: a.charTickets + b.charTickets,
  supportTickets: a.supportTickets + b.supportTickets,
  shards: a.shards + b.shards,
});

export const subRes = (a: Resources, b: Resources): Resources => ({
  jewels: a.jewels - b.jewels,
  charTickets: a.charTickets - b.charTickets,
  supportTickets: a.supportTickets - b.supportTickets,
  shards: a.shards - b.shards,
});

export const isZero = (r: Resources): boolean => RESOURCE_KEYS.every((k) => r[k] === 0);

/** 사용자 상태 중 수입에 영향을 주는 부분(FUT-01) */
export interface IncomeState {
  ranks: { cm: string; loh: string; teamRace: string; circle: string };
  pass: 'premium' | 'normal';
  purchases: {
    dailyPack: boolean;
    dailyPackDate: string | null;
    selectTicket: boolean;
    heukwoo: boolean;
    medalShop: boolean;
  };
  monthlyShop: { charTickets: number; supportTickets: number };
}

export interface IncomeData {
  tables: readonly RewardTable[];
  rules: readonly IncomeRule[];
  items: readonly IncomeItem[];
}

/** 항목의 한국 날짜를 정하는 함수(앱은 @uma/data의 격차 모델로 만든다). */
export type DateResolver = (dates: ServerDates) => { date: string | null; estimated: boolean };

/**
 * 미래시 기본 해석: krDate → krEstimated → 모델(선택).
 * 시트·수집 단계에서 붙인 예상일(카테고리별 격차, 예: 리그 오브 히어로스 474일)을 일반 모델보다 우선한다.
 */
export function futureDateResolver(estimate?: (jpDate: string) => string): DateResolver {
  return (d) => {
    if (d.krDate) return { date: d.krDate, estimated: false };
    if (d.krEstimated) return { date: d.krEstimated, estimated: true };
    if (d.jpDate && estimate) return { date: estimate(d.jpDate), estimated: true };
    return { date: null, estimated: false };
  };
}

export interface IncomeEntry {
  date: string;
  estimated: boolean;
  category: IncomeCategory;
  name: string;
  /** IncomeItem.id 또는 IncomeRule.id */
  sourceId: string;
  reward: Resources;
}

const RANK_OF: Record<RewardTableId, (s: IncomeState) => string> = {
  cm: (s) => s.ranks.cm,
  'cm-legacy': (s) => s.ranks.cm,
  loh: (s) => s.ranks.loh,
  'loh-legacy': (s) => s.ranks.loh,
  'team-race': (s) => s.ranks.teamRace,
  circle: (s) => s.ranks.circle,
  'training-pass': (s) => s.pass,
};

/** 보상 정의 → 실제 재화. 표에 없는 랭크는 0(시트의 vlookup 실패와 달리 오류 대신 0). */
export function resolveReward(
  spec: RewardSpec,
  state: IncomeState,
  tables: readonly RewardTable[],
): Resources {
  switch (spec.kind) {
    case 'fixed':
      return spec.value;
    case 'monthlyShop':
      return {
        jewels: 0,
        charTickets: state.monthlyShop.charTickets,
        supportTickets: state.monthlyShop.supportTickets,
        shards: state.purchases.medalShop ? 1 : 0,
      };
    case 'table': {
      const table = tables.find((t) => t.id === spec.table);
      const rank = RANK_OF[spec.table](state);
      return table?.rows.find((r) => r.rank === rank)?.reward ?? ZERO;
    }
  }
}

export function conditionMet(c: PurchaseCondition | undefined, state: IncomeState): boolean {
  if (!c) return true;
  return state.purchases[c];
}

/** 반복 규칙의 지급일 중 (from, to]에 드는 날짜들 */
export function ruleDates(
  rule: IncomeRule,
  state: IncomeState,
  from: string,
  to: string,
): string[] {
  const start = rule.startFrom === 'dailyPackPurchase' ? state.purchases.dailyPackDate : rule.start;
  if (rule.startFrom && !start) return [];
  const lo = dayNumber(from) + 1;
  const hi = Math.min(dayNumber(to), rule.end ? dayNumber(rule.end) : Infinity);
  const s = start ? dayNumber(start) : -Infinity;
  const out: string[] = [];
  if (rule.every === 'day') {
    for (let d = Math.max(lo, s); d <= hi; d++) out.push(fromDayNumber(d));
  } else if (rule.every === 'week') {
    if (!start) throw new Error(`주간 규칙에는 시작일이 필요합니다: ${rule.id}`);
    const first = Math.max(lo, s);
    let d = s + Math.ceil((first - s) / 7) * 7;
    for (; d <= hi; d += 7) out.push(fromDayNumber(d));
  } else {
    const dom = rule.dayOfMonth ?? 1;
    const startDate = fromDayNumber(Math.max(lo, s === -Infinity ? lo : s));
    let y = Number(startDate.slice(0, 4));
    let m = Number(startDate.slice(5, 7));
    for (;;) {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(dom).padStart(2, '0')}`;
      const d = dayNumber(date);
      if (d > hi) break;
      if (d >= lo && d >= s) out.push(date);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }
  return out;
}

/**
 * 기간 (from, to]의 수입 목록. 날짜를 알 수 없는 항목은 뺀다.
 * 조건(과금 상품)을 만족하지 않거나 보상이 0인 항목도 뺀다.
 */
export function expandIncome(
  data: IncomeData,
  state: IncomeState,
  range: { from: string; to: string },
  resolve: DateResolver,
): IncomeEntry[] {
  const out: IncomeEntry[] = [];
  if (range.to <= range.from) return out;
  for (const rule of data.rules) {
    if (!conditionMet(rule.condition, state)) continue;
    const reward = resolveReward(rule.reward, state, data.tables);
    const ruleStart =
      rule.startFrom === 'dailyPackPurchase' ? state.purchases.dailyPackDate : rule.start;
    for (const date of ruleDates(rule, state, range.from, range.to)) {
      const first =
        rule.firstReward &&
        ruleStart &&
        (rule.cycleDays
          ? (dayNumber(date) - dayNumber(ruleStart)) % rule.cycleDays === 0
          : date === ruleStart);
      const r = first ? rule.firstReward! : reward;
      if (isZero(r)) continue;
      out.push({
        date,
        estimated: false,
        category: rule.category,
        name: rule.name,
        sourceId: rule.id,
        reward: r,
      });
    }
  }
  for (const item of data.items) {
    if (!conditionMet(item.condition, state)) continue;
    const { date, estimated } = resolve(item.dates);
    if (!date || date <= range.from || date > range.to) continue;
    const reward = resolveReward(item.reward, state, data.tables);
    if (isZero(reward)) continue;
    out.push({
      date,
      estimated,
      category: item.category,
      name: item.name,
      sourceId: item.id,
      reward,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 수입 합계 (from, to] */
export function sumIncome(entries: readonly IncomeEntry[], from: string, to: string): Resources {
  let total = ZERO;
  for (const e of entries) if (e.date > from && e.date <= to) total = addRes(total, e.reward);
  return total;
}

/** 기간 수입 계산기(FUT-05): 카테고리별 합계 + 총합 */
export function incomeByCategory(
  entries: readonly IncomeEntry[],
  from: string,
  to: string,
): { rows: { category: IncomeCategory; total: Resources; count: number }[]; total: Resources } {
  const map = new Map<IncomeCategory, { total: Resources; count: number }>();
  let total = ZERO;
  for (const e of entries) {
    if (e.date <= from || e.date > to) continue;
    const cur = map.get(e.category) ?? { total: ZERO, count: 0 };
    map.set(e.category, { total: addRes(cur.total, e.reward), count: cur.count + 1 });
    total = addRes(total, e.reward);
  }
  return { rows: [...map].map(([category, v]) => ({ category, ...v })), total };
}

/** 하루 단위 누적 수입(그래프용). from 다음 날부터 to까지. */
export function incomeTimeline(
  entries: readonly IncomeEntry[],
  from: string,
  to: string,
): { date: string; total: Resources }[] {
  const out: { date: string; total: Resources }[] = [];
  let i = 0;
  let total = ZERO;
  const sorted = entries.filter((e) => e.date > from && e.date <= to);
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) {
    while (i < sorted.length && sorted[i]!.date <= d) total = addRes(total, sorted[i++]!.reward);
    out.push({ date: d, total });
  }
  return out;
}

/** 시트 입력 상태 그대로의 기본값(기준일만 다름). 화면 초기값·테스트용 */
export const DEFAULT_INCOME_STATE: IncomeState = {
  ranks: { cm: '【그레이드】 A결 3위', loh: '【플레티넘 3】', teamRace: 'CLASS 5', circle: 'A+' },
  pass: 'premium',
  purchases: {
    dailyPack: false,
    dailyPackDate: null,
    selectTicket: false,
    heukwoo: false,
    medalShop: false,
  },
  monthlyShop: { charTickets: 0, supportTickets: 0 },
};
