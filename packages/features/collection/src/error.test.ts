import { effect } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import type { CatalogView } from '@uma/data';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { collectionData, loadCollectionData, setCollectionDataLoader } from './data.ts';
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

  /** D8: 실패 뒤 다른 곳이 이미 다시 불러오는 중이면 [다시 시도]가 그 요청에 합쳐져, 그 요청이 실패하면 누른 것이 사라졌다. */
  it('진행 중인 요청이 있어도 retry는 새로 불러온다', async () => {
    const data = {
      catalog: {
        supports: [],
        card: () => undefined,
        support: () => undefined,
      } as unknown as CatalogView,
      limitBreak: [],
    };
    const requests: { resolve(d: typeof data): void; reject(e: Error): void }[] = [];
    setCollectionDataLoader(
      () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    );
    const first = loadCollectionData().catch(() => 'failed');
    requests[0]!.reject(new Error('끊김'));
    await first;

    // 화면이 스스로 다시 불러오는 중(아직 답이 없음)에 [다시 시도]를 누른다
    const auto = loadCollectionData().catch(() => 'failed');
    expect(ownership.error.value).not.toBeNull();
    ownership.retry();
    expect(requests).toHaveLength(3);
    expect(ownership.error.value).toBeNull(); // 누르면 바로 로딩으로 바뀐다

    // 앞 요청이 늦게 실패해도 새 요청의 화면을 오류로 되돌리지 않는다
    requests[1]!.reject(new Error('끊김'));
    expect(await auto).toBe('failed');
    expect(ownership.error.value).toBeNull();
    requests[2]!.resolve(data);
    await expect.poll(() => collectionData.value).toBe(data);

    ownership.retry(); // 이미 있으면 다시 읽지 않는다
    expect(requests).toHaveLength(3);
  });
});
