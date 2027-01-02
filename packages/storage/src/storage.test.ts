import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createMemoryBackend, type StorageBackend } from './backend.ts';
import { collectBackup, restoreBackup, storeBackupSlice } from './backup.ts';
import { createIdbBackend } from './idb.ts';
import { defineStore, migrateValue, StoreVersionError } from './define.ts';
import { createStorage } from './storage.ts';

// v1: { name: string }
const v1 = defineStore({
  name: 'sample.profile',
  version: 1,
  schema: z.object({ name: z.string() }),
  defaults: () => ({ name: '' }),
});

// v2: { displayName: string; tags: string[] }
const v2 = defineStore({
  name: 'sample.profile',
  version: 2,
  schema: z.object({ displayName: z.string(), tags: z.array(z.string()) }),
  defaults: () => ({ displayName: '', tags: [] }),
  migrations: {
    2: (prev) => {
      const p = prev as { name: string };
      return { displayName: p.name, tags: [] };
    },
  },
});

const notes = defineStore({
  kind: 'keyed',
  name: 'sample.notes',
  version: 1,
  schema: z.object({ text: z.string() }),
});

const other = defineStore({
  name: 'sample.other',
  version: 1,
  schema: z.object({ name: z.string() }),
  defaults: () => ({ name: '' }),
});

const backends: [string, () => Promise<StorageBackend>][] = [
  ['memory', async () => createMemoryBackend()],
  ['indexeddb', async () => createIdbBackend(`test-${Math.random()}`)],
];

describe.each(backends)('storage (%s)', (_label, make) => {
  it('single store: 기본값 → 저장 → 복원', async () => {
    const backend = await make();
    const s1 = createStorage(backend);
    await s1.register([v1]);
    expect(await s1.single(v1).get()).toEqual({ name: '' });
    await s1.single(v1).set({ name: '공방' });

    const s2 = createStorage(backend); // 앱 재시작
    await s2.register([v1]);
    expect(await s2.single(v1).get()).toEqual({ name: '공방' });
  });

  it('마이그레이션 v1 → v2', async () => {
    const backend = await make();
    const old = createStorage(backend);
    await old.register([v1]);
    await old.single(v1).set({ name: '스페셜 위크' });

    const next = createStorage(backend); // 새 버전 앱
    await next.register([v2]);
    expect(await next.single(v2).get()).toEqual({ displayName: '스페셜 위크', tags: [] });
    expect(await backend.getVersion('sample.profile')).toBe(2);
  });

  it('저장된 버전이 더 높으면 거부', async () => {
    const backend = await make();
    const s = createStorage(backend);
    await s.register([v2]);
    await expect(createStorage(backend).register([v1])).rejects.toBeInstanceOf(StoreVersionError);
  });

  it('keyed store: put/list/delete, 형식 위반은 저장 거부', async () => {
    const s = createStorage(await make());
    await s.register([notes]);
    const store = s.keyed(notes);
    await store.put('b', { text: '둘' });
    await store.put('a', { text: '하나' });
    expect((await store.list()).map((e) => e.id)).toEqual(['a', 'b']);
    await store.delete('a');
    expect(await store.get('a')).toBeUndefined();
    await expect(store.put('c', { text: 1 } as never)).rejects.toThrow();
  });

  it('변경 알림', async () => {
    const s = createStorage(await make());
    await s.register([v1]);
    let count = 0;
    s.single(v1).subscribe(() => count++);
    await s.single(v1).set({ name: 'x' });
    await s.single(v1).reset();
    expect(count).toBe(2);
  });

  it('옛 버전 덤프를 복원하면 마이그레이션한다', async () => {
    const s = createStorage(await make());
    await s.register([v2]);
    await s.restore(v2, { version: 1, entries: [['', { name: '복원' }]] });
    expect(await s.single(v2).get()).toEqual({ displayName: '복원', tags: [] });
  });
});

