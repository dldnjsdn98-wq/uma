import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createMemoryBackend, type StorageBackend } from './backend.ts';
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
