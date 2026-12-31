/**
 * 화면용 계산 조립(순수): 데이터 + 저장된 계획 + 오버라이드 → 수입·잔액·확률.
 * 계산 자체는 @uma/domain(income·gacha·future-plan)에 있고 여기서는 엮기만 한다.
 */
import type {
  Competition,
  CoursesIndex,
  FutureBanner,
  FutureBannersFile,
  FutureEvent,
  FutureEventsFile,
  FutureIncomeFile,
  GachaRulesFile,
  IncomeItem,
  KrJpOffsetModel,
  Resources,
} from '@uma/schema/data';
import { findCourse } from '@uma/data';
import { makeKrEstimator } from '@uma/data/server-date';
import type { ServerDates } from '@uma/schema/data';
import { calibrateDates, type KrCalibration } from '@uma/domain/kr-release';
import { krBasis, krCalibration } from '@uma/feature-shell/selectors';
import type { GoalTarget } from '@uma/schema/goal';
import {
  PACKAGE_IDS,
  ZERO,
  addDays,
  diffDays,
  addRes,
  conditionMet,
  expandIncome,
  resolveReward,
  rewardDependsOnRank,
  futureDateResolver,
  type DateResolver,
  type IncomeEntry,
  type IncomeState,
} from '@uma/domain/income';
import {
  EMPTY_PLAN,
  projectBalances,
  summarizePlan,
  type BannerPlan,
  type BannerProjection,
  type PlanBanner,
  type PlanSummary,
  type ProjectionOptions,
} from '@uma/domain/future-plan';
import { copiesNeeded, exactModel, successProbability, type GachaModel } from '@uma/domain/gacha';
import { monthRail } from './month-rail.ts';
import type { FutureOverride, FuturePlan } from './store.ts';

export interface FutureData {
  income: FutureIncomeFile;
  banners: FutureBannersFile;
  events: FutureEventsFile;
  gachaRules: GachaRulesFile;
  offset: KrJpOffsetModel;
}

/**
 * 계획 → 수입 계산 상태. 시작일이 빈 기간형 패키지는 기준일 다음 날 처음 산 것으로 고정한다(조회 구간과 무관).
 */
export const incomeState = (p: FuturePlan, today: string): IncomeState => ({
  ranks: p.ranks,
  purchases: p.purchases,
  monthlyShop: p.monthlyShop,
  purchaseAnchor: addDays(p.base ?? today, 1),
});

/** 이 패키지를 계획 전체(끝 없이)에서 켜고 끈 구매 일정(시나리오용) */
export function togglePackage(
  purchases: FuturePlan['purchases'],
  packageId: string,
): FuturePlan['purchases'] {
  return purchases.some((e) => e.packageId === packageId)
    ? purchases.filter((e) => e.packageId !== packageId)
    : [...purchases, { id: `scenario-${packageId}`, packageId, from: null, to: null, count: null }];
}

/**
 * 미래시 날짜 해석. 한국 서버 일정 보정(설정)이 있으면 일본 날짜가 있는 항목의 예상일을 보정만큼 옮긴다.
 * 보정 시그널을 읽으므로 렌더·computed 안에서 부르면 보정이 바뀔 때 다시 계산된다.
 * useMemo 안에서 부르면 의존 배열에 `krCalibration.value`를 넣어야 한다.
 */
export function dateResolver(
  data: FutureData,
  cal: KrCalibration | null = krCalibration.value,
): DateResolver {
  const base = futureDateResolver(cal ? cal.estimate : makeKrEstimator(data.offset));
  return cal ? (d) => base(calibrateDates(d, cal)) : base;
}

/** '예상' 배지 툴팁: 이 항목 예상일의 근거(기본 모델/사용자 보정) */
export function estimatedTip(dates: ServerDates | undefined): string {
  return dates && krBasis(dates) === 'user'
    ? '한국 일정 예상(사용자 보정 반영)'
    : '한국 일정 예상(기본 모델)';
}

