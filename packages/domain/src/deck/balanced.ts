/**
 * 균형 덱 탐색(DECK-06): 여러 시작점 탐욕 탐색. 현행 balancedDeck과 같은 규칙을 일반화했다.
 *
 * 한 칸씩 고를 때 후보 순서: 미확보 필수 희소도 → 미확보 필수 수 → 가중 합계 → 카드 id.
 * 가중 합계 = Σ_k parts[k] × w[k] / Σw, 성능 묶음(hint·pt·training)에만 같은 유형 감점
 * 1/(1 + 0.35 × 이미 고른 같은 유형 수)과 스탯 프로필 보정을 곱한다.
 * 스킬 묶음 = 100 × (새로 얻는 스킬 가치 합) / (풀 안 카드 하나의 최대 스킬 가치 합).
 *
 * 현행과 다른 점(모두 기본값이면 현행과 같다):
 * - 스킬 가치는 호출자가 정한다(목표 가중치 또는 현행 고정 가중치, weights.ts).
 * - 획득 경로별 계수(routeFactor), 같은 분야 체감(diminishing), 스탯 프로필 보정(statBalance).
 * - 보유 카드를 풀돌 대여로 쓰는 경우도 본다(내 돌파 기준에서 대여가 더 나을 때).
 * - 고정 카드(fixed)를 먼저 넣고 나머지를 채운다(수동 지정 덮어쓰기).
 */
import type { SkillCategory } from '@uma/schema/goal';
import type { StatWeights } from '@uma/schema/goal';
import type { SupportType } from '@uma/schema/data';
import type { LimitBreakStep, PerfGroup } from '../support-perf/index.ts';

export type Route = 'hint' | 'event';
export type PerfScores = Readonly<Record<PerfGroup, number | null>>;

/** 덱 후보 카드 */
export interface DeckCandidate {
  id: string;
  characterId: string | null;
  type: SupportType;
  rarity: number;
  owned: boolean;
  /** 보유 카드로 쓸 때의 돌파 단계(미보유는 무시) */
  step: LimitBreakStep;
  /** 이 카드가 주는 스킬(힌트·이벤트) */
  skills: readonly { id: string; route: Route }[];
  /** 보유 카드로 쓸 때 상대 성능(내 돌파). 미보유면 null */
  perf: PerfScores | null;
  /** 대여(풀돌)로 쓸 때 상대 성능 */
  rentalPerf: PerfScores;
}

/** 스킬 가치. value 0 이하는 무시한다 */
export interface DeckSkill {
  id: string;
  value: number;
  /** 필수: 가치와 별개로 사전식 최우선 */
  must: boolean;
  category?: SkillCategory;
  /** 같은 분야 체감에서 빼기(분야 수에는 센다). 목표 핵심 대상 */
  noDecay?: boolean;
  /**
   * 목표 핵심 대상(필수 다음 우선). 있으면 핵심 대상을 많이 주는 카드도 시작점으로 쓰고,
   * 여러 시작점 결과 중 핵심 대상을 더 많이 덮는 덱을 고른다(같으면 가중 합계)
   */
  core?: boolean;
}

export interface DeckWeights {
  skill: number;
  hint: number;
  pt: number;
  training: number;
}
/** 핵심 대상 시작점 수 */
export const CORE_STARTS = 12;
/**
 * 대여해서 시작해 볼 보유 카드 수와, 그 카드마다 이어서 놓아 볼 핵심 카드 수(D325).
 * 실제 공략의 덱이 나아지는 정도와 계산 시간을 견주어 정했다
 */
const RENT_STARTS = { cards: 6, next: 6 } as const;

/** 현행 기본 가중치 */
export const BALANCED_WEIGHTS: Readonly<DeckWeights> = {
  skill: 40,
  hint: 20,
  pt: 25,
  training: 15,
};

export interface Diminishing {
  softCap: number;
  decay: number;
}

