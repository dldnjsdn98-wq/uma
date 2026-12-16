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
  /** 먼저 넣을 카드(수동 지정). rental이면 대여 칸으로 */
  fixed?: readonly { cardId: string; rental?: boolean }[];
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

interface PoolRow {
  card: DeckCandidate;
  hits: readonly { skill: DeckSkill; route: Route; value: number }[];
}

/** 균형 덱을 찾는다 */
export function balancedDeck(
  candidates: readonly DeckCandidate[],
  skills: readonly DeckSkill[],
  opts: DeckSearchOptions = {},
): DeckSearchResult {
  const slots = opts.slots ?? 6;
  const rentalSlots = opts.rentalSlots ?? 1;
  const penalty = opts.sameTypePenalty ?? 0.35;
  const routeFactor = opts.routeFactor ?? { hint: 1, event: 1 };
  const statBalance = opts.statBalance ?? 0;
  const w = { ...BALANCED_WEIGHTS, ...opts.weights };
  const wk = Object.fromEntries(
    (Object.keys(BALANCED_WEIGHTS) as (keyof DeckWeights)[]).map((k) => [
      k,
      Math.max(0, Number(w[k]) || 0),
    ]),
  ) as unknown as DeckWeights;
  const weightSum = wk.skill + wk.hint + wk.pt + wk.training || 1;

  const skillMap = new Map(skills.filter((s) => s.value > 0 || s.must).map((s) => [s.id, s]));
  const body = new Set(opts.covered ?? []);
  const required = [...skillMap.values()].filter((s) => s.must && !body.has(s.id)).map((s) => s.id);
  const coreIds = [...skillMap.values()].filter((s) => s.core && !body.has(s.id)).map((s) => s.id);
  const excluded = new Set(opts.excludedCharacters ?? []);

  const pool: PoolRow[] = [];
  for (const card of candidates) {
    if (card.characterId != null && excluded.has(card.characterId)) continue;
    const hits = card.skills.flatMap(({ id, route }) => {
      const skill = skillMap.get(id);
      return skill ? [{ skill, route, value: Math.max(0, skill.value) * routeFactor[route] }] : [];
    });
    if (hits.length) pool.push({ card, hits });
  }
  const fixedIds = new Set((opts.fixed ?? []).map((f) => f.cardId));
  const byId = new Map(pool.map((r) => [r.card.id, r]));
  // 고정 카드는 목표 스킬이 없어도 넣는다
  for (const c of candidates)
    if (fixedIds.has(c.id) && !byId.has(c.id)) byId.set(c.id, { card: c, hits: [] });

  const skillMax = Math.max(1, ...pool.map((r) => r.hits.reduce((n, h) => n + h.value, 0)));
  const providers = new Map(
    required.map((id) => [id, pool.filter((r) => r.hits.some((h) => h.skill.id === id)).length]),
  );

  const statFit = (type: SupportType) => {
    if (!statBalance || !opts.statWeights || !STAT_TYPES.has(type)) return 1;
    const share = opts.statWeights[type as keyof StatWeights] ?? 0.2;
    return Math.max(0.25, 1 + statBalance * (5 * share - 1));
  };

  /** 새로 얻는 스킬과 가치(같은 분야 체감 적용) */
  const freshGains = (row: PoolRow, covered: ReadonlySet<string>, counts: Map<string, number>) => {
    const fresh = row.hits.filter((h) => !covered.has(h.skill.id));
    const dim = opts.diminishing;
    if (!dim) return fresh.map((h) => ({ ...h, gain: h.value }));
    const local = new Map(counts);
    return [...fresh]
      .sort((a, b) => b.value - a.value || a.skill.id.localeCompare(b.skill.id))
      .map((h) => {
        const cat = h.skill.category;
        const rule = cat ? dim[cat] : undefined;
        if (!cat || !rule) return { ...h, gain: h.value };
        const n = local.get(cat) ?? 0;
        local.set(cat, n + 1);
        const over = n + 1 - rule.softCap;
        return {
          ...h,
          gain: over > 0 && !h.skill.noDecay ? h.value * rule.decay ** over : h.value,
        };
      });
  };

  interface Choice {
    row: PoolRow;
    rental: boolean;
    gains: ReturnType<typeof freshGains>;
    parts: DeckRow['parts'];
    total: number;
    sameType: number;
    multiplier: number;
    must: number;
    scarcity: number;
  }

  const evaluate = (
    row: PoolRow,
    rental: boolean,
    chosen: readonly Choice[],
    covered: ReadonlySet<string>,
    counts: Map<string, number>,
  ): Choice => {
    const gains = freshGains(row, covered, counts);
    const mustGains = gains.filter((g) => g.skill.must);
    const scarcity = mustGains.reduce((n, g) => n + 1 / (providers.get(g.skill.id) || 1), 0);
    const perf = rental ? row.card.rentalPerf : (row.card.perf ?? row.card.rentalPerf);
    const parts = {
      skill: (100 * gains.reduce((n, g) => n + g.gain, 0)) / skillMax,
      hint: perf.hint,
      pt: perf.pt,
      training: perf.training,
    };
    const sameType = chosen.filter((c) => c.row.card.type === row.card.type).length;
    const multiplier = (1 / (1 + penalty * sameType)) * statFit(row.card.type);
    const total = (Object.keys(parts) as (keyof typeof parts)[]).reduce(
      (n, k) => n + (((parts[k] ?? 0) * wk[k]) / weightSum) * (k === 'skill' ? 1 : multiplier),
      0,
    );
    return {
      row,
      rental,
      gains,
      parts,
      total,
      sameType,
      multiplier,
      must: mustGains.length,
      scarcity,
    };
  };

  const compare = (a: Choice, b: Choice) =>
    b.scarcity - a.scarcity ||
    b.must - a.must ||
    b.total - a.total ||
    a.row.card.id.localeCompare(b.row.card.id);

  const choose = (seed: string | null, rentOwned: boolean) => {
    const chosen: Choice[] = [];
    const reasons: PickReason[] = [];
    const covered = new Set(body);
    const counts = new Map<string, number>();
    const chars = new Set(excluded);
    let rentals = 0;
    const add = (c: Choice, reason: PickReason) => {
      chosen.push(c);
      reasons.push(reason);
      if (c.row.card.characterId != null) chars.add(c.row.card.characterId);
      for (const g of c.gains) {
        const cat = g.skill.category;
        if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
      for (const h of c.row.hits) covered.add(h.skill.id);
      if (c.rental) rentals++;
    };
    for (const f of opts.fixed ?? []) {
      const row = byId.get(f.cardId);
      if (!row || chosen.length >= slots) continue;
      if (row.card.characterId != null && chars.has(row.card.characterId)) continue;
      // 대여 칸이 다 찼으면 보유 카드는 보유 칸으로 두고, 미보유 카드는 넣지 않는다(배치에서 빠져 확보 집계만 남지 않게)
      const full = rentals >= rentalSlots;
      if (!row.card.owned && full) continue;
      const rental = (!!f.rental || !row.card.owned) && !full;
      add(evaluate(row, rental, chosen, covered, counts), 'fixed');
    }
    while (chosen.length < slots) {
      const taken = new Set(chosen.map((c) => c.row.card.id));
      const options: Choice[] = [];
      for (const row of pool) {
        const { card } = row;
        if (taken.has(card.id) || (card.characterId != null && chars.has(card.characterId)))
          continue;
        const canRent = rentals < rentalSlots;
        if (card.owned) {
          const own = evaluate(row, false, chosen, covered, counts);
          // 내 돌파가 풀돌이 아니면 같은 카드를 풀돌 대여로 쓰는 쪽도 본다
          const rent =
            rentOwned && canRent && card.step < 4
              ? evaluate(row, true, chosen, covered, counts)
              : null;
          options.push(rent && rent.total > own.total ? rent : own);
        } else if (canRent) options.push(evaluate(row, true, chosen, covered, counts));
      }
      options.sort(compare);
      const best =
        chosen.length === (opts.fixed?.length ?? 0) && seed
          ? options.find((o) => o.row.card.id === seed)
          : options[0];
      if (!best) break;
      add(best, best.must ? 'must' : best.gains.length ? 'fresh' : 'performance');
    }
    const requiredCovered = required.filter((id) => covered.has(id)).length;
    const coreCovered = coreIds.filter((id) => covered.has(id)).length;
    return {
      chosen,
      reasons,
      covered,
      requiredCovered,
      coreCovered,
      total: chosen.reduce((n, c) => n + c.total, 0),
    };
  };

  const mustSeeds = pool
    .filter((r) => r.hits.some((h) => h.skill.must && !body.has(h.skill.id)))
    .map((r) => ({
      id: r.card.id,
      s: r.hits.reduce((n, h) => n + (h.skill.must ? 1 / (providers.get(h.skill.id) || 1) : 0), 0),
    }))
    .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id))
    .slice(0, opts.multiStart ?? 24)
    .map((x) => x.id);
  // 핵심 대상을 많이 주는 카드도 시작점으로(현행 골든처럼 핵심 표시가 없으면 추가 없음)
  const coreSeeds = pool
    .map((r) => ({
      id: r.card.id,
      n: r.hits.filter((h) => h.skill.core && !body.has(h.skill.id)).length,
    }))
    .filter((x) => x.n > 0 && !mustSeeds.includes(x.id))
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
    .slice(0, opts.coreStarts ?? CORE_STARTS)
    .map((x) => x.id);
  const seeds = [...mustSeeds, ...coreSeeds];
  // 보유 카드 대여는 대여 칸을 써 버리므로, 쓰는 탐색과 안 쓰는 탐색을 둘 다 돌려 나은 쪽을 고른다
  const rentModes = pool.some((r) => r.card.owned && r.card.step < 4) ? [false, true] : [false];
  const runs = rentModes.flatMap((mode) => [null, ...seeds].map((seed) => choose(seed, mode)));
  // 필수 확보 → 핵심 대상 확보 → 가중 합계
  const best = runs.reduce((a, b) =>
    b.requiredCovered !== a.requiredCovered
      ? b.requiredCovered > a.requiredCovered
        ? b
        : a
      : b.coreCovered !== a.coreCovered
        ? b.coreCovered > a.coreCovered
          ? b
          : a
        : b.total > a.total
          ? b
          : a,
  );

  const rows: DeckRow[] = best.chosen.map((c, i) => ({
    cardId: c.row.card.id,
    rental: c.rental,
    owned: c.row.card.owned,
    step: c.rental ? 4 : c.row.card.step,
    gains: c.gains.map((g) => ({
      skillId: g.skill.id,
      route: g.route,
      value: g.gain,
      must: g.skill.must,
    })),
    overlap: c.row.hits
      .filter((h) => !c.gains.some((g) => g.skill.id === h.skill.id))
      .map((h) => h.skill.id),
    parts: c.parts,
    total: c.total,
    sameType: c.sameType,
    multiplier: c.multiplier,
    reason: best.reasons[i]!,
  }));
  // 배치: 보유 칸 → 대여 칸. 대여가 없으면 마지막 보유 카드를 대여 칸에 둔다(현행)
  const own = rows.filter((r) => !r.rental);
  const rental = rows.find((r) => r.rental) ?? own.splice(slots - 1, 1)[0] ?? null;
  const ownSlots = slots - 1;
  const laid: (DeckRow | null)[] = [
    ...own.slice(0, ownSlots),
    ...Array<null>(Math.max(0, ownSlots - own.length)).fill(null),
    rental,
  ];
  return {
    slots: laid,
    covered: best.covered,
    required,
    requiredCovered: best.requiredCovered,
    missingRequired: required.filter((id) => !best.covered.has(id)),
    total: best.total,
  };
}
