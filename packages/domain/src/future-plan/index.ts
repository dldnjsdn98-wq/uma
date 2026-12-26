/**
 * 가챠 계획 → 픽업별 잔액(FUT-04·07). 순수 함수.
 * 시트와 같은 누적: 픽업 i의 잔액 = 직전 잔액 + (직전 시점, 시작일] 수입 − 이번 사용.
 * 첫 픽업의 직전 시점은 기준일, 기준일 이전에 시작한 픽업은 수입 없이 사용만 반영한다.
 */
import type { BannerKind, GachaRulesFile, Resources } from '@uma/schema/data';
import {
  RESOURCE_KEYS,
  ZERO,
  addRes,
  diffDays,
  subRes,
  sumIncome,
  type IncomeEntry,
} from '../income/index.ts';

export type PlanPool = BannerKind;

/** 픽업 하나의 사용 계획(FUT-04 입력) */
export interface BannerPlan {
  /** 뽑을 풀: 말 / 서포트 / 둘 다 */
  pool: PlanPool;
  /** 뽑을지 */
  pull: boolean;
  useCharTickets: number;
  useSupportTickets: number;
  /** 추가로 쓸 쥬얼(과금 등). 시트처럼 뽑기 여부와 상관없이 사용 쥬얼에 더한다 */
  extraJewels: number;
  /** 한계돌파석 사용 수(조각 shardsPerStone개씩) */
  useStones: number;
  /** 사용 쥬얼을 직접 정함(null이면 기대값 − 티켓·무료 몫으로 계산) */
  jewelsOverride: number | null;
  /** 서포트 목표 돌파(0~4, 기대값 패널용) */
  targetLimitBreak: number;
  /** 대상 서포트 보유 돌파 직접 입력(0~4). null·없음이면 보유 목록(T02)에서 읽는다 */
  ownedLimitBreak?: number | null;
}

export const EMPTY_PLAN: BannerPlan = {
  pool: 'chara',
  pull: false,
  useCharTickets: 0,
  useSupportTickets: 0,
  extraJewels: 0,
  useStones: 0,
  jewelsOverride: null,
  targetLimitBreak: 4,
};

export interface PlanBanner {
  id: string;
  name: string;
  /** 한국 시작일(확정 또는 예상) */
  start: string;
  end: string | null;
  estimated: boolean;
  freePulls: number;
  kind: BannerKind;
  /** 대상 카드(도감 id, 시트 약칭 순서). 첫 번째가 기본 목표 */
  targets?: { cards: readonly string[]; supports: readonly string[] };
  /** 메모(시트 비고·사용자 입력) */
  note?: string | null;
}

export interface ProjectionOptions {
  /** 풀별 기대 쥬얼(단순 모드: 시트 고정값, 아니면 gacha 계산값) */
  expectedJewels: { chara: number; support: number };
  pullCost: number;
  shardsPerStone: number;
}

export const projectionOptions = (
  rules: Pick<GachaRulesFile, 'pullCost' | 'shardsPerStone' | 'simpleExpected'>,
  expectedJewels = rules.simpleExpected,
): ProjectionOptions => ({
  expectedJewels,
  pullCost: rules.pullCost,
  shardsPerStone: rules.shardsPerStone,
});

/**
 * 사용 예정 쥬얼(시트 J열).
 * 풀마다 기대 쥬얼 − 그 풀 티켓 × 1회 비용(0 이상: 남는 티켓은 다른 풀에 못 쓴다)을 더한 뒤
 * 무료 연차 × 1회 비용을 한 번만 뺀다. 음수는 0.
 * 시트는 '말딸' 풀에서 무료 연차를 빼지 않았다(결정 기록: 모든 풀에서 뺀다).
 */
export function plannedJewels(banner: PlanBanner, plan: BannerPlan, o: ProjectionOptions): number {
  if (plan.jewelsOverride !== null) return Math.max(0, plan.jewelsOverride) + plan.extraJewels;
  if (!plan.pull) return plan.extraJewels;
  let need = 0;
  if (plan.pool !== 'support')
    need += Math.max(0, o.expectedJewels.chara - plan.useCharTickets * o.pullCost);
  if (plan.pool !== 'chara')
    need += Math.max(0, o.expectedJewels.support - plan.useSupportTickets * o.pullCost);
  need -= banner.freePulls * o.pullCost;
  return Math.max(0, need) + plan.extraJewels;
}

