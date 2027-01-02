import { createLogger } from '@uma/core';
import type { KeyedStoreDefinition, SingleStoreDefinition, StoreDefinition } from '@uma/schema';
import type { Entry, StorageBackend, StoreReplacement } from './backend.ts';
import { migrateValue, StoreVersionError } from './define.ts';
import { MEDIA_STORES } from './media-stores.ts';
import { prepareDump, type PreparedRestore, type StoreDump } from './restore.ts';
import {
  assertKnownVersions,
  createStoreChannel,
  createStoreQueue,
  keyedStore,
  singleStore,
  storePair,
  type KeyedStore,
  type SingleStore,
  type StorePair,
  type StoreListener,
} from './store-handle.ts';

export type { PreparedRestore, StoreDump } from './restore.ts';
export type { KeyedStore, SingleStore, StoreListener, StorePair } from './store-handle.ts';

const log = createLogger('storage');

/** 등록된 모든 store의 그때 내용(복원 실패 시 되돌리기용). 안을 들여다보지 않는다 */
export interface StorageSnapshot {
  readonly items: readonly StoreReplacement[];
}

export interface Storage {
  readonly backend: StorageBackend;
  /** store 정의를 등록하고, 저장된 데이터가 옛 버전이면 마이그레이션한다. */
  register(defs: readonly StoreDefinition<any>[]): Promise<void>; // eslint-disable-line @typescript-eslint/no-explicit-any
  isRegistered(name: string): boolean;
  single<T>(def: SingleStoreDefinition<T>): SingleStore<T>;
  keyed<T>(def: KeyedStoreDefinition<T>): KeyedStore<T>;
  /** single store 둘을 함께 읽고 한 트랜잭션으로 쓴다. 앞 버전이 모르는 칸을 다른 store로 뗀 기능이 쓴다(B19) */
  pair<A, B>(a: SingleStoreDefinition<A>, b: SingleStoreDefinition<B>): StorePair<A, B>;
  /** 백업용: store의 모든 항목(현재 버전). 다른 탭이 더 새 버전으로 올렸으면 StoreVersionError */
  dump(def: StoreDefinition<unknown>): Promise<StoreDump>;
  /** 여러 store를 같은 때의 내용으로 뜬다(받은 순서). 함께 저장하는 store는 따로 뜨면 사이의 쓰기로 섞인다 */
  dumpMany(defs: readonly StoreDefinition<any>[]): Promise<StoreDump[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 백업 복원 1단계: 덤프를 마이그레이션·검증만 한다(쓰지 않음). 형식이 틀리면 예외. */
  prepareRestore(def: StoreDefinition<unknown>, dump: StoreDump): PreparedRestore;
  /** 백업 복원 2단계: 준비한 값으로 store를 교체한다. */
  commitRestore(prepared: PreparedRestore): Promise<void>;
  /** 여러 store를 한 트랜잭션으로 교체한다(하나라도 실패하면 모두 그대로). */
  commitRestoreMany(prepared: readonly PreparedRestore[]): Promise<void>;
  /** 등록된 모든 store와 사진의 지금 내용을 뜬다. 백업 가져오기 전에 쓴다. */
  snapshot(): Promise<StorageSnapshot>;
  /**
   * snapshot으로 되돌린다(한 트랜잭션). 그 뒤에 다른 탭이 더 새 버전으로 올린 store는 옛 형식으로 덮지 않고 그대로 두며,
   * 그 이름들을 돌려준다
   */
  restoreSnapshot(snapshot: StorageSnapshot): Promise<string[]>;
  /** prepareRestore + commitRestore. 형식이 틀리면 이 store는 바꾸지 않는다. */
  restore(def: StoreDefinition<unknown>, dump: StoreDump): Promise<void>;
  /** 이 Storage로 store를 바꿀 때 알림(같은 탭의 다른 화면과 맞추는 용도). 다른 탭의 변경은 알리지 않는다 */
  subscribe(name: string, listener: StoreListener): () => void;
}

/**
 * 저장된 버전을 앱 버전으로 올린다. 버전 확인과 변환은 backend.migrate가 한 트랜잭션에서
 * 다시 확인하므로, 다른 탭이 사이에 먼저 올렸으면 그 결과를 보고 다시 판단한다.
 * 버전이 없는 store는 v1로 본다(빈 store는 변환할 것이 없어 버전만 적힌다).
 */
async function upgrade(backend: StorageBackend, def: StoreDefinition<unknown>): Promise<void> {
  let stored = await backend.getVersion(def.name);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (stored === def.version) return;
    const from = stored ?? 1;
    if (from > def.version) throw new StoreVersionError(def.name, from, def.version);
    if (stored !== undefined)
      log.info(`store "${def.name}" v${from} → v${def.version} 마이그레이션`);
    const r = await backend.migrate(
      def.name,
      ([k, v]): Entry => [k, migrateValue(def, v, from)],
      def.version,
      stored,
    );
    if (r.status !== 'changed') return;
    stored = r.stored;
  }
  throw new Error(`store "${def.name}" 버전이 계속 바뀌어 마이그레이션을 마치지 못했습니다`);
}

