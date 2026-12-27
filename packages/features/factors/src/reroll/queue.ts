import type { FactorReroll } from '@uma/schema/factors';
import type { KeyedStore } from '@uma/storage';

/** 부른 차례로 하나씩 하는 줄 */
export function createQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(run: () => Promise<T>): Promise<T> => {
    const done = queue.then(run);
    queue = done.catch(() => undefined);
    return done;
  };
}

/** 묶음을 읽고 고쳐 쓰는 일은 차례로 한다(연달아 온 회차가 빠지거나 복원한 묶음을 덮지 않게) */
export const inOrder = createQueue();

/** 백업의 묶음으로 바꾼다 */
export const restoreRerolls = (
  deps: { rerolls: KeyedStore<FactorReroll> },
  list: readonly FactorReroll[],
): Promise<void> =>
  inOrder(async () => {
    await deps.rerolls.clear();
    for (const r of list) await deps.rerolls.put(r.id, r);
  });
