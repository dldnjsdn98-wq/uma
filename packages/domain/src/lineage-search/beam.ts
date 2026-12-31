/**
 * 빠른 탐색(PLN-04): 부모·조부모 6칸 빔 서치 → 상위 후보만 윗세대 성립 검증.
 * - 필수 계승기 커버리지 마스크마다 빔(기본 40)을 따로 유지해 다양성을 지킨다
 * - 빔 점수는 확정된 7항 상성의 부분합(+ 목표 목적 함수의 칸별 가점)
 * - 정렬 상위 lineageLimit(기본 300)개만 윗세대(증조·현조) 성립을 검증하고 대안 3개에서 멈춘다
 * 이 한도 안에서 찾은 후보일 뿐 전역 최적이 아니다('제한 탐색 후보안').
 */
import { AFFINITY_TERMS, baseAffinity, type AffinityIndex } from '../affinity/index.ts';
import {
  designLocks,
  matchConstraints,
  rentalConflict,
  type Constraint,
  type Locks,
} from '../lineage/constraints.ts';
import { asFailure, fail, type LineageFailure } from '../lineage/errors.ts';
import { buildLineage } from '../lineage/foundations.ts';
import type { TopEntry } from '../lineage/plan.ts';
import { allocateFactors, classicNeeds } from '../lineage/targets.ts';
import { prepare, type Prepared } from './prepare.ts';
import type { RequiredGroup } from './required.ts';
import { clashes, PARENT_OF, popcount } from './slots.ts';
import {
  compareAlternatives,
  DEFAULT_LIMITS,
  type Alternative,
  type SearchInput,
  type SearchLimits,
  type SearchOutcome,
} from './types.ts';

/** 칸 s를 채울 때 새로 확정되는 7항(빔 순서 1→6 기준) */
const TERMS_AT: readonly (readonly (readonly number[])[])[] = [0, 1, 2, 3, 4, 5, 6].map((s) =>
  AFFINITY_TERMS.filter((t) => Math.max(...t) === s),
);
const ORDER = [1, 2, 3, 4, 5, 6] as const;

type Nodes = readonly (TopEntry | null)[];

interface Beam {
  nodes: Nodes;
  mask: number;
  score: number;
  key: string;
}
const byScore = (a: Beam, b: Beam) =>
  b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** 7칸 기본 상성(실제 개체 아래 칸은 미확정) */
export const topAffinity = (top: readonly (TopEntry | null)[], affinity: AffinityIndex) =>
  baseAffinity(
    top.slice(0, 7).map((e) => e?.card.characterId ?? null),
    affinity,
  );

const failed = (error: LineageFailure): SearchOutcome => ({
  alternatives: [],
  error,
  interrupted: false,
});
const stoppedOutcome = (): SearchOutcome => ({
  alternatives: [],
  error: fail('interrupted'),
  interrupted: true,
});

/**
 * 빔 서치(분기 하나). 진입점은 searchPlans.
 * 단계 함수(제너레이터): 중간중간 null을 내어 정밀 탐색이 Worker에서 취소 메시지를 받을 틈을 준다
 */
function* searchBranchSteps(
  input: SearchInput,
  p: Prepared,
  branch: 1 | 2,
): Generator<null, SearchOutcome> {
  const stop = input.shouldStop ?? (() => false);
  if (stop()) return stoppedOutcome();
  const run: BranchRun = {
    input,
    p,
    branch,
    limits: { ...DEFAULT_LIMITS, ...input.limits },
    stop,
    bonus: cachedBonus(input),
    combinations: 0,
  };
  const rules = slotRules(input, p, branch);
  if ('error' in rules) return failed(rules.error);
  let beams: Beam[] = [{ nodes: [p.runner], mask: 0, score: 0, key: '' }];
  for (const slot of ORDER) {
    if (stop()) return stoppedOutcome();
    const next = yield* fillSlot(run, rules, beams, slot);
    if (!next) return stoppedOutcome();
    if (!next.length) return failed(fail('beam-empty'));
    beams = next;
  }
  return yield* validateBeams(run, beams.sort(byScore));
}