export interface DeckSearchOptions {
  weights?: Partial<DeckWeights>;
  /** 같은 유형 감점 계수(현행 0.35) */
  sameTypePenalty?: number;
  /** 다중 시작 수(필수를 가진 카드 중, 현행 24) */
  multiStart?: number;
  /** 핵심 대상을 많이 주는 카드에서 더 시작하는 수(기본 CORE_STARTS) */
  coreStarts?: number;
  slots?: number;
  rentalSlots?: number;
  /** 경로별 계수(획득 확률). 현행 덱 추천은 둘 다 1 */
  routeFactor?: Readonly<Record<Route, number>>;
  /** 쓸 수 없는 캐릭터(인자작 대상 본인) */
  excludedCharacters?: readonly string[];
  /** 이미 확보한 스킬(인자작 대상 본체) */
  covered?: readonly string[];
  /** 먼저 넣을 카드(수동 지정). rental이면 대여 칸으로, slot은 보유 카드를 둘 칸(0부터, 대여 칸 제외) */
  fixed?: readonly { cardId: string; rental?: boolean; slot?: number }[];
  /** 같은 분야 체감(분야 → 규칙). 없으면 체감 없음 */
  diminishing?: Readonly<Partial<Record<SkillCategory, Diminishing>>>;
  /** 목표 스탯 비중. statBalance > 0일 때 성능 묶음에 유형 보정 */
  statWeights?: StatWeights;
  /** 0~1. 0이면 보정 없음(현행) */
  statBalance?: number;
}

export interface SkillGain {
  skillId: string;
  route: Route;
  /** 체감·경로 계수를 적용한 가치 */
  value: number;
  must: boolean;
}

export type PickReason = 'fixed' | 'must' | 'fresh' | 'performance';

export interface DeckRow {
  cardId: string;
  /** 대여 칸(풀돌)으로 쓰는지 */
  rental: boolean;
  owned: boolean;
  step: LimitBreakStep;
  /** 이 카드로 새로 얻는 스킬(고를 때 기준) */
  gains: readonly SkillGain[];
  /** 이미 다른 카드·본체로 얻는 스킬 */
  overlap: readonly string[];
  parts: Readonly<Record<'skill' | PerfGroup, number | null>>;
  total: number;
  sameType: number;
  multiplier: number;
  reason: PickReason;
}

export interface DeckSearchResult {
  /** slots-1칸은 보유, 마지막 칸은 대여. 빈칸 null */
  slots: readonly (DeckRow | null)[];
  covered: ReadonlySet<string>;
  required: readonly string[];
  requiredCovered: number;
  missingRequired: readonly string[];
  total: number;
}

const STAT_TYPES: ReadonlySet<SupportType> = new Set(['speed', 'stamina', 'power', 'guts', 'wit']);

/** 카드가 주는 목표 스킬. value는 경로 계수를 곱한 가치 */
interface Hit {
  skill: DeckSkill;
  route: Route;
  value: number;
}
/** 새로 얻는 스킬. gain은 같은 분야 체감까지 적용한 가치 */
interface Gain extends Hit {
  gain: number;
}
interface PoolRow {
  card: DeckCandidate;
  hits: readonly Hit[];
  /** 체감을 적용하는 순서(가치 큰 순). 체감이 없으면 hits 그대로 */
  ranked: readonly Hit[];
}

/** 탐색 내내 바뀌지 않는 값(후보·목표·설정) */
interface SearchPlan {
  slots: number;
  rentalSlots: number;
  sameTypePenalty: number;
  /** 필수·핵심 대상 카드에서 시작하는 수 */
  mustStarts: number;
  coreStarts: number;
  weights: DeckWeights;
  weightSum: number;
  diminishing: DeckSearchOptions['diminishing'];
  /** 스탯 프로필 보정 계수 */
  statFit: (type: SupportType) => number;
  /** 이미 확보한 스킬(본체) */
  body: ReadonlySet<string>;
  excludedCharacters: ReadonlySet<string>;
  required: readonly string[];
  coreIds: readonly string[];
  /** 목표 스킬을 하나라도 주는 후보 */
  pool: readonly PoolRow[];
  fixed: NonNullable<DeckSearchOptions['fixed']>;
  /** 고정 카드 찾기. 목표 스킬이 없는 고정 카드도 들어 있다 */
  byId: ReadonlyMap<string, PoolRow>;
  /** 풀 안 카드 하나의 최대 스킬 가치 합(스킬 묶음을 0~100으로 맞추는 기준) */
  skillMax: number;
  /** 필수 스킬 → 그 스킬을 주는 카드 수 */
  providers: ReadonlyMap<string, number>;
}

/** 후보를 견주는 데 쓰는 값. 후보마다 만들므로 가볍게 둔다 */
interface Choice {
  row: PoolRow;
  rental: boolean;
  /** 스킬 묶음 점수(0~100) */
  skill: number;
  total: number;
  sameType: number;
  multiplier: number;
  must: number;
  scarcity: number;
}