/** 오버라이드 반영: 숨김 제외 + 사용자 수입 항목 추가 */
export function incomeWithOverrides(
  data: FutureData,
  overrides: readonly FutureOverride[],
): FutureIncomeFile {
  const hidden = new Set(overrides.flatMap((o) => (o.kind === 'hide' ? [o.target] : [])));
  const edits = new Map(overrides.flatMap((o) => (o.kind === 'editIncome' ? [[o.target, o]] : [])));
  const custom: IncomeItem[] = overrides.flatMap((o) =>
    o.kind === 'income'
      ? [
          {
            id: o.id,
            category: 'misc' as const,
            name: o.name,
            dates: { krDate: o.date, krEstimated: null, jpDate: null },
            reward: { kind: 'fixed' as const, value: o.reward },
            note: '사용자 추가',
          },
        ]
      : [],
  );
  return {
    ...data.income,
    items: [
      ...data.income.items
        .filter((i) => !hidden.has(i.id))
        .map((i) => {
          const e = edits.get(i.id);
          if (!e) return i;
          return {
            ...i,
            ...(e.date
              ? { dates: { krDate: e.date, krEstimated: null, jpDate: i.dates.jpDate } }
              : {}),
            ...(e.reward ? { reward: { kind: 'fixed' as const, value: e.reward } } : {}),
          };
        }),
      ...custom,
    ],
  };
}

/** 데이터 픽업의 종료일. 예상 픽업은 보정으로 시작일이 옮겨진 만큼 함께 옮긴다(확정이면 그대로) */
function shiftedEnd(b: FutureBanner, resolved: string | null): string | null {
  const from = b.dates.krDate ?? b.dates.krEstimated;
  return b.endKr && from && resolved ? addDays(b.endKr, diffDays(resolved, from)) : b.endKr;
}

export function planBanners(
  data: FutureData,
  overrides: readonly FutureOverride[],
  resolve: DateResolver,
): PlanBanner[] {
  const hidden = new Set(overrides.flatMap((o) => (o.kind === 'hide' ? [o.target] : [])));
  const edits = new Map(overrides.flatMap((o) => (o.kind === 'editBanner' ? [[o.target, o]] : [])));
  const fromData = data.banners.items.flatMap((b) => {
    if (hidden.has(b.id)) return [];
    const e = edits.get(b.id);
    const resolved = resolve(b.dates);
    const date = e?.start ?? resolved.date;
    if (!date) return [];
    // 시작일을 고쳤으면 보정을 따르지 않는다. 종료일도 데이터 값 그대로다(예전 기록은 시작일만 있다)
    let end = e?.end !== undefined ? e.end : e?.start ? b.endKr : shiftedEnd(b, resolved.date);
    // 종료일만 고쳤는데 보정된 시작일이 더 늦으면 시작일로 맞춘다. 저장값은 그대로 둔다(D324)
    if (e?.end && !e.start && e.end < date) end = date;
    return [
      {
        id: b.id,
        name: b.name,
        start: date,
        end,
        // 사용자가 시작일을 고쳤으면 예상이 아니다
        estimated: e?.start ? false : resolved.estimated,
        freePulls: e?.freePulls ?? b.freePulls,
        kind: b.kind,
        targets: b.targets,
        note: e?.note ?? b.note,
      },
    ];
  });
  const custom = overrides.flatMap((o) =>
    o.kind === 'banner' && !hidden.has(o.id)
      ? [
          {
            id: o.id,
            name: o.name,
            start: o.start,
            end: o.end,
            estimated: false,
            freePulls: o.freePulls,
            kind: o.bannerKind,
            note: o.note ?? null,
          },
        ]
      : [],
  );
  return [...fromData, ...custom].sort(
    (a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id),
  );
}

/**
 * 일정 탭의 '픽업' 행(FUT-03b): 계획 픽업(시트·한국 공지·사용자 추가)을 일정 항목 모양으로 바꾼다.
 * 일본 픽업 공지로 만든 픽업은 같은 공지가 일정에 이미 있어 뺀다.
 */
export function bannerEvents(
  data: FutureData,
  banners: readonly PlanBanner[],
  names: NameLookup | null = null,
): FutureEvent[] {
  const fromJp = new Set(
    data.banners.items
      .filter((b) => b.sources.some((s) => s.url?.includes('umamusume.jp')))
      .map((b) => b.id),
  );
  const sources = new Map(data.banners.items.map((b) => [b.id, b.sources]));
  return banners
    .filter((b) => !fromJp.has(b.id))
    .map((b) => ({
      id: `${PICKUP_EVENT_PREFIX}${b.id}`,
      kind: 'gacha' as const,
      name: pickupTitle(b, names),
      nameJa: null,
      dates: b.estimated
        ? { krDate: null, krEstimated: b.start, jpDate: null }
        : { krDate: b.start, krEstimated: null, jpDate: null },
      durationDays: b.end && b.end >= b.start ? diffDays(b.end, b.start) : null,
      summary: b.note ?? null,
      course: null,
      incomeIds: [],
      sources: sources.get(b.id) ?? [],
    }));
}
export const PICKUP_EVENT_PREFIX = 'pickup-';