describe('defineStore', () => {
  it('마이그레이션이 빠지면 정의 단계에서 오류', () => {
    expect(() =>
      defineStore({
        name: 'x',
        version: 3,
        schema: z.number(),
        defaults: () => 0,
        migrations: { 2: (v) => v },
      }),
    ).toThrow(/v2→v3/);
  });
  it('등록 안 한 store는 쓸 수 없다', () => {
    const s = createStorage(createMemoryBackend());
    expect(() => s.single(v1)).toThrow(/등록되지 않았습니다/);
  });
  it('migrateValue는 순서대로 적용한다', () => {
    const def = defineStore({
      name: 'chain',
      version: 3,
      schema: z.number(),
      defaults: () => 0,
      migrations: { 2: (v) => (v as number) + 1, 3: (v) => (v as number) * 10 },
    });
    expect(migrateValue(def, 1, 1)).toBe(20);
    expect(migrateValue(def, 1, 2)).toBe(10);
  });
});

describe('여러 탭이 동시에 시작할 때', () => {
  const counted = () => {
    let runs = 0;
    const def = defineStore({
      name: 'sample.profile',
      version: 2,
      schema: z.object({ displayName: z.string(), tags: z.array(z.string()) }),
      defaults: () => ({ displayName: '', tags: [] }),
      migrations: {
        2: (prev) => {
          runs++;
          const p = prev as { name: string };
          return { displayName: p.name, tags: [] };
        },
      },
    });
    return { def, runs: () => runs };
  };

  it('같은 DB를 연 두 탭이 함께 올려도 마이그레이션은 한 번만 돈다(IndexedDB)', async () => {
    const name = `test-tabs-${Math.random()}`;
    const seed = createStorage(await createIdbBackend(name));
    await seed.register([v1]);
    await seed.single(v1).set({ name: '스페셜 위크' });

    const { def, runs } = counted();
    const tabA = createStorage(await createIdbBackend(name));
    const tabB = createStorage(await createIdbBackend(name));
    await Promise.all([tabA.register([def]), tabB.register([def])]);
    expect(runs()).toBe(1);
    expect(await tabB.single(def).get()).toEqual({ displayName: '스페셜 위크', tags: [] });
  });

  it('읽은 뒤 다른 탭이 더 높은 버전으로 올렸으면 쓰지 않고 거부한다', async () => {
    const backend = createMemoryBackend();
    const seed = createStorage(backend);
    await seed.register([v1]);
    await seed.single(v1).set({ name: '스페셜 위크' });
    // getVersion은 1을 읽었지만, migrate 직전에 다른(새 버전) 탭이 v3으로 올렸다
    const stale: StorageBackend = {
      ...backend,
      async getVersion(store) {
        const v = await backend.getVersion(store);
        await backend.setVersion(store, 3);
        return v;
      },
    };
    const { def, runs } = counted();
    await expect(createStorage(stale).register([def])).rejects.toBeInstanceOf(StoreVersionError);
    expect(runs()).toBe(0);
    expect(await backend.getVersion('sample.profile')).toBe(3);
  });

  it('변환이 실패하면 아무것도 바뀌지 않는다(IndexedDB)', async () => {
    const backend = await createIdbBackend(`test-fail-${Math.random()}`);
    const seed = createStorage(backend);
    await seed.register([notes]);
    await seed.keyed(notes).put('a', { text: '하나' });
    await seed.keyed(notes).put('b', { text: '둘' });
    // a는 키를 바꿔(원래 항목 삭제) 넘기고, b에서 실패한다 → a 삭제도 되돌려야 한다
    const r = backend.migrate(
      'sample.notes',
      ([k, v]) => {
        if (k === 'b') throw new Error('변환 실패');
        return [`${k}2`, v];
      },
      2,
      1,
    );
    await expect(r).rejects.toThrow('변환 실패');
    expect(await backend.getVersion('sample.notes')).toBe(1);
    expect(await backend.entries('sample.notes')).toEqual([
      ['a', { text: '하나' }],
      ['b', { text: '둘' }],
    ]);
  });
});

