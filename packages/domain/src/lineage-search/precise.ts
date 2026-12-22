/**
 * 정밀 탐색(PLN-04 '빠른 결과 + 정밀 개선'): 빠른 결과를 먼저 낸 뒤, 시간 예산 안에서 부모·조부모 6칸을
 * 분기한정(DFS + 상성 상한)으로 개선한다. 완성 배치마다 윗세대를 넓게 검증하고, 더 좋은 해를 찾으면 알린다.
 * 상한은 일부 조건을 무시해 실제보다 크게 잡는다(더 좋은 해를 잘못 버리지 않도록).
 *
 * Worker에서 끊어 돌릴 수 있게 제너레이터로 만든다: 진행 이벤트를 yield하고, 중간에 null을 yield해
 * 호출자가 취소·다른 메시지를 처리할 틈을 준다. 끝까지 돌리려면 runToEnd.
 */
import { fail, type LineageFailure } from '../lineage/errors.ts';
import type { TopEntry } from '../lineage/plan.ts';
import { searchPreparedSteps } from './beam.ts';
import { createPreciseSpace } from './precise-space.ts';
import { clashes, PARENT_OF, popcount, prepare, type Prepared } from './prepare.ts';
import {
  altScore,
  compareAlternatives,
  DEFAULT_LIMITS,
  type Alternative,
  type SearchInput,
  type SearchOutcome,
} from './types.ts';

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
  const { now } = opts;
  const started = now();
  const budget = opts.budgetMs ?? 15000;
  const limit = input.limits?.alternatives ?? DEFAULT_LIMITS.alternatives;
  let alternatives: Alternative[] = [];
  let inputError: LineageFailure | null = null;
  let stopped: StopReason = null;
  let firstResultMs: number | null = null;
  let initialScore: number | null = null;
  let lastProgress = started;
  let lastYield = started;
  const count = {
    visited: 0,
    expanded: 0,
    validated: 0,
    rejected: 0,
    scorePruned: 0,
    constraintPruned: 0,
  };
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
  const best = () => (alternatives.length ? altScore(alternatives[0]!) : -Infinity);
  const result = (completed: boolean, phase: PreciseOutcome['phase']): PreciseOutcome => ({
    alternatives: [...alternatives],
    interrupted: !completed,
    error: alternatives.length
      ? null
      : (inputError ?? (completed ? fail('search-exhausted') : fail('search-pending'))),
    phase,
    diagnostics: [...failures.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    preciseScope: {
      completed,
      stopped,
      ...count,
      firstResultMs,
      initialScore,
      elapsedMs: now() - started,
      optimalWithinScope: completed && alternatives.length > 0,
    },
  });

  const r = prepare(input);
  if ('error' in r) {
    inputError = r.error;
    return result(true, 'done');
  }
  const p = r.prepared;
  // 빠른 결과(초기 해). 이후 더 나쁜 결과로 바꾸지 않는다
  const seed = yield* searchPreparedSteps({ ...input, shouldStop: halted }, p);
  alternatives = seed.alternatives;
  if (!alternatives.length) record(seed.error);
  else {
    firstResultMs = now() - started;
    initialScore = best();
  }
  lastProgress = now();
  yield result(false, 'initial');
  if (halted()) return result(false, 'done');

  const { fullMask, owned } = p;
  const space = createPreciseSpace(input, p);
  const nodes: (TopEntry | null | undefined)[] = [p.runner];
  const seen = new Set(alternatives.map((a) => a.slots.join(',')));
  const checked = new Set<string>();

  /** 여섯 칸이 정해진 배치의 윗세대를 넓게 검증하고, 성립하면 대안에 넣는다 */
  function* validate(): Generator<PreciseOutcome | null, void> {
    const key = nodes.map((n) => n?.key ?? '').join(',');
    if (seen.has(key) || checked.has(key)) return;
    count.validated++;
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
    if (!out.interrupted) checked.add(key);
    if (!out.alternatives.length) {
      count.rejected++;
      record(out.error);
      return;
    }
    const previous = best();
    for (const a of out.alternatives) {
      const slots = a.slots.join(',');
      if (seen.has(slots)) continue;
      seen.add(slots);
      alternatives.push(a);
    }
    alternatives.sort(compareAlternatives);
    alternatives = alternatives.slice(0, limit);
    if (firstResultMs === null) firstResultMs = now() - started;
    if (best() > previous) {
      lastProgress = now();
      yield result(false, 'improved');
    }
  }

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
    const remaining = 7 - slot;
    const missing = fullMask & ~mask;
    if (!space.satisfiable(nodes) || (space.disjoint && popcount(missing) > remaining)) {
      count.constraintPruned++;
      return;
    }
    if (alternatives.length && space.bound(nodes) <= best()) {
      count.scorePruned++;
      return;
    }
    if (slot === 7) {
      count.visited++;
      if (!missing) yield* validate();
      return;
    }
    const parent = nodes[PARENT_OF[slot]!];
    if (slot >= 3 && parent?.individual) {
      nodes[slot] = null;
      yield* walk(slot + 1, mask);
      nodes[slot] = undefined;
      return;
    }
    // 남은 칸마다 필수 계승기를 하나씩 채워야 한다
    const mustCover = space.disjoint && popcount(missing) === remaining;
    for (const c of space.candidates(nodes, slot)) {
      if (stopped) return;
      if (mustCover && !(space.slotMask(c, slot) & missing)) continue;
      count.expanded++;
      if (clashes(nodes, c, slot)) continue;
      // 최종 육성에서 부모 둘 다 대여할 수 없다
      if (slot === 2 && !owned(nodes[1]!) && !owned(c)) {
        count.constraintPruned++;
        continue;
      }
      nodes[slot] = c;
      yield* walk(slot + 1, mask | space.slotMask(c, slot));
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