/** 오늘 시작·진행 중(시작 ≤ 기준일 ≤ 종료)·앞으로의 픽업 */
export const activeOrUpcoming = (b: PlanBanner, base: string): boolean =>
  b.start >= base || (b.end !== null && b.end >= base);

/** 고치기 전 원래 값을 보려고 대상의 고치기 오버라이드만 뺀다 */
const withoutEdit = (overrides: readonly FutureOverride[], target: string) =>
  overrides.filter(
    (o) => !((o.kind === 'editIncome' || o.kind === 'editBanner') && o.target === target),
  );

/** 고치기 전 픽업(데이터 값 + 일정 보정). 없으면 null */
export function originalBanner(
  data: FutureData,
  overrides: readonly FutureOverride[],
  resolve: DateResolver,
  id: string,
): PlanBanner | null {
  return planBanners(data, withoutEdit(overrides, id), resolve).find((b) => b.id === id) ?? null;
}

/** 고치기 전 수입 항목의 날짜·보상(지금 랭크·구매 일정 기준). 날짜가 없으면 null */
export function originalIncome(
  data: FutureData,
  overrides: readonly FutureOverride[],
  plan: FuturePlan,
  today: string,
  id: string,
  resolve: DateResolver = dateResolver(data),
): { date: string; reward: Resources } | null {
  const income = incomeWithOverrides(data, withoutEdit(overrides, id));
  const item = income.items.find((i) => i.id === id);
  if (!item) return null;
  const { date } = resolve(item.dates);
  if (!date) return null;
  const hit = expandIncome(
    { ...income, items: [item], rules: [] },
    incomeState(plan, today),
    { from: addDays(date, -1), to: date },
    resolve,
  ).find((e) => e.sourceId === id);
  return hit ? { date, reward: hit.reward } : null;
}

/** 잔액 추이에서 값이 0보다 작은 날이 이어지는 구간들(레일의 '잔액 부족' 막대) */
export function negativeRuns(
  series: readonly { date: string; value: number }[],
): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  series.forEach((p, i) => {
    if (p.value >= 0) return;
    const last = out.at(-1);
    if (last && i > 0 && series[i - 1]!.value < 0) last.to = p.date;
    else out.push({ from: p.date, to: p.date });
  });
  return out;
}

/** 도감 표시명 조회(`data.ts`의 pickupNames와 같은 모양) */
export interface NameLookup {
  card(id: string): string | undefined;
  support(id: string): string | undefined;
}

/**
 * 픽업 표시 이름(UI 점검 #23): 대상 카드의 도감 이름(정식 표기)을 쉼표로 잇는다.
 * 매핑이 없거나 도감을 못 읽었으면 시트 이름 그대로.
 */
export function pickupTitle(b: PlanBanner, names: NameLookup | null): string {
  if (!names || !b.targets) return b.name;
  const list = [
    ...b.targets.cards.map((id) => names.card(id)),
    ...b.targets.supports.map((id) => names.support(id)),
  ].filter((x): x is string => Boolean(x));
  return list.length ? [...new Set(list)].join(', ') : b.name;
}

export interface PickupRailMarker {
  bannerId: string;
  /** 레일의 자리(달, `monthRail`) */
  at: number;
  label: string;
  tone: 'ink' | 'accent';
}

/**
 * 코스 레일 표지(UI 점검 #06): 켠 픽업·다음 픽업·잔액이 모자라는 픽업 가운데, 우선순위(부족 → 다음 →
 * 켠 픽업 날짜순)로 이미 고른 표지와 레일 길이의 1/maxLabels 넘게 떨어진 것만 이름과 함께 표지로 둔다.
 * 깃발만 있는 표지도 글자와 겹치므로 두지 않는다(나머지는 아래 표에 있다).
 */