describe.each(backends)('single store의 겹친 쓰기 (%s)', (_label, make) => {
  const counter = defineStore({
    name: 'sample.counter',
    version: 1,
    schema: z.object({ n: z.number(), tags: z.array(z.string()) }),
    defaults: () => ({ n: 0, tags: [] as string[] }),
  });
  const other = defineStore({
    name: 'sample.other',
    version: 1,
    schema: z.object({ n: z.number() }),
    defaults: () => ({ n: 0 }),
  });
  const setup = async () => {
    const backend = await make();
    const storage = createStorage(backend);
    await storage.register([counter, other]);
    return { backend, storage };
  };
  const addTag = (tag: string) => (s: { n: number; tags: string[] }) => ({
    ...s,
    tags: [...s.tags, tag],
  });

  it('손잡이가 달라도 update가 앞의 변경을 덮지 않는다', async () => {
    const { storage } = await setup();
    const results = await Promise.all(
      ['a', 'b', 'c'].map((t) => storage.single(counter).update(addTag(t))),
    );
    expect(results.map((r) => r.tags)).toEqual([['a'], ['a', 'b'], ['a', 'b', 'c']]);
    expect((await storage.single(counter).get()).tags).toEqual(['a', 'b', 'c']);
  });

  it('set·reset도 부른 순서대로 끼어든다', async () => {
    const { storage } = await setup();
    const store = () => storage.single(counter);
    await Promise.all([
      store().update(addTag('a')),
      store().set({ n: 5, tags: [] }),
      store().update(addTag('b')),
    ]);
    expect(await store().get()).toEqual({ n: 5, tags: ['b'] });
    await Promise.all([store().update(addTag('c')), store().reset(), store().update(addTag('d'))]);
    expect(await store().get()).toEqual({ n: 0, tags: ['d'] });
  });

  it('하나가 실패해도 다음 쓰기는 된다', async () => {
    const { storage } = await setup();
    const store = () => storage.single(counter);
    const results = await Promise.allSettled([
      store().update(addTag('a')),
      store().update(() => {
        throw new Error('계산 실패');
      }),
      store().set({ n: 'x' } as never), // 형식이 틀림
      store().update(addTag('b')),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'rejected',
      'rejected',
      'fulfilled',
    ]);
    expect((await store().get()).tags).toEqual(['a', 'b']);
  });

  it('set은 부른 때의 값을 저장한다(기다리는 동안 원본을 고쳐도)', async () => {
    const { storage } = await setup();
    const value = { n: 1, tags: ['처음'] };
    const first = storage.single(counter).update(addTag('a'));
    const second = storage.single(counter).set(value);
    value.n = 99;
    await Promise.all([first, second]);
    expect(await storage.single(counter).get()).toEqual({ n: 1, tags: ['처음'] });
  });

  it('알림을 받은 쪽이 다시 고쳐도 멈추지 않고, 다른 store는 기다리지 않는다', async () => {
    const { backend, storage } = await setup();
    let nested: Promise<unknown> | null = null;
    const stop = storage.single(counter).subscribe(() => {
      nested ??= storage.single(counter).update(addTag('알림'));
    });
    await storage.single(counter).update(addTag('a'));
    await nested;
    stop();
    expect((await storage.single(counter).get()).tags).toEqual(['a', '알림']);

    // counter의 읽기가 멈춰 있어도 other는 저장된다
    let release = () => {};
    const get = backend.get.bind(backend);
    backend.get = async (s, k) => {
      if (s === counter.name) await new Promise<void>((r) => (release = r));
      return get(s, k);
    };
    const stuck = storage.single(counter).update(addTag('b'));
    await storage.single(other).update((s) => ({ n: s.n + 1 }));
    expect(await storage.single(other).get()).toEqual({ n: 1 });
    release();
    await stuck;
  });

  it('get은 먼저 부른 쓰기를 모두 본다(기다리지 않고 읽어도)', async () => {
    const { storage } = await setup();
    const store = () => storage.single(counter);
    void store().set({ n: 1, tags: [] });
    void store().set({ n: 2, tags: [] });
    expect((await store().get()).n).toBe(2);
    // 첫 쓰기의 알림을 받고 읽어도 뒤에 줄 선 값을 본다(화면이 이전 값으로 돌아가지 않게)
    const seen: Promise<{ n: number }>[] = [];
    const stop = store().subscribe(() => void seen.push(store().get()));
    await Promise.all([store().set({ n: 3, tags: [] }), store().set({ n: 4, tags: [] })]);
    stop();
    expect((await Promise.all(seen)).map((v) => v.n)).toEqual([4, 4]);
  });

  it('백업 복원·되돌리기는 먼저 부른 쓰기 뒤에 돌아 덮이지 않는다', async () => {
    const { storage } = await setup();
    const store = () => storage.single(counter);
    const prepared = storage.prepareRestore(counter, {
      version: 1,
      entries: [['', { n: 100, tags: ['복원'] }]],
    });
    await Promise.all([
      store().update(addTag('a')),
      store().update(addTag('b')),
      storage.commitRestoreMany([prepared]),
    ]);
    expect(await store().get()).toEqual({ n: 100, tags: ['복원'] });

    // 백업·스냅샷도 먼저 부른 쓰기를 담는다
    void store().update(addTag('c'));
    void store().update(addTag('d'));
    const [dump, snapshot] = await Promise.all([storage.dump(counter), storage.snapshot()]);
    expect(dump.entries).toEqual([['', { n: 100, tags: ['복원', 'c', 'd'] }]]);

    await Promise.all([
      store().update(addTag('e')),
      store().update(addTag('f')),
      storage.restoreSnapshot(snapshot),
    ]);
    expect((await store().get()).tags).toEqual(['복원', 'c', 'd']);
  });

  it('복원을 부른 뒤의 keyed 쓰기는 복원 뒤에 남고, 읽기는 앞선 쓰기를 본다', async () => {
    const { storage } = await setup();
    await storage.register([notes]);
    const restore = [
      storage.prepareRestore(counter, { version: 1, entries: [] }),
      storage.prepareRestore(notes, { version: 1, entries: [['복원', { text: '복원' }]] }),
    ];
    const jobs = [
      storage.keyed(notes).put('전', { text: '전' }),
      storage.single(counter).update(addTag('a')),
      storage.single(counter).update(addTag('b')), // 복원이 이 줄을 기다린다
      storage.commitRestoreMany(restore),
      storage.keyed(notes).put('후', { text: '후' }),
    ];
    expect(await storage.keyed(notes).get('후')).toEqual({ text: '후' });
    await Promise.all(jobs);
    expect((await storage.keyed(notes).list()).map((e) => e.id)).toEqual(['복원', '후']);
  });

  it('읽기끼리는 서로 기다리지 않는다', async () => {
    const { backend, storage } = await setup();
    await storage.register([notes]);
    await storage.keyed(notes).put('a', { text: '하나' });
    let running = 0;
    let most = 0;
    const get = backend.get.bind(backend);
    backend.get = async (s, k) => {
      most = Math.max(most, ++running);
      const v = await get(s, k);
      running -= 1;
      return v;
    };
    await Promise.all([1, 2, 3].map(() => storage.keyed(notes).get('a')));
    expect(most).toBe(3);
  });
});

