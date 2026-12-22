/**
 * 윗세대(증조 2·현조 4) 찾기: 부모 하나의 조부모마다 적인자 배치를 정하고,
 * 그 배치를 낼 수 있는 카드 쌍을 보유 우선·쌍 상성 순으로 찾는다.
 * 윗세대 상성은 최적화하지 않는다(위치마다 최대 pairLimit쌍만 본다).
 */
import type { AffinityIndex } from '../affinity/index.ts';
import {
  APTITUDE_KEYS,
  GRADE_A,
  requiredStars,
  type AptitudeKey,
  type RedFactor,
} from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import { fail, type LineageFailure } from './errors.ts';
import { foundationFactorAssignments, starsOf } from './foundation-factors.ts';
import type { PlanNode, TopEntry } from './plan.ts';
import {
  allocateFactors,
  classicNeeds,
  permutations,
  starsNeeded,
  type Needs,
  type PlannedFactor,
} from './targets.ts';
import { depthOf, parentsOf, type LineageCard } from './tree.ts';

/** 윗세대를 찾을 때 필요한 것(부모·조부모 7칸은 이미 정해졌다) */
export interface UpperContext {
  top: readonly (TopEntry | null)[];
  /** 증조·현조 후보 카드 */
  cards: readonly LineageCard[];
  cardById: ReadonlyMap<string, LineageCard>;
  affinity: AffinityIndex;
  output: AptitudeKey;
  locks: Locks;
  isOwned: (cardId: string) => boolean;
  /** 이미 끝난 육성이라 자기 조건을 따지지 않는 칸 */
  isRegistered: (i: number) => boolean;
  /** 이미 정한 대여에 딸린 칸 */
  isBorrowed: (i: number) => boolean;
  /** 부모·조부모 칸의 적인자 */
  factorOf: (i: number) => RedFactor;
  /** 육성 child의 바로 위 칸 i가 주는 적인자 */
  directFactors: (i: number) => RedFactor[];
  pairLimit: number;
  expandFactors: boolean;
  stopped: () => boolean;
}

/** 찾은 윗세대와, 그 때문에 새로 빌려야 하는 칸 */
export interface UpperPlacement {
  nodes: PlanNode[];
  loans: number[];
}

export type UpperFinder = (
  parentIndex: 1 | 2,
) => UpperPlacement | { error: LineageFailure } | 'stopped';

export function createUpperFinder(ctx: UpperContext): UpperFinder {
  const pairs = createPairFinder(ctx);
  return (parentIndex) => {
    // 실제 개체 조부모는 그 부모 몫(증조 2칸)까지 이미 정해져 있다
    const openGp = parentsOf(parentIndex).filter((i) => !ctx.top[i]?.individual);
    const variants = greatFactorVariants(ctx, parentIndex, openGp);
    if (!variants) return { error: fail('parent-correction') };
    let failure = fail('foundation', { index: parentIndex });
    for (const factors of variants) {
      if (ctx.stopped()) return 'stopped';
      const found: UpperPlacement = { nodes: [], loans: [] };
      let complete = true;
      for (const [g, gpIndex] of openGp.entries()) {
        const placed = placeAbove(ctx, pairs, gpIndex, factors.slice(g * 2, g * 2 + 2));
        if (placed === 'stopped') return 'stopped';
        if (!placed) {
          failure = fail('foundation', { index: gpIndex });
          complete = false;
          break;
        }
        found.nodes.push(...placed.nodes);
        found.loans.push(...placed.loans);
      }
      if (complete) return found;
    }
    return ctx.stopped() ? 'stopped' : { error: failure };
  };
}

type PairFinder = (query: {
  types: readonly AptitudeKey[];
  child: LineageCard;
  /** 쌍을 둘 두 칸 */
  slots: readonly number[];
  /** 빌린 개체에 딸린 칸이면 보유하지 않아도 된다 */
  borrowed: boolean;
  /** 시작 보정으로 A를 만들 수 있으면 받아들인다(현조는 기본 적성만 본다) */
  canCorrect: boolean;
}) => Generator<[LineageCard, LineageCard]>;

