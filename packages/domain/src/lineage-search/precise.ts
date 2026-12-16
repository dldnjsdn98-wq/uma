/**
 * 정밀 탐색(PLN-04 '빠른 결과 + 정밀 개선'): 빠른 결과를 먼저 낸 뒤, 시간 예산 안에서 부모·조부모 6칸을
 * 분기한정(DFS + 상성 상한)으로 개선한다. 완성 배치마다 윗세대를 넓게 검증하고, 더 좋은 해를 찾으면 알린다.
 * 상한은 일부 조건을 무시해 실제보다 크게 잡는다(더 좋은 해를 잘못 버리지 않도록).
 *
 * Worker에서 끊어 돌릴 수 있게 제너레이터로 만든다: 진행 이벤트를 yield하고, 중간에 null을 yield해
 * 호출자가 취소·다른 메시지를 처리할 틈을 준다. 끝까지 돌리려면 runToEnd.
 */
import { matchConstraints } from '../lineage/constraints.ts';
import { fail, type LineageFailure } from '../lineage/errors.ts';
import type { TopEntry } from '../lineage/foundations.ts';
import {
  altScore,
  compareAlternatives,
  DEFAULT_LIMITS,
  PARENT_OF,
  popcount,
  SIBLING_OF,
  prepare,
  searchPreparedSteps,
  type Alternative,
  type Prepared,
  type SearchInput,
  type SearchOutcome,
} from './beam.ts';

export type PrecisePhase = 'initial' | 'improved' | 'refining';
export type StopReason = 'cancelled' | 'time-limit' | null;

export interface PreciseScope {
  completed: boolean;
  stopped: StopReason;
  visited: number;
  expanded: number;
  validated: number;
  rejected: number;
  scorePruned: number;
  constraintPruned: number;
  firstResultMs: number | null;
  initialScore: number | null;
  elapsedMs: number;
  /** 완료 + 결과 있음: 윗세대 검증 범위 안 최고점 확인(31칸 전체 최적 보장은 아님) */
  optimalWithinScope: boolean;
}

export interface PreciseOutcome extends SearchOutcome {
  phase: PrecisePhase | 'done';
  diagnostics: { failure: LineageFailure; count: number }[];
  preciseScope: PreciseScope;
}

export interface PreciseOptions {
  budgetMs?: number;
  /** 시계(ms). 순수 함수라 호출자가 넘긴다(Worker는 performance.now) */
  now: () => number;
  cancelled?: () => boolean;
  /** 진행 이벤트 최소 간격 */
  progressMs?: number;
}

const failureKey = (f: LineageFailure) => `${f.code}|${f.index ?? ''}|${f.name ?? ''}`;