describe.each(backends)('pair: single store 둘(%s)', (_, open) => {
  const a = defineStore({
    name: 'pair.a',
    version: 1,
    schema: z.object({ n: z.number() }),
    defaults: () => ({ n: 0 }),
  });
  const b = defineStore({
    name: 'pair.b',
    version: 1,
    schema: z.object({ memo: z.string().optional() }),
    defaults: () => ({}),
  });
  const setup = async () => {
    const storage = createStorage(await open());
    await storage.register([a, b]);
    return storage;
  };

  it('함께 읽고 함께 쓰며, 하나씩 쓰는 것과 부른 순서를 지킨다', async () => {
    const storage = await setup();
    const pair = storage.pair(a, b);
    expect(await pair.get()).toEqual([{ n: 0 }, {}]);
    const heard: string[] = [];
    for (const d of [a, b]) storage.subscribe(d.name, () => heard.push(d.name));
    const first = storage.single(a).update((x) => ({ n: x.n + 1 }));
    const both = pair.update((x, y) => [{ n: x.n * 10 }, { ...y, memo: '둘' }]);
    const last = storage.single(a).update((x) => ({ n: x.n + 5 }));
    await Promise.all([first, both, last]);
    expect(await pair.get()).toEqual([{ n: 15 }, { memo: '둘' }]);
    expect(heard).toEqual(['pair.a', 'pair.a', 'pair.b', 'pair.a']);
  });

  it('하나라도 형식이 틀리면 둘 다 그대로다', async () => {
    const pair = (await setup()).pair(a, b);
    await pair.update(() => [{ n: 1 }, { memo: '처음' }]);
    await expect(pair.update(() => [{ n: 2 }, { memo: 3 as never }])).rejects.toThrow();
    expect(await pair.get()).toEqual([{ n: 1 }, { memo: '처음' }]);
  });
});

