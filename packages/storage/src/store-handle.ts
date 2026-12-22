import { createLogger } from '@uma/core';
import type { KeyedStoreDefinition, SingleStoreDefinition } from '@uma/schema';
import { SINGLE_KEY, type StorageBackend } from './backend.ts';

const log = createLogger('storage');

export type StoreListener = () => void;

export interface SingleStore<T> {
  readonly def: SingleStoreDefinition<T>;
  /** 저장된 값(없거나 형식이 깨졌으면 기본값). */
  get(): Promise<T>;
  /** 값을 검증해 저장한다. 형식이 맞지 않으면 예외. */
  set(value: T): Promise<void>;
  /** 읽고 고쳐 쓴다. 같은 store의 쓰기는 부른 순서대로 하나씩 돌아 겹쳐도 잃지 않는다. */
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

/** store가 바뀐 것을 알리고 듣는 통로(store 이름별) */
export interface StoreChannel {
  emit(name: string): void;
  subscribe(name: string, listener: StoreListener): () => void;
}

export function createStoreChannel(): StoreChannel {
  const listeners = new Map<string, Set<StoreListener>>();
  return {
    emit(name) {
      for (const l of listeners.get(name) ?? []) {
        try {
          l();
        } catch (e) {
          log.error('store listener 오류', name, e);
        }
      }
    },
    subscribe(name, l) {
      let set = listeners.get(name);
      if (!set) listeners.set(name, (set = new Set()));
      set.add(l);
      return () => set.delete(l);
    },
  };
}

/**
 * store 이름마다 쓰기를 부른 순서대로 하나씩 돌린다. 이름을 여럿 주면 그 store들의 앞 쓰기를 모두 기다린다.
 * 손잡이는 부를 때마다 새로 생기므로 줄은 Storage가 하나를 가진다.
 */
export interface StoreQueue {
  write<R>(names: readonly string[], task: () => Promise<R>): Promise<R>;
  /** 먼저 부른 쓰기만 기다린다. 읽기끼리는 기다리지 않는다. */
  read<R>(names: readonly string[], task: () => Promise<R>): Promise<R>;
}

export function createStoreQueue(): StoreQueue {
  /** 마지막 쓰기의 끝. 실패하지 않는다(하나가 실패해도 다음 것은 돈다) */
  const tails = new Map<string, Promise<unknown>>();
  const read: StoreQueue['read'] = (names, task) => {
    const before = names.flatMap((n) => tails.get(n) ?? []);
    // 기다릴 것이 없으면 바로 시작한다
    return before.length ? Promise.all(before).then(task) : task();
  };
  return {
    read,
    write(names, task) {
      const run = read(names, task);
      const done = () => {
        for (const n of names) if (tails.get(n) === tail) tails.delete(n);
      };
      const tail: Promise<void> = run.then(done, done);
      for (const n of names) tails.set(n, tail);
      return run;
    },
  };
}

/** 값 하나짜리 store를 읽고 쓰는 손잡이. 등록 여부는 부르는 쪽(Storage)이 확인한다. */
export function singleStore<T>(
  def: SingleStoreDefinition<T>,
  backend: StorageBackend,
  channel: StoreChannel,
  queue: StoreQueue,
): SingleStore<T> {
  const read = async (): Promise<T> => {
    const raw = await backend.get(def.name, SINGLE_KEY);
    if (raw === undefined) return def.defaults();
    const parsed = def.schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    log.warn(`store "${def.name}" 값 형식이 맞지 않아 기본값을 씁니다`, parsed.error.issues);
    return def.defaults();
  };
  /** 검증을 마친 값을 쓴다(줄 안에서만 부른다) */
  const write = async (valid: T) => {
    await backend.put(def.name, SINGLE_KEY, valid);
    channel.emit(def.name);
  };
  return {
    def,
    get: () => queue.read([def.name], read),
    async set(value) {
      // 줄에서 기다리는 동안 원본이 바뀌어도 부른 때의 값을 쓰게 먼저 검증(복사)한다
      const valid = def.schema.parse(value);
      await queue.write([def.name], () => write(valid));
    },
    update: (fn) =>
      queue.write([def.name], async () => {
        const next = fn(await read());
        await write(def.schema.parse(next));
        return next;
      }),
    reset: () =>
      queue.write([def.name], async () => {
        await backend.delete(def.name, SINGLE_KEY);
        channel.emit(def.name);
      }),
    subscribe: (l) => channel.subscribe(def.name, l),
  };
}

/** 항목이 여럿인 store를 읽고 쓰는 손잡이. 등록 여부는 부르는 쪽(Storage)이 확인한다. */
export function keyedStore<T>(
  def: KeyedStoreDefinition<T>,
  backend: StorageBackend,
  channel: StoreChannel,
  queue: StoreQueue,
): KeyedStore<T> {
  const parse = (id: string, raw: unknown): T | undefined => {
    const r = def.schema.safeParse(raw);
    if (r.success) return r.data;
    log.warn(`store "${def.name}" 항목 "${id}" 형식이 맞지 않아 건너뜁니다`, r.error.issues);
    return undefined;
  };
  const write = (task: () => Promise<void>) =>
    queue.write([def.name], async () => {
      await task();
      channel.emit(def.name);
    });
  return {
    def,
    async get(id) {
      const raw = await queue.read([def.name], () => backend.get(def.name, id));
      return raw === undefined ? undefined : parse(id, raw);
    },
    async put(id, value) {
      if (!id) throw new Error('빈 id는 쓸 수 없습니다');
      const valid = def.schema.parse(value);
      await write(() => backend.put(def.name, id, valid));
    },
    async delete(id) {
      await write(() => backend.delete(def.name, id));
    },
    async list() {
      const out: { id: string; value: T }[] = [];
      for (const [id, raw] of await queue.read([def.name], () => backend.entries(def.name))) {
        const v = parse(id, raw);
        if (v !== undefined) out.push({ id, value: v });
      }
      return out;
    },
    async clear() {
      await write(() => backend.replaceAll(def.name, [], def.version));
    },
    subscribe: (l) => channel.subscribe(def.name, l),
  };
}