export function railMarkers(
  view: Pick<PlanView, 'base' | 'horizon' | 'upcoming' | 'projections' | 'plans'>,
  names: NameLookup | null,
  maxLabels = 5,
): PickupRailMarker[] {
  // 자리와 간격을 레일과 같은 자(달)로 잰다. 진행 중 픽업은 기준일 자리에 둔다
  const rail = monthRail(view.base, view.horizon);
  const place = (b: PlanBanner) => rail.at(b.start < view.base ? view.base : b.start);
  const short = new Set(view.projections.filter((p) => p.after.jewels < 0).map((p) => p.bannerId));
  const next = view.upcoming.find((b) => b.start >= view.base) ?? view.upcoming[0];
  const shown = view.upcoming.filter(
    (b) => view.plans[b.id]?.pull || short.has(b.id) || b.id === next?.id,
  );
  const rank = (id: string) => (short.has(id) ? 0 : id === next?.id ? 1 : 2);
  const order = [...shown].sort(
    (a, b) => rank(a.id) - rank(b.id) || a.start.localeCompare(b.start),
  );
  const gap = rail.length / maxLabels;
  const labeled: number[] = [];
  const labels = new Map<string, string>();
  for (const b of order) {
    const at = place(b);
    if (labeled.length >= maxLabels || labeled.some((x) => Math.abs(x - at) < gap)) continue;
    labeled.push(at);
    const t = pickupTitle(b, names);
    labels.set(b.id, t.length > 10 ? `${t.slice(0, 9)}…` : t);
  }
  return shown
    .filter((b) => labels.has(b.id))
    .map((b) => ({
      bannerId: b.id,
      at: place(b),
      label: labels.get(b.id)!,
      tone: view.plans[b.id]?.pull ? 'accent' : 'ink',
    }));
}

/** 계산 기대값 모드: 말 1장, 서포트 풀돌(5장) 기대 횟수 × 1회 비용 */
export function expectedJewels(
  p: FuturePlan,
  rules: GachaRulesFile,
  model: GachaModel = exactModel,
) {
  if (p.expectedMode === 'simple') return p.simpleExpected;
  const m = (pool: 'chara' | 'support', k: number) =>
    Math.round(model.distribution(rules.pools[pool], k).mean) * rules.pullCost;
  return { chara: m('chara', 1), support: m('support', rules.pools.support.maxCopies) };
}

export interface PlanView {
  base: string;
  horizon: string;
  banners: PlanBanner[];
  upcoming: PlanBanner[];
  entries: IncomeEntry[];
  projections: BannerProjection[];
  summary: PlanSummary;
  options: ProjectionOptions;
  plans: Record<string, BannerPlan>;
}

export function buildPlanView(
  data: FutureData,
  plan: FuturePlan,
  overrides: readonly FutureOverride[],
  today: string,
): PlanView {
  const base = plan.base ?? today;
  const resolve = dateResolver(data);
  const banners = planBanners(data, overrides, resolve);
  // 진행 중인 픽업도 남긴다(남은 기간에 뽑을 수 있다)
  const upcoming = banners.filter((b) => activeOrUpcoming(b, base));
  // 기본 계획 끝: 1년(픽업 일정은 그보다 길게 들어 있다)
  const horizon = plan.horizon && plan.horizon > base ? plan.horizon : addDays(base, 365);
  const income = incomeWithOverrides(data, overrides);
  const entries = expandIncome(
    income,
    incomeState(plan, today),
    { from: base, to: addDays(horizon, 1) },
    resolve,
  );
  const options: ProjectionOptions = {
    expectedJewels: expectedJewels(plan, data.gachaRules),
    pullCost: data.gachaRules.pullCost,
    shardsPerStone: data.gachaRules.shardsPerStone,
  };
  const plans: Record<string, BannerPlan> = {};
  for (const b of upcoming) plans[b.id] = { ...EMPTY_PLAN, pool: b.kind, ...plan.plans[b.id] };
  const shown = upcoming.filter((b) => b.start <= horizon);
  const projections = projectBalances(base, plan.holdings, shown, plans, entries, options);
  const summary = summarizePlan(base, plan.holdings, projections, entries, horizon);
  return { base, horizon, banners, upcoming: shown, entries, projections, summary, options, plans };
}

/** 보유 조회(`@uma/feature-collection/selectors`의 ownership과 같은 모양) */
export interface OwnershipLookup {
  hasCard(id: string): boolean;
  /** 미보유 undefined, 돌파 미입력 null */
  supportLB(id: string): number | null | undefined;
}