describe('pair: 다른 탭이 사이에 써도 찢어지지 않는다(B19 2차 검수)', () => {
  const num = (name: string) =>
    defineStore({
      name,
      version: 1,
      schema: z.object({ run: z.string() }),
      defaults: () => ({ run: '' }),
    });
  const rows = num('torn.rows');
  const link = num('torn.link');
  /** 첫 읽기가 끝난 직후 다른 탭이 둘을 함께 바꾼다 */
  const setup = async () => {
    const name = `torn-${Math.random()}`;
    const other = createStorage(await createIdbBackend(name));
    await other.register([rows, link]);
    const write = (run: string) => other.pair(rows, link).update(() => [{ run }, { run }]);
    await write('A');
    let armed = false;
    const mine = createStorage(
      new Proxy(await createIdbBackend(name), {
        get(target, key: string) {
          const f = Reflect.get(target, key) as unknown;
          if (typeof f !== 'function' || !/^(get|entries|readMany|updateMany)$/.test(key)) return f;
          return async (...args: unknown[]) => {
            const out = await (f as (...a: unknown[]) => unknown).apply(target, args);
            if (armed) {
              armed = false;
              await write('B');
            }
            return out;
          };
        },
      }),
    );
    await mine.register([rows, link]);
    armed = true;
    return mine;
  };

  it('함께 읽은 둘은 같은 때의 것이다', async () => {
    const pair = (await setup()).pair(rows, link);
    expect(await pair.get()).toEqual([{ run: 'A' }, { run: 'A' }]);
    expect(await pair.get()).toEqual([{ run: 'B' }, { run: 'B' }]);
  });

  it('고쳐 쓸 때 받는 둘도 같은 때의 것이다', async () => {
    const seen: string[][] = [];
    const storage = await setup();
    await storage.pair(rows, link).update((a, b) => {
      seen.push([a.run, b.run]);
      return [a, b];
    });
    expect(seen).toEqual([['A', 'A']]);
    // 읽은 뒤에 다른 탭이 저장한 것을 읽은 때의 값으로 되돌리지 않는다(3차 검수)
    const after = createStorage(storage.backend);
    await after.register([rows, link]);
    expect(await after.pair(rows, link).get()).toEqual([{ run: 'B' }, { run: 'B' }]);
  });

  it('백업도 같은 때의 것을 담는다', async () => {
    const storage = await setup();
    const slice = storeBackupSlice(storage, { id: 't', title: '둘', stores: [rows, link] });
    expect((await slice.export()).data).toMatchObject({
      'torn.rows': { entries: [['', { run: 'A' }]] },
      'torn.link': { entries: [['', { run: 'A' }]] },
    });
  });
});

