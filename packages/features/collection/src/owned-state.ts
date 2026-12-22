/** 보유 화면이 읽고 쓰는 보유 상태. 저장이 실패하면 토스트로 알린다. */
import { useComputed } from '@preact/signals';
import type { LimitBreak } from '@uma/schema';
import { persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import { setCards, setSupport } from './actions.ts';
import { m } from './messages.ts';
import { ownershipStore } from './store.ts';

export const owned = persisted(ownershipStore);

export function useOwnedMaps() {
  return useComputed(() => {
    const s = owned.value.value;
    return {
      cards: new Set(s.ownedCards),
      ssr: new Map<string, LimitBreak>(s.ownedSupports.map((x) => [x.id, x.limitBreak])),
    };
  });
}

const fail = (e: unknown) => {
  console.error(e);
  toast.error(m.saveFailed);
};

export const saveCards = (...args: Parameters<typeof setCards>): void =>
  void setCards(...args).catch(fail);

export const saveSupport = (...args: Parameters<typeof setSupport>): void =>
  void setSupport(...args).catch(fail);