export function* preciseSearch(
  input: SearchInput,
  opts: PreciseOptions,
): Generator<PreciseOutcome | null, PreciseOutcome> {
  const now = opts.now;
  const started = now();
  const budget = opts.budgetMs ?? 15000;
  let alternatives: Alternative[] = [];
  let visited = 0;
  let expanded = 0;
  let validated = 0;
  let rejected = 0;
  let pruned = 0;
  let constraintPruned = 0;
  let stopped: StopReason = null;
  let firstResultMs: number | null = null;
  let initialScore: number | null = null;
  let lastProgress = started;
  let lastYield = started;
  let outerError: LineageFailure | null = null;
  const failures = new Map<string, { failure: LineageFailure; count: number }>();
  const record = (f: LineageFailure | null) => {
    if (!f) return;
    const k = failureKey(f);
    const cur = failures.get(k);
    if (cur) cur.count++;
    else failures.set(k, { failure: f, count: 1 });
  };
  const halted = () => {
    if (stopped) return true;
    if (opts.cancelled?.()) stopped = 'cancelled';
    else if (now() - started >= budget) stopped = 'time-limit';
    return stopped !== null;
  };
  const result = (completed: boolean, phase: PreciseOutcome['phase']): PreciseOutcome => ({
    alternatives: [...alternatives],
    interrupted: !completed,
    error: alternatives.length
      ? null
      : (outerError ?? (completed ? fail('search-exhausted') : fail('search-pending'))),
    phase,
    diagnostics: [...failures.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    preciseScope: {
      completed,
      stopped,
      visited,
      expanded,
      validated,
      rejected,
      scorePruned: pruned,
      constraintPruned,
      firstResultMs,
      initialScore,
      elapsedMs: now() - started,
      optimalWithinScope: completed && alternatives.length > 0,
    },
  });

  const r = prepare(input);
  if ('error' in r) {
    outerError = r.error;
    return result(true, 'done');
  }
  const p = r.prepared;
  const limit = input.limits?.alternatives ?? DEFAULT_LIMITS.alternatives;
  // 빠른 결과(초기 해). 이후 더 나쁜 결과로 바꾸지 않는다
  const seed = yield* searchPreparedSteps({ ...input, shouldStop: halted }, p);
  alternatives = seed.alternatives;
  if (!alternatives.length) record(seed.error);
  else {
    firstResultMs = now() - started;
    initialScore = altScore(alternatives[0]!);
  }
  lastProgress = now();
  yield result(false, 'initial');
  if (halted()) return result(false, 'done');

  const aff = input.affinity;
  const obj = input.objective ?? null;
  const wA = obj?.affinityWeight ?? 1;
  const { pool, groups, fullMask, rental, constraints, owned } = p;
  const main = p.runner;
  const locks = { ...p.fixedDesign, ...rental?.locks };
  const parentMask = groups.reduce((m, g, i) => m | (g.parentFixed ? 1 << i : 0), 0);
  const slotMask = (e: TopEntry, i: number) => p.mask(e) & (i <= 2 ? fullMask : ~parentMask);
  /** 칸 가점의 문맥: 주자, 그 칸의 후보, 조부모 칸이면 그 부모(빔과 같게 3인 상성을 볼 수 있도록) */
  const contextOf = (e: TopEntry, parent: TopEntry | undefined, i: number) => {
    const t: (TopEntry | null)[] = [main];
    if (parent && i >= 3) t[PARENT_OF[i]!] = parent;
    t[i] = e;
    return t;
  };
  const bonus = (e: TopEntry, i: number, parent?: TopEntry) =>
    obj ? obj.slotBonus(e, i, contextOf(e, parent, i)) : 0;
  /** 상한용 가점(실제 평가보다 작지 않게) */
  const optimistic = (e: TopEntry, i: number, parent?: TopEntry) =>
    obj ? (obj.slotBound ?? obj.slotBonus)(e, i, contextOf(e, parent, i)) : 0;
  const domains: TopEntry[][] = [];
  for (let i = 1; i <= 6; i++)
    domains[i] = pool.filter(
      (e) =>
        (!locks[i]?.key || locks[i]!.key === e.key || locks[i]!.cardId === e.key) &&
        (!input.exactSlots?.[i] || input.exactSlots[i] === e.key) &&
        (i > 2 || (rental?.confirmed && locks[i]?.cardId === e.key) || p.parentCapacity(e)),
    );
  const domainMasks = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    i ? domains[i]!.reduce((m, e) => m | slotMask(e, i), 0) : 0,
  );
  const disjoint = groups.every((g, i) =>
    groups.slice(i + 1).every((h) => !g.cards.some((id) => h.cards.includes(id))),
  );
  const nodes: (TopEntry | null | undefined)[] = [main];
  const keys = () => nodes.map((n) => n?.key);
  const possibleOwn = (i: number) =>
    nodes[i] !== undefined ? !!nodes[i] && owned(nodes[i]!) : domains[i]!.some(owned);
  const requirementPossible = () => {
    let possible = 0;
    for (let i = 1; i <= 6; i++)
      possible |=
        nodes[i] !== undefined ? (nodes[i] ? slotMask(nodes[i]!, i) : 0) : domainMasks[i]!;
    if ((possible & fullMask) !== fullMask) return false;
    if (p.hasConstraints && !matchConstraints(keys(), constraints)) return false;
    // 자기 계통: 보유 부모 + 보유 조부모 1명 이상(실제 개체 부모면 충족)
    return [1, 2].some(
      (i) =>
        rental?.position !== i &&
        possibleOwn(i) &&
        (nodes[i]?.individual || [i * 2 + 1, i * 2 + 2].some(possibleOwn)),
    );
  };
  // 조부모 기여 캐시: 부모 + 칸 → (후보, 3인 상성·가점) 내림차순
  const gpCache = new Map<string, { e: TopEntry; points: number; gain: number }[]>();
  const gpList = (parent: TopEntry, slot: number) => {
    const key = parent.key + ':' + slot;
    let list = gpCache.get(key);
    if (!list) {
      list = domains[slot]!.filter((e) => e.card.characterId !== parent.card.characterId)
        .map((e) => {
          const points =
            aff.triple(main.card.characterId, parent.card.characterId, e.card.characterId) ?? 0;
          return { e, points, gain: wA * points + bonus(e, slot, parent) };
        })
        .sort((a, b) => b.gain - a.gain || a.e.key.localeCompare(b.e.key));
      gpCache.set(key, list);
    }
    return list;
  };
  const pair = (a: TopEntry, b: TopEntry) => aff.pair(a.card.characterId, b.card.characterId) ?? 0;
  const gpBest = (parent: TopEntry, slot: number) =>
    parent.individual ? 0 : Math.max(0, gpList(parent, slot)[0]?.gain ?? 0);
  // 상한: 그 칸 후보 중 (3인 상성 + 상한 가점) 최댓값
  const gpBoundCache = new Map<string, number>();
  const gpBound = (parent: TopEntry, slot: number) => {
    if (parent.individual) return 0;
    const key = parent.key + ':' + slot;
    let v = gpBoundCache.get(key);
    if (v === undefined) {
      v = Math.max(
        0,
        ...gpList(parent, slot).map((x) => wA * x.points + optimistic(x.e, slot, parent)),
      );
      gpBoundCache.set(key, v);
    }
    return v;
  };
  const parentPotential = (e: TopEntry, i: number) =>
    wA * pair(main, e) + bonus(e, i) + gpBest(e, i * 2 + 1) + gpBest(e, i * 2 + 2);
  for (const i of [1, 2]) {
    const pot = new Map(domains[i]!.map((e) => [e.key, parentPotential(e, i)]));
    domains[i]!.sort((a, b) => pot.get(b.key)! - pot.get(a.key)! || a.key.localeCompare(b.key));
  }
  const seen = new Set(alternatives.map((a) => a.slots.join(',')));
  const visitedAssignments = new Set<string>();
  // 두 부모가 정해지면 쓸 수 있는 상한: 남은 조부모는 각자 최고 기여를 낸다고 본다
  const bound = () => {
    const a = nodes[1];
    const b = nodes[2];
    if (!a || !b) return Infinity;
    let n =
      (obj?.boundConstant ?? 0) +
      wA * (pair(main, a) + pair(main, b) + pair(a, b)) +
      optimistic(a, 1) +
      optimistic(b, 2);
    for (const i of [3, 4, 5, 6]) {
      const parent = i < 5 ? a : b;
      if (parent.individual) continue;
      const e = nodes[i];
      n += e
        ? wA *
            (aff.triple(main.card.characterId, parent.card.characterId, e.card.characterId) ?? 0) +
          optimistic(e, i, parent)
        : gpBound(parent, i);
    }
    return n;
  };
  const best = () => (alternatives.length ? altScore(alternatives[0]!) : -Infinity);

  function* walk(slot: number, mask: number): Generator<PreciseOutcome | null, void> {
    if (halted()) return;
    const t = now();
    if (t - lastYield >= 8) {
      lastYield = t;
      yield null;
      if (halted()) return;
    }
    if (t - lastProgress >= (opts.progressMs ?? 750)) {
      lastProgress = t;
      yield result(false, 'refining');
    }
    if (!requirementPossible()) {
      constraintPruned++;
      return;
    }
    const remaining = [1, 2, 3, 4, 5, 6].filter((i) => nodes[i] === undefined).length;
    const missing = fullMask & ~mask;
    if (disjoint && popcount(missing) > remaining) {
      constraintPruned++;
      return;
    }
    if (alternatives.length && bound() <= best()) {
      pruned++;
      return;
    }
    if (slot === 7) {
      visited++;
      if (mask !== fullMask) return;
      const k = nodes.map((n) => n?.key ?? '').join(',');
      if (seen.has(k) || visitedAssignments.has(k)) return;
      validated++;
      const exactSlots: Record<number, string> = {};
      for (let i = 1; i <= 6; i++) if (nodes[i]) exactSlots[i] = nodes[i]!.key;
      const out = yield* searchPreparedSteps(
        {
          ...input,
          exactSlots,
          expandedFoundations: true,
          shouldStop: halted,
          limits: { ...input.limits, alternatives: limit },
        },
        withExact(p, exactSlots),
      );
      if (out.interrupted && !out.alternatives.length) return; // 끊긴 검사는 '불가'가 아니다
      if (!out.interrupted) visitedAssignments.add(k);
      if (!out.alternatives.length) {
        rejected++;
        record(out.error);
        return;
      }
      const previous = best();
      for (const a of out.alternatives) {
        const key = a.slots.join(',');
        if (!seen.has(key)) {
          seen.add(key);
          alternatives.push(a);
        }
      }
      alternatives.sort(compareAlternatives);
      alternatives = alternatives.slice(0, limit);
      if (firstResultMs === null) firstResultMs = now() - started;
      if (best() > previous) {
        lastProgress = now();
        yield result(false, 'improved');
      }
      return;
    }
    const parentIdx = PARENT_OF[slot]!;
    const parent = nodes[parentIdx];
    if (slot >= 3 && parent?.individual) {
      nodes[slot] = null;
      yield* walk(slot + 1, mask);
      nodes[slot] = undefined;
      return;
    }
    const candidates = slot <= 2 ? domains[slot]! : gpList(parent!, slot).map((x) => x.e);
    const sibling = SIBLING_OF[slot]!;
    for (const c of candidates) {
      if (stopped) return;
      if (disjoint && popcount(missing) === remaining && !(slotMask(c, slot) & missing)) continue;
      expanded++;
      if (
        c.card.characterId === nodes[parentIdx]?.card.characterId ||
        (sibling > 0 && c.card.characterId === nodes[sibling]?.card.characterId)
      )
        continue;
      if (c.individual && nodes.some((n) => n?.key === c.key)) continue;
      nodes[slot] = c;
      // 최종 육성에서 부모 둘 다 대여할 수 없다
      if (slot === 2 && !owned(nodes[1]!) && !owned(c)) {
        constraintPruned++;
        nodes[slot] = undefined;
        continue;
      }
      yield* walk(slot + 1, mask | slotMask(c, slot));
      nodes[slot] = undefined;
    }
  }
  yield* walk(1, 0);
  return result(!stopped, 'done');
}

/** 정해진 배치만 검증하도록 후보 풀을 줄인 준비물 */
function withExact(p: Prepared, exact: Record<number, string>): Prepared {
  const keys = new Set(Object.values(exact));
  return { ...p, pool: p.pool.filter((e) => keys.has(e.key)) };
}

/** 제너레이터를 끝까지 돌린다(테스트·동기 호출용) */
export function runToEnd<T, R>(gen: Generator<T, R>, onYield?: (v: T) => void): R {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    onYield?.(r.value);
  }
}