/** 매일 들어오는 수입(픽업 사이 목록에서는 한 줄로 묶는다) */
const DAILY_CATEGORIES = new Set(['daily-mission', 'daily-jewel-pack']);

/**
 * 픽업 시작 전 수입(FUT-04): 직전 픽업(첫 픽업은 기준일) 다음 날 ~ 이 픽업 시작일.
 * 매일 수입은 합계 한 줄, 나머지(이벤트·대회·패키지 보너스 등)는 항목별.
 */
export function incomeBefore(
  view: Pick<PlanView, 'base' | 'projections' | 'entries'>,
  bannerId: string,
): { from: string; to: string; daily: Resources; items: IncomeEntry[] } | null {
  const i = view.projections.findIndex((p) => p.bannerId === bannerId);
  if (i < 0) return null;
  const to = view.projections[i]!.start;
  const prev = i > 0 ? view.projections[i - 1]!.start : view.base;
  const from = prev > view.base ? prev : view.base;
  let daily: Resources = ZERO;
  const items: IncomeEntry[] = [];
  for (const e of view.entries) {
    if (e.date <= from || e.date > to) continue;
    if (DAILY_CATEGORIES.has(e.category)) daily = addRes(daily, e.reward);
    else items.push(e);
  }
  return { from, to, daily, items };
}

export interface BannerOdds {
  pool: 'chara' | 'support';
  /** 목표 카드 id(대상 매핑이 있을 때) */
  targetId: string | null;
  /** 보유 정보: manual(직접 입력) · collection(보유 목록) · unknown(보유 목록에 돌파 미입력) · null(정보 없음) */
  ownedFrom: 'manual' | 'collection' | 'unknown' | null;
  /** 보유 돌파(서포트) 또는 보유 여부(말: 0 = 보유) */
  ownedLimitBreak: number | null;
  pulls: number;
  copies: number;
  /** 1장 확보 확률. 이미 가졌으면 더 필요한 한 장의 확률(더 필요 없으면 1) */
  one: number;
  /** 목표 장수(서포트 목표 돌파) 확보 확률 */
  target: number;
}

/**
 * 계획대로 뽑을 때 확률(FUT-04 요약). 잔액이 모자라면 가진 만큼만 쓴다.
 * 말+서포트는 쥬얼을 풀별 기대값 비율로 나눈다(티켓은 각 풀, 무료 연차는 서포트 쪽).
 */
export function bannerOdds(
  b: PlanBanner,
  plan: BannerPlan,
  p: BannerProjection,
  rules: GachaRulesFile,
  o: ProjectionOptions,
  model: GachaModel = exactModel,
  owned?: OwnershipLookup,
): BannerOdds[] {
  if (!plan.pull) return [];
  const jewels = Math.max(0, Math.min(p.spend.jewels, p.available.jewels));
  const charT = Math.max(0, Math.min(plan.useCharTickets, p.available.charTickets));
  const supT = Math.max(0, Math.min(plan.useSupportTickets, p.available.supportTickets));
  const stones = Math.max(
    0,
    Math.min(plan.useStones, Math.floor(p.available.shards / o.shardsPerStone)),
  );
  const needC = Math.max(0, o.expectedJewels.chara - plan.useCharTickets * o.pullCost);
  const needS = Math.max(0, o.expectedJewels.support - plan.useSupportTickets * o.pullCost);
  const share =
    plan.pool === 'both'
      ? needC + needS > 0
        ? needC / (needC + needS)
        : 0.5
      : plan.pool === 'chara'
        ? 1
        : 0;
  const out: BannerOdds[] = [];
  const add = (pool: 'chara' | 'support', jw: number, tickets: number, free: number) => {
    const targetId = (pool === 'chara' ? b.targets?.cards[0] : b.targets?.supports[0]) ?? null;
    let ownedFrom: BannerOdds['ownedFrom'] = null;
    let ownedLB: number | null = null;
    if (pool === 'support' && plan.ownedLimitBreak !== undefined && plan.ownedLimitBreak !== null) {
      ownedFrom = 'manual';
      ownedLB = plan.ownedLimitBreak;
    } else if (targetId && owned) {
      if (pool === 'chara') {
        if (owned.hasCard(targetId)) {
          ownedFrom = 'collection';
          ownedLB = 0;
        }
      } else {
        const lb = owned.supportLB(targetId);
        if (lb === null) ownedFrom = 'unknown';
        else if (lb !== undefined) {
          ownedFrom = 'collection';
          ownedLB = lb;
        }
      }
    }
    const copies =
      pool === 'chara'
        ? ownedLB === null
          ? 1
          : 0
        : copiesNeeded({
            pool,
            owned: ownedLB !== null,
            limitBreak: ownedLB,
            targetLimitBreak: plan.targetLimitBreak,
            stones,
          });
    const pulls = Math.floor(jw / rules.pullCost) + tickets + free;
    const rule = rules.pools[pool];
    out.push({
      pool,
      targetId,
      ownedFrom,
      ownedLimitBreak: ownedLB,
      pulls,
      copies,
      one: copies === 0 ? 1 : successProbability(model.distribution(rule, 1), pulls),
      target: copies === 0 ? 1 : successProbability(model.distribution(rule, copies), pulls),
    });
  };
  if (plan.pool !== 'support')
    add('chara', jewels * share, charT, plan.pool === 'chara' ? b.freePulls : 0);
  if (plan.pool !== 'chara') add('support', jewels * (1 - share), supT, b.freePulls);
  return out;
}

