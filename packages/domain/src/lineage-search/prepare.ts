/** 탐색 준비물: 입력을 검사하고 후보 풀·잠금·필수 계승기 마스크를 만든다(빠른·정밀 탐색이 함께 쓴다) */
import { GRADE_A, type AptitudeKey } from '../grades/index.ts';
import {
  designLocks,
  individualKey,
  normalizeConstraints,
  rentalConflict,
  type Constraint,
  type Locks,
} from '../lineage/constraints.ts';
import { asFailure, fail, type LineageFailure } from '../lineage/errors.ts';
import type { TopEntry } from '../lineage/plan.ts';
import { normalizeRental, type NormalizedRental } from '../lineage/rental.ts';
import { allocateFactors, canFarm, classicNeeds, raceTypes } from '../lineage/targets.ts';
import type { LineageCard } from '../lineage/tree.ts';
import type { RequiredGroup } from './required.ts';
import type { SearchInput } from './types.ts';

/** 칸 → 그 칸을 계승원으로 쓰는 육성 / 형제 칸(부모·조부모 6칸) */
export const PARENT_OF = [-1, 0, 0, 1, 1, 2, 2];
export const SIBLING_OF = [-1, -1, 1, -1, 3, -1, 5];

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

/** 부모·형제 칸과 같은 캐릭터이거나, 같은 실제 개체를 두 칸에 두는 배치인지 */
export function clashes(
  nodes: readonly (TopEntry | null | undefined)[],
  c: TopEntry,
  slot: number,
): boolean {
  const character = c.card.characterId;
  const sibling = SIBLING_OF[slot]!;
  return (
    character === nodes[PARENT_OF[slot]!]?.card.characterId ||
    (sibling > 0 && character === nodes[sibling]?.card.characterId) ||
    (!!c.individual && nodes.some((n) => n?.key === c.key))
  );
}