/** 덱에 넣은 카드, 새로 얻는 스킬, 고른 이유 */
interface PickedChoice extends Choice {
  gains: readonly Gain[];
  reason: PickReason;
}

/** 채우는 중인 덱 */
interface Draft {
  chosen: PickedChoice[];
  covered: Set<string>;
  /** 분야 → 이미 얻은 스킬 수(체감용) */
  counts: Map<string, number>;
  /** 더 넣을 수 없는 캐릭터 */
  characters: Set<string>;
  rentals: number;
}

/** 시작점 하나에서 다 채운 덱 */
interface Run {
  draft: Draft;
  requiredCovered: number;
  coreCovered: number;
  total: number;
}

function clampWeights(weights: DeckSearchOptions['weights']): DeckWeights {
  const w = { ...BALANCED_WEIGHTS, ...weights };
  return Object.fromEntries(
    (Object.keys(BALANCED_WEIGHTS) as (keyof DeckWeights)[]).map((k) => [
      k,
      Math.max(0, Number(w[k]) || 0),
    ]),
  ) as unknown as DeckWeights;
}

function statFitOf({ statBalance = 0, statWeights }: DeckSearchOptions): SearchPlan['statFit'] {
  return (type) => {
    if (!statBalance || !statWeights || !STAT_TYPES.has(type)) return 1;
    const share = statWeights[type as keyof StatWeights] ?? 0.2;
    return Math.max(0.25, 1 + statBalance * (5 * share - 1));
  };
}

/** 필수 스킬마다 주는 카드 수 */
function countProviders(required: readonly string[], pool: readonly PoolRow[]) {
  const counts = new Map(required.map((id) => [id, 0]));
  for (const { hits } of pool)
    for (const id of new Set(hits.map((h) => h.skill.id))) {
      const n = counts.get(id);
      if (n !== undefined) counts.set(id, n + 1);
    }
  return counts;
}

function planSearch(
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  opts: DeckSearchOptions,
): SearchPlan {
  const weights = clampWeights(opts.weights);
  const routeFactor = opts.routeFactor ?? { hint: 1, event: 1 };
  const skillMap = new Map(skills.filter((s) => s.value > 0 || s.must).map((s) => [s.id, s]));
  const body = new Set(opts.covered ?? []);
  const uncovered = [...skillMap.values()].filter((s) => !body.has(s.id));
  const required = uncovered.filter((s) => s.must).map((s) => s.id);
  const excludedCharacters = new Set(opts.excludedCharacters ?? []);

  const rowOf = (card: DeckCandidate, hits: readonly Hit[]): PoolRow => ({
    card,
    hits,
    ranked: opts.diminishing
      ? [...hits].sort((a, b) => b.value - a.value || a.skill.id.localeCompare(b.skill.id))
      : hits,
  });
  const pool: PoolRow[] = [];
  for (const card of candidates) {
    if (card.characterId != null && excludedCharacters.has(card.characterId)) continue;
    const hits = card.skills.flatMap(({ id, route }) => {
      const skill = skillMap.get(id);
      return skill ? [{ skill, route, value: Math.max(0, skill.value) * routeFactor[route] }] : [];
    });
    if (hits.length) pool.push(rowOf(card, hits));
  }
  const fixed = opts.fixed ?? [];
  const fixedIds = new Set(fixed.map((f) => f.cardId));
  const byId = new Map(pool.map((r) => [r.card.id, r]));
  // 고정 카드는 목표 스킬이 없어도 넣는다
  for (const c of candidates)
    if (fixedIds.has(c.id) && !byId.has(c.id)) byId.set(c.id, rowOf(c, []));

  return {
    slots: opts.slots ?? 6,
    rentalSlots: opts.rentalSlots ?? 1,
    sameTypePenalty: opts.sameTypePenalty ?? 0.35,
    mustStarts: opts.multiStart ?? 24,
    coreStarts: opts.coreStarts ?? CORE_STARTS,
    weights,
    weightSum: weights.skill + weights.hint + weights.pt + weights.training || 1,
    diminishing: opts.diminishing,
    statFit: statFitOf(opts),
    body,
    excludedCharacters,
    required,
    coreIds: uncovered.filter((s) => s.core).map((s) => s.id),
    pool,
    fixed,
    byId,
    skillMax: Math.max(1, ...pool.map((r) => r.hits.reduce((n, h) => n + h.value, 0))),
    providers: countProviders(required, pool),
  };
}