/** 분기 하나를 도는 동안 함께 쓰는 값 */
interface BranchRun {
  input: SearchInput;
  p: Prepared;
  branch: 1 | 2;
  limits: SearchLimits;
  stop: () => boolean;
  /** 칸 가점 */
  bonus: (e: TopEntry, slot: number, nodes: Nodes) => number;
  /** 살펴본 조합 수 */
  combinations: number;
}

/** 칸 가점은 주자와 (조부모 칸이면) 그 부모에 따라 달라진다(상성 배율) */
function cachedBonus({ objective }: SearchInput): BranchRun['bonus'] {
  if (!objective) return () => 0;
  const cache = new Map<string, number>();
  return (e, slot, nodes) => {
    const k = e.key + '@' + slot + (slot >= 3 ? '@' + (nodes[PARENT_OF[slot]!]?.key ?? '') : '');
    let v = cache.get(k);
    if (v === undefined) {
      v = objective.slotBonus(e, slot, nodes);
      cache.set(k, v);
    }
    return v;
  };
}

/** 칸별 배치 규칙(고정·보유·필수 계승기) */
interface SlotRules {
  /** 고정된 칸 → 후보 키 */
  fixed: Readonly<Record<number, string>>;
  /** 직접 육성하는 계통: [부모, 조부모, 조부모] */
  selfSlots: readonly number[];
  /** 대여가 조부모 칸이라 보유해야 하는 [부모, 다른 조부모] */
  stageOwned: readonly number[];
  /** 부모 고정 필수 계승기 */
  parentGroups: readonly RequiredGroup[];
  isConfirmedFixed: (e: TopEntry, slot: number) => boolean;
  allowedAt: (e: TopEntry, slot: number) => boolean;
}

function slotRules(
  input: SearchInput,
  p: Prepared,
  branch: 1 | 2,
): SlotRules | { error: LineageFailure } {
  const { rental, pool, owned } = p;
  const selfSlots = (rental?.selfBranch ?? branch) === 2 ? [2, 5, 6] : [1, 3, 4];
  const fixed: Record<number, string> = {};
  for (const [i, n] of Object.entries(rental?.locks ?? {}))
    if (Number(i) <= 6) fixed[Number(i)] = n.cardId!;
  for (const [i, n] of Object.entries(p.fixedDesign))
    if (Number(i) <= 6 && n.key) fixed[Number(i)] = n.key;
  for (const [i, k] of Object.entries(input.exactSlots ?? {})) {
    if (fixed[Number(i)] && fixed[Number(i)] !== k) return { error: fail('precise-slot-conflict') };
    fixed[Number(i)] = k;
  }
  const stageOwned =
    rental && rental.position > 2
      ? [rental.branch, rental.position % 2 ? rental.position + 1 : rental.position - 1]
      : [];
  const isConfirmedFixed = (e: TopEntry, slot: number) =>
    !!rental?.confirmed && fixed[slot] === e.key;
  const allowedAt = (e: TopEntry, slot: number) =>
    (owned(e) || (slot !== selfSlots[0] && !stageOwned.includes(slot))) &&
    (!fixed[slot] || e.key === fixed[slot]) &&
    (p.eligible(e) || isConfirmedFixed(e, slot)) &&
    (slot > 2 || isConfirmedFixed(e, slot) || p.parentCapacity(e));
  const parentGroups = p.groups.filter((g) => g.parentFixed);
  const pinnable = () =>
    pool.some(
      (a) =>
        allowedAt(a, 1) &&
        pool.some(
          (b) =>
            allowedAt(b, 2) &&
            a.card.characterId !== b.card.characterId &&
            parentGroups.every((g) => [a, b].some((c) => g.cards.includes(c.card.id))),
        ),
    );
  if (parentGroups.length && !pinnable()) return { error: fail('pin-conflict') };
  return { fixed, selfSlots, stageOwned, parentGroups, isConfirmedFixed, allowedAt };
}

