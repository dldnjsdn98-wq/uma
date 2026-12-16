import { createLogger } from '@uma/core';
import type { KeyedStoreDefinition, SingleStoreDefinition, StoreDefinition } from '@uma/schema';
import {
  assertEntryKeys,
  SINGLE_KEY,
  type Entry,
  type StorageBackend,
  type StoreReplacement,
} from './backend.ts';
import { migrateValue, StoreVersionError } from './define.ts';

const log = createLogger('storage');

export type StoreListener = () => void;

export interface SingleStore<T> {
  readonly def: SingleStoreDefinition<T>;
  /** 저장된 값(없거나 형식이 깨졌으면 기본값). */
  get(): Promise<T>;
  /** 값을 검증해 저장한다. 형식이 맞지 않으면 예외. */
  set(value: T): Promise<void>;
  update(fn: (current: T) => T): Promise<T>;
  /** 기본값으로 되돌린다(저장된 값 삭제). */
  reset(): Promise<void>;
  subscribe(listener: StoreListener): () => void;
}

export interface KeyedStore<T> {
  readonly def: KeyedStoreDefinition<T>;
  get(id: string): Promise<T | undefined>;
  put(id: string, value: T): Promise<void>;
  delete(id: string): Promise<void>;
  /** 모든 항목(키 순). 형식이 깨진 항목은 건너뛴다. */
  list(): Promise<{ id: string; value: T }[]>;
  clear(): Promise<void>;
  subscribe(listener: StoreListener): () => void;
}

export interface StoreDump {
  version: number;
  entries: [string, unknown][];
}

/** 검증을 마친 복원 내용(prepareRestore 결과) */
export interface PreparedRestore {
  readonly def: StoreDefinition<unknown>;
  readonly entries: readonly Entry[];
  /** 형식이 맞지 않아 건너뛴 항목 수(keyed store만. single store는 형식이 틀리면 거부) */
  readonly skipped: number;
}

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
  /** 백업용: store의 모든 항목(현재 버전) */
  dump(def: StoreDefinition<unknown>): Promise<StoreDump>;
  /** 백업 복원 1단계: 덤프를 마이그레이션·검증만 한다(쓰지 않음). 형식이 틀리면 예외. */
  prepareRestore(def: StoreDefinition<unknown>, dump: StoreDump): PreparedRestore;
  /** 백업 복원 2단계: 준비한 값으로 store를 교체한다. */
  commitRestore(prepared: PreparedRestore): Promise<void>;
  /** 여러 store를 한 트랜잭션으로 교체한다(하나라도 실패하면 모두 그대로). */
  commitRestoreMany(prepared: readonly PreparedRestore[]): Promise<void>;
  /** 등록된 모든 store(사진 포함)의 지금 내용을 뜬다. 백업 가져오기 전에 쓴다. */
  snapshot(): Promise<StorageSnapshot>;
  /** snapshot으로 되돌린다(한 트랜잭션). */
  restoreSnapshot(snapshot: StorageSnapshot): Promise<void>;
  /** prepareRestore + commitRestore. 형식이 틀리면 이 store는 바꾸지 않는다. */
  restore(def: StoreDefinition<unknown>, dump: StoreDump): Promise<void>;
  /** store가 바뀔 때 알림(다른 화면·탭과 동기화용) */
  subscribe(name: string, listener: StoreListener): () => void;
}