/** 필수 희소도: 주는 카드가 적은 필수일수록 크다 */
const scarcityOf = (plan: SearchPlan, hit: Hit) => 1 / (plan.providers.get(hit.skill.id) || 1);

/** 새로 얻는 스킬마다 `visit`을 부른다. gain은 같은 분야 체감까지 적용한 가치 */
function eachGain(
  plan: SearchPlan,
  draft: Draft,
  row: PoolRow,
  visit: (hit: Hit, gain: number) => void,
) {
  /** 이 카드에서 앞서 센 분야별 스킬 수 */
  let local: Map<string, number> | null = null;
  for (const h of row.ranked) {
    if (draft.covered.has(h.skill.id)) continue;
    const cat = h.skill.category;
    const rule = cat ? plan.diminishing?.[cat] : undefined;
    if (!cat || !rule) {
      visit(h, h.value);
      continue;
    }
    local ??= new Map();
    const seen = local.get(cat) ?? 0;
    local.set(cat, seen + 1);
    const over = (draft.counts.get(cat) ?? 0) + seen + 1 - rule.softCap;
    visit(h, over > 0 && !h.skill.noDecay ? h.value * rule.decay ** over : h.value);
  }
}

const perfOf = ({ perf, rentalPerf }: DeckCandidate, rental: boolean) =>
  rental ? rentalPerf : (perf ?? rentalPerf);

/** 스킬 점수와 (같은 유형·스탯 보정을 곱한) 성능의 가중 합계 */
function weighted(
  { weights, weightSum }: SearchPlan,
  { skill, multiplier }: Pick<Choice, 'skill' | 'multiplier'>,
  perf: ReturnType<typeof perfOf>,
) {
  let total = (skill * weights.skill) / weightSum;
  total += (((perf.hint ?? 0) * weights.hint) / weightSum) * multiplier;
  total += (((perf.pt ?? 0) * weights.pt) / weightSum) * multiplier;
  total += (((perf.training ?? 0) * weights.training) / weightSum) * multiplier;
  return total;
}

/** 카드 한 장을 지금 덱에 넣는다고 할 때의 평가. `rentals`의 방식(보유·대여)마다 하나씩 */
function evaluate(plan: SearchPlan, draft: Draft, row: PoolRow, rentals: readonly boolean[]) {
  const { card } = row;
  let gained = 0;
  let must = 0;
  let scarcity = 0;
  eachGain(plan, draft, row, (h, gain) => {
    gained += gain;
    if (!h.skill.must) return;
    must++;
    scarcity += scarcityOf(plan, h);
  });
  const skill = (100 * gained) / plan.skillMax;
  let sameType = 0;
  for (const c of draft.chosen) if (c.row.card.type === card.type) sameType++;
  const multiplier = (1 / (1 + plan.sameTypePenalty * sameType)) * plan.statFit(card.type);
  return rentals.map((rental): Choice => {
    const total = weighted(plan, { skill, multiplier }, perfOf(card, rental));
    return { row, rental, skill, total, sameType, multiplier, must, scarcity };
  });
}

/** 칸을 채우는 방식 */
interface FillMode {
  /** 보유 카드를 풀돌 대여로 쓰는 쪽도 본다 */
  rentOwned: boolean;
  /** 미확보 필수를 주는 카드부터 고른다 */
  mustFirst: boolean;
}

/** 고르는 순서: (필수부터면 미확보 필수 희소도 → 미확보 필수 수) → 가중 합계 → 카드 id */
const compareChoices = (a: Choice, b: Choice, mustFirst: boolean) =>
  (mustFirst && (b.scarcity - a.scarcity || b.must - a.must)) ||
  b.total - a.total ||
  a.row.card.id.localeCompare(b.row.card.id);

function addChoice(plan: SearchPlan, draft: Draft, c: Choice, reason?: PickReason) {
  const gains: Gain[] = [];
  eachGain(plan, draft, c.row, (h, gain) => gains.push({ ...h, gain }));
  draft.chosen.push({
    ...c,
    gains,
    reason: reason ?? (c.must ? 'must' : gains.length ? 'fresh' : 'performance'),
  });
  if (c.row.card.characterId != null) draft.characters.add(c.row.card.characterId);
  for (const g of gains) {
    const cat = g.skill.category;
    if (cat) draft.counts.set(cat, (draft.counts.get(cat) ?? 0) + 1);
  }
  for (const h of c.row.hits) draft.covered.add(h.skill.id);
  if (c.rental) draft.rentals++;
}

