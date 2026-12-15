/**
 * 빠른 탐색(PLN-04): 부모·조부모 6칸 빔 서치 → 상위 후보만 윗세대 성립 검증.
 * - 필수 계승기 커버리지 마스크마다 빔(기본 40)을 따로 유지해 다양성을 지킨다
 * - 빔 점수는 확정된 7항 상성의 부분합(+ 목표 목적 함수의 칸별 가점)
 * - 정렬 상위 lineageLimit(기본 300)개만 윗세대(증조·현조) 성립을 검증하고 대안 3개에서 멈춘다
 * 이 한도 안에서 찾은 후보일 뿐 전역 최적이 아니다('제한 탐색 후보안').
 */
import {
  AFFINITY_TERMS,
  baseAffinity,
  type AffinityBreakdown,
  type AffinityIndex,
} from '../affinity/index.ts';
import type { AptitudeKey } from '../grades/index.ts';
import {
  designLocks,
  individualKey,
  matchConstraints,
  normalizeConstraints,
  rentalConflict,
  type Constraint,
  type Locks,
} from '../lineage/constraints.ts';
import type { Draft } from '../lineage/draft.ts';
import { asFailure, fail, type LineageFailure } from '../lineage/errors.ts';
import {
  buildLineage,
  type IndividualSource,
  type LineagePlan,
  type TopEntry,
} from '../lineage/foundations.ts';
import { normalizeRental, type NormalizedRental, type RentalRecord } from '../lineage/rental.ts';
import type { RentalStage } from '../lineage/ownership.ts';
import {
  allocateFactors,
  canFarm,
  classicNeeds,
  raceTypes,
  type LineageRace,
} from '../lineage/targets.ts';
import { GRADE_A } from '../grades/index.ts';
import type { LineageCard } from '../lineage/tree.ts';
import type { RequiredGroup } from './required.ts';

export interface SearchLimits {
  /** 커버리지 마스크별 빔 폭 */
  beam: number;
  /** 윗세대 검증 상한 */
  lineageLimit: number;
  /** 증조·현조 후보 쌍 상한(위치마다) */
  pairLimit: number;
  /** 돌려줄 대안 수 */
  alternatives: number;
}
export const DEFAULT_LIMITS: SearchLimits = {
  beam: 40,
  lineageLimit: 300,
  pairLimit: 40,
  alternatives: 3,
};

/** 목표 기반 목적 함수(없으면 상성만) */
export interface SearchObjective {
  /** 상성 가중치(빔 점수에 곱한다) */
  affinityWeight: number;
  /** 칸에 후보를 둘 때 가점(가중 적용, 상성 제외). 빔 순서를 정하는 어림값 */
  slotBonus(entry: TopEntry, slot: number, top?: readonly (TopEntry | null | undefined)[]): number;
  /**
   * 정밀 탐색 상한용 칸 가점: 완성 가계도 평가(evaluate)에서 그 칸이 낼 수 있는 몫보다 작지 않아야 한다.
   * 없으면 slotBonus를 쓴다
   */
  slotBound?(entry: TopEntry, slot: number, top?: readonly (TopEntry | null | undefined)[]): number;
  /** 정밀 탐색 상한에 더하는 상수(칸과 무관하게 평가에 들어가는 몫) */
  boundConstant?: number;
  /** 완성 가계도 평가(정렬 기준 total) */
  evaluate(
    plan: LineagePlan,
    top: readonly (TopEntry | null)[],
    affinity: AffinityBreakdown,
  ): ObjectiveScore;
}
export interface ObjectiveScore {
  total: number;
  /** skill = 도달 가능 상한 대비(0~100, 여러 출처면 넘을 수 있다), skillRaw = 전체 목표 가치 대비 기대값(0~100) */
  parts: { affinity: number; skill: number; skillRaw: number; red: number; newTrainings: number };
}