/** 시나리오(FUT-07) */
export type ScenarioId = 'current' | 'pass' | 'pack' | 'noPull' | `skip:${string}`;
export interface Scenario {
  id: ScenarioId;
  label: string;
  final: Resources;
  shortBanners: number;
  odds: { bannerId: string; one: number }[];
}

/**
 * 시나리오 '뽑지 않기'·'건너뛰기'의 픽업 계획: 뽑지 않을 뿐 아니라 그 픽업에 쓰기로 한 것(티켓·돌파석·
 * 직접 지정·추가 쥬얼)을 모두 비운다. 직접 지정 쥬얼은 뽑기 여부와 상관없이 지출로 잡히기 때문이다(시트와 같음).
 */
const withoutSpend = (v: BannerPlan): BannerPlan => ({
  ...v,
  pull: false,
  useCharTickets: 0,
  useSupportTickets: 0,
  useStones: 0,
  jewelsOverride: null,
  extraJewels: 0,
});

export function buildScenarios(
  data: FutureData,
  plan: FuturePlan,
  overrides: readonly FutureOverride[],
  today: string,
  labels: {
    current: string;
    pass: (premium: boolean) => string;
    pack: (on: boolean) => string;
    noPull: string;
    skip: (name: string) => string;
  },
  owned?: OwnershipLookup,
): Scenario[] {
  const has = (id: string) => plan.purchases.some((e) => e.packageId === id);
  const variants: { id: ScenarioId; label: string; plan: FuturePlan }[] = [
    { id: 'current', label: labels.current, plan },
    {
      id: 'pass',
      label: labels.pass(!has(PACKAGE_IDS.passPremium)),
      plan: { ...plan, purchases: togglePackage(plan.purchases, PACKAGE_IDS.passPremium) },
    },
    {
      id: 'pack',
      label: labels.pack(!has(PACKAGE_IDS.dailyPack)),
      plan: { ...plan, purchases: togglePackage(plan.purchases, PACKAGE_IDS.dailyPack) },
    },
    {
      id: 'noPull',
      label: labels.noPull,
      plan: {
        ...plan,
        plans: Object.fromEntries(Object.entries(plan.plans).map(([k, v]) => [k, withoutSpend(v)])),
      },
    },
  ];
  const view = buildPlanView(data, plan, overrides, today);
  for (const b of view.upcoming) {
    if (!view.plans[b.id]?.pull) continue;
    variants.push({
      id: `skip:${b.id}`,
      label: labels.skip(b.name),
      plan: {
        ...plan,
        plans: { ...plan.plans, [b.id]: withoutSpend(view.plans[b.id]!) },
      },
    });
  }
  return variants.map((v) => {
    const pv = v.id === 'current' ? view : buildPlanView(data, v.plan, overrides, today);
    return {
      id: v.id,
      label: v.label,
      final: pv.summary.final,
      shortBanners: pv.summary.shortBanners,
      odds: pv.projections.flatMap((p) => {
        const b = pv.upcoming.find((x) => x.id === p.bannerId)!;
        const odds = bannerOdds(
          b,
          pv.plans[b.id]!,
          p,
          data.gachaRules,
          pv.options,
          exactModel,
          owned,
        );
        return odds.length ? [{ bannerId: b.id, one: Math.min(...odds.map((x) => x.one)) }] : [];
      }),
    };
  });
}