describe.each(backends)('백업 내보내기와 겹친 쓰기(%s)', (_, open) => {
  it('같은 탭이 내보내는 중에 둘을 바꿔도 섞이지 않는다', async () => {
    const storage = createStorage(await open());
    await storage.register([v1, other]);
    const pair = storage.pair(v1, other);
    await pair.update(() => [{ name: 'A' }, { name: 'A' }]);
    const slice = storeBackupSlice(storage, { id: 't', title: '둘', stores: [v1, other] });
    const [saved] = await Promise.all([
      slice.export(),
      pair.update(() => [{ name: 'B' }, { name: 'B' }]),
    ]);
    const data = saved.data as Record<string, { entries: [string, { name: string }][] }>;
    expect(Object.values(data).map((d) => d.entries[0]![1].name)).toEqual(['A', 'A']);
    expect(await pair.get()).toEqual([{ name: 'B' }, { name: 'B' }]);
  });
});

describe.each(backends)('여러 탭의 pair(%s, B19 3차 검수)', (label, open) => {
  const store = (name: string, version = 1) =>
    defineStore({
      name,
      version,
      schema: z.object({ n: z.number() }),
      defaults: () => ({ n: 0 }),
      ...(version > 1 ? { migrations: { 2: (v: unknown) => v } } : {}),
    });
  const a = store('tabs.a');
  const b = store('tabs.b');
  /** 같은 저장소를 연 두 탭 */
  const tabs = async () => {
    const name = `tabs-${Math.random()}`;
    const first = label === 'memory' ? await open() : await createIdbBackend(name);
    const second = label === 'memory' ? first : await createIdbBackend(name);
    return [createStorage(first), createStorage(second)] as const;
  };

  it('두 탭이 함께 고쳐도 어느 쪽의 것도 잃지 않는다', async () => {
    const both = await tabs();
    for (const t of both) await t.register([a, b]);
    const bump = (t: (typeof both)[number]) =>
      t.pair(a, b).update((x, y) => [{ n: x.n + 1 }, { n: y.n + 1 }]);
    await Promise.all(Array.from({ length: 10 }, () => both.map(bump)).flat());
    expect(await both[0].pair(a, b).get()).toEqual([{ n: 20 }, { n: 20 }]);
  });

  it('다른 탭이 더 새 버전으로 올렸으면 읽기·쓰기·백업·복원을 거부하고 그대로 둔다', async () => {
    const [old, next] = await tabs();
    await old.register([a, b]);
    const pair = old.pair(a, b);
    await pair.update(() => [{ n: 1 }, { n: 2 }]);
    const slice = storeBackupSlice(old, { id: 't', title: '둘', stores: [a, b] });
    const saved = await slice.export();
    await next.register([store('tabs.b', 2)]);
    const fn = vi.fn((x: { n: number }, y: { n: number }) => [x, y] as [typeof x, typeof y]);
    for (const act of [
      () => pair.get(),
      () => pair.update(fn),
      () => old.dump(b),
      () => slice.export(),
      () => slice.import(saved),
    ])
      await expect(act()).rejects.toBeInstanceOf(StoreVersionError);
    expect(fn).not.toHaveBeenCalled();
    expect(await next.backend.entries('tabs.b')).toEqual([['', { n: 2 }]]);
    expect(await next.backend.getVersion('tabs.b')).toBe(2);
    expect(await next.backend.entries('tabs.a')).toEqual([['', { n: 1 }]]);
  });

  it('전체 복원을 되돌릴 때 다른 탭이 더 새 버전으로 올린 것은 덮지 않는다(4차 검수)', async () => {
    const [old, next] = await tabs();
    await old.register([a, b]);
    const pair = old.pair(a, b);
    await pair.update(() => [{ n: 1 }, { n: 1 }]);
    const slices = [a, b].map((def) =>
      storeBackupSlice(old, { id: def.name, title: def.name, stores: [def] }),
    );
    const backup = await collectBackup(slices);
    await pair.update(() => [{ n: 2 }, { n: 2 }]);
    const changed = vi.fn();
    old.subscribe('tabs.b', changed);
    const storage = {
      async snapshot() {
        const s = await old.snapshot();
        const newer = store('tabs.b', 2);
        await next.register([newer]);
        await next.single(newer).set({ n: 9 });
        return s;
      },
      restoreSnapshot: old.restoreSnapshot,
    };
    const error = await restoreBackup(slices, backup, { storage }).catch((e: Error) => e);
    expect(await next.backend.entries('tabs.b')).toEqual([['', { n: 9 }]]);
    expect(await next.backend.getVersion('tabs.b')).toBe(2);
    // 나머지는 되돌린다
    expect(await next.backend.entries('tabs.a')).toEqual([['', { n: 2 }]]);
    // 되돌리지 않은 것을 되돌렸다고 하지 않는다
    expect((error as Error).message).toMatch(/새 버전으로 바꾼 데이터는 그대로/);
    expect(changed).not.toHaveBeenCalled();
  });

  it('스냅숏을 되돌리면 지키느라 두고 온 store를 알려 준다(4차 검수)', async () => {
    const [old, next] = await tabs();
    await old.register([a, b]);
    await old.pair(a, b).update(() => [{ n: 1 }, { n: 1 }]);
    const snapshot = await old.snapshot();
    await old.pair(a, b).update(() => [{ n: 2 }, { n: 2 }]);
    expect(await old.restoreSnapshot(snapshot)).toEqual([]);
    expect(await old.pair(a, b).get()).toEqual([{ n: 1 }, { n: 1 }]);
    await next.register([store('tabs.b', 2)]);
    expect(await old.restoreSnapshot(snapshot)).toEqual(['tabs.b']);
    expect(await next.backend.getVersion('tabs.b')).toBe(2);
    // 이미 새 버전일 때 뜬 것이면 그대로 되돌린다
    const newer = await old.snapshot();
    expect(await old.restoreSnapshot(newer)).toEqual([]);
    expect(await next.backend.getVersion('tabs.b')).toBe(2);
  });

  it('모든 store가 더 새 버전이면 되돌릴 것이 없고, 내용도 버전도 그대로다(5차 검수)', async () => {
    const [old, next] = await tabs();
    await old.register([a, b]);
    await old.pair(a, b).update(() => [{ n: 1 }, { n: 1 }]);
    const snapshot = await old.snapshot();
    const names = snapshot.items.map((i) => i.store);
    await next.register([store('tabs.a', 2), store('tabs.b', 2)]);
    for (const { store: name, version } of snapshot.items) {
      await next.backend.put(name, '', { n: 9 });
      await next.backend.setVersion(name, version + 1);
    }
    const before = await next.backend.readMany(names);
    const changed = vi.fn();
    for (const name of names) old.subscribe(name, changed);
    expect(await old.restoreSnapshot(snapshot)).toEqual(names);
    expect(await next.backend.readMany(names)).toEqual(before);
    expect(changed).not.toHaveBeenCalled();
    // 빈 교체 뒤에도 저장소를 쓸 수 있다
    await old.backend.updateMany(['tabs.a'], () => []);
    await old.backend.updateMany(['tabs.a'], ([now]) => [
      { store: 'tabs.a', entries: [['', { n: 10 }]], version: now!.version! },
    ]);
    expect(await next.backend.get('tabs.a', '')).toEqual({ n: 10 });
  });

  it('고치다 예외가 나면 둘 다 그대로다', async () => {
    const [tab] = await tabs();
    await tab.register([a, b]);
    const pair = tab.pair(a, b);
    await pair.update(() => [{ n: 1 }, { n: 1 }]);
    await expect(
      pair.update(() => {
        throw new Error('그만');
      }),
    ).rejects.toThrow('그만');
    expect(await pair.get()).toEqual([{ n: 1 }, { n: 1 }]);
  });
});
