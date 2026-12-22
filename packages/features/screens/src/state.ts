import { batch, signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import { getStorage, keyedStore, onRuntimeReady } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import type { ScreensDeps } from './actions.ts';
import { screensStore, type ScreenEntry } from './store.ts';

const log = createLogger('screens');

/** 실행 환경의 저장소·media */
export const deps = (): ScreensDeps => ({
  items: keyedStore(screensStore),
  media: mediaOf(getStorage()),
});

/** 보관한 사진 레코드 전체(가벼운 정보만, 사진은 썸네일로 따로 읽는다) */
export const entries = signal<readonly ScreenEntry[]>([]);
export const loaded = signal(false);
/** 아직 한 번도 읽지 못했는데 마지막 읽기가 실패했는지(읽은 뒤의 실패는 이전 목록을 그대로 둔다) */
export const loadFailed = signal(false);

let version = 0;
async function reload() {
  const v = ++version;
  try {
    const list = await keyedStore(screensStore).list();
    if (v !== version) return;
    batch(() => {
      entries.value = list;
      loaded.value = true;
      loadFailed.value = false;
    });
  } catch (e) {
    log.error('보관함을 불러오지 못했습니다', e);
    if (v === version && !loaded.value) loadFailed.value = true;
  }
}

/** 첫 읽기가 실패했을 때 다시 읽는다. */
export function retryLoad() {
  loadFailed.value = false;
  void reload();
}

onRuntimeReady((ctx) => {
  const safe = () => {
    if (ctx.storage.isRegistered(screensStore.name)) void reload();
  };
  ctx.storage.subscribe(screensStore.name, safe);
  safe();
});