/** 빔마다 칸 하나를 채워 다음 빔을 만든다(커버리지 마스크별로 limits.beam개). 중단되면 null */
function* fillSlot(
  run: BranchRun,
  rules: SlotRules,
  beams: readonly Beam[],
  slot: number,
): Generator<null, Beam[] | null> {
  const { p, limits, stop, bonus } = run;
  const { affinity, objective } = run.input;
  const affinityWeight = objective?.affinityWeight ?? 1;
  const candidates = p.pool.filter((e) => rules.allowedAt(e, slot));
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
    const parent = beam.nodes[PARENT_OF[slot]!];
    // 실제 개체 아래 조부모 칸: 이미 끝난 육성이라 비워 둔다
    if (slot >= 3 && parent?.individual) {
      const nodes = beam.nodes.slice();
      nodes[slot] = null;
      if (!rules.fixed[slot] && meetsConstraints(p, nodes))
        push({ ...beam, nodes, key: beam.key + ',' });
      continue;
    }
    for (const c of candidates) {
      run.combinations++;
      if ((run.combinations & 255) === 0) {
        yield null;
        if (stop()) return null;
      }
      if (clashes(beam.nodes, c, slot)) continue;
      const mask = beam.mask | p.mask(c);
      // 남은 칸(6 - slot)으로 필수 계승기를 다 채울 수 없다
      if (popcount(p.fullMask ^ mask) > 6 - slot) continue;
      const nodes = beam.nodes.slice();
      nodes[slot] = c;
      if (!meetsConstraints(p, nodes) || !meetsBranchRules(p, rules, nodes, slot)) continue;
      let gained = 0;
      for (const t of TERMS_AT[slot]!) {
        if (!t.every((i) => nodes[i])) continue;
        gained += affinity.score(t.map((i) => nodes[i]!.card.characterId)) ?? 0;
      }
      push({
        nodes,
        mask,
        score: beam.score + affinityWeight * gained + bonus(c, slot, nodes),
        key: beam.key ? beam.key + ',' + c.key : c.key,
      });
    }
  }
  return [...buckets.values()].flatMap((b) => b.sort(byScore).slice(0, limits.beam));
}

const meetsConstraints = (p: Prepared, nodes: Nodes) =>
  !p.hasConstraints ||
  !!matchConstraints(
    nodes.map((n) => n?.key),
    p.constraints,
  );

/** slot까지 채운 배치가 계통 규칙(부모 보정·보유 조부모·부모 고정 계승기)을 지키는지 */
function meetsBranchRules(p: Prepared, rules: SlotRules, nodes: Nodes, slot: number): boolean {
  const { selfSlots, stageOwned, parentGroups } = rules;
  const { owned, rental } = p;
  // 한 계통의 두 조부모가 정해졌다
  if (slot === 4 || slot === 6) {
    const pi = PARENT_OF[slot]!;
    const parent = nodes[pi]!;
    if (
      !individualGpFits(
        parent,
        nodes[slot - 1]!,
        nodes[slot]!,
        p,
        rules.isConfirmedFixed(parent, pi),
      )
    )
      return false;
    if (
      (pi === selfSlots[0] || stageOwned.includes(pi)) &&
      owned(parent) &&
      rental?.position !== pi &&
      ![slot - 1, slot].some((i) => nodes[i] && owned(nodes[i]) && rental?.position !== i)
    )
      return false;
  }
  if (slot <= 2) {
    const unmet = parentGroups.filter(
      (g) => ![nodes[1], nodes[2]].some((n) => n && g.cards.includes(n.card.id)),
    );
    if (unmet.length > 2 - slot) return false;
  }
  const [selfParent, ...selfGps] = selfSlots;
  return (
    !!nodes[selfParent!]?.individual ||
    !selfGps.every((i) => nodes[i]) ||
    selfGps.some((i) => owned(nodes[i]!))
  );
}

