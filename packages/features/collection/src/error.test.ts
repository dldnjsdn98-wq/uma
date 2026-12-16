import { effect } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { CatalogView } from '@uma/data';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { setCollectionDataLoader } from './data.ts';
import { ownership } from './selectors.ts';
import { ownershipStore } from './store.ts';

/** T07 요청: 불러오기가 실패하면 ready만 false로 남아 덱이 Skeleton에서 멈췄다. error·retry로 알리고 다시 시도한다. */
describe('ownership.error·retry', () => {
  it('불러오기 실패를 error로 알리고, retry로 다시 불러온다', async () => {
    let fail = true;
    let calls = 0;
    setCollectionDataLoader(async () => {
      calls += 1;
      if (fail) throw new Error('limit-break.json: 불러오기 실패');
      return {
        catalog: { card: () => undefined, support: () => undefined } as unknown as CatalogView,
        limitBreak: [],
      };
    });
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform: { has: () => false } as unknown as Platform });
    await storage.register([ownershipStore]);

    expect(ownership.error.value).toBeNull();
    const stop = effect(() => void ownership.ready.value); // ready를 읽으면 불러오기 시작
    await expect.poll(() => ownership.error.value).not.toBeNull();
    expect(String(ownership.error.value)).toContain('limit-break.json');
    expect(ownership.ready.value).toBe(false);

    fail = false;
    ownership.retry();
    await expect.poll(() => ownership.ready.value).toBe(true);
    expect(ownership.error.value).toBeNull();
    expect(calls).toBe(2);
    stop();
  });
});