export interface SearchInput {
  runner: LineageCard;
  /** 출시(또는 미출시 포함) 카드 */
  cards: readonly LineageCard[];
  isOwned: (cardId: string) => boolean;
  affinity: AffinityIndex;
  race: LineageRace;
  /** 부모·조부모가 남길 대회용 적인자(기본: 거리) */
  output?: AptitudeKey;
  required?: readonly RequiredGroup[];
  rental?: RentalRecord | null;
  draft?: Draft;
  /** 실제 개체(인자 평가) 후보 */
  individuals?: readonly IndividualSource[];
  /** 정밀 탐색이 고정하는 부분 배치(칸 → 후보 키) */
  exactSlots?: Readonly<Record<number, string>>;
  searchBranch?: 1 | 2;
  limits?: Partial<SearchLimits>;
  /** 윗세대를 넓게 검증(쌍 상한 없음 + 현조 배치 확장) */
  expandedFoundations?: boolean;
  objective?: SearchObjective | null;
  shouldStop?: () => boolean;
}

export interface SkillPlacement {
  id: string;
  name: string;
  slot: number;
  /** 직계 부모: 육성 시작 계승 힌트 대상 / 조부모: 확률 계승 */
  delivery: 'parent' | 'grandparent';
}

export interface Alternative {
  /** #0~#6 후보 키(실제 개체 아래 칸은 '') */
  slots: string[];
  plan: LineagePlan;
  score: AffinityBreakdown;
  objective: ObjectiveScore | null;
  skillPlacements: SkillPlacement[];
  rentalStages: RentalStage[];
  /** 최종 주자 의상 미보유 */
  runnerUnowned: boolean;
}

export interface SearchScope {
  ownedPool: number;
  parentPool: number;
  combinations: number;
  beam: number;
  lineageLimit: number;
}

export interface SearchOutcome {
  alternatives: Alternative[];
  interrupted: boolean;
  error: LineageFailure | null;
  scope?: SearchScope;
}

/** 대안 정렬: 목적 함수 → 상성 → 키 */
export const altScore = (a: Alternative) => a.objective?.total ?? a.score.base;
export const compareAlternatives = (a: Alternative, b: Alternative) =>
  altScore(b) - altScore(a) ||
  b.score.base - a.score.base ||
  a.slots.join().localeCompare(b.slots.join());

/** 내부: 탐색 준비물(정밀 탐색도 같은 것을 쓴다) */
export interface Prepared {
  runner: TopEntry;
  pool: TopEntry[];
  groups: readonly RequiredGroup[];
  fullMask: number;
  rental: NormalizedRental | null;
  constraints: Constraint[];
  hasConstraints: boolean;
  fixedDesign: Locks;
  mixedFactors: boolean;
  output: AptitudeKey;
  owned: (e: TopEntry) => boolean;
  mask: (e: TopEntry) => number;
  /** 부모 칸 적인자 용량 검사 */
  parentCapacity: (e: TopEntry) => boolean;
  eligible: (e: TopEntry) => boolean;
  confirmedKeys: Set<string>;
}