export function createStorage(backend: StorageBackend): Storage {
  const defs = new Map<string, StoreDefinition<unknown>>();
  const channel = createStoreChannel();
  const { emit, subscribe } = channel;
  const queue = createStoreQueue();
  const ensure = (def: StoreDefinition<unknown>) => {
    if (defs.get(def.name) !== def)
      throw new Error(
        `store "${def.name}"가 등록되지 않았습니다(FeatureModule.storage에 넣으세요)`,
      );
  };

  const storage: Storage = {
    backend,
    async register(list) {
      for (const def of list) {
        const prev = defs.get(def.name);
        if (prev && prev !== def) throw new Error(`store 이름 "${def.name}"이 중복됐습니다`);
      }
      for (const def of list) {
        if (defs.has(def.name)) continue;
        await upgrade(backend, def);
        defs.set(def.name, def);
        emit(def.name); // 등록을 기다리던 구독자(runtime의 persisted 등)가 읽어 가게
      }
    },
    isRegistered: (name) => defs.has(name),

    single<T>(def: SingleStoreDefinition<T>): SingleStore<T> {
      ensure(def as StoreDefinition<unknown>);
      return singleStore(def, backend, channel, queue);
    },

    keyed<T>(def: KeyedStoreDefinition<T>): KeyedStore<T> {
      ensure(def as StoreDefinition<unknown>);
      return keyedStore(def, backend, channel, queue);
    },

    pair<A, B>(a: SingleStoreDefinition<A>, b: SingleStoreDefinition<B>): StorePair<A, B> {
      ensure(a as StoreDefinition<unknown>);
      ensure(b as StoreDefinition<unknown>);
      return storePair(a, b, backend, channel, queue);
    },

    async dump(def) {
      return (await storage.dumpMany([def]))[0]!;
    },

    async dumpMany(list) {
      for (const def of list) ensure(def);
      const names = list.map((def) => def.name);
      const contents = await queue.after(names, () => backend.readMany(names));
      assertKnownVersions(list, contents);
      return list.map((def, i) => {
        const all = contents[i]!.entries;
        // 형식이 깨진 항목은 백업에 넣지 않는다(복원할 때 백업 전체가 거부되지 않게)
        const entries = all.flatMap(([k, v]): [string, unknown][] =>
          def.schema.safeParse(v).success ? [[k, v]] : [],
        );
        const dropped = all.length - entries.length;
        if (dropped)
          log.warn(`store "${def.name}" 형식이 깨진 항목 ${dropped}개를 백업에서 뺐습니다`);
        return { version: def.version, entries };
      });
    },

    prepareRestore(def, dump) {
      ensure(def);
      return prepareDump(def, dump);
    },

    async commitRestore(prepared) {
      await storage.commitRestoreMany([prepared]);
    },

    async commitRestoreMany(list) {
      for (const p of list) ensure(p.def);
      const names = list.map(({ def }) => def.name);
      await queue.exclusive(names, async () => {
        await backend.updateMany(names, (now) => {
          assertKnownVersions(
            list.map(({ def }) => def),
            now,
          );
          return list.map(({ def, entries }) => ({
            store: def.name,
            entries,
            version: def.version,
          }));
        });
        names.forEach(emit);
      });
    },

    async snapshot() {
      // 사진 store는 사진을 처음 쓸 때 등록된다. 그 전이면 스냅샷에서 빠져 되돌릴 수 없으므로 먼저 등록한다
      await storage.register([...MEDIA_STORES]);
      return queue.after([...defs.keys()], async () => {
        const contents = await backend.readMany([...defs.keys()]);
        return {
          items: contents.map((c): StoreReplacement => ({
            ...c,
            version: c.version ?? defs.get(c.store)!.version,
          })),
        };
      });
    },

    async restoreSnapshot(snapshot) {
      // 먼저 부른 쓰기가 끝난 뒤에 돌아 되돌린 내용이 덮이지 않게 한다
      const names = snapshot.items.map((i) => i.store);
      return queue.exclusive(names, async () => {
        let kept: string[] = [];
        await backend.updateMany(names, (now) => {
          const isNewer = ({ version }: StoreReplacement, i: number) =>
            (now[i]!.version ?? version) > version;
          kept = snapshot.items.filter(isNewer).map((i) => i.store);
          return snapshot.items.filter((item, i) => !isNewer(item, i));
        });
        names.filter((n) => !kept.includes(n)).forEach(emit);
        return kept;
      });
    },

    async restore(def, dump) {
      await storage.commitRestore(storage.prepareRestore(def, dump));
    },

    subscribe,
  };
  return storage;
}
