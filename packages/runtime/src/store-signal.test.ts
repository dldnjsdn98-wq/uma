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
type Store = Awaited<ReturnType<typeof start>>;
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

describe('persisted: 저장이 실패했을 때(D455)', () => {
  const full = () => new Error('가득 참');
  /** 다음 저장 n번을 실패시킨다 */
  const failPuts = (n: number) => {
    const put = vi.spyOn(backend, 'put');
    for (let i = 0; i < n; i++) put.mockRejectedValueOnce(full());
  };
  /** 남은 다시 읽기까지 끝나기를 기다린다 */
  const quiet = () => new Promise((done) => setTimeout(done, 10));

  it.each([
    ['set', (s: Store, size: number) => s.set({ mode: 'system', size })],
    ['update', (s: Store, size: number) => s.update((c) => ({ ...c, size }))],
  ])('이어서 한 저장이 모두 실패하면 저장된 적 없는 값이 남지 않는다(%s)', async (_, save) => {
    const store = await loaded();
    failPuts(3);
    const results = await Promise.allSettled([2, 3, 4].map((size) => save(store, size)));
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(store.value.value).toEqual({ mode: 'system', size: 1 });
    await quiet();
    expect(store.value.value).toEqual(await saved());
  });

  it('앞의 저장만 됐으면 그 값으로 돌아간다', async () => {
    const store = await loaded();
    const put = backend.put.bind(backend);
    vi.spyOn(backend, 'put').mockImplementationOnce(put).mockRejectedValueOnce(full());
    const first = store.set({ mode: 'system', size: 2 });
    await expect(store.set({ mode: 'system', size: 3 })).rejects.toThrow('가득 참');
    await first;
    expect(store.value.value.size).toBe(2);
    await quiet();
    expect(store.value.value).toEqual(await saved());
  });

  it('앞의 저장이 실패해도 뒤에 된 저장을 옛 값으로 덮지 않는다', async () => {
    const store = await loaded();
    failPuts(1);
    const first = store.set({ mode: 'system', size: 2 });
    const second = store.set({ mode: 'system', size: 3 });
    await expect(first).rejects.toThrow('가득 참');
    expect(store.value.value.size).toBe(3);
    await second;
    await quiet();
    expect(store.value.value.size).toBe(3);
    expect((await saved()).size).toBe(3);
  });

  /** 다음 저장은 실패시키고, 그다음 저장은 release를 부를 때까지 붙잡는다 */
  const failThenHold = () => {
    const put = backend.put.bind(backend);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const puts = vi
      .spyOn(backend, 'put')
      .mockRejectedValueOnce(full())
      .mockImplementationOnce(async (...a) => {
        await gate;
        await put(...a);
      });
    return { puts, release };
  };

  it.each([
    ['set', (s: Store, size: number) => s.set({ mode: 'system', size })],
    ['update', (s: Store, size: number) => s.update((c) => ({ ...c, size }))],
  ])('앞의 저장이 실패해도 뒤의 저장이 끝날 때까지 화면은 뒤의 값이다(%s)', async (_, save) => {
    const store = await loaded();
    const { puts, release } = failThenHold();
    const first = save(store, 2);
    const second = save(store, 3);
    const shown: number[] = [];
    const off = store.value.subscribe((v) => shown.push(v.size));
    await expect(first).rejects.toThrow('가득 참');
    await vi.waitFor(() => expect(puts).toHaveBeenCalledTimes(2));
    await quiet();
    expect(new Set(shown)).toEqual(new Set([3])); // 붙잡힌 동안
    release();
    await second;
    await quiet();
    off();
    expect(new Set(shown)).toEqual(new Set([3])); // 끝난 뒤까지
    expect((await saved()).size).toBe(3);
  });

  it('처음 읽기 전에 앞의 저장이 실패하고 뒤의 저장이 되면, 뒤의 값으로 불러오기가 끝난다', async () => {
    await (await otherTab()).set({ mode: 'dark', size: 5 });
    const { store, release: releaseRead } = await startSlowly();
    const { puts, release } = failThenHold();
    const first = store.update((s) => ({ ...s, size: 2 }));
    const second = store.update((s) => ({ ...s, size: 3 }));
    const shown: number[] = [];
    const off = store.value.subscribe((v) => shown.push(v.size));
    await expect(first).rejects.toThrow('가득 참');
    await vi.waitFor(() => expect(puts).toHaveBeenCalledTimes(2));
    releaseRead();
    await quiet();
    expect(new Set(shown)).toEqual(new Set([3]));
    release();
    await second;
    await vi.waitFor(() => expect(store.loaded.value).toBe(true));
    off();
    expect(new Set(shown)).toEqual(new Set([3]));
    expect(store.value.value).toEqual({ mode: 'dark', size: 3 });
    expect(await saved()).toEqual({ mode: 'dark', size: 3 });
  });

  it('다른 탭이 바꾼 값이 있으면 이전 값이 아니라 저장된 값을 보인다', async () => {
    const store = await loaded();
    await (await otherTab()).set({ mode: 'dark', size: 5 });
    failPuts(1);
    await expect(store.set({ mode: 'system', size: 2 })).rejects.toThrow('가득 참');
    await vi.waitFor(() => expect(store.value.value).toEqual({ mode: 'dark', size: 5 }));
  });

  it('다시 읽기까지 실패하면 마지막으로 저장된 값을 보이고, 오류는 저장의 오류다', async () => {
    const store = await loaded();
    await store.set({ mode: 'system', size: 2 });
    await quiet();
    failPuts(2);
    vi.spyOn(backend, 'get').mockRejectedValue(new Error('읽지 못함'));
    const results = await Promise.allSettled(
      [3, 4].map((size) => store.set({ mode: 'system', size })),
    );
    for (const r of results) expect(r).toMatchObject({ reason: { message: '가득 참' } });
    await quiet();
    expect(store.value.value).toEqual({ mode: 'system', size: 2 });
    // 저장소가 돌아오면 다음 저장은 그대로 된다
    vi.mocked(backend.get).mockRestore();
    await store.update((s) => ({ ...s, size: s.size + 1 }));
    expect(store.value.value.size).toBe(3);
    expect((await saved()).size).toBe(3);
  });

  it('실패하고 다시 읽는 사이에 다음 저장이 되면, 늦게 온 옛 값으로 덮지 않는다', async () => {
    const store = await loaded();
    const get = backend.get.bind(backend);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const reads = vi.spyOn(backend, 'get').mockImplementationOnce(async (...a) => {
      const raw = await get(...a);
      await gate;
      return raw;
    });
    failPuts(1);
    await expect(store.set({ mode: 'system', size: 2 })).rejects.toThrow('가득 참');
    expect(reads).toHaveBeenCalledTimes(1); // 다시 읽는 중
    await store.set({ mode: 'dark', size: 7 });
    release();
    await quiet();
    expect(store.value.value).toEqual({ mode: 'dark', size: 7 });
    expect(await saved()).toEqual({ mode: 'dark', size: 7 });
  });
});

