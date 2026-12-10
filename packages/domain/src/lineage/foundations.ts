/**
 * 윗세대(증조부·현조부) 구성과 세대별 적성 검증. 부모·조부모 7칸이 정해지면
 * 대여 단계를 정하고, 각 조부모의 계승원(증조 2·현조 4)을 보유 우선·쌍 상성 순으로 찾는다.
 * 윗세대 상성은 최적화하지 않는다(위치마다 최대 pairLimit쌍만 본다).
 */
import {
  APTITUDE_KEYS,
  GRADE_A,
  requiredStars,
  startAptitudes,
  type AptitudeKey,
  type RedFactor,
} from '../grades/index.ts';
import type { AffinityIndex } from '../affinity/index.ts';
import type { Locks } from './constraints.ts';
import { fail, type LineageFailure } from './errors.ts';
import {
  borrowedBy,
  rentalStage,
  validateTrainingOwnership,
  type RentalStage,
  type TrainingStage,
} from './ownership.ts';
import type { NormalizedRental } from './rental.ts';
import {
  allocateFactors,
  classicNeeds,
  farmingTargets,
  permutations,
  raceTypes,
  starsNeeded,
  trainingTargets,
  type LineageRace,
  type Needs,
  type PlannedFactor,
  type Targets,
} from './targets.ts';
import { depthOf, sixSources, type LineageCard } from './tree.ts';

/** 실제 개체(인자 평가 FAC에 등록한, 육성을 마친 말) */
export interface IndividualSource {
  id: string;
  name: string;
  cardId: string;
  /** 그 개체 인자 목록의 적인자 전부(본인 + 부모 몫). 부모 칸에 둘 때 계승원 3명 몫으로 쓴다 */
  factors: readonly RedFactor[];
  /** 본인 적인자 추정(가장 별이 많은 적인자). 조부모 칸에 둘 때 쓴다 */
  own: RedFactor | null;
  /** 흰 인자·녹인자 스킬 id → 별 */
  skills: Readonly<Record<string, number>>;
}

/** 부모·조부모 칸 후보 */
export interface TopEntry {
  card: LineageCard;
  /** 매칭 키(카드 id 또는 'i:<개체 id>') */
  key: string;
  individual?: IndividualSource;
}

export interface PlanNode {
  index: number;
  depth: number;
  cardId: string;
  characterId: string;
  factor: RedFactor | null;
  skills: readonly string[];
  individualId?: string;
  instanceId?: string;
  seed?: boolean;
}

export type CheckPhase = 'final' | 'classic' | 'seed' | 'registered';
export interface NodeCheck {
  index: number;
  sources: number[];
  start: Record<AptitudeKey, number>;
  targets: Targets;
  passed: boolean;
  phase: CheckPhase;
}

export interface LineagePlan {
  nodes: PlanNode[];
  checks: NodeCheck[];
  output: AptitudeKey;
  race: LineageRace;
  selfBranch: 1 | 2;
  rentalStages: RentalStage[];
  stages: TrainingStage[];
  /** 등록된 완성 개체 칸(확정 대여·실제 개체) */
  registered: number[];
  /** 실제 개체 칸 아래라 그리지 않는 칸 */
  opaque: number[];
  rentalLocks: Locks;
}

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

const sum = (fs: readonly (RedFactor | PlannedFactor | null | undefined)[], type: string) =>
  fs.reduce((n, f) => n + (f && f.type === type ? f.stars : 0), 0);

/** 계승원 i가 육성 child에 주는 적인자(실제 개체는 child와의 거리에 따라 전부 또는 본인 몫) */
export function sourceFactors(
  entry: { factor: RedFactor | null; individual?: IndividualSource } | undefined,
  direct: boolean,
): RedFactor[] {
  if (!entry) return [];
  if (entry.individual)
    return direct
      ? [...entry.individual.factors]
      : entry.individual.own
        ? [entry.individual.own]
        : [];
  return entry.factor ? [entry.factor] : [];
}