export function createStorage(backend: StorageBackend): Storage {
  const defs = new Map<string, StoreDefinition<unknown>>();
  const listeners = new Map<string, Set<StoreListener>>();

  const emit = (name: string) => {
    for (const l of listeners.get(name) ?? []) {
      try {
        l();
      } catch (e) {
        log.error('store listener 오류', name, e);
      }
    }
  };
  const subscribe = (name: string, l: StoreListener) => {
    let set = listeners.get(name);
    if (!set) listeners.set(name, (set = new Set()));
    set.add(l);
    return () => set.delete(l);
  };
  const ensure = (def: StoreDefinition<unknown>) => {
    if (defs.get(def.name) !== def)
      throw new Error(
        `store "${def.name}"가 등록되지 않았습니다(FeatureModule.storage에 넣으세요)`,
      );
  };

  /**
   * 저장된 버전을 앱 버전으로 올린다. 버전 확인과 변환은 backend.migrate가 한 트랜잭션에서
   * 다시 확인하므로, 다른 탭이 사이에 먼저 올렸으면 그 결과를 보고 다시 판단한다.
   * 버전이 없는 store는 v1로 본다(빈 store는 변환할 것이 없어 버전만 적힌다).
   */
  async function upgrade(def: StoreDefinition<unknown>): Promise<void> {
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

  const storage: Storage = {
    backend,
    async register(list) {
      for (const def of list) {
        const prev = defs.get(def.name);
        if (prev && prev !== def) throw new Error(`store 이름 "${def.name}"이 중복됐습니다`);
      }
      for (const def of list) {
        if (defs.has(def.name)) continue;
        await upgrade(def);
        defs.set(def.name, def);
        emit(def.name); // 등록을 기다리던 구독자(runtime의 persisted 등)가 읽어 가게
      }
    },
    isRegistered: (name) => defs.has(name),

    single<T>(def: SingleStoreDefinition<T>): SingleStore<T> {
      ensure(def as StoreDefinition<unknown>);
      const read = async (): Promise<T> => {
        const raw = await backend.get(def.name, SINGLE_KEY);
        if (raw === undefined) return def.defaults();
        const parsed = def.schema.safeParse(raw);
        if (parsed.success) return parsed.data;
        log.warn(`store "${def.name}" 값 형식이 맞지 않아 기본값을 씁니다`, parsed.error.issues);
        return def.defaults();
      };
      const write = async (value: T) => {
        const v = def.schema.parse(value);
        await backend.put(def.name, SINGLE_KEY, v);
        emit(def.name);
      };
      return {
        def,
        get: read,
        set: write,
        async update(fn) {
          const next = fn(await read());
          await write(next);
          return next;
        },
        async reset() {
          await backend.delete(def.name, SINGLE_KEY);
          emit(def.name);
        },
        subscribe: (l) => subscribe(def.name, l),
      };
    },

    keyed<T>(def: KeyedStoreDefinition<T>): KeyedStore<T> {
      ensure(def as StoreDefinition<unknown>);
      const parse = (id: string, raw: unknown): T | undefined => {
        const r = def.schema.safeParse(raw);
        if (r.success) return r.data;
        log.warn(`store "${def.name}" 항목 "${id}" 형식이 맞지 않아 건너뜁니다`, r.error.issues);
        return undefined;
      };
      return {
        def,
        async get(id) {
          const raw = await backend.get(def.name, id);
          return raw === undefined ? undefined : parse(id, raw);
        },
        async put(id, value) {
          if (!id) throw new Error('빈 id는 쓸 수 없습니다');
          await backend.put(def.name, id, def.schema.parse(value));
          emit(def.name);
        },
        async delete(id) {
          await backend.delete(def.name, id);
          emit(def.name);
        },
        async list() {
          const out: { id: string; value: T }[] = [];
          for (const [id, raw] of await backend.entries(def.name)) {
            const v = parse(id, raw);
            if (v !== undefined) out.push({ id, value: v });
          }
          return out;
        },
        async clear() {
          await backend.replaceAll(def.name, [], def.version);
          emit(def.name);
        },
        subscribe: (l) => subscribe(def.name, l),
      };
    },

    async dump(def) {
      ensure(def);
      // 형식이 깨진 항목은 백업에 넣지 않는다(복원할 때 백업 전체가 거부되지 않게)
      const entries: [string, unknown][] = [];
      let dropped = 0;
      for (const [k, v] of await backend.entries(def.name)) {
        if (def.schema.safeParse(v).success) entries.push([k, v]);
        else dropped += 1;
      }
      if (dropped)
        log.warn(`store "${def.name}" 형식이 깨진 항목 ${dropped}개를 백업에서 뺐습니다`);
      return { version: def.version, entries };
    },

    prepareRestore(def, dump) {
      ensure(def);
      if (
        !dump ||
        !Array.isArray(dump.entries) ||
        !Number.isInteger(dump.version) ||
        dump.version < 1
      )
        throw new Error(`"${def.name}" 백업 형식이 잘못됐습니다`);
      if (dump.version > def.version)
        throw new StoreVersionError(def.name, dump.version, def.version);
      // 키 검사: 문자열, 중복 없음, single store는 SINGLE_KEY 하나만
      assertEntryKeys(def.name, dump.entries as Entry[]);
      const seen = new Set<string>();
      for (const [k] of dump.entries) {
        if (seen.has(k)) throw new Error(`백업의 "${def.name}"에 같은 키 "${k}"가 두 번 있습니다`);
        seen.add(k);
        if (def.kind === 'single' ? k !== SINGLE_KEY : k === '')
          throw new Error(`백업의 "${def.name}" 항목 키가 잘못됐습니다`);
      }
      const entries: Entry[] = [];
      let skipped = 0;
      for (const [k, raw] of dump.entries) {
        let migrated: unknown;
        try {
          migrated = migrateValue(def, raw, dump.version);
        } catch (e) {
          if (e instanceof StoreVersionError) throw e;
          migrated = undefined;
        }
        const r = def.schema.safeParse(migrated);
        if (r.success) {
          entries.push([k, r.data]);
          continue;
        }
        // single store는 값 하나가 전부라 거부한다. keyed store는 그 항목만 건너뛴다
        if (def.kind === 'single')
          throw new Error(
            `백업의 "${def.name}" 값 형식이 맞지 않습니다: ${r.success ? '' : r.error.message}`,
          );
        skipped += 1;
      }
      if (skipped) log.warn(`백업의 "${def.name}" 항목 ${skipped}개가 형식이 맞지 않아 건너뜁니다`);
      return { def, entries, skipped };
    },

    async commitRestore(prepared) {
      await storage.commitRestoreMany([prepared]);
    },

    async commitRestoreMany(list) {
      for (const p of list) ensure(p.def);
      await backend.replaceMany(
        list.map(({ def, entries }) => ({ store: def.name, entries, version: def.version })),
      );
      for (const p of list) emit(p.def.name);
    },

    async snapshot() {
      const items: StoreReplacement[] = [];
      for (const def of defs.values()) {
        items.push({
          store: def.name,
          entries: await backend.entries(def.name),
          version: (await backend.getVersion(def.name)) ?? def.version,
        });
      }
      return { items };
    },

    async restoreSnapshot(snapshot) {
      await backend.replaceMany(snapshot.items);
      for (const { store } of snapshot.items) emit(store);
    },

    async restore(def, dump) {
      await storage.commitRestore(storage.prepareRestore(def, dump));
    },

    subscribe,
  };
  return storage;
}