/** 점수 순으로 윗세대가 성립하는지 검증해 대안을 모은다 */
function* validateBeams(run: BranchRun, beams: readonly Beam[]): Generator<null, SearchOutcome> {
  const { p, limits, stop } = run;
  const alternatives: Alternative[] = [];
  const used = new Set<string>();
  let lastFailure: LineageFailure | null = null;
  let interrupted = false;
  for (const beam of beams.slice(0, limits.lineageLimit)) {
    yield null;
    if (stop()) {
      interrupted = true;
      break;
    }
    if (beam.mask !== p.fullMask || !validPedigree(beam.nodes)) continue;
    const slots = beam.nodes.map((n) => n?.key ?? '');
    const slotsKey = slots.join(',');
    if (used.has(slotsKey)) continue;
    const r = completeBeam(run, beam.nodes, slots);
    if (!r) continue;
    if ('error' in r) {
      if (r.interrupted) {
        interrupted = true;
        break;
      }
      lastFailure = r.error;
      continue;
    }
    used.add(slotsKey);
    alternatives.push(r.alternative);
    if (alternatives.length === limits.alternatives) break;
  }
  return {
    alternatives,
    interrupted,
    error: alternatives.length
      ? null
      : interrupted
        ? fail('interrupted')
        : (lastFailure ?? fail('no-feasible')),
    scope: {
      ownedPool: p.pool.filter(p.owned).length,
      parentPool: p.pool.length,
      combinations: run.combinations,
      beam: limits.beam,
      lineageLimit: limits.lineageLimit,
    },
  };
}

/** 7칸 배치 하나에 윗세대를 붙여 대안으로 만든다. 고정 개체를 짝지을 수 없으면 null */
function completeBeam(
  { input, p, branch, limits }: BranchRun,
  nodes: Nodes,
  slots: string[],
): { alternative: Alternative } | { error: LineageFailure; interrupted?: boolean } | null {
  const matches = matchConstraints(
    nodes.map((n) => n?.key ?? null),
    p.constraints,
    true,
  );
  if (!matches) return null;
  let locks: Locks;
  try {
    locks = designLocks(p.constraints, matches);
  } catch (e) {
    return { error: asFailure(e) };
  }
  const conflict = rentalConflict(locks, p.rental?.locks);
  if (conflict !== null) return { error: fail('rental-conflict', { index: conflict }) };
  const built = buildLineage({
    top: nodes,
    cards: input.cards,
    isOwned: input.isOwned,
    race: input.race,
    output: p.output,
    affinity: input.affinity,
    rental: p.rental,
    locks,
    preferredBranch: input.searchBranch ?? branch,
    control: {
      pairLimit: input.expandedFoundations ? Infinity : limits.pairLimit,
      expandFactors: Boolean(input.expandedFoundations),
      shouldStop: input.shouldStop,
    },
  });
  if ('error' in built) return built;
  const { plan } = built;
  const instanceAt = slotInstances(p.constraints, matches);
  for (const n of plan.nodes) n.instanceId = instanceAt.get(n.index) ?? `generated-${n.index}`;
  const score = topAffinity(nodes, input.affinity);
  return {
    alternative: {
      slots,
      plan,
      score,
      objective: input.objective?.evaluate(plan, nodes, score) ?? null,
      skillPlacements: p.groups.map((g) => {
        const slot = nodes.findIndex(
          (n, i) => i > 0 && (!g.parentFixed || i <= 2) && !!n && g.cards.includes(n.card.id),
        );
        return { id: g.id, name: g.name, slot, delivery: slot < 3 ? 'parent' : 'grandparent' };
      }),
      rentalStages: plan.rentalStages,
      runnerUnowned: !input.isOwned(input.runner.id),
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
  if (input.shouldStop?.()) return stoppedOutcome();
  const r = prepare(input);
  if ('error' in r) return failed(r.error);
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
