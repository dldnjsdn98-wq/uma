/**
 * 덱을 한 칸씩 채우며 점수를 매기는 계산(DECK-06). `balancedDeck`과 `bestDeck`이 함께 쓴다.
 *
 * 가중 합계 = Σ_k parts[k] × w[k] / Σw, 성능 묶음(hint·pt·training)에만 같은 유형 감점
 * 1/(1 + 0.35 × 이미 고른 같은 유형 수)과 스탯 프로필 보정을 곱한다.
 * 스킬 묶음 = 100 × (새로 얻는 스킬 가치 합) / (풀 안 카드 하나의 최대 스킬 가치 합).
 * 이미 고른 카드에 따라 값이 달라지므로 같은 6장도 고른 순서에 따라 합계가 조금 다르다.
 */
import type { SupportType } from '@uma/schema/data';
import type { StatWeights } from '@uma/schema/goal';
import {
  BALANCED_WEIGHTS,
  type DeckCandidate,
  type DeckRow,
  type DeckSearchOptions,
  type DeckSearchResult,
  type DeckSkill,
  type DeckWeights,
  type PickReason,
  type Route,
} from './types.ts';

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
export interface PoolRow {
  card: DeckCandidate;
  hits: readonly Hit[];
  /** 체감을 적용하는 순서(가치 큰 순). 체감이 없으면 hits 그대로 */
  ranked: readonly Hit[];
}

/** 탐색 내내 바뀌지 않는 값(후보·목표·설정) */
export interface SearchPlan {
  slots: number;
  /** 고정 카드 뒤에 남는 칸을 채울지 */
  fill: boolean;
  rentalSlots: number;
  sameTypePenalty: number;
  /** 필수를 가진 카드에서 시작하는 수 */
  mustStarts: number;
  weights: DeckWeights;
  weightSum: number;
  diminishing: DeckSearchOptions['diminishing'];
  /** 스탯 프로필 보정 계수 */
  statFit: (type: SupportType) => number;
  /** 이미 확보한 스킬(본체) */
  body: ReadonlySet<string>;
  excludedCharacters: ReadonlySet<string>;
  required: readonly string[];
  /** 본체에 없는 핵심 대상 */
  core: readonly DeckSkill[];
  /** 목표 스킬을 하나라도 주는 후보 */
  pool: readonly PoolRow[];
  fixed: NonNullable<DeckSearchOptions['fixed']>;
  /** 고정 카드를 쓰는 방법들. 목표 스킬이 없는 고정 카드도 들어 있다 */
  fixedRows: ReadonlyMap<string, readonly PoolRow[]>;
  /** 풀 안 카드 하나의 최대 스킬 가치 합(스킬 묶음을 0~100으로 맞추는 기준) */
  skillMax: number;
  /** 필수 스킬 → 그 스킬을 주는 카드 수 */
  providers: ReadonlyMap<string, number>;
}

