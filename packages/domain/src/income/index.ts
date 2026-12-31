/**
 * 수입원 규칙 → 날짜별 수입(FUT-02·05). 순수 함수.
 * 시트('말딸 미래시 계산기')와 같은 집계 규칙: 기간 (from, to] — 시작일은 빼고 끝일은 넣는다.
 */
import type {
  FuturePackage,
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

/**
 * 패키지 구매 일정 한 줄(FUT-01). from·to는 한국 날짜(둘 다 포함), null이면 끝이 없다.
 * count는 데일리 쥬얼팩처럼 기간형 상품을 몇 번 살지(null이면 기간 안에서 계속 다시 산다).
 */
export interface PurchaseEntry {
  id: string;
  packageId: string;
  from: string | null;
  to: string | null;
  count: number | null;
}

/** 사용자 상태 중 수입에 영향을 주는 부분(FUT-01) */
export interface IncomeState {
  ranks: { cm: string; loh: string; teamRace: string; circle: string };
  /** 패키지 구매 일정(여러 줄) */
  purchases: readonly PurchaseEntry[];
  monthlyShop: { charTickets: number; supportTickets: number };
  /**
   * 시작일이 빈 기간형 패키지(데일리 쥬얼팩)의 첫 구매일. 보통 계획 기준일 다음 날.
   * 이 값이 있어야 조회 구간이 달라도(계획 화면·기간 수입 탭) 30일 주기가 같다. 없으면 조회 구간 다음 날
   */
  purchaseAnchor?: string;
}

export interface IncomeData {
  tables: readonly RewardTable[];
  rules: readonly IncomeRule[];
  items: readonly IncomeItem[];
  packages: readonly FuturePackage[];
}

/** 옛 저장 형식(store v1, 시트 입력)의 전역 구매 여부 */
export interface LegacyPurchases {
  pass: 'premium' | 'normal';
  purchases: {
    dailyPack: boolean;
    dailyPackDate: string | null;
    selectTicket: boolean;
    heukwoo: boolean;
    medalShop: boolean;
  };
}

/** 패키지 id(데이터 future/income.json의 packages와 같다) */
export const PACKAGE_IDS = {
  dailyPack: 'daily-jewel-pack',
  passPremium: 'training-pass-premium',
  selectTicket: 'select-ticket',
  heukwoo: 'heukwoo-pack',
  medalShop: 'medal-shop',
} as const;

/**
 * 옛 전역 구매 여부 → 구매 일정(끝 없는 한 줄씩). 데일리 쥬얼팩은 구매일을 시작으로 둬 30일 주기를 지킨다.
 * store v1 → v2 마이그레이션과 시트 대조 테스트가 같이 쓴다.
 */
export function legacyPurchases(old: LegacyPurchases): PurchaseEntry[] {
  const out: PurchaseEntry[] = [];
  const add = (packageId: string, from: string | null = null) =>
    out.push({ id: `legacy-${packageId}`, packageId, from, to: null, count: null });
  if (old.purchases.dailyPack) add(PACKAGE_IDS.dailyPack, old.purchases.dailyPackDate);
  if (old.pass === 'premium') add(PACKAGE_IDS.passPremium);
  if (old.purchases.selectTicket) add(PACKAGE_IDS.selectTicket);
  if (old.purchases.heukwoo) add(PACKAGE_IDS.heukwoo);
  if (old.purchases.medalShop) add(PACKAGE_IDS.medalShop);
  return out;
}

/** 이 날짜에 구매 일정이 걸려 있는가 */
export const entryActive = (e: PurchaseEntry, date: string): boolean =>
  (e.from === null || date >= e.from) && (e.to === null || date <= e.to);

const activeEntries = (state: IncomeState, packageId: string, date: string) =>
  state.purchases.filter((e) => e.packageId === packageId && entryActive(e, date));

/**
 * 기간형 패키지(dailyJewels)를 사는 날짜들. from(없으면 defaultStart)부터 days일마다 다시 산다.
 * count가 있으면 그 횟수까지, to가 있으면 그날까지, 늦어도 until까지.
 */
export function purchaseDates(
  e: PurchaseEntry,
  days: number,
  defaultStart: string,
  until: string,
): string[] {
  const start = e.from ?? defaultStart;
  const out: string[] = [];
  const last = e.to && e.to < until ? e.to : until;
  for (let k = 0; ; k++) {
    if (e.count !== null && k >= e.count) break;
    const d = addDays(start, k * days);
    if (d > last) break;
    out.push(d);
  }
  return out;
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
  /** 랭크·등급(현재 설정값)에 따라 달라지는 보상인가 */
  rankBased?: boolean;
}

const RANK_OF: Record<RewardTableId, (s: IncomeState) => string> = {
  cm: (s) => s.ranks.cm,
  'cm-legacy': (s) => s.ranks.cm,
  loh: (s) => s.ranks.loh,
  'loh-legacy': (s) => s.ranks.loh,
  'team-race': (s) => s.ranks.teamRace,
  circle: (s) => s.ranks.circle,
  'training-pass': () => 'normal',
};

/** 이 날짜의 보상표 랭크: 랭크를 바꾸는 패키지(트레이닝 패스 프리미엄)가 걸려 있으면 그 랭크 */
export function rankFor(
  table: RewardTableId,
  state: IncomeState,
  date: string,
  packages: readonly FuturePackage[],
): string {
  for (const p of packages) {
    if (p.effect.kind !== 'tableRank' || p.effect.table !== table) continue;
    return activeEntries(state, p.id, date).length ? p.effect.rank : p.effect.fallback;
  }
  return RANK_OF[table](state);
}

/**
 * 보상 정의 → 실제 재화(그 날짜의 랭크·구매 일정 기준). 표에 없는 랭크는 0(시트의 vlookup 실패와 달리 오류 대신 0).
 */
export function resolveReward(
  spec: RewardSpec,
  state: IncomeState,
  tables: readonly RewardTable[],
  date: string,
  packages: readonly FuturePackage[] = [],
): Resources {
  switch (spec.kind) {
    case 'fixed':
      return spec.value;
    case 'monthlyShop': {
      let shards = 0;
      for (const p of packages)
        if (p.effect.kind === 'monthlyShopShard' && activeEntries(state, p.id, date).length)
          shards += p.effect.shards;
      return {
        jewels: 0,
        charTickets: state.monthlyShop.charTickets,
        supportTickets: state.monthlyShop.supportTickets,
        shards,
      };
    }
    case 'table': {
      const table = tables.find((t) => t.id === spec.table);
      const rank = rankFor(spec.table, state, date, packages);
      return table?.rows.find((r) => r.rank === rank)?.reward ?? ZERO;
    }
  }
}

/** 랭크·구매 여부에 따라 달라지는 보상인가(화면의 '랭크 기준' 표시) */
export const rewardDependsOnRank = (spec: RewardSpec): boolean => spec.kind === 'table';

/** 조건부 항목(선택권·흑우팩 보너스)을 이 날짜에 받는가 */
export function conditionMet(
  c: PurchaseCondition | undefined,
  state: IncomeState,
  date: string,
  packages: readonly FuturePackage[],
): boolean {
  if (!c) return true;
  return packages.some(
    (p) =>
      p.effect.kind === 'offers' &&
      p.effect.condition === c &&
      activeEntries(state, p.id, date).length > 0,
  );
}

/** 반복 규칙의 지급일 중 (from, to]에 드는 날짜들 */
export function ruleDates(rule: IncomeRule, from: string, to: string): string[] {
  const start = rule.start;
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

interface DateRange {
  /** 이 날짜는 빼고 다음 날부터 */
  from: string;
  to: string;
}

/** 반복 규칙(일일 미션·팀 레이스·서클·월초 상점)의 지급 */
function ruleEntries(data: IncomeData, state: IncomeState, range: DateRange): IncomeEntry[] {
  const out: IncomeEntry[] = [];
  for (const rule of data.rules) {
    for (const date of ruleDates(rule, range.from, range.to)) {
      if (!conditionMet(rule.condition, state, date, data.packages)) continue;
      const reward = resolveReward(rule.reward, state, data.tables, date, data.packages);
      if (isZero(reward)) continue;
      out.push({
        date,
        estimated: false,
        category: rule.category,
        name: rule.name,
        sourceId: rule.id,
        reward,
        rankBased: rewardDependsOnRank(rule.reward),
      });
    }
  }
  return out;
}

/** 기간형 패키지(데일리 쥬얼팩): 산 날 first, 이후 days-1일 daily */
function packageEntries(data: IncomeData, state: IncomeState, range: DateRange): IncomeEntry[] {
  const out: IncomeEntry[] = [];
  const anchor = state.purchaseAnchor ?? addDays(range.from, 1);
  for (const entry of state.purchases) {
    const pkg = data.packages.find((p) => p.id === entry.packageId);
    if (!pkg || pkg.effect.kind !== 'dailyJewels') continue;
    const { days, first, daily } = pkg.effect;
    for (const bought of purchaseDates(entry, days, anchor, range.to)) {
      for (let k = 0; k < days; k++) {
        const date = addDays(bought, k);
        if (date <= range.from || date > range.to) continue;
        const reward = k === 0 ? first : daily;
        if (isZero(reward)) continue;
        out.push({
          date,
          estimated: false,
          category: 'daily-jewel-pack',
          name: pkg.name,
          sourceId: `${pkg.id}:${entry.id}`,
          reward,
        });
      }
    }
  }
  return out;
}

/** 날짜가 정해진 항목 */
function itemEntries(
  data: IncomeData,
  state: IncomeState,
  range: DateRange,
  resolve: DateResolver,
): IncomeEntry[] {
  const out: IncomeEntry[] = [];
  for (const item of data.items) {
    const { date, estimated } = resolve(item.dates);
    if (!date || date <= range.from || date > range.to) continue;
    if (!conditionMet(item.condition, state, date, data.packages)) continue;
    const reward = resolveReward(item.reward, state, data.tables, date, data.packages);
    if (isZero(reward)) continue;
    out.push({
      date,
      estimated,
      category: item.category,
      name: item.name,
      sourceId: item.id,
      reward,
      rankBased: rewardDependsOnRank(item.reward),
    });
  }
  return out;
}

/**
 * 기간 (from, to]의 수입 목록. 날짜를 알 수 없는 항목은 뺀다.
 * 조건(과금 상품)을 만족하지 않거나 보상이 0인 항목도 뺀다. 같은 날은 규칙 → 패키지 → 항목 순서.
 */
export function expandIncome(
  data: IncomeData,
  state: IncomeState,
  range: { from: string; to: string },
  resolve: DateResolver,
): IncomeEntry[] {
  if (range.to <= range.from) return [];
  return [
    ...ruleEntries(data, state, range),
    ...packageEntries(data, state, range),
    ...itemEntries(data, state, range, resolve),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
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
  purchases: [],
  monthlyShop: { charTickets: 0, supportTickets: 0 },
};
