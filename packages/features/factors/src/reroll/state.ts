import { signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import { keyedStore, onRuntimeReady } from '@uma/runtime';
import type { FactorReroll } from '@uma/schema/factors';
import { rerollsStore } from './store.ts';

const log = createLogger('factors');

/** 저장된 재획득 묶음(최근 수정 순). 아직 읽지 못했으면 null */
export const rerolls = signal<readonly FactorReroll[] | null>(null);

let version = 0;
async function reload() {
  const v = ++version;
  const list = await keyedStore(rerollsStore).list();
  if (v !== version) return;
  rerolls.value = list.map((e) => e.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

onRuntimeReady((ctx) => {
  const safe = () => {
    if (ctx.storage.isRegistered(rerollsStore.name))
      reload().catch((e) => log.error('재획득 묶음을 불러오지 못했습니다', e));
  };
  ctx.storage.subscribe(rerollsStore.name, safe);
  safe();
});