/** 후보를 견주는 데 쓰는 값. 후보마다 만들므로 가볍게 둔다 */
export interface Choice {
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
export interface Draft {
  chosen: PickedChoice[];
  covered: Set<string>;
  /** 분야 → 이미 얻은 스킬 수(체감용) */
  counts: Map<string, number>;
  /** 더 넣을 수 없는 캐릭터 */
  characters: Set<string>;
  rentals: number;
}

/** 시작점 하나에서 다 채운 덱 */
export interface Run {
  draft: Draft;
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
  const cards = new Map(required.map((id) => [id, new Set<string>()]));
  for (const { card, hits } of pool) for (const h of hits) cards.get(h.skill.id)?.add(card.id);
  return new Map([...cards].map(([id, set]) => [id, set.size]));
}

export function planSearch(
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

  const hitsOf = (card: DeckCandidate) =>
    card.skills.flatMap(({ id, route }): Hit[] => {
      const skill = skillMap.get(id);
      return skill ? [{ skill, route, value: Math.max(0, skill.value) * routeFactor[route] }] : [];
    });
  /** 카드를 쓰는 방법(함께 얻는 스킬 묶음)마다 한 줄 */
  const rowsOf = (card: DeckCandidate): PoolRow[] =>
    (card.options?.length ? card.options : [null]).map((option) => {
      const hits = hitsOf(card).filter((h) => !option || option.includes(h.skill.id));
      return {
        card,
        hits,
        ranked: opts.diminishing
          ? [...hits].sort((a, b) => b.value - a.value || a.skill.id.localeCompare(b.skill.id))
          : hits,
      };
    });
  const usable = candidates.filter(
    (c) => c.characterId === null || !excludedCharacters.has(c.characterId),
  );
  const pool = usable.flatMap((c) => rowsOf(c).filter((r) => r.hits.length));
  const fixed = opts.fixed ?? [];
  const fixedIds = new Set(fixed.map((f) => f.cardId));

  return {
    slots: opts.slots ?? 6,
    fill: opts.fill ?? true,
    rentalSlots: opts.rentalSlots ?? 1,
    sameTypePenalty: opts.sameTypePenalty ?? 0.35,
    mustStarts: opts.multiStart ?? 24,
    weights,
    weightSum: weights.skill + weights.hint + weights.pt + weights.training || 1,
    diminishing: opts.diminishing,
    statFit: statFitOf(opts),
    body,
    excludedCharacters,
    required,
    core: uncovered.filter((s) => s.core),
    pool,
    fixed,
    fixedRows: new Map(candidates.filter((c) => fixedIds.has(c.id)).map((c) => [c.id, rowsOf(c)])),
    // 정해 둔 선택지로 방법이 줄어도 점수의 기준은 같아야 하므로 카드가 주는 스킬 전부로 센다(D341)
    skillMax: Math.max(1, ...usable.map((c) => hitsOf(c).reduce((n, h) => n + h.value, 0))),
    providers: countProviders(required, pool),
  };
}

/** 필수 희소도: 주는 카드가 적은 필수일수록 크다 */
export const scarcityOf = (plan: SearchPlan, hit: Hit) =>
  1 / (plan.providers.get(hit.skill.id) || 1);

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

export const perfOf = ({ perf, rentalPerf }: DeckCandidate, rental: boolean) =>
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
export function evaluate(
  plan: SearchPlan,
  draft: Draft,
  row: PoolRow,
  rentals: readonly boolean[],
) {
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

export function addChoice(plan: SearchPlan, draft: Draft, c: Choice, reason?: PickReason) {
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

export const characterTaken = (draft: Draft, card: DeckCandidate) =>
  card.characterId != null && draft.characters.has(card.characterId);

/** 내 돌파가 풀돌이 아닌 보유 카드: 대여하면 성능이 오를 수 있다 */
export const isRentable = ({ owned, step }: DeckCandidate) => owned && step < 4;

/** 고정 카드를 놓는다. 방법이 여럿이면 합계가 큰 것(`only`가 있으면 그 안에서) */
function placeFixed(plan: SearchPlan, draft: Draft, only?: ReadonlySet<PoolRow>) {
  for (const f of plan.fixed) {
    const rows = plan.fixedRows.get(f.cardId);
    const row = rows?.[0];
    if (!row || draft.chosen.length >= plan.slots) continue;
    if (characterTaken(draft, row.card)) continue;
    // 대여 칸이 다 찼으면 보유 카드는 보유 칸으로 두고, 미보유 카드는 넣지 않는다(배치에서 빠져 확보 집계만 남지 않게)
    const full = draft.rentals >= plan.rentalSlots;
    if (!row.card.owned && full) continue;
    const rental = (!!f.rental || !row.card.owned) && !full;
    const best = rows
      .filter((r) => !only || only.has(r))
      .map((r) => evaluate(plan, draft, r, [rental])[0]!)
      .reduce((a, b) => (b.total > a.total ? b : a));
    addChoice(plan, draft, best, 'fixed');
  }
}

/** 고정 카드만 놓은 덱 */
export function startDraft(plan: SearchPlan, only?: ReadonlySet<PoolRow>): Draft {
  const draft: Draft = {
    chosen: [],
    covered: new Set(plan.body),
    counts: new Map(),
    characters: new Set(plan.excludedCharacters),
    rentals: 0,
  };
  placeFixed(plan, draft, only);
  return draft;
}

/**
 * 다 채운 덱의 대여 칸을 이득이 큰 보유 카드부터 다시 나눈다(D266).
 * 칸을 채울 때는 먼저 고른 카드가 이득이 작아도 대여 칸을 쓰기 때문이다. 카드와 얻는 스킬은 그대로고 합계만 오른다
 */
export function assignRentals(plan: SearchPlan, run: Run): Run {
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

/** 같은 카드를 보이는 칸 순서대로 다시 놓는다. 같은 6장이면 찾은 순서와 상관없이 점수와 '새로 얻는 스킬'이 같다 */
export function inSlotOrder(plan: SearchPlan, { draft }: Run): Run {
  const of = new Map(draft.chosen.map((c) => [c.row.card.id, c]));
  const next: Draft = {
    chosen: [],
    covered: new Set(plan.body),
    counts: new Map(),
    characters: new Set(plan.excludedCharacters),
    rentals: 0,
  };
  layOut(draft.chosen.map(toRow), plan).forEach((slot, i) => {
    const c = slot && of.get(slot.cardId)!;
    if (!c) return;
    const reason = c.reason === 'fixed' ? c.reason : undefined;
    // 대여 칸에 놓인 보유 카드는 대여로 본다. 저장했다가 칸만 보고 다시 셀 때와 같아야 한다(D341)
    const rental = c.rental || (plan.rentalSlots > 0 && i === plan.slots - 1);
    addChoice(plan, next, evaluate(plan, next, c.row, [rental])[0]!, reason);
  });
  return { draft: next, total: next.chosen.reduce((n, c) => n + c.total, 0) };
}

/** 다 채운 덱 → 결과 */
export function finish(plan: SearchPlan, { draft, total }: Run, proven = false): DeckSearchResult {
  const { chosen, covered } = draft;
  const missingRequired = plan.required.filter((id) => !covered.has(id));
  return {
    slots: layOut(chosen.map(toRow), plan),
    covered,
    required: plan.required,
    requiredCovered: plan.required.length - missingRequired.length,
    missingRequired,
    total,
    proven,
  };
}
