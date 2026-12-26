/** 후보마다 그 칸을 고정하고 다시 설계하기(PLN-11). Worker에서 돌리고 결과가 나오는 대로 쌓는다 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { altScore, type PreciseOutcome } from '@uma/domain/lineage-search';
import { plannerBatch, type PlannerRequest } from '@uma/workers/planner';
import type { PlannerCtx } from './context.ts';

/** 결과 1순위 점수(없으면 -∞) */
const bestOf = (o: PreciseOutcome) => (o.alternatives[0] ? altScore(o.alternatives[0]) : -Infinity);

interface Batch {
  running: boolean;
  done: number;
  total: number;
  /** 카드 id → 가장 좋은 결과 */
  results: Map<string, PreciseOutcome>;
}
const emptyBatch = (): Batch => ({ running: false, done: 0, total: 0, results: new Map() });

/** index가 null이면 창이 닫힌 것이다. 칸이나 초안이 바뀌면 계산을 멈추고 결과를 비운다 */
export function useRebuild(ctx: PlannerCtx, request: PlannerRequest | null, index: number | null) {
  const [batch, setBatch] = useState(emptyBatch);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    abort.current?.abort();
    setBatch(emptyBatch());
  }, [index, ctx.editDraft]);

  /** 아직 결과가 없는 후보를 계산한다. budgetMs는 전체 시간 */
  const run = async (cardIds: readonly string[], budgetMs: number) => {
    if (!request || index === null) return;
    // 앞 실행을 멈춘다. 그 뒤에 온 앞 실행의 결과와 종료는 무시한다
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    const ids = cardIds.filter((id) => !batch.results.has(id));
    const results = new Map(batch.results);
    setBatch({ running: true, done: 0, total: ids.length, results });
    const { runnerId: _r, draft: _d, ...rest } = request;
    try {
      await plannerBatch(
        () => ctx.worker.data(ctx.data),
        {
          dataVersion: ctx.worker.version,
          request: rest,
          draft: ctx.editDraft,
          index,
          cardIds: ids,
          editBase: ctx.state.base,
          budgetMs,
          candidateBudgetMs: 1500,
        },
        {
          signal: ac.signal,
          onProgress: (e) => {
            if (ac.signal.aborted) return;
            if (!('kind' in e) || e.kind !== 'result' || !e.outcome) return;
            const prev = results.get(e.cardId);
            if (!prev || bestOf(e.outcome) >= bestOf(prev)) results.set(e.cardId, e.outcome);
            setBatch({ running: true, done: e.checked, total: e.total, results: new Map(results) });
          },
        },
      );
    } catch {
      /* 중단 */
    }
    if (abort.current === ac) setBatch((b) => ({ ...b, running: false }));
  };

  return {
    ...batch,
    /** 성립한 후보(점수 순) */
    ranked: [...batch.results.entries()]
      .filter(([, o]) => o.alternatives.length)
      .sort((a, b) => bestOf(b[1]) - bestOf(a[1])),
    run,
    stop: () => abort.current?.abort(),
  };
}
export type Rebuild = ReturnType<typeof useRebuild>;
