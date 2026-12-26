import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Platform } from '@uma/platform';
import type * as Runtime from './index.ts';
import { createMemoryBackend, createStorage, defineStore, type StorageBackend } from '@uma/storage';

/** 실행 환경은 모듈에 하나뿐이라 테스트마다 새로 불러온다 */
let runtime: typeof Runtime;
let backend: StorageBackend;

const Settings = z.object({ mode: z.string(), size: z.number(), memo: z.string().optional() });
type Settings = z.infer<typeof Settings>;
const def = defineStore<Settings>({
  name: 'test.settings',
  version: 1,
  schema: Settings,
  defaults: () => ({ mode: 'system', size: 1 }),
});
const platform = { kind: 'web', has: () => false } as unknown as Platform;

/** 같은 저장소를 쓰는 다른 탭 */
const otherTab = async () => {
  const storage = createStorage(backend);
  await storage.register([def]);
  return storage.single(def);
};
/** 앱을 시작한다. 저장된 값을 읽는 것은 기다리지 않는다 */
const start = async () => {
  const storage = createStorage(backend);
  runtime.initRuntime({ storage, platform });
  const store = runtime.persisted(def);
  await storage.register([def]);
  return store;
};
const loaded = async () => {
  const store = await start();
  await vi.waitFor(() => expect(store.loaded.value).toBe(true));
  return store;
};
/** 처음 읽기를 붙잡아 둔 채 시작한다. release를 부르면 읽기가 끝난다 */
const startSlowly = async () => {
  const get = backend.get.bind(backend);
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  vi.spyOn(backend, 'get').mockImplementationOnce(async (...a) => {
    const raw = await get(...a);
    await gate;
    return raw;
  });
  const store = await start();
  expect(store.loaded.value).toBe(false);
  return { store, release };
};
const saved = async () => (await otherTab()).get();

beforeEach(async () => {
  vi.resetModules();
  runtime = await import('./index.ts');
  backend = createMemoryBackend();
});

describe('persisted.update', () => {
  it('부르는 즉시 화면이 바뀌고, 끝나면 저장돼 있다. fn은 한 번만 부른다', async () => {
    const store = await loaded();
    const fn = vi.fn((s: Settings) => ({ ...s, size: 2 }));
    const done = store.update(fn);
    expect(store.value.value).toEqual({ mode: 'system', size: 2 });
    await done;
    expect(await saved()).toEqual({ mode: 'system', size: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('기다리지 않고 이어서 불러도 모두 남고, fn은 한 번씩만 부른다', async () => {
    const store = await loaded();
    const fns = ['a', 'b', 'c'].map((x) =>
      vi.fn((s: Settings) => ({ ...s, mode: s.mode + x, memo: undefined })),
    );
    await Promise.all(fns.map((fn) => store.update(fn)));
    expect(store.value.value.mode).toBe('systemabc');
    expect((await saved()).mode).toBe('systemabc');
    for (const fn of fns) expect(fn).toHaveBeenCalledTimes(1);
  });

  it('저장된 값을 다 읽기 전에 불러도 저장된 값에서 고친다(D285)', async () => {
    await (await otherTab()).set({ mode: 'dark', size: 5 });
    const { store, release } = await startSlowly();
    await store.update((s) => ({ ...s, size: 9 }));
    expect(store.value.value).toEqual({ mode: 'dark', size: 9 });
    expect(await saved()).toEqual({ mode: 'dark', size: 9 });
    release();
    await vi.waitFor(() => expect(store.loaded.value).toBe(true));
    expect(store.value.value).toEqual({ mode: 'dark', size: 9 });
  });

  it('다 읽기 전의 저장이 실패하면 저장된 값을 다시 읽어 보인다', async () => {
    await (await otherTab()).set({ mode: 'dark', size: 5 });
    const { store, release } = await startSlowly();
    vi.spyOn(backend, 'put').mockRejectedValueOnce(new Error('가득 참'));
    await expect(store.update((s) => ({ ...s, size: 9 }))).rejects.toThrow('가득 참');
    release();
    await vi.waitFor(() => expect(store.loaded.value).toBe(true));
    expect(store.value.value).toEqual({ mode: 'dark', size: 5 });
  });

  it('다른 탭이 그사이 바꾼 칸을 덮지 않고, 끝나면 화면도 그 값이다(D285)', async () => {
    const store = await loaded();
    await (await otherTab()).set({ mode: 'dark', size: 1 });
    const done = store.update((s) => ({ ...s, size: 2 }));
    expect(store.value.value.size).toBe(2);
    await done;
    expect(store.value.value).toEqual({ mode: 'dark', size: 2 });
    expect(await saved()).toEqual({ mode: 'dark', size: 2 });
  });

  it('저장하지 못하면 이전 값으로 되돌리고 오류를 낸다', async () => {
    const store = await loaded();
    vi.spyOn(backend, 'put').mockRejectedValueOnce(new Error('가득 참'));
    await expect(store.update((s) => ({ ...s, size: 2 }))).rejects.toThrow('가득 참');
    expect(store.value.value).toEqual({ mode: 'system', size: 1 });
  });

  it('형식이 틀린 값은 저장하지 않고 되돌린다', async () => {
    const store = await loaded();
    await expect(store.update((s) => ({ ...s, size: '2' as unknown as number }))).rejects.toThrow();
    expect(store.value.value).toEqual({ mode: 'system', size: 1 });
  });
});