export function prepare(input: SearchInput): { prepared: Prepared } | { error: LineageFailure } {
  const { runner, cards, affinity, race, isOwned } = input;
  const output = input.output ?? raceTypes(race)[1];
  if (!raceTypes(race).includes(output)) return { error: fail('output-off-race') };
  const byId = new Map(cards.map((c) => [c.id, c]));
  const groups = input.required ?? [];
  let rental: NormalizedRental | null;
  let constraints: Constraint[];
  try {
    rental = normalizeRental(input.rental, (id) => byId.get(id));
    constraints = normalizeConstraints(input.draft ?? [], (id) => byId.has(id));
  } catch (e) {
    return { error: asFailure(e) };
  }
  let fixedDesign: Locks;
  try {
    fixedDesign = designLocks(constraints.filter((n) => n.mode === 'auto' || n.mode === 'exact'));
  } catch (e) {
    return { error: asFailure(e) };
  }
  const conflict = rentalConflict(fixedDesign, rental?.locks);
  if (conflict !== null) return { error: fail('rental-conflict', { index: conflict }) };
  for (const [k, n] of Object.entries({ ...fixedDesign, ...rental?.locks })) {
    const c = n.cardId ? byId.get(n.cardId) : undefined;
    if (Number(k) >= 7 && c && c.aptitudes.turf < GRADE_A)
      return { error: fail('seed-turf', { index: Number(k) }) };
  }
  const mixedFactors = constraints.some((n) => n.factorLocked);
  const types = mixedFactors ? raceTypes(race) : [output];
  const confirmedKeys = new Set(
    rental?.confirmed
      ? Object.entries(rental.locks)
          .filter(([i]) => Number(i) <= 6)
          .map(([, n]) => n.cardId!)
      : [],
  );
  const farmCache = new Map<string, boolean>();
  const eligibleCard = (c: LineageCard) => {
    let v = farmCache.get(c.id);
    if (v === undefined) {
      v = types.some((t) => canFarm(c, t)) && affinity.known(c.characterId);
      farmCache.set(c.id, v);
    }
    return v;
  };
  const outputFactors = [
    { type: output, stars: 3 },
    { type: output, stars: 3 },
  ];
  const capCache = new Map<string, boolean>();
  const parentCapacity = (e: TopEntry) => {
    if (e.individual || mixedFactors) return true;
    let v = capCache.get(e.card.id);
    if (v === undefined) {
      v = allocateFactors(classicNeeds(e.card, output), 4, outputFactors, output) !== null;
      capCache.set(e.card.id, v);
    }
    return v;
  };
  const eligible = (e: TopEntry) => !!e.individual || eligibleCard(e.card);
  const pool: TopEntry[] = cards
    .filter(
      (c) => c.characterId !== runner.characterId && (eligibleCard(c) || confirmedKeys.has(c.id)),
    )
    .map((c) => ({ card: c, key: c.id }));
  for (const ind of input.individuals ?? []) {
    const card = byId.get(ind.cardId);
    if (card && card.characterId !== runner.characterId)
      pool.push({ card, key: individualKey(ind.id), individual: ind });
  }
  pool.sort((a, b) => a.key.localeCompare(b.key));
  for (const g of groups)
    if (!pool.some((e) => g.cards.includes(e.card.id)))
      return { error: fail('required-unplaceable', { name: g.name }) };
  const maskCache = new Map<string, number>();
  const mask = (e: TopEntry) => {
    let m = maskCache.get(e.card.id);
    if (m === undefined) {
      m = groups.reduce((acc, g, i) => acc | (g.cards.includes(e.card.id) ? 1 << i : 0), 0);
      maskCache.set(e.card.id, m);
    }
    return m;
  };
  return {
    prepared: {
      runner: { card: runner, key: runner.id },
      pool,
      groups,
      fullMask: (1 << groups.length) - 1,
      rental,
      constraints,
      hasConstraints: constraints.some((n) => n.index > 0 && n.index <= 6 && n.mode !== 'auto'),
      fixedDesign,
      mixedFactors,
      output,
      owned: (e) => !!e.individual || isOwned(e.card.id),
      mask,
      parentCapacity,
      eligible,
      confirmedKeys,
    },
  };
}

export const popcount = (m: number) => {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
};
/** 칸 s를 채울 때 새로 확정되는 7항(빔 순서 1→6 기준) */
const TERMS_AT: readonly (readonly (readonly number[])[])[] = [0, 1, 2, 3, 4, 5, 6].map((s) =>
  AFFINITY_TERMS.filter((t) => Math.max(...t) === s),
);
const ORDER = [1, 2, 3, 4, 5, 6] as const;
/** 칸 → 그 칸을 계승원으로 쓰는 육성 / 형제 칸(부모·조부모 6칸) */
export const PARENT_OF = [-1, 0, 0, 1, 1, 2, 2];
export const SIBLING_OF = [-1, -1, 1, -1, 3, -1, 5];

