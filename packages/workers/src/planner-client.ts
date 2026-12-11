/**
 * 가계도 탐색 사용(메인 스레드). Worker 하나를 재사용하고, 데이터는 Worker마다 한 번만 보낸다.
 *
 *   const out = await plannerSearch(data, version, { request, mode: 'precise', budgetMs: 15000 }, { onProgress, signal });
 *   signal abort → WorkerError('aborted'). 진행 메시지의 마지막 결과를 화면이 들고 있으면 된다.
 */
import { pool, type WorkerPool } from './pool.ts';
import { WorkerError } from './protocol.ts';
import type { CallOptions } from './client.ts';
import type {
  PlannerApi,
  PlannerBatchArgs,
  PlannerData,
  PlannerProgress,
  PlannerSearchArgs,
} from './planner-api.ts';

export type * from './planner-api.ts';

export function plannerWorker(): WorkerPool<PlannerApi> {
  return pool<PlannerApi>(
    'planner',
    () => new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' }),
    1,
  );
}

async function withData<A extends { dataVersion: string; data?: PlannerData }, R>(
  call: (args: A) => Promise<R>,
  args: A,
  data: () => PlannerData,
): Promise<R> {
  try {
    return await call(args);
  } catch (e) {
    if (e instanceof WorkerError && e.code === 'no-data') return call({ ...args, data: data() });
    throw e;
  }
}

export function plannerSearch(
  data: () => PlannerData,
  args: Omit<PlannerSearchArgs, 'data'>,
  opts: CallOptions<PlannerProgress> = {},
  worker: WorkerPool<PlannerApi> = plannerWorker(),
) {
  return withData(
    (a: PlannerSearchArgs) => worker.call('search', a, opts as CallOptions),
    args,
    data,
  );
}

export function plannerBatch(
  data: () => PlannerData,
  args: Omit<PlannerBatchArgs, 'data'>,
  opts: CallOptions<PlannerProgress> = {},
  worker: WorkerPool<PlannerApi> = plannerWorker(),
) {
  return withData(
    (a: PlannerBatchArgs) => worker.call('batch', a, opts as CallOptions),
    args,
    data,
  );
}