/**
 * 이벤트 미래시 항목의 보상(FUT-03b): 연결된 수입원 항목을 지금 랭크·구매 일정으로 계산해 더한다.
 * 연결된 항목이 없으면 reward = null(보상 미확인). 랭크표 보상이 섞였으면 rankBased.
 */
export function eventReward(
  e: FutureEvent,
  date: string,
  data: Pick<FutureData, 'income'>,
  plan: FuturePlan,
  today: string,
): { reward: Resources | null; rankBased: boolean } {
  // 연결된 수입원이 없으면 '보상 미확인'. 있었는데 모두 숨겼으면(오버라이드 반영 data) 0
  if (!e.incomeIds.length) return { reward: null, rankBased: false };
  const items = e.incomeIds.flatMap((id) => data.income.items.filter((i) => i.id === id));
  if (!items.length) return { reward: ZERO, rankBased: false };
  const state = incomeState(plan, today);
  let reward: Resources = ZERO;
  for (const i of items) {
    // 구매 조건부 항목(선택권·흑우팩 보너스)은 그날 산 일정이 있을 때만(기간 수입과 같은 규칙)
    if (!conditionMet(i.condition, state, date, data.income.packages)) continue;
    reward = addRes(
      reward,
      resolveReward(i.reward, state, data.income.tables, date, data.income.packages),
    );
  }
  return { reward, rankBased: items.some((i) => rewardDependsOnRank(i.reward)) };
}

/** 한국 종료일(그날까지 진행): 시작일 + 기간. 기간은 두 날짜의 차이라 1을 빼지 않는다(11-13 + 6 = 11-19) */
export const eventEnd = (start: string | null, e: FutureEvent): string | null =>
  start && e.durationDays !== null ? addDays(start, e.durationDays) : null;

/** 픽업 기간과 겹치는가 */
export const overlaps = (
  aStart: string,
  aEnd: string | null,
  bStart: string,
  bEnd: string | null,
): boolean => aStart <= (bEnd ?? bStart) && bStart <= (aEnd ?? aStart);

const GOAL_KIND: Partial<Record<FutureEvent['kind'], Competition['kind']>> = {
  'champions-meeting': 'cm',
  'league-of-heroes': 'loh',
};

/** 목표의 대회 목록에 있는 대회면 그 대회 목표. 코스 자료가 없어도 정할 수 있다 */
export function listedCompetition(
  e: Pick<FutureEvent, 'kind' | 'dates'>,
  competitions: readonly Competition[],
): GoalTarget | null {
  const start = e.dates.krDate ?? e.dates.krEstimated;
  const listed = competitions.find(
    (c) =>
      GOAL_KIND[e.kind] === c.kind && start && (c.dates.krDate ?? c.dates.krEstimated) === start,
  );
  return listed ? { kind: 'competition', competitionId: listed.id } : null;
}

/**
 * 미래 대회 → 목표 대상(GoalTarget, T06 goal.setActive). 목표의 대회 목록에 있으면 그 대회(날씨·계절까지 안다),
 * 아니면 경기장 이름·거리·마장으로 코스를 찾으면
 * 레이스 목표(courseKey), 못 찾으면 직접 입력(경기장 미확인). 코스 정보가 없으면 null.
 */
export function goalTargetFor(
  e: Pick<FutureEvent, 'course' | 'kind' | 'dates'>,
  courses: CoursesIndex,
  competitions: readonly Competition[] = [],
): GoalTarget | null {
  const listed = listedCompetition(e, competitions);
  if (listed) return listed;
  const c = e.course;
  if (!c || c.distance == null) return null;
  const ground = c.ground === 'dirt' ? 2 : 1;
  const track = c.trackName ? courses.tracks.find((t) => t.name === c.trackName) : undefined;
  const hit = track
    ? findCourse(courses, { trackId: track.trackId, distance: c.distance, ground })
    : null;
  if (hit) return { kind: 'race', courseKey: hit.courseKey, season: 0, weather: 0, condition: 0 };
  return {
    kind: 'custom',
    ground,
    distance: Math.min(4000, Math.max(100, c.distance)),
    trackId: track ? Number(track.trackId) : 0,
    turn: 0,
    season: 0,
    weather: 0,
    condition: 0,
    banned: [],
  };
}