interface Beam {
  nodes: (TopEntry | null)[];
  mask: number;
  score: number;
  key: string;
}

/** 7칸 기본 상성(실제 개체 아래 칸은 미확정) */
export const topAffinity = (top: readonly (TopEntry | null)[], affinity: AffinityIndex) =>
  baseAffinity(
    top.slice(0, 7).map((e) => e?.card.characterId ?? null),
    affinity,
  );

/**
 * 빔 서치(분기 하나). 진입점은 searchPlans.
 * 단계 함수(제너레이터): 중간중간 null을 내어 정밀 탐색이 Worker에서 취소 메시지를 받을 틈을 준다
 */
function* searchBranchSteps(
  input: SearchInput,
  p: Prepared,
  branch: 1 | 2,
): Generator<null, SearchOutcome> {
  const limits = { ...DEFAULT_LIMITS, ...input.limits };
  const stop = input.shouldStop ?? (() => false);
  const interrupted = (): SearchOutcome => ({
    alternatives: [],
    error: fail('interrupted'),
    interrupted: true,
  });
  if (stop()) return interrupted();
  const { rental, pool, owned, fullMask, groups } = p;
  const aff = input.affinity;
  const obj = input.objective ?? null;
  const wA = obj?.affinityWeight ?? 1;
  const selfSlots = (rental?.selfBranch ?? branch) === 2 ? [2, 5, 6] : [1, 3, 4];
  const fixed: Record<number, string> = {};
  for (const [i, n] of Object.entries(rental?.locks ?? {}))
    if (Number(i) <= 6) fixed[Number(i)] = n.cardId!;
  for (const [i, n] of Object.entries(p.fixedDesign))
    if (Number(i) <= 6 && n.key) fixed[Number(i)] = n.key;
  for (const [i, k] of Object.entries(input.exactSlots ?? {})) {
    if (fixed[Number(i)] && fixed[Number(i)] !== k)
      return { alternatives: [], error: fail('precise-slot-conflict'), interrupted: false };
    fixed[Number(i)] = k;
  }
  const stageOwned =
    rental && rental.position > 2
      ? [rental.branch, rental.position % 2 ? rental.position + 1 : rental.position - 1]
      : [];
  const parentGroups = groups.filter((g) => g.parentFixed);
  const isConfirmedFixed = (e: TopEntry, slot: number) =>
    !!rental?.confirmed && fixed[slot] === e.key;
  const allowedAt = (e: TopEntry, slot: number) =>
    (owned(e) || (slot !== selfSlots[0] && !stageOwned.includes(slot))) &&
    (!fixed[slot] || e.key === fixed[slot]) &&
    (p.eligible(e) || isConfirmedFixed(e, slot)) &&
    (slot > 2 || isConfirmedFixed(e, slot) || p.parentCapacity(e));
  if (
    parentGroups.length &&
    !pool.some(
      (a) =>
        allowedAt(a, 1) &&
        pool.some(
          (b) =>
            allowedAt(b, 2) &&
            a.card.characterId !== b.card.characterId &&
            parentGroups.every((g) => [a, b].some((c) => g.cards.includes(c.card.id))),
        ),
    )
  )
    return { alternatives: [], error: fail('pin-conflict'), interrupted: false };

  const charOf = (e: TopEntry | null | undefined) => e?.card.characterId;
  const bonusCache = new Map<string, number>();
  // 칸 가점은 주자와 (조부모 칸이면) 그 부모에 따라 달라진다(상성 배율)
  const bonus = (e: TopEntry, slot: number, nodes: readonly (TopEntry | null)[]) => {
    if (!obj) return 0;
    const k = e.key + '@' + slot + (slot >= 3 ? '@' + (nodes[PARENT_OF[slot]!]?.key ?? '') : '');
    let v = bonusCache.get(k);
    if (v === undefined) {
      v = obj.slotBonus(e, slot, nodes);
      bonusCache.set(k, v);
    }
    return v;
  };
  const used = new Set<string>();
  let beams: Beam[] = [{ nodes: [p.runner], mask: 0, score: 0, key: '' }];
  let combinations = 0;
  const byScore = (a: Beam, b: Beam) =>
    b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  for (let step = 0; step < ORDER.length; step++) {
    if (stop()) return interrupted();
    const slot = ORDER[step]!;
    const candidates = pool.filter((e) => allowedAt(e, slot));
    const buckets = new Map<number, Beam[]>();
    const push = (item: Beam) => {
      let bucket = buckets.get(item.mask);
      if (!bucket) buckets.set(item.mask, (bucket = []));
      bucket.push(item);
      if (bucket.length > limits.beam * 2) {
        bucket.sort(byScore);
        bucket.length = limits.beam;
      }
    };
    for (const beam of beams) {
      const parentEntry = beam.nodes[PARENT_OF[slot]!];
      // 실제 개체 아래 조부모 칸: 이미 끝난 육성이라 비워 둔다
      if (slot >= 3 && parentEntry?.individual) {
        const nodes = beam.nodes.slice();
        nodes[slot] = null;
        if (
          fixed[slot] ||
          (p.hasConstraints &&
            !matchConstraints(
              nodes.map((n) => n?.key),
              p.constraints,
            ))
        )
          continue;
        push({ ...beam, nodes, key: beam.key + ',' });
        continue;
      }
      for (const c of candidates) {
        combinations++;
        if ((combinations & 255) === 0) {
          yield null;
          if (stop()) return interrupted();
        }
        const sibling = SIBLING_OF[slot]!;
        if (
          c.card.characterId === charOf(parentEntry) ||
          (sibling > 0 && c.card.characterId === charOf(beam.nodes[sibling]))
        )
          continue;
        if (c.individual) {
          // 같은 개체를 두 칸에 둘 수 없다
          if (beam.nodes.some((n) => n?.key === c.key)) continue;
        }
        const mask = beam.mask | p.mask(c);
        if (popcount(fullMask ^ mask) > 5 - step) continue;
        const nodes = beam.nodes.slice();
        nodes[slot] = c;
        if (
          p.hasConstraints &&
          !matchConstraints(
            nodes.map((n) => n?.key),
            p.constraints,
          )
        )
          continue;
        if (slot === 4 || slot === 6) {
          const pi = slot === 4 ? 1 : 2;
          const pe = nodes[pi]!;
          if (!individualGpFits(pe, nodes[slot - 1]!, c, p, isConfirmedFixed(pe, pi))) continue;
          if (
            (pi === selfSlots[0] || stageOwned.includes(pi)) &&
            owned(pe) &&
            rental?.position !== pi &&
            ![slot - 1, slot].some((i) => nodes[i] && owned(nodes[i]!) && rental?.position !== i)
          )
            continue;
        }
        if (
          slot <= 2 &&
          parentGroups.filter(
            (g) => ![nodes[1], nodes[2]].some((n) => n && g.cards.includes(n.card.id)),
          ).length >
            2 - slot
        )
          continue;
        const selfP = nodes[selfSlots[0]!];
        if (
          !selfP?.individual &&
          selfSlots.slice(1).every((i) => nodes[i]) &&
          !selfSlots.slice(1).some((i) => owned(nodes[i]!))
        )
          continue;
        let gained = 0;
        for (const t of TERMS_AT[slot]!) {
          if (!t.every((i) => nodes[i])) continue;
          gained += aff.score(t.map((i) => nodes[i]!.card.characterId)) ?? 0;
        }
        push({
          nodes,
          mask,
          score: beam.score + wA * gained + bonus(c, slot, nodes),
          key: beam.key ? beam.key + ',' + c.key : c.key,
        });
      }
    }
    beams = [...buckets.values()].flatMap((b) => b.sort(byScore).slice(0, limits.beam));
    if (!beams.length) return { alternatives: [], error: fail('beam-empty'), interrupted: false };
  }

  beams.sort(byScore);
  const alternatives: Alternative[] = [];
  let lastFailure: LineageFailure | null = null;
  let wasInterrupted = false;
  for (const beam of beams.slice(0, limits.lineageLimit)) {
    yield null;
    if (stop()) {
      wasInterrupted = true;
      break;
    }
    const nodes = beam.nodes;
    if (beam.mask !== fullMask || !validPedigree(nodes)) continue;
    const keys = nodes.map((n) => n?.key ?? null);
    const slotsKey = keys.map((k) => k ?? '').join(',');
    if (used.has(slotsKey)) continue;
    const matches = matchConstraints(keys, p.constraints, true);
    if (!matches) continue;
    let locks: Locks;
    try {
      locks = designLocks(p.constraints, matches);
    } catch (e) {
      lastFailure = asFailure(e);
      continue;
    }
    const lockConflict = rentalConflict(locks, rental?.locks);
    if (lockConflict !== null) {
      lastFailure = fail('rental-conflict', { index: lockConflict });
      continue;
    }
    const built = buildLineage({
      top: nodes,
      cards: input.cards,
      isOwned: input.isOwned,
      race: input.race,
      output: p.output,
      affinity: aff,
      rental,
      locks,
      preferredBranch: input.searchBranch ?? branch,
      control: {
        pairLimit: input.expandedFoundations ? Infinity : limits.pairLimit,
        expandFactors: Boolean(input.expandedFoundations),
        shouldStop: input.shouldStop,
      },
    });
    if ('error' in built) {
      if (built.interrupted) {
        wasInterrupted = true;
        break;
      }
      lastFailure = built.error;
      continue;
    }
    const plan = built.plan;
    const instanceAt = slotInstances(p.constraints, matches);
    for (const n of plan.nodes) n.instanceId = instanceAt.get(n.index) ?? `generated-${n.index}`;
    used.add(slotsKey);
    const score = topAffinity(nodes, aff);
    alternatives.push({
      slots: keys.map((k) => k ?? ''),
      plan,
      score,
      objective: obj ? obj.evaluate(plan, nodes, score) : null,
      skillPlacements: groups.map((g) => {
        const slot = keys.findIndex(
          (_, i) =>
            i > 0 &&
            (!g.parentFixed || i <= 2) &&
            !!nodes[i] &&
            g.cards.includes(nodes[i]!.card.id),
        );
        return { id: g.id, name: g.name, slot, delivery: slot < 3 ? 'parent' : 'grandparent' };
      }),
      rentalStages: plan.rentalStages,
      runnerUnowned: !input.isOwned(input.runner.id),
    });
    if (alternatives.length === limits.alternatives) break;
  }
  return {
    alternatives,
    interrupted: wasInterrupted,
    error: alternatives.length
      ? null
      : wasInterrupted
        ? fail('interrupted')
        : (lastFailure ?? fail('no-feasible')),
    scope: {
      ownedPool: pool.filter(owned).length,
      parentPool: pool.length,
      combinations,
      beam: limits.beam,
      lineageLimit: limits.lineageLimit,
    },
  };
}