export function buildLineage(input: BuildInput): BuildResult {
  const { top, cards, isOwned, race, output, affinity, control = {} } = input;
  const rental = input.rental ?? null;
  const stopped = () => Boolean(control.shouldStop?.());
  const interrupted = (): BuildResult => ({ error: fail('interrupted'), interrupted: true });
  if (stopped()) return interrupted();
  const allowed = raceTypes(race);
  if (!allowed.includes(output)) return { error: fail('output-off-race') };

  const selfBranch = rental?.selfBranch ?? input.preferredBranch ?? 1;
  const locks: Locks = {};
  for (const k of new Set([
    ...Object.keys(input.locks ?? {}),
    ...Object.keys(rental?.locks ?? {}),
  ]).values())
    locks[Number(k)] = { ...input.locks?.[Number(k)], ...rental?.locks[Number(k)] };

  const ind = (i: number) => top[i]?.individual;
  const owned = (i: number) => !!top[i] && (!!ind(i) || isOwned(top[i]!.card.id));
  const opaqueTop = (i: number) => top[i] === null && i > 0;
  const selfGP = [selfBranch * 2 + 1, selfBranch * 2 + 2];
  if (!owned(selfBranch) || (!ind(selfBranch) && !selfGP.some(owned)))
    return { error: fail('own-parent-missing') };

  const rentalStages: RentalStage[] = [];
  const addRental = (position: number) =>
    rentalStages.push(
      rentalStage(position, position === rental?.position ? rental.status : 'target'),
    );
  for (const branch of [1, 2] as const) {
    const gps = [branch * 2 + 1, branch * 2 + 2];
    if (ind(branch)) continue; // 실제 개체: 육성이 끝났다
    if (
      !owned(branch) ||
      rental?.position === branch ||
      (branch !== selfBranch && rental?.branch !== branch && !gps.some(owned))
    ) {
      addRental(branch);
      continue;
    }
    if (!gps.some((i) => owned(i) && rental?.position !== i))
      return { error: fail('branch-own-gp', { index: branch }) };
    for (const i of gps) if (!owned(i) || rental?.position === i) addRental(i);
  }
  if (new Set(rentalStages.map((r) => r.trainingIndex)).size !== rentalStages.length)
    return { error: fail('stage-two-rentals') };

  const rentalFor = (i: number) => borrowedBy(rentalStages, i);
  const isRegistered = (i: number) => Boolean((rental?.confirmed && rental.locks[i]) || ind(i));
  const targets = (c: LineageCard, type: AptitudeKey = output) =>
    farmingTargets(trainingTargets(c), type);

  const topRed: RedFactor[] = Array.from({ length: 6 }, () => ({ type: output, stars: 3 }));
  for (const [key, n] of Object.entries(locks))
    if (Number(key) <= 6 && Number(key) > 0 && n.factor) topRed[Number(key) - 1] = { ...n.factor };
  for (let i = 1; i <= 6; i++) {
    const own = ind(i)?.own;
    if (ind(i)) topRed[i - 1] = own ?? { type: output, stars: 0 };
    else if (!allowed.includes(topRed[i - 1]!.type)) return { error: fail('rental-red-off-race') };
  }

  const nodes: (PlanNode | undefined)[] = [];
  for (let i = 0; i <= 6; i++) {
    const e = top[i];
    if (!e) continue;
    nodes[i] = {
      index: i,
      depth: depthOf(i),
      cardId: e.card.id,
      characterId: e.card.characterId,
      skills: locks[i]?.skills ?? [],
      factor: i ? topRed[i - 1]! : null,
      ...(e.individual ? { individualId: e.individual.id } : {}),
    };
  }
  const entryOf = (i: number) =>
    nodes[i] ? { factor: nodes[i]!.factor, individual: ind(i) } : undefined;
  /** 육성 i의 계승원 적인자 */
  const sourcesOf = (i: number) =>
    sixSources(i).flatMap((j) => sourceFactors(entryOf(j), depthOf(j) === depthOf(i) + 1));

  const mainStart = startAptitudes(top[0]!.card.aptitudes, sourcesOf(0));
  if (allowed.some((t) => mainStart[t] < GRADE_A)) return { error: fail('runner-start') };

  const byId = new Map(cards.map((c) => [c.id, c]));
  const pairCache = new Map<string, LineageCard[][]>();
  function* foundationPairs(
    types: readonly AptitudeKey[],
    child: LineageCard,
    indices: readonly number[],
    inRental: boolean,
    canCorrect: boolean,
  ): Generator<[LineageCard, LineageCard]> {
    const cacheKey = [types.join(), child.id, indices.join(), inRental, canCorrect].join('|');
    let choices = pairCache.get(cacheKey);
    if (!choices) {
      choices = types.map((type, k) => {
        const lockId = locks[indices[k]!]?.cardId;
        const base = lockId ? [byId.get(lockId)].filter((c): c is LineageCard => !!c) : cards;
        const reg = isRegistered(indices[k]!);
        return base
          .filter((c) => {
            if (c.aptitudes.turf < GRADE_A || c.characterId === child.characterId) return false;
            if (reg) return true;
            const need = requiredStars(c.aptitudes[type], GRADE_A);
            return canCorrect ? need !== null && need <= 6 : c.aptitudes[type] >= GRADE_A;
          })
          .sort(
            (a, b) =>
              Number(isOwned(b.id)) - Number(isOwned(a.id)) ||
              (affinity.pair(child.characterId, b.characterId) ?? 0) -
                (affinity.pair(child.characterId, a.characterId) ?? 0) ||
              a.id.localeCompare(b.id),
          );
      });
      pairCache.set(cacheKey, choices);
    }
    let yielded = 0;
    const limit = control.pairLimit ?? Infinity;
    for (const a of choices[0]!)
      for (const b of choices[1]!) {
        if (stopped()) return;
        if (a.characterId === b.characterId || (!inRental && !isOwned(a.id) && !isOwned(b.id)))
          continue;
        yield [a, b];
        if (++yielded >= limit) return;
      }
  }

  for (const parentIndex of [1, 2] as const) {
    if (stopped()) return interrupted();
    if (ind(parentIndex)) continue;
    const parent = top[parentIndex]!.card;
    const gpIndices = [parentIndex * 2 + 1, parentIndex * 2 + 2];
    // 실제 개체 조부모는 그 부모 몫(증조 2칸)까지 이미 정해져 있다
    const openGp = gpIndices.filter((i) => !ind(i));
    const fixed = gpIndices.flatMap((i) => sourceFactors(entryOf(i), true));
    const farIndices = openGp.flatMap((i) => [i * 2 + 1, i * 2 + 2]);
    const lockedFactors = farIndices.flatMap((i) => (locks[i]?.factor ? [locks[i]!.factor!] : []));
    const factors = allocateFactors(
      isRegistered(parentIndex)
        ? {}
        : starsNeeded(parent, targets(parent, nodes[parentIndex]!.factor!.type)),
      farIndices.length - lockedFactors.length,
      [...fixed, ...lockedFactors],
      null,
    );
    if (!factors) return { error: fail('parent-correction') };
    let found = false;
    let foundationFailure: LineageFailure | null = null;
    const useful = [
      ...new Set<AptitudeKey>([
        output,
        ...openGp.flatMap((i) =>
          (
            Object.entries(classicNeeds(top[i]!.card, nodes[i]!.factor!.type)) as [
              AptitudeKey,
              number | null,
            ][]
          )
            .filter(([, s]) => s !== null && s > 0)
            .map(([t]) => t),
        ),
      ]),
    ];
    const expanded: PlannedFactor[][] = [];
    const fill = (k: number, arr: PlannedFactor[]) => {
      if (k === factors.length) {
        expanded.push(arr);
        return;
      }
      for (const type of factors[k]!.type ? [factors[k]!.type!] : useful)
        fill(k + 1, [...arr, { type, stars: 3 }]);
    };
    fill(0, []);
    const seen = new Set<string>();
    const variants: RedFactor[][] = [];
    for (const e of expanded)
      for (const p of permutations(e)) {
        let j = 0;
        const v = farIndices.map((i) => locks[i]?.factor ?? (p[j++] as RedFactor));
        const key = v.map((f) => f.type).join();
        if (seen.has(key)) continue;
        seen.add(key);
        variants.push(v);
      }

    for (const permutation of variants) {
      if (stopped()) return interrupted();
      const assignments: PlanNode[] = [];
      const pendingLoans: number[] = [];
      let valid = true;
      for (let g = 0; g < openGp.length && valid; g++) {
        const gpIndex = openGp[g]!;
        const gp = top[gpIndex]!.card;
        const two = permutation.slice(g * 2, g * 2 + 2);
        const ggpIndices = [gpIndex * 2 + 1, gpIndex * 2 + 2];
        const finalIndices = ggpIndices.flatMap((i) => [i * 2 + 1, i * 2 + 2]);
        const gpNeed: Needs = isRegistered(gpIndex)
          ? {}
          : starsNeeded(gp, targets(gp, nodes[gpIndex]!.factor!.type));
        const gpRented = Boolean(rentalFor(gpIndex));
        let gpFound = false;
        for (const ggp of foundationPairs(
          two.map((f) => f.type),
          gp,
          ggpIndices,
          gpRented,
          true,
        )) {
          const loans: number[] = [];
          const rentedGGP = ggp.map((c) => gpRented || !isOwned(c.id));
          for (let k = 0; k < 2; k++) if (!gpRented && rentedGGP[k]) loans.push(ggpIndices[k]!);
          const needsGGP: Needs[] = ggp.map((c, k) =>
            isRegistered(ggpIndices[k]!)
              ? {}
              : { [two[k]!.type]: requiredStars(c.aptitudes[two[k]!.type], GRADE_A) },
          );
          const needsFarther =
            (Object.entries(gpNeed) as [AptitudeKey, number | null][]).some(
              ([type, stars]) => stars === null || stars > sum(two, type),
            ) ||
            needsGGP.some((n) => Object.values(n).some((v) => v !== null && v > 0)) ||
            finalIndices.some((i) => locks[i]);
          const baseFar: PlannedFactor[] = [];
          let feasible = true;
          if (needsFarther)
            for (let k = 0; k < 2; k++) {
              const half = finalIndices.slice(k * 2, k * 2 + 2);
              const known = half.flatMap((i) => (locks[i]?.factor ? [locks[i]!.factor!] : []));
              const free = allocateFactors(needsGGP[k]!, 2 - known.length, known, null);
              if (!free) {
                feasible = false;
                break;
              }
              let j = 0;
              baseFar.push(...half.map((i) => locks[i]?.factor ?? free[j++]!));
            }
          if (!feasible) continue;
          const fixedFar = baseFar.filter((f): f is RedFactor => f.type !== null);
          const freeFar = needsFarther
            ? allocateFactors(
                gpNeed,
                baseFar.filter((f) => !f.type).length,
                [...two, ...fixedFar],
                output,
              )
            : [];
          if (!freeFar) continue;
          const variantsFar = function* (): Generator<RedFactor[]> {
            if (!needsFarther) {
              yield [];
              return;
            }
            const seenFar = new Set<string>();
            for (const p of permutations(freeFar)) {
              let next = 0;
              const fs = baseFar.map((f) => (f.type ? (f as RedFactor) : (p[next++] as RedFactor)));
              seenFar.add(JSON.stringify(fs));
              yield fs;
            }
            if (!control.expandFactors) return;
            const allowedTypes = (i: number) => {
              const id = locks[i]?.cardId;
              const c = id ? byId.get(id) : undefined;
              return c && !isRegistered(i)
                ? APTITUDE_KEYS.filter((t) => c.aptitudes[t] >= GRADE_A)
                : null;
            };
            for (const fs of foundationFactorAssignments(
              gpNeed,
              needsGGP,
              two,
              finalIndices,
              locks,
              output,
              {
                shouldStop: stopped,
                allowedTypes,
              },
            )) {
              const key = JSON.stringify(fs);
              if (!seenFar.has(key)) {
                seenFar.add(key);
                yield fs;
              }
            }
          };
          let placed = false;
          for (const farther of variantsFar()) {
            if (stopped()) return interrupted();
            const farNodes: PlanNode[] = [];
            const farLoans: number[] = [];
            let validFar = true;
            if (needsFarther)
              for (let k = 0; k < 2; k++) {
                const indices = finalIndices.slice(k * 2, k * 2 + 2);
                const pair = foundationPairs(
                  farther.slice(k * 2, k * 2 + 2).map((f) => f.type),
                  ggp[k]!,
                  indices,
                  rentedGGP[k]!,
                  false,
                ).next().value;
                if (!pair) {
                  validFar = false;
                  break;
                }
                for (let j = 0; j < 2; j++) {
                  const i = indices[j]!;
                  const card = pair[j]!;
                  if (!rentedGGP[k] && !isOwned(card.id)) farLoans.push(i);
                  farNodes.push(seedNode(i, card, farther[k * 2 + j]!, locks[i]?.skills));
                }
              }
            if (!validFar) continue;
            for (let k = 0; k < 2; k++)
              assignments.push(
                seedNode(ggpIndices[k]!, ggp[k]!, two[k]!, locks[ggpIndices[k]!]?.skills),
              );
            assignments.push(...farNodes);
            pendingLoans.push(...loans, ...farLoans);
            placed = true;
            break;
          }
          if (placed) {
            gpFound = true;
            break;
          }
        }
        if (!gpFound) {
          valid = false;
          foundationFailure = fail('foundation', { index: gpIndex });
        }
      }
      if (valid) {
        for (const n of assignments) nodes[n.index] = n;
        for (const i of pendingLoans) addRental(i);
        found = true;
        break;
      }
    }
    if (!found)
      return stopped()
        ? interrupted()
        : { error: foundationFailure ?? fail('foundation', { index: parentIndex }) };
  }

  const list = nodes.filter((n): n is PlanNode => !!n);
  const ownership = validateTrainingOwnership(
    list.map((n) => ({
      index: n.index,
      cardId: n.cardId,
      registered: isRegistered(n.index) && !!ind(n.index),
    })),
    isOwned,
    rentalStages,
    { allowUnownedRunner: true },
  );
  if (!ownership.passed) return { error: ownership.error };

  const checks: NodeCheck[] = [];
  for (const n of list) {
    const card = n.index <= 6 ? top[n.index]!.card : byId.get(n.cardId)!;
    const sources = sixSources(n.index).filter((j) => nodes[j]);
    const start = startAptitudes(card.aptitudes, sourcesOf(n.index));
    const reg = isRegistered(n.index);
    const needs: Targets =
      n.depth >= 3
        ? { turf: GRADE_A, ...(reg ? {} : { [n.factor!.type]: GRADE_A }) }
        : reg
          ? {}
          : n.index === 0
            ? Object.fromEntries(allowed.map((k) => [k, GRADE_A]))
            : targets(card, n.factor!.type);
    const passed =
      (n.depth < 3 || card.aptitudes.turf >= GRADE_A) &&
      (Object.entries(needs) as [AptitudeKey, number][]).every(([k, v]) => start[k] >= v);
    checks.push({
      index: n.index,
      sources,
      start,
      targets: needs,
      passed,
      phase: reg ? 'registered' : n.depth >= 3 ? 'seed' : n.index ? 'classic' : 'final',
    });
  }
  if (checks.some((c) => !c.passed)) return { error: fail('check-failed') };
  const opaque: number[] = [];
  for (let i = 1; i <= 30; i++)
    if (opaqueTop(i) || (i > 6 && underIndividual(top, i))) opaque.push(i);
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
      opaque,
      rentalLocks: rental?.locks ?? {},
    },
  };
}

