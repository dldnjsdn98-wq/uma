/** 보유 목록 쓰기(이 기능 안에서만). 저장소에서 읽고 고쳐 쓰는 일을 한 줄로 세워 겹쳐 쓰기를 막는다. */
import type { LimitBreak } from '@uma/schema';
import { getStorage } from '@uma/runtime';
import {
  applyOwnershipDiff,
  sanitizeOwnershipDiff,
  setCardsOwned,
  setSupportOwned,
  SSR,
  type OwnershipDiff,
} from './ownership.ts';
import { loadCollectionData } from './data.ts';
import { ownershipStore, type OwnershipState } from './store.ts';

let queue: Promise<unknown> = Promise.resolve();

function mutate<R>(fn: (s: OwnershipState) => { state: OwnershipState; result: R }): Promise<R> {
  const run = queue.then(async () => {
    const store = getStorage().single(ownershipStore);
    const { state, result } = fn(await store.get());
    await store.set(state);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const setCards = (ids: readonly string[], owned: boolean) =>
  mutate((s) => ({ state: setCardsOwned(s, ids, owned), result: undefined }));

export const setSupport = (id: string, owned: boolean, limitBreak?: LimitBreak) =>
  mutate((s) => ({ state: setSupportOwned(s, id, owned, limitBreak), result: undefined }));

/** collection.applyOwnership 처리기 */
export async function applyOwnership(
  diff: OwnershipDiff,
): Promise<{ added: number; changed: number }> {
  const { catalog } = await loadCollectionData();
  const clean = sanitizeOwnershipDiff(diff);
  return mutate((s) => {
    const r = applyOwnershipDiff(s, clean, {
      isCard: (id) => !!catalog.card(id),
      isSsr: (id) => catalog.support(id)?.rarity === SSR,
    });
    return { state: r.state, result: { added: r.added, changed: r.changed } };
  });
}