/**
 * 실제 개체 조부모는 그 부모 몫(증조 2칸)까지 이미 정해져 있어, 부모의 보정에 쓸 빈칸이 줄어든다.
 * 두 조부모가 정해지면 부모의 클래식 기준·적인자 A를 남은 칸으로 맞출 수 있는지 미리 본다.
 */
function individualGpFits(
  parent: TopEntry,
  a: TopEntry,
  b: TopEntry,
  p: Prepared,
  registered: boolean,
): boolean {
  if (parent.individual || registered || p.mixedFactors || (!a.individual && !b.individual))
    return true;
  const fixed = [a, b].flatMap((g) =>
    g.individual ? [...g.individual.factors] : [{ type: p.output, stars: 3 }],
  );
  const free = [a, b].filter((g) => !g.individual).length * 2;
  return allocateFactors(classicNeeds(parent.card, p.output), free, fixed, null) !== null;
}

/** 같은 캐릭터: 육성 대상-부모, 부모끼리 금지 */
export function validPedigree(nodes: readonly (TopEntry | null | undefined)[]): boolean {
  for (const [c, a, b] of [
    [0, 1, 2],
    [1, 3, 4],
    [2, 5, 6],
  ] as const) {
    const x = nodes[c]?.card.characterId;
    const y = nodes[a]?.card.characterId;
    const z = nodes[b]?.card.characterId;
    if (!nodes[c]) return false;
    if (c === 0 && (!nodes[a] || !nodes[b])) return false;
    if ((y && x === y) || (z && x === z) || (y && z && y === z)) return false;
  }
  return true;
}