/** 두 칸에 들어갈 카드 쌍을 보유 우선·쌍 상성 순으로 낸다(칸·종류별 후보는 캐시한다) */
function createPairFinder(ctx: UpperContext): PairFinder {
  const { cards, cardById, affinity, locks, isOwned, isRegistered } = ctx;
  const cache = new Map<string, LineageCard[][]>();
  const candidates = (
    type: AptitudeKey,
    child: LineageCard,
    slot: number,
    canCorrect: boolean,
  ): LineageCard[] => {
    const lockId = locks[slot]?.cardId;
    const base = lockId ? [cardById.get(lockId)].filter((c): c is LineageCard => !!c) : cards;
    const registered = isRegistered(slot);
    const affinityOf = (c: LineageCard) => affinity.pair(child.characterId, c.characterId) ?? 0;
    return base
      .filter((c) => {
        if (c.aptitudes.turf < GRADE_A || c.characterId === child.characterId) return false;
        if (registered) return true;
        const need = requiredStars(c.aptitudes[type], GRADE_A);
        return canCorrect ? need !== null && need <= 6 : c.aptitudes[type] >= GRADE_A;
      })
      .sort(
        (a, b) =>
          Number(isOwned(b.id)) - Number(isOwned(a.id)) ||
          affinityOf(b) - affinityOf(a) ||
          a.id.localeCompare(b.id),
      );
  };
  return function* ({ types, child, slots, borrowed, canCorrect }) {
    const key = [types.join(), child.id, slots.join(), canCorrect].join('|');
    let choices = cache.get(key);
    if (!choices) {
      choices = types.map((type, k) => candidates(type, child, slots[k]!, canCorrect));
      cache.set(key, choices);
    }
    let yielded = 0;
    for (const a of choices[0]!)
      for (const b of choices[1]!) {
        if (ctx.stopped()) return;
        if (a.characterId === b.characterId || (!borrowed && !isOwned(a.id) && !isOwned(b.id)))
          continue;
        yield [a, b];
        if (++yielded >= ctx.pairLimit) return;
      }
  };
}

/**
 * 부모의 시작 보정을 채우는 증조 칸 적인자 배치들. 먼저 나오는 배치가 우선이고, 채울 수 없으면 null.
 * 보정에 쓰지 않는 칸은 조부모에게 쓸모 있는 종류를 모두 넣어 본다.
 */
function greatFactorVariants(
  ctx: UpperContext,
  parentIndex: number,
  openGp: readonly number[],
): RedFactor[][] | null {
  const { top, locks, output } = ctx;
  const slots = openGp.flatMap(parentsOf);
  const locked = slots.flatMap((i) => locks[i]?.factor ?? []);
  const factors = allocateFactors(
    trainingNeeds(ctx, parentIndex),
    slots.length - locked.length,
    [...parentsOf(parentIndex).flatMap(ctx.directFactors), ...locked],
    null,
  );
  if (!factors) return null;
  const useful = [
    ...new Set<AptitudeKey>([
      output,
      ...openGp.flatMap((i) => neededTypes(classicNeeds(top[i]!.card, ctx.factorOf(i).type))),
    ]),
  ];
  let filled: RedFactor[][] = [[]];
  for (const f of factors)
    filled = filled.flatMap((list) =>
      (f.type ? [f.type] : useful).map((type) => [...list, { type, stars: 3 }]),
    );
  const seen = new Set<string>();
  const variants: RedFactor[][] = [];
  for (const free of filled.flatMap((list) => permutations(list))) {
    let next = 0;
    const variant = slots.map((i) => locks[i]?.factor ?? free[next++]!);
    const key = variant.map((f) => f.type).join();
    if (seen.has(key)) continue;
    seen.add(key);
    variants.push(variant);
  }
  return variants;
}

const neededTypes = (needs: Needs) =>
  (Object.entries(needs) as [AptitudeKey, number | null][])
    .filter(([, stars]) => stars !== null && stars > 0)
    .map(([type]) => type);

/** 부모·조부모 칸 육성에 필요한 시작 보정(등록된 완성 개체는 없음) */
const trainingNeeds = (ctx: UpperContext, i: number): Needs =>
  ctx.isRegistered(i) ? {} : classicNeeds(ctx.top[i]!.card, ctx.factorOf(i).type);

/** 조부모 한 칸 위의 증조 2·현조 4. 증조 적인자(two)는 정해져 있다 */
function placeAbove(
  ctx: UpperContext,
  pairs: PairFinder,
  gpIndex: number,
  two: readonly RedFactor[],
): UpperPlacement | 'stopped' | null {
  const { locks, isOwned } = ctx;
  const greatSlots = parentsOf(gpIndex);
  const need = trainingNeeds(ctx, gpIndex);
  const borrowed = ctx.isBorrowed(gpIndex);
  for (const greats of pairs({
    types: two.map((f) => f.type),
    child: ctx.top[gpIndex]!.card,
    slots: greatSlots,
    borrowed,
    canCorrect: true,
  })) {
    const farVariants = farFactorVariants(ctx, greatSlots, greats, two, need);
    if (!farVariants) continue;
    const greatBorrowed = greats.map((c) => borrowed || !isOwned(c.id));
    for (const farFactors of farVariants) {
      if (ctx.stopped()) return 'stopped';
      const far = placeFar(ctx, pairs, greatSlots, greats, greatBorrowed, farFactors);
      if (!far) continue;
      return {
        nodes: [
          ...greats.map((c, k) =>
            seedNode(greatSlots[k]!, c, two[k]!, locks[greatSlots[k]!]?.skills),
          ),
          ...far.nodes,
        ],
        loans: [...greatSlots.filter((_, k) => !borrowed && greatBorrowed[k]), ...far.loans],
      };
    }
  }
  return null;
}

