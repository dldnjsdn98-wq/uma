import { describe, expect, it } from 'vitest';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import { memoStore, memoV1Schema } from './store.ts';

/** 옛 앱(v1)이 저장한 상황을 흉내 낸다. */
const memoStoreV1 = defineStore({
  name: '_example.memo',
  version: 1,
  schema: memoV1Schema,
  defaults: () => ({ text: '' }),
});

describe('샘플 store', () => {
  it('v1 → v2 마이그레이션', async () => {
    const backend = createMemoryBackend();
    const oldApp = createStorage(backend);
    await oldApp.register([memoStoreV1]);
    await oldApp.single(memoStoreV1).set({ text: '예전 메모' });

    const newApp = createStorage(backend);
    await newApp.register([memoStore]);
    expect(await newApp.single(memoStore).get()).toEqual({
      text: '예전 메모',
      count: 0,
      updatedAt: null,
    });
  });

  it('저장·복원', async () => {
    const backend = createMemoryBackend();
    const a = createStorage(backend);
    await a.register([memoStore]);
    await a
      .single(memoStore)
      .set({ text: '메모', count: 3, updatedAt: '2026-12-10T00:00:00.000Z' });
    const b = createStorage(backend);
    await b.register([memoStore]);
    expect((await b.single(memoStore).get()).count).toBe(3);
  });
});
