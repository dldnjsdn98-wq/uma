/**
 * 후보 기준 재설계(PLN-11 '이 후보 기준 재설계'): 후보를 하나씩 그 칸에 정확 고정하고 정밀 탐색을
 * 짧게(기본 1.5초) 돌린다. 이전 배치에서 위반이던 후보도 넣는다(다른 자동 칸이 바뀌면 성립할 수 있다).
 */
import { asFailure } from '../lineage/errors.ts';
import { pinCandidate, type EditBase } from '../lineage/edits.ts';
import type { Draft } from '../lineage/draft.ts';
import type { SearchInput } from './beam.ts';
import { preciseSearch, type PreciseOutcome } from './precise.ts';

export type BatchEvent =
  | { kind: 'start'; cardId: string; checked: number; total: number }
  | {
      kind: 'result';
      cardId: string;
      outcome: PreciseOutcome | null;
      error?: ReturnType<typeof asFailure>;
      finished: boolean;
      checked: number;
      total: number;
    };

export interface BatchOptions {
  budgetMs?: number;
  candidateBudgetMs?: number;
  /** 시계(ms, 호출자가 넘긴다) */
  now: () => number;
  cancelled?: () => boolean;
}

export function* candidateBatch(
  base: Omit<SearchInput, 'draft' | 'runner' | 'objective'> & {
    runnerFor: (draft: Draft) => SearchInput['runner'] | undefined;
    /** 후보마다 주자가 달라질 수 있어(#0 후보) 주자별로 만든다 */
    objectiveFor?: (runner: SearchInput['runner']) => SearchInput['objective'];
  },
  draft: Draft,
  index: number,
  cardIds: readonly string[],
  editBase: EditBase | null,
  opts: BatchOptions,
): Generator<BatchEvent | null, { checked: number; total: number; complete: boolean }> {
  const now = opts.now;
  const started = now();
  const budget = opts.budgetMs ?? Infinity;
  let checked = 0;
  for (const cardId of cardIds) {
    if (opts.cancelled?.() || now() - started >= budget) break;
    yield { kind: 'start', cardId, checked, total: cardIds.length };
    let pinned;
    try {
      pinned = pinCandidate(draft, index, cardId, editBase);
    } catch (e) {
      checked++;
      yield {
        kind: 'result',
        cardId,
        outcome: null,
        error: asFailure(e),
        finished: true,
        checked,
        total: cardIds.length,
      };
      continue;
    }
    const runner = base.runnerFor(pinned);
    if (!runner) {
      checked++;
      yield {
        kind: 'result',
        cardId,
        outcome: null,
        error: { code: 'runner-missing' },
        finished: true,
        checked,
        total: cardIds.length,
      };
      continue;
    }
    const gen = preciseSearch(
      { ...base, runner, draft: pinned, objective: base.objectiveFor?.(runner) ?? null },
      {
        budgetMs: Math.max(1, Math.min(opts.candidateBudgetMs ?? 1500, budget - (now() - started))),
        now,
        cancelled: opts.cancelled,
      },
    );
    let last: PreciseOutcome;
    for (;;) {
      const r = gen.next();
      if (r.done) {
        last = r.value;
        break;
      }
      if (r.value)
        yield {
          kind: 'result',
          cardId,
          outcome: r.value,
          finished: false,
          checked,
          total: cardIds.length,
        };
      else yield null;
    }
    checked++;
    yield { kind: 'result', cardId, outcome: last, finished: true, checked, total: cardIds.length };
  }
  return { checked, total: cardIds.length, complete: checked === cardIds.length };
}