describe('persistedPair', () => {
  const more = defineStore<{ note?: string | undefined }>({
    name: 'test.more',
    version: 1,
    schema: z.object({ note: z.string().optional() }),
    defaults: () => ({}),
  });
  const open = async () => {
    const storage = createStorage(backend);
    runtime.initRuntime({ storage, platform });
    const store = runtime.persistedPair(def, more, {
      join: (a, b) => ({ ...a, ...b }),
      split: ({ note, ...a }) => [a, note === undefined ? {} : { note }],
    });
    await storage.register([def]);
    expect(store.loaded.value).toBe(false); // 둘 다 등록돼야 읽는다
    await storage.register([more]);
    await vi.waitFor(() => expect(store.loaded.value).toBe(true));
    return { storage, store };
  };

  it('합친 값으로 고치고, 한쪽만 아는 탭이 다시 저장해도 다른 쪽은 남는다', async () => {
    const { storage, store } = await open();
    await store.update((s) => ({ ...s, size: 2, note: '더한 칸' }));
    expect(await saved()).toEqual({ mode: 'system', size: 2 });
    expect(await storage.single(more).get()).toEqual({ note: '더한 칸' });
    await (await otherTab()).update((s) => ({ ...s, size: 3 }));
    // 화면은 아직 모르지만, 저장된 값에서 다시 고친다
    await store.update((s) => ({ ...s, mode: 'dark' }));
    expect(store.value.value).toEqual({ mode: 'dark', size: 3, note: '더한 칸' });
    expect(await saved()).toEqual({ mode: 'dark', size: 3 });
  });

  it('저장하지 못하면 둘 다 저장된 값으로 돌아간다', async () => {
    const { store } = await open();
    await store.set({ mode: 'a', size: 1, note: '처음' });
    vi.spyOn(backend, 'replaceMany').mockRejectedValueOnce(new Error('가득 참'));
    await expect(store.update((s) => ({ ...s, size: 9, note: '나중' }))).rejects.toThrow('가득 참');
    expect(store.value.value).toEqual({ mode: 'a', size: 1, note: '처음' });
    await store.reload();
    expect(store.value.value).toEqual({ mode: 'a', size: 1, note: '처음' });
  });
});