/**
 * 현조 4칸 적인자 배치들(먼저 나오는 배치가 우선). 조부모·증조가 보정 없이도 되고 잠긴 칸도 없으면
 * 현조를 두지 않는다(빈 배치 하나). 증조의 보정을 채울 수 없으면 null.
 */
function farFactorVariants(
  ctx: UpperContext,
  greatSlots: readonly number[],
  greats: readonly LineageCard[],
  two: readonly RedFactor[],
  gpNeed: Needs,
): Iterable<RedFactor[]> | null {
  const { locks, output, isRegistered } = ctx;
  const farSlots = greatSlots.flatMap(parentsOf);
  const greatNeeds = greats.map((c, k): Needs => {
    const type = two[k]!.type;
    return isRegistered(greatSlots[k]!) ? {} : starsNeeded(c, { [type]: GRADE_A });
  });
  const needsFar =
    (Object.entries(gpNeed) as [AptitudeKey, number | null][]).some(
      ([type, stars]) => stars === null || stars > starsOf(two, type),
    ) ||
    greatNeeds.some((n) => Object.values(n).some((v) => v !== null && v > 0)) ||
    farSlots.some((i) => locks[i]);
  if (!needsFar) return [[]];

  // 증조마다 자기 보정을 먼저 채우고, 남은 칸으로 조부모의 보정을 채운다
  const base: PlannedFactor[] = [];
  for (const [k, needs] of greatNeeds.entries()) {
    const half = farSlots.slice(k * 2, k * 2 + 2);
    const known = half.flatMap((i) => locks[i]?.factor ?? []);
    const free = allocateFactors(needs, 2 - known.length, known, null);
    if (!free) return null;
    let next = 0;
    base.push(...half.map((i) => locks[i]?.factor ?? free[next++]!));
  }
  const fixed = base.filter((f): f is RedFactor => f.type !== null);
  const free = allocateFactors(gpNeed, base.length - fixed.length, [...two, ...fixed], output);
  if (!free) return null;
  return enumerateFar(
    ctx,
    base,
    free,
    foundationFactorAssignments(gpNeed, greatNeeds, two, farSlots, locks, output, {
      shouldStop: ctx.stopped,
      allowedTypes: (i) => {
        const id = locks[i]?.cardId;
        const c = id ? ctx.cardById.get(id) : undefined;
        return c && !isRegistered(i)
          ? APTITUDE_KEYS.filter((t) => c.aptitudes[t] >= GRADE_A)
          : null;
      },
    }),
  );
}

/** 빈칸(type이 null)에 free를 돌려 넣은 배치를 먼저 내고, 넓은 검증이면 나머지 배치도 잇는다 */
function* enumerateFar(
  ctx: UpperContext,
  base: readonly PlannedFactor[],
  free: readonly PlannedFactor[],
  rest: Iterable<RedFactor[]>,
): Generator<RedFactor[]> {
  const seen = new Set<string>();
  for (const p of permutations(free)) {
    let next = 0;
    const factors = base.map((f) => (f.type ? f : p[next++]) as RedFactor);
    seen.add(JSON.stringify(factors));
    yield factors;
  }
  if (!ctx.expandFactors) return;
  for (const factors of rest) {
    const key = JSON.stringify(factors);
    if (seen.has(key)) continue;
    seen.add(key);
    yield factors;
  }
}

/** 정해진 적인자 배치로 현조 카드를 고른다(증조마다 첫 쌍). 배치가 비었으면 현조를 두지 않는다 */
function placeFar(
  ctx: UpperContext,
  pairs: PairFinder,
  greatSlots: readonly number[],
  greats: readonly LineageCard[],
  greatBorrowed: readonly boolean[],
  factors: readonly RedFactor[],
): UpperPlacement | null {
  const nodes: PlanNode[] = [];
  const loans: number[] = [];
  if (!factors.length) return { nodes, loans };
  for (const [k, child] of greats.entries()) {
    const slots = parentsOf(greatSlots[k]!);
    const own = factors.slice(k * 2, k * 2 + 2);
    const pair = pairs({
      types: own.map((f) => f.type),
      child,
      slots,
      borrowed: greatBorrowed[k]!,
      canCorrect: false,
    }).next().value as [LineageCard, LineageCard] | undefined;
    if (!pair) return null;
    for (const [j, card] of pair.entries()) {
      const i = slots[j]!;
      if (!greatBorrowed[k] && !ctx.isOwned(card.id)) loans.push(i);
      nodes.push(seedNode(i, card, own[j]!, ctx.locks[i]?.skills));
    }
  }
  return { nodes, loans };
}

const seedNode = (
  index: number,
  card: LineageCard,
  factor: RedFactor,
  skills?: readonly string[],
): PlanNode => ({
  index,
  depth: depthOf(index),
  cardId: card.id,
  characterId: card.characterId,
  factor,
  seed: true,
  skills: skills ?? [],
});
