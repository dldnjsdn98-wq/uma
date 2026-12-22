/**
 * 윗세대(증조부·현조부) 구성과 세대별 적성 검증. 부모·조부모 7칸이 정해지면
 * 대여 단계를 정하고, 각 조부모의 계승원(증조 2·현조 4)을 보유 우선·쌍 상성 순으로 찾는다.
 * 윗세대 상성은 최적화하지 않는다(위치마다 최대 pairLimit쌍만 본다).
 */
import { GRADE_A, startAptitudes, type AptitudeKey, type RedFactor } from '../grades/index.ts';
import type { AffinityIndex } from '../affinity/index.ts';
import type { Locks } from './constraints.ts';
import { fail, type LineageFailure } from './errors.ts';
import {
  borrowedBy,
  rentalStage,
  validateTrainingOwnership,
  type RentalStage,
} from './ownership.ts';
import {
  sourceFactors,
  type LineagePlan,
  type NodeCheck,
  type PlanNode,
  type TopEntry,
} from './plan.ts';
import type { NormalizedRental } from './rental.ts';
import {
  farmingTargets,
  raceTypes,
  trainingTargets,
  type LineageRace,
  type Targets,
} from './targets.ts';
import { depthOf, hasAncestor, parentsOf, sixSources, type LineageCard } from './tree.ts';
import { createUpperFinder } from './upper-generations.ts';

export interface FoundationControl {
  pairLimit?: number;
  expandFactors?: boolean;
  shouldStop?: () => boolean;
}

export interface BuildInput {
  /** #0~#6. 실제 개체 칸 아래 조부모는 null(이미 끝난 육성) */
  top: readonly (TopEntry | null)[];
  /** 증조·현조 후보 카드(출시분) */
  cards: readonly LineageCard[];
  isOwned: (cardId: string) => boolean;
  race: LineageRace;
  output: AptitudeKey;
  affinity: AffinityIndex;
  rental?: NormalizedRental | null;
  locks?: Locks;
  preferredBranch?: 1 | 2;
  control?: FoundationControl;
}

export type BuildResult = { plan: LineagePlan } | { error: LineageFailure; interrupted?: boolean };

export function buildLineage(input: BuildInput): BuildResult {
  const { top, cards, isOwned, race, output, affinity, control = {} } = input;
  const rental = input.rental ?? null;
  const stopped = () => Boolean(control.shouldStop?.());
  const interrupted = (): BuildResult => ({ error: fail('interrupted'), interrupted: true });
  if (stopped()) return interrupted();
  const allowed = raceTypes(race);
  if (!allowed.includes(output)) return { error: fail('output-off-race') };

  const selfBranch = rental?.selfBranch ?? input.preferredBranch ?? 1;
  const topRentals = planTopRentals(top, isOwned, rental, selfBranch);
  if ('error' in topRentals) return topRentals;
  const rentalStages = topRentals.stages;

  const locks = mergeLocks(input.locks, rental?.locks);
  const factors = topFactors(top, locks, output);
  if (factors.some((f, i) => f && !top[i]?.individual && !allowed.includes(f.type)))
    return { error: fail('rental-red-off-race') };
  const nodes: (PlanNode | undefined)[] = top
    .slice(0, 7)
    .map((e, i) => (e ? topNode(i, e, factors[i]!, locks) : undefined));
  const givenBy = (i: number, direct: boolean) =>
    nodes[i]
      ? sourceFactors({ factor: nodes[i].factor, individual: top[i]?.individual }, direct)
      : [];
  /** 육성 i의 계승원 적인자 */
  const sourcesOf = (i: number) =>
    sixSources(i).flatMap((j) => givenBy(j, depthOf(j) === depthOf(i) + 1));
  const mainStart = startAptitudes(top[0]!.card.aptitudes, sourcesOf(0));
  if (allowed.some((t) => mainStart[t] < GRADE_A)) return { error: fail('runner-start') };

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const isRegistered = (i: number) =>
    Boolean((rental?.confirmed && rental.locks[i]) || top[i]?.individual);
  const findUpper = createUpperFinder({
    top,
    cards,
    cardById,
    affinity,
    output,
    locks,
    isOwned,
    isRegistered,
    isBorrowed: (i) => !!borrowedBy(rentalStages, i),
    factorOf: (i) => nodes[i]!.factor!,
    directFactors: (i) => givenBy(i, true),
    pairLimit: control.pairLimit ?? Infinity,
    expandFactors: Boolean(control.expandFactors),
    stopped,
  });
  for (const parentIndex of [1, 2] as const) {
    if (stopped()) return interrupted();
    if (top[parentIndex]?.individual) continue;
    const upper = findUpper(parentIndex);
    if (upper === 'stopped') return interrupted();
    if ('error' in upper) return upper;
    for (const n of upper.nodes) nodes[n.index] = n;
    for (const i of upper.loans) rentalStages.push(rentalStage(i, 'target'));
  }

  const list = nodes.filter((n): n is PlanNode => !!n);
  const ownership = validateTrainingOwnership(
    list.map((n) => ({
      index: n.index,
      cardId: n.cardId,
      registered: !!top[n.index]?.individual,
    })),
    isOwned,
    rentalStages,
    { allowUnownedRunner: true },
  );
  if (!ownership.passed) return { error: ownership.error };

  const checks = list.map((n) =>
    checkNode(n, {
      card: n.index <= 6 ? top[n.index]!.card : cardById.get(n.cardId)!,
      sources: sixSources(n.index).filter((j) => nodes[j]),
      factors: sourcesOf(n.index),
      registered: isRegistered(n.index),
      raceTypes: allowed,
    }),
  );
  if (checks.some((c) => !c.passed)) return { error: fail('check-failed') };
  return {
    plan: {
      nodes: list,
      checks,
      output,
      race,
      selfBranch,
      rentalStages,
      stages: ownership.stages,
      registered: list.filter((n) => isRegistered(n.index)).map((n) => n.index),
      opaque: opaqueSlots(top),
      rentalLocks: rental?.locks ?? {},
    },
  };
}