const characterTaken = (draft: Draft, card: DeckCandidate) =>
  card.characterId != null && draft.characters.has(card.characterId);

/** 내 돌파가 풀돌이 아닌 보유 카드: 대여하면 성능이 오를 수 있다 */
const isRentable = ({ owned, step }: DeckCandidate) => owned && step < 4;

function placeFixed(plan: SearchPlan, draft: Draft) {
  for (const f of plan.fixed) {
    const row = plan.byId.get(f.cardId);
    if (!row || draft.chosen.length >= plan.slots) continue;
    if (characterTaken(draft, row.card)) continue;
    // 대여 칸이 다 찼으면 보유 카드는 보유 칸으로 두고, 미보유 카드는 넣지 않는다(배치에서 빠져 확보 집계만 남지 않게)
    const full = draft.rentals >= plan.rentalSlots;
    if (!row.card.owned && full) continue;
    const rental = (!!f.rental || !row.card.owned) && !full;
    addChoice(plan, draft, evaluate(plan, draft, row, [rental])[0]!, 'fixed');
  }
}

/** 평가할 방식: 보유로, 대여로, 둘 다 */
const OWN = [false];
const RENT = [true];
const OWN_OR_RENT = [false, true];

/** 다음 칸에 넣을 가장 좋은 카드. `only`가 있으면 그 카드만 본다 */
function bestChoice(
  plan: SearchPlan,
  draft: Draft,
  { rentOwned, mustFirst }: FillMode,
  only: string | null,
): Choice | null {
  const canRent = draft.rentals < plan.rentalSlots;
  let best: Choice | null = null;
  for (const row of plan.pool) {
    const { card } = row;
    if (only !== null && card.id !== only) continue;
    if (!card.owned && !canRent) continue;
    if (characterTaken(draft, card) || draft.chosen.some((c) => c.row.card.id === card.id))
      continue;
    // 내 돌파가 풀돌이 아니면 같은 카드를 풀돌 대여로 쓰는 쪽도 본다
    const ways = !card.owned ? RENT : rentOwned && canRent && isRentable(card) ? OWN_OR_RENT : OWN;
    const [own, rent] = evaluate(plan, draft, row, ways);
    const choice = rent && rent.total > own!.total ? rent : own!;
    if (!best || compareChoices(choice, best, mustFirst) < 0) best = choice;
  }
  return best;
}

/** 고정 카드만 놓은 덱 */
function startDraft(plan: SearchPlan): Draft {
  const draft: Draft = {
    chosen: [],
    covered: new Set(plan.body),
    counts: new Map(),
    characters: new Set(plan.excludedCharacters),
    rentals: 0,
  };
  placeFixed(plan, draft);
  return draft;
}

/** 고정 카드 다음에 차례로 놓을 시작 카드. `rent`면 첫 카드를 보유 카드라도 대여로 놓는다 */
interface Seed {
  cards: readonly string[];
  rent?: boolean;
}

/** 고정 카드 → 시작 카드(seed) → 가장 좋은 카드 순으로 칸을 채운다 */
function fillDeck(plan: SearchPlan, seed: Seed, mode: FillMode): Run {
  const draft = startDraft(plan);
  const starts = [...seed.cards];
  if (seed.rent) {
    const row = plan.byId.get(starts.shift()!)!;
    addChoice(plan, draft, evaluate(plan, draft, row, RENT)[0]!);
  }
  while (draft.chosen.length < plan.slots) {
    const best = bestChoice(plan, draft, mode, starts.shift() ?? null);
    if (!best) break;
    addChoice(plan, draft, best);
  }
  const covered = (ids: readonly string[]) => ids.filter((id) => draft.covered.has(id)).length;
  return {
    draft,
    requiredCovered: covered(plan.required),
    coreCovered: covered(plan.coreIds),
    total: draft.chosen.reduce((n, c) => n + c.total, 0),
  };
}

/**
 * 다 채운 덱의 대여 칸을 이득이 큰 보유 카드부터 다시 나눈다(D266).
 * 칸을 채울 때는 먼저 고른 카드가 이득이 작아도 대여 칸을 쓰기 때문이다. 카드와 얻는 스킬은 그대로고 합계만 오른다
 */
