import { describe, expect, it } from 'vitest';
import { createPool } from './pool.ts';
import { exposeWorker } from './expose.ts';
import { isAbort, type WorkerLike } from './protocol.ts';
import { runBatch, runSearch, resetPlannerData } from './planner-engine.ts';
import {
  plannerBatch,
  plannerSearch,
  type PlannerApi,
  type PlannerData,
  type PlannerProgress,
  type PlannerRequest,
} from './planner-client.ts';
import type { PreciseOutcome } from '@uma/domain/lineage-search';

/** 같은 스레드 가짜 Worker(메시지는 비동기·복제) */
function fakeWorker(): WorkerLike {
  const toMain = new Set<(e: { data: unknown }) => void>();
  const toWorker = new Set<(e: { data: unknown }) => void>();
  const deliver = (set: Set<(e: { data: unknown }) => void>, data: unknown) =>
    setTimeout(() => set.forEach((fn) => fn({ data: structuredClone(data) })), 0);
  exposeWorker({ search: runSearch, batch: runBatch } as never, {
    postMessage: (m) => deliver(toMain, m),
    addEventListener: (_t, fn) => toWorker.add(fn),
  });
  return {
    postMessage: (m) => deliver(toWorker, m),
    addEventListener: ((t: string, fn: (e: { data: unknown }) => void) => {
      if (t === 'message') toMain.add(fn);
    }) as WorkerLike['addEventListener'],
    terminate: () => undefined,
  };
}

const apt = {
  turf: 7,
  dirt: 1,
  short: 3,
  mile: 6,
  middle: 7,
  long: 6,
  runner: 2,
  leader: 7,
  betweener: 6,
  chaser: 4,
};
function world(N: number): PlannerData {
  return {
    cards: Array.from({ length: N }, (_, i) => ({
      id: String(100001 + (i + 1) * 100),
      characterId: String(1001 + i),
      aptitudes: { ...apt, ...(i % 3 === 2 ? { dirt: 7 } : {}) },
    })),
    affinity: {
      items: Array.from({ length: N * N }, (_, k) => ({ a: Math.floor(k / N), b: k % N }))
        .filter(({ a, b }) => a < b)
        .map(({ a, b }, id) => ({
          id: String(id + 1),
          point: ((a * 7 + b * 3) % 5) + 1,
          members: [String(1001 + a), String(1001 + b)],
        })),
    },
  };
}
const data = world(18);
const big = world(70);
const request: PlannerRequest = {
  runnerId: data.cards[0]!.id,
  owned: data.cards.map((c) => c.id),
  race: { surface: 'turf', distance: 2400, pace: '2' },
  output: 'middle',
  required: [],
  rental: null,
  draft: [],
  individuals: [],
  objective: null,
};

describe('가계도 Worker', () => {
  it('데이터가 없으면 붙여 다시 보내고, 두 번째부터는 보내지 않는다', async () => {
    resetPlannerData();
    const w = createPool<PlannerApi>(fakeWorker, 1);
    let sent = 0;
    const get = () => (sent++, data);
    const a = await plannerSearch(
      get,
      { dataVersion: 'v1', request, mode: 'fast', budgetMs: 0 },
      {},
      w,
    );
    expect(a.alternatives.length).toBeGreaterThan(0);
    await plannerSearch(get, { dataVersion: 'v1', request, mode: 'fast', budgetMs: 0 }, {}, w);
    expect(sent).toBe(1);
  });
  it('정밀 탐색: 진행 메시지 후 취소하면 aborted, 마지막 결과는 진행 메시지에 남는다', async () => {
    const w = createPool<PlannerApi>(fakeWorker, 1);
    const ac = new AbortController();
    let last: PreciseOutcome | null = null;
    const req = { ...request, owned: big.cards.map((c) => c.id) };
    const p = plannerSearch(
      () => big,
      { dataVersion: 'v2', request: req, mode: 'precise', budgetMs: 60_000 },
      {
        signal: ac.signal,
        onProgress: (o: PlannerProgress) => {
          last = o as PreciseOutcome;
          // 받은 자리에서 취소한다. 조금 뒤에 취소하면 그 전에 탐색이 끝날 수 있다
          if (last.phase === 'initial') ac.abort();
        },
      },
      w,
    );
    const err = await p.catch((e: unknown) => e);
    expect(isAbort(err)).toBe(true);
    expect(last!.alternatives.length).toBeGreaterThan(0);
  });
  it('정밀 탐색: 도는 중에 취소하면 끝까지 보지 않고 멈춘다', async () => {
    const ac = new AbortController();
    const out = (await runSearch(
      {
        dataVersion: 'v2',
        data: big,
        request: { ...request, owned: big.cards.map((c) => c.id) },
        mode: 'precise',
        budgetMs: 60_000,
      },
      { signal: ac.signal, progress: () => ac.abort() },
    )) as PreciseOutcome;
    expect(out.preciseScope).toMatchObject({ stopped: 'cancelled', completed: false });
    expect(out.alternatives.length).toBeGreaterThan(0);
  });
  it('후보 재설계 배치', async () => {
    const w = createPool<PlannerApi>(fakeWorker, 1);
    const events: string[] = [];
    const draft = [
      {
        index: 0,
        instanceId: 'slot-0',
        cardId: data.cards[0]!.id,
        mode: 'auto' as const,
        factor: null,
        factorLocked: false,
      },
    ];
    const r = await plannerBatch(
      () => data,
      {
        dataVersion: 'v3',
        request,
        draft,
        index: 1,
        cardIds: [data.cards[4]!.id],
        editBase: null,
        budgetMs: 10_000,
        candidateBudgetMs: 300,
      },
      { onProgress: (e: PlannerProgress) => 'kind' in e && events.push(e.kind) },
      w,
    );
    expect(r.complete).toBe(true);
    expect(events[0]).toBe('start');
    expect(events.at(-1)).toBe('result');
  }, 20_000);
});