export interface BannerProjection {
  bannerId: string;
  start: string;
  /** 기준일 − 시작일(시트 '남은 날짜'와 같은 부호: 미래면 음수) → 화면은 D-n으로 표시 */
  daysUntil: number;
  /** 이번 구간 수입 */
  income: Resources;
  /** 사용 전 보유 */
  available: Resources;
  spend: Resources;
  /** 사용 후 잔액(시트 '보유' 칸) */
  after: Resources;
  /** 부족분(양수) — 잔액이 음수인 재화만 */
  shortfall: Partial<Resources>;
}

export function projectBalances(
  base: string,
  holdings: Resources,
  banners: readonly PlanBanner[],
  plans: Readonly<Record<string, BannerPlan | undefined>>,
  income: readonly IncomeEntry[],
  o: ProjectionOptions,
): BannerProjection[] {
  const out: BannerProjection[] = [];
  let balance = holdings;
  let cursor = base;
  const sorted = [...banners].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (const b of sorted) {
    const plan = plans[b.id] ?? EMPTY_PLAN;
    const gained = b.start > cursor ? sumIncome(income, cursor, b.start) : ZERO;
    if (b.start > cursor) cursor = b.start;
    const available = addRes(balance, gained);
    const spend: Resources = {
      jewels: plannedJewels(b, plan, o),
      charTickets: plan.useCharTickets,
      supportTickets: plan.useSupportTickets,
      shards: plan.useStones * o.shardsPerStone,
    };
    const after = subRes(available, spend);
    const shortfall: Partial<Resources> = {};
    for (const k of RESOURCE_KEYS) if (after[k] < 0) shortfall[k] = -after[k];
    out.push({
      bannerId: b.id,
      start: b.start,
      daysUntil: diffDays(base, b.start),
      income: gained,
      available,
      spend,
      after,
      shortfall,
    });
    balance = after;
  }
  return out;
}

export interface PlanSummary {
  income: Resources;
  spend: Resources;
  final: Resources;
  /** 부족이 생기는 픽업 수 */
  shortBanners: number;
}

/** 상단 요약: 기준일 ~ end 수입·지출·최종 잔액 */
export function summarizePlan(
  base: string,
  holdings: Resources,
  projections: readonly BannerProjection[],
  income: readonly IncomeEntry[],
  end: string,
): PlanSummary {
  const totalIncome = sumIncome(income, base, end);
  const spend = projections
    .filter((p) => p.start <= end)
    .reduce((s, p) => addRes(s, p.spend), ZERO);
  return {
    income: totalIncome,
    spend,
    final: subRes(addRes(holdings, totalIncome), spend),
    shortBanners: projections.filter((p) => Object.keys(p.shortfall).length > 0).length,
  };
}

/**
 * 쥬얼 잔액 추이(그래프): 하루 단위, 픽업 시작일에 사용을 반영.
 * 기준일 이전에 시작한(진행 중인) 픽업의 사용은 기준일에 반영한다.
 * step일 간격으로 줄여 점 수를 제한한다.
 */
export function balanceSeries(
  base: string,
  holdings: Resources,
  projections: readonly BannerProjection[],
  income: readonly IncomeEntry[],
  end: string,
  key: keyof Resources = 'jewels',
): { date: string; value: number }[] {
  const days = Math.max(0, diffDays(end, base));
  const spendByDate = new Map<string, number>();
  for (const p of projections) {
    const at = p.start < base ? base : p.start;
    spendByDate.set(at, (spendByDate.get(at) ?? 0) + p.spend[key]);
  }
  const incomeByDate = new Map<string, number>();
  for (const e of income) incomeByDate.set(e.date, (incomeByDate.get(e.date) ?? 0) + e.reward[key]);
  let v = holdings[key] - (spendByDate.get(base) ?? 0);
  const out: { date: string; value: number }[] = [{ date: base, value: v }];
  let d = base;
  for (let i = 1; i <= days; i++) {
    d = nextDay(d);
    v += (incomeByDate.get(d) ?? 0) - (spendByDate.get(d) ?? 0);
    out.push({ date: d, value: v });
  }
  return out;
}

function nextDay(date: string): string {
  const t = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
  return new Date(t + 86_400_000).toISOString().slice(0, 10);
}

/** 시나리오(FUT-07): 같은 계획을 조건만 바꿔 비교 */
export interface ScenarioResult<Id extends string = string> {
  id: Id;
  final: Resources;
  shortBanners: number;
  projections: BannerProjection[];
}