function assignRentals(plan: SearchPlan, run: Run): Run {
  const { chosen } = run.draft;
  const gains = new Map(
    chosen
      .filter((c) => c.reason !== 'fixed' && isRentable(c.row.card))
      .map((c) => {
        const [own, rent] = [false, true].map((r) => weighted(plan, c, perfOf(c.row.card, r)));
        return [c, rent! - own!] as const;
      }),
  );
  const taken = chosen.filter((c) => c.rental && !gains.has(c)).length;
  const rented = new Set(
    [...gains]
      .filter(([, gain]) => gain > 0)
      .sort(([a, x], [b, y]) => y - x || a.row.card.id.localeCompare(b.row.card.id))
      .slice(0, Math.max(0, plan.rentalSlots - taken))
      .map(([c]) => c),
  );
  if ([...gains.keys()].every((c) => c.rental === rented.has(c))) return run;
  const next = chosen.map((c) => {
    const rental = gains.has(c) ? rented.has(c) : c.rental;
    return rental === c.rental
      ? c
      : { ...c, rental, total: weighted(plan, c, perfOf(c.row.card, rental)) };
  });
  return {
    ...run,
    draft: { ...run.draft, chosen: next },
    total: next.reduce((n, c) => n + c.total, 0),
  };
}

/** 희소한 필수를 주는 시작 카드 */
function mustSeeds(plan: SearchPlan): string[] {
  return plan.pool
    .map((r) => ({
      id: r.card.id,
      // 본체가 이미 가진 필수는 세지 않는다(D267)
      s: r.hits
        .filter((h) => h.skill.must && !plan.body.has(h.skill.id))
        .reduce((n, h) => n + scarcityOf(plan, h), 0),
    }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id))
    .slice(0, plan.mustStarts)
    .map((x) => x.id);
}

/** 이 카드가 주는, 본체에 없는 핵심 대상 수 */
const coreCount = (plan: SearchPlan, row: PoolRow) =>
  row.hits.filter((h) => h.skill.core && !plan.body.has(h.skill.id)).length;

/** 핵심 대상을 많이 주는 시작 카드(현행 골든처럼 핵심 표시가 없으면 없음). `except`는 뺀다 */
function coreSeeds(plan: SearchPlan, except: readonly string[] = []): string[] {
  return plan.pool
    .map((r) => ({
      id: r.card.id,
      n: coreCount(plan, r),
    }))
    .filter((x) => x.n > 0 && !except.includes(x.id))
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
    .slice(0, plan.coreStarts)
    .map((x) => x.id);
}

/**
 * 대여로 놓고 시작할 보유 카드(D325). 내 돌파로는 순위가 낮아 덱에 들지 못하는 카드는 채우는 중에 대여할 차례가 오지 않는다.
 * 핵심 대상을 많이 주는 순(같으면 대여했을 때 합계가 큰 순)으로 고르고, 카드마다 핵심 카드를 하나씩 이어서도 시작한다
 */
function rentSeeds(plan: SearchPlan): Seed[] {
  const draft = startDraft(plan);
  if (draft.rentals >= plan.rentalSlots || draft.chosen.length >= plan.slots) return [];
  const next = coreSeeds(plan).slice(0, RENT_STARTS.next);
  const characterOf = (id: string) => plan.byId.get(id)!.card.characterId;
  return plan.pool
    .filter(
      ({ card }) =>
        isRentable(card) &&
        !characterTaken(draft, card) &&
        !draft.chosen.some((c) => c.row.card.id === card.id),
    )
    .map((row) => {
      const [own, rent] = evaluate(plan, draft, row, OWN_OR_RENT);
      return { id: row.card.id, core: coreCount(plan, row), own: own!.total, rent: rent!.total };
    })
    .filter((x) => x.rent > x.own)
    .sort((a, b) => b.core - a.core || b.rent - a.rent || a.id.localeCompare(b.id))
    .slice(0, RENT_STARTS.cards)
    .flatMap(({ id }) => [
      { cards: [id], rent: true },
      ...next
        .filter((x) => x !== id && (characterOf(x) == null || characterOf(x) !== characterOf(id)))
        .map((x) => ({ cards: [id, x], rent: true })),
    ]);
}