/** 칸마다 초안 잠금 위에 대여 잠금을 덮는다 */
function mergeLocks(design: Locks = {}, rental: Locks = {}): Locks {
  const out: Locks = {};
  for (const k of [...Object.keys(design), ...Object.keys(rental)].map(Number))
    out[k] = { ...design[k], ...rental[k] };
  return out;
}

/** 부모·조부모 칸에서 빌릴 자리. 자가 계통은 보유 부모와 보유 조부모가 있어야 하고, 육성마다 한 명만 빌린다 */
function planTopRentals(
  top: BuildInput['top'],
  isOwned: BuildInput['isOwned'],
  rental: NormalizedRental | null,
  selfBranch: 1 | 2,
): { stages: RentalStage[] } | { error: LineageFailure } {
  const finished = (i: number) => !!top[i]?.individual;
  const owned = (i: number) => !!top[i] && (finished(i) || isOwned(top[i]!.card.id));
  if (!owned(selfBranch) || (!finished(selfBranch) && !parentsOf(selfBranch).some(owned)))
    return { error: fail('own-parent-missing') };

  const stages: RentalStage[] = [];
  const borrow = (i: number) =>
    stages.push(rentalStage(i, i === rental?.position ? rental.status : 'target'));
  for (const branch of [1, 2] as const) {
    if (finished(branch)) continue; // 실제 개체: 육성이 끝났다
    const gps = parentsOf(branch);
    if (
      !owned(branch) ||
      rental?.position === branch ||
      (branch !== selfBranch && rental?.branch !== branch && !gps.some(owned))
    ) {
      borrow(branch);
      continue;
    }
    if (!gps.some((i) => owned(i) && rental?.position !== i))
      return { error: fail('branch-own-gp', { index: branch }) };
    for (const i of gps) if (!owned(i) || rental?.position === i) borrow(i);
  }
  if (new Set(stages.map((r) => r.trainingIndex)).size !== stages.length)
    return { error: fail('stage-two-rentals') };
  return { stages };
}

/** #0~#6이 남길 적인자(#0은 없음): 실제 개체는 본인 몫, 잠긴 칸은 그 값, 나머지는 남길 적인자 3★ */
function topFactors(
  top: BuildInput['top'],
  locks: Locks,
  output: AptitudeKey,
): (RedFactor | null)[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    if (!i) return null;
    const individual = top[i]?.individual;
    if (individual) return individual.own ?? { type: output, stars: 0 };
    return { ...(locks[i]?.factor ?? { type: output, stars: 3 }) };
  });
}

const topNode = (
  index: number,
  { card, individual }: TopEntry,
  factor: RedFactor | null,
  locks: Locks,
): PlanNode => ({
  index,
  depth: depthOf(index),
  cardId: card.id,
  characterId: card.characterId,
  skills: locks[index]?.skills ?? [],
  factor,
  ...(individual ? { individualId: individual.id } : {}),
});

/** 세대별 적성 검사: 주자는 대회 적성, 부모·조부모는 클래식 기준 + 자기 적인자, 증조·현조는 잔디 + 자기 적인자 */
function checkNode(
  n: PlanNode,
  ctx: {
    card: LineageCard;
    sources: number[];
    factors: readonly RedFactor[];
    registered: boolean;
    raceTypes: readonly AptitudeKey[];
  },
): NodeCheck {
  const { card, registered } = ctx;
  const seed = n.depth >= 3;
  let targets: Targets;
  if (seed) targets = { turf: GRADE_A, ...(registered ? {} : { [n.factor!.type]: GRADE_A }) };
  else if (registered) targets = {};
  else if (n.index === 0) targets = Object.fromEntries(ctx.raceTypes.map((k) => [k, GRADE_A]));
  else targets = farmingTargets(trainingTargets(card), n.factor!.type);
  const start = startAptitudes(card.aptitudes, ctx.factors);
  return {
    index: n.index,
    sources: ctx.sources,
    start,
    targets,
    passed:
      (!seed || card.aptitudes.turf >= GRADE_A) &&
      (Object.entries(targets) as [AptitudeKey, number][]).every(([k, v]) => start[k] >= v),
    phase: registered ? 'registered' : seed ? 'seed' : n.index ? 'classic' : 'final',
  };
}

/** 실제 개체 아래라 그리지 않는 칸 */
function opaqueSlots(top: BuildInput['top']): number[] {
  const out: number[] = [];
  for (let i = 1; i <= 30; i++)
    if (top[i] === null || (i > 6 && hasAncestor(i, (j) => !!top[j]?.individual))) out.push(i);
  return out;
}
