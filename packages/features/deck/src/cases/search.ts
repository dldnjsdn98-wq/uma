import type { CaseInput, CaseResult } from '@uma/domain/deck';
import { createWorkerClient } from '@uma/workers';

type CasesApi = { find(input: CaseInput): CaseResult };

const worker = createWorkerClient<CasesApi>(
  () => new Worker(new URL('./cases.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * 카드 찾기를 Worker에서 돌린다. 한 번에 하나만 찾는다.
 * 계산은 중간에 멈출 수 없으므로, 취소하면 Worker를 바로 끝내고 다음에 찾을 때 새로 만든다.
 */
export async function searchCases(input: CaseInput, signal: AbortSignal): Promise<CaseResult> {
  const stop = () => worker.terminate();
  signal.addEventListener('abort', stop, { once: true });
  try {
    return await worker.call('find', input);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