/** i(7 이상)가 실제 개체 칸(#1~#6) 아래 계통인지 */
function underIndividual(top: readonly (TopEntry | null)[], i: number): boolean {
  while (i > 6) i = Math.floor((i - 1) / 2);
  while (i > 0) {
    if (top[i]?.individual) return true;
    i = Math.floor((i - 1) / 2);
  }
  return false;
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

/**
 * 현조 4칸 적인자 배치를 백트래킹으로 열거한다. 요구: 조부모 전체(4칸 + 증조 인자),
 * 증조 1(앞 2칸), 증조 2(뒤 2칸). 잠긴 칸은 그 값, 나머지는 유용 종류 3★.
 */
export function* foundationFactorAssignments(
  globalNeed: Needs,
  childNeeds: readonly Needs[],
  fixedSources: readonly RedFactor[],
  indices: readonly number[],
  locks: Locks,
  output: AptitudeKey,
  {
    shouldStop = () => false,
    allowedTypes = () => null,
  }: {
    shouldStop?: () => boolean;
    allowedTypes?: (i: number) => readonly AptitudeKey[] | null;
  } = {},
): Generator<RedFactor[]> {
  const requirements = [
    { positions: [0, 1, 2, 3], need: globalNeed, sources: fixedSources },
    { positions: [0, 1], need: childNeeds[0] ?? {}, sources: [] as readonly RedFactor[] },
    { positions: [2, 3], need: childNeeds[1] ?? {}, sources: [] as readonly RedFactor[] },
  ];
  if (requirements.some((r) => Object.values(r.need).some((v) => v === null))) return;
  const useful = [
    ...new Set<AptitudeKey>([
      ...childNeeds.flatMap((n) =>
        (Object.keys(n) as AptitudeKey[]).filter((t) => (n[t] ?? 0) > 0),
      ),
      ...(Object.keys(globalNeed) as AptitudeKey[]).filter((t) => (globalNeed[t] ?? 0) > 0),
      output,
      'turf',
    ]),
  ];
  const domains = indices.map((i) =>
    locks[i]?.factor
      ? [{ ...locks[i]!.factor! }]
      : useful
          .filter((t) => !allowedTypes(i) || allowedTypes(i)!.includes(t))
          .map((type) => ({ type, stars: 3 })),
  );
  const assigned: (RedFactor | undefined)[] = [];
  const possible = () =>
    requirements.every(({ positions, need, sources }) =>
      (Object.entries(need) as [AptitudeKey, number][]).every(([type, stars]) => {
        const available =
          sum(sources, type) +
          positions.reduce((s, i) => {
            const a = assigned[i];
            if (a) return s + (a.type === type ? a.stars : 0);
            return (
              s + Math.max(0, ...domains[i]!.filter((f) => f.type === type).map((f) => f.stars))
            );
          }, 0);
        return available >= stars;
      }),
    );
  function* walk(slot: number): Generator<RedFactor[]> {
    if (shouldStop() || !possible()) return;
    if (slot === 4) {
      yield assigned.map((f) => ({ ...f! }));
      return;
    }
    for (const factor of domains[slot]!) {
      if (shouldStop()) return;
      assigned[slot] = factor;
      yield* walk(slot + 1);
      assigned[slot] = undefined;
    }
  }
  yield* walk(0);
}
