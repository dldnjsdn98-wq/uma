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
/** 첫 읽기 상태. 한 번 읽은 뒤의 실패는 이전 목록을 그대로 두고 'ready'로 남는다 */
export const loadState = signal<'loading' | 'ready' | 'failed'>('loading');

let version = 0;
async function reload() {
  const v = ++version;
  try {
    const list = await keyedStore(screensStore).list();
    if (v !== version) return;
    batch(() => {
      entries.value = list;
      loadState.value = 'ready';
    });
  } catch (e) {
    log.error('보관함을 불러오지 못했습니다', e);
    if (v === version && loadState.value !== 'ready') loadState.value = 'failed';
  }
}

/** 첫 읽기가 실패했을 때 다시 읽는다. */
export function retryLoad() {
  loadState.value = 'loading';
  void reload();
}

onRuntimeReady((ctx) => {
  const safe = () => {
    if (ctx.storage.isRegistered(screensStore.name)) void reload();
  };
  ctx.storage.subscribe(screensStore.name, safe);
  safe();
});