/** b가 더 나은 덱인지: 필수 확보 → 핵심 대상 확보 → 가중 합계. 같으면 먼저 찾은 a */
function isBetter(b: Run, a: Run): boolean {
  if (b.requiredCovered !== a.requiredCovered) return b.requiredCovered > a.requiredCovered;
  if (b.coreCovered !== a.coreCovered) return b.coreCovered > a.coreCovered;
  return b.total > a.total;
}

function toRow(c: PickedChoice): DeckRow {
  const { card, hits } = c.row;
  const { hint, pt, training } = perfOf(card, c.rental);
  return {
    cardId: card.id,
    rental: c.rental,
    owned: card.owned,
    step: c.rental ? 4 : card.step,
    gains: c.gains.map((g) => ({
      skillId: g.skill.id,
      route: g.route,
      value: g.gain,
      must: g.skill.must,
    })),
    overlap: hits
      .filter((h) => !c.gains.some((g) => g.skill.id === h.skill.id))
      .map((h) => h.skill.id),
    parts: { skill: c.skill, hint, pt, training },
    total: c.total,
    sameType: c.sameType,
    multiplier: c.multiplier,
    reason: c.reason,
  };
}

/**
 * 배치: 칸을 정한 고정 카드 → 나머지 보유 카드를 빈 보유 칸 앞에서부터 → 대여 칸.
 * 대여가 없고 보유 칸이 모자라면 마지막 보유 카드를 대여 칸에 둔다(현행)
 */
function layOut(rows: readonly DeckRow[], { slots, fixed }: SearchPlan): (DeckRow | null)[] {
  const laid = Array<DeckRow | null>(Math.max(0, slots - 1)).fill(null);
  const slotOf = new Map(fixed.map((f) => [f.cardId, f.slot]));
  const rest: DeckRow[] = [];
  for (const row of rows) {
    if (row.rental) continue;
    const slot = slotOf.get(row.cardId);
    if (slot !== undefined && laid[slot] === null) laid[slot] = row;
    else rest.push(row);
  }
  for (let i = 0; i < laid.length; i++) laid[i] ??= rest.shift() ?? null;
  return [...laid, rows.find((r) => r.rental) ?? rest[0] ?? null];
}

/** 균형 덱을 찾는다 */
export function balancedDeck(
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  opts: DeckSearchOptions = {},
): DeckSearchResult {
  const plan = planSearch(candidates, skills, opts);
  // 보유 카드 대여는 대여 칸을 써 버리므로, 쓰는 탐색과 안 쓰는 탐색을 둘 다 돌려 나은 쪽을 고른다
  const rentModes = plan.pool.some((r) => isRentable(r.card)) ? [false, true] : [false];
  const must = mustSeeds(plan);
  const start = (id: string): Seed => ({ cards: [id] });
  const passes: { mustFirst: boolean; seeds: Seed[]; rented: Seed[] }[] = [
    {
      mustFirst: true,
      seeds: [{ cards: [] }, ...[...must, ...coreSeeds(plan, must)].map(start)],
      rented: rentSeeds(plan),
    },
  ];
  // 필수 카드부터 고르면 핵심 대상을 더 많이 덮는 덱을 놓칠 수 있다. 필수를 앞세우지 않은 탐색도 돌리고,
  // 필수 확보 → 핵심 확보 순으로 견준다(핵심 표시가 없으면 현행 탐색만, D123).
  // 대여해서 시작하는 덱은 앞의 탐색에만 둔다: 양쪽에 두면 시간이 두 배로 늘고 나아지는 덱은 조금뿐이다(D325)
  if (plan.required.length && plan.coreIds.length)
    passes.push({
      mustFirst: false,
      seeds: [{ cards: [] }, ...coreSeeds(plan).map(start)],
      rented: [],
    });
  const best = passes
    .flatMap(({ mustFirst, seeds, rented }) => [
      ...rentModes.flatMap((rentOwned) =>
        seeds.map((seed) => fillDeck(plan, seed, { rentOwned, mustFirst })),
      ),
      ...rented.map((seed) => fillDeck(plan, seed, { rentOwned: false, mustFirst })),
    ])
    .map((run) => assignRentals(plan, run))
    .reduce((a, b) => (isBetter(b, a) ? b : a));
  const { chosen, covered } = best.draft;
  return {
    slots: layOut(chosen.map(toRow), plan),
    covered,
    required: plan.required,
    requiredCovered: best.requiredCovered,
    missingRequired: plan.required.filter((id) => !covered.has(id)),
    total: best.total,
  };
}