/**
 * 빠른 탐색. 대여 이력이 없고 분기를 정하지 않으면 자가 계통 1·2를 각각 돌려 합친다.
 */
export function searchPlans(input: SearchInput): SearchOutcome {
  if (input.shouldStop?.())
    return { alternatives: [], error: fail('interrupted'), interrupted: true };
  const r = prepare(input);
  if ('error' in r) return { alternatives: [], error: r.error, interrupted: false };
  return searchPrepared(input, r.prepared);
}

export function searchPrepared(input: SearchInput, prepared: Prepared): SearchOutcome {
  const steps = searchPreparedSteps(input, prepared);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** searchPrepared의 단계 함수(정밀 탐색이 yield*로 이어 돌린다) */
export function* searchPreparedSteps(
  input: SearchInput,
  prepared: Prepared,
): Generator<null, SearchOutcome> {
  // 실제 개체가 있으면 개체 없는 탐색도 돌려 합친다(개체 조합이 빔을 채워 성립 후보를 놓치지 않게)
  if (prepared.pool.some((e) => e.individual)) {
    const withIndividuals = yield* searchPoolSteps(input, prepared);
    const without = yield* searchPoolSteps(input, {
      ...prepared,
      pool: prepared.pool.filter((e) => !e.individual),
    });
    return mergeOutcomes(
      [withIndividuals, without],
      input.limits?.alternatives ?? DEFAULT_LIMITS.alternatives,
    );
  }
  return yield* searchPoolSteps(input, prepared);
}

function mergeOutcomes(runs: SearchOutcome[], limit: number): SearchOutcome {
  const seen = new Set<string>();
  const alternatives = runs
    .flatMap((r) => r.alternatives)
    .sort(compareAlternatives)
    .filter((a) => {
      const key = a.slots.join();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
  return {
    alternatives,
    interrupted: runs.some((r) => r.interrupted),
    error: alternatives.length ? null : (runs.find((r) => r.error)?.error ?? fail('no-feasible')),
    scope: runs[0]!.scope,
  };
}

function* searchPoolSteps(input: SearchInput, prepared: Prepared): Generator<null, SearchOutcome> {
  const limit = input.limits?.alternatives ?? DEFAULT_LIMITS.alternatives;
  if (input.searchBranch || prepared.rental)
    return yield* searchBranchSteps(input, prepared, input.searchBranch ?? 1);
  const first = yield* searchBranchSteps(input, prepared, 1);
  const second = yield* searchBranchSteps(input, prepared, 2);
  return mergeOutcomes([first, second], limit);
}

/**
 * 결과 칸 → 초안 개체(instanceId). 짝지어진 고정 개체가 먼저 자리를 잡고, 남은 칸만 원래 칸의 노드가 이어받는다.
 * (포함·계통 고정 개체가 앞 칸으로 옮겨 가도 그 칸의 자동 노드에 가려지지 않게)
 */
export function slotInstances(
  constraints: readonly Constraint[],
  matches: Record<string, number>,
): Map<number, string> {
  const out = new Map<number, string>();
  for (const c of constraints) {
    const i = matches[c.instanceId];
    if (i !== undefined) out.set(i, c.instanceId);
  }
  for (const c of constraints)
    if (matches[c.instanceId] === undefined && !out.has(c.index)) out.set(c.index, c.instanceId);
  return out;
}
