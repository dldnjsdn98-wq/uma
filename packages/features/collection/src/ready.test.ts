import { effect } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { CatalogView } from '@uma/data';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { setCollectionDataLoader } from './data.ts';
import { ownership } from './selectors.ts';
import { ownershipStore } from './store.ts';

/**
 * 버그(T07 발견): hasSupport 등을 한 번도 부르지 않고 ready만 기다리면 카탈로그를 불러오지 않아
 * 계속 로딩 중으로 남았다. setup(앱 시작 미리 불러오기)을 거치지 않고 ready만 읽어 확인한다.
 */
describe('ownership.ready', () => {
  it('처음 접근이 ready여도 true가 된다', async () => {
    let calls = 0;
    setCollectionDataLoader(async () => {
      calls += 1;
      return {
        catalog: {
          supports: [],
          card: () => undefined,
          support: () => undefined,
        } as unknown as CatalogView,
        limitBreak: [],
      };
    });
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform: { has: () => false } as unknown as Platform });
    await storage.register([ownershipStore]);

    const seen: boolean[] = [];
    const stop = effect(() => void seen.push(ownership.ready.value));
    await expect.poll(() => seen.at(-1), { timeout: 2000 }).toBe(true);
    stop();
    expect(calls).toBe(1);
  });
});
